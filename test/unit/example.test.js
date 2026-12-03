"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { loadCore, readI18n, readIndexHtml, readSources, ROOT } = require("./helpers/load-core");
const { exampleText, exampleJson, fixtureJson } = require("./helpers/fixtures");

const BLT = fixtureJson("blt-tiago-2.json");

const C = loadCore();
const PRIVATE_FILE = path.join(ROOT, "private", "auxiliar-pulpito.html");

test("[N-3.1][N-2.7] the example file validates (0 errors, 0 warnings) and is its own canonical serialization", () => {
  const text = exampleText();
  const r = C.readSermonText(text);
  assert.equal(r.ok, true);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
  assert.equal(C.serializeSermon(r.sermon), text, "byte-for-byte");
  assert.equal(r.sermon.id, C.EXAMPLE_ID);
  assert.deepEqual(r.sermon.reading.verses, BLT.verses);
  assert.equal(r.sermon.reading.version, "BLT");
});

test("[15.1][N-3.1] the example's reading is the verbatim BLT text: 13 verses numbered 1 to 13, the fixture's own, the BLT version", () => {
  const { sermon } = C.readSermonText(exampleText());
  assert.equal(sermon.reading.version, "BLT");
  assert.equal(sermon.reading.reference, "Tiago 2.1-13");
  assert.equal(sermon.reading.verses.length, 13);
  assert.deepEqual(sermon.reading.verses.map((v) => v.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  assert.deepEqual(sermon.reading.verses, BLT.verses);
  assert.deepEqual(exampleJson().reading.verses, BLT.verses);
  assert.deepEqual(Object.keys(BLT).sort(), ["copyright", "license", "reference", "source", "translation", "verses"]);
  assert.equal(BLT.reference, "Tiago 2.1-13");
});

test("[15.1][N-3.1] the reading slide has exactly one details block: the Texto bíblico credit, with the exact text", () => {
  const { sermon } = C.readSermonText(exampleText());
  const slide = sermon.slides.find((s) => s.type === "reading");
  assert.equal(slide.label, "Leitura");
  assert.equal(slide.title, "Tiago 2.1-13");
  assert.equal(slide.minutes, 2);
  assert.deepEqual(slide.details, [
    {
      label: "Texto bíblico",
      text: "Tiago 2.1-13 na Bíblia Livre Para Todos (BLT), © 2022 Free Bible Ministry, Inc., sem alterações. Licença Creative Commons Atribuição-CompartilhaIgual 4.0 Internacional: creativecommons.org/licenses/by-sa/4.0. Fonte: ebible.org/porblt.",
    },
  ]);
});

test("[15.1][N-3.1] the notes quote the passage in the BLT's wording and no longer in the NAA's", () => {
  const { sermon } = C.readSermonText(exampleText());
  const notes = JSON.stringify(sermon.slides);
  for (const quote of [
    "“um lugar de honra”",
    "“fique em pé ali”",
    "Lei real (Lv 19.18)",
    "lei real",
    "“Ame ao seu próximo como a si mesmo”",
    "“falar e viver”",
  ]) {
    assert.ok(notes.includes(quote), `the notes must contain ${quote}`);
  }
  for (const naa of ["um bom lugar", "fique ali de pé", "Lei régia", "lei régia", "Amarás o teu próximo", "falem e ajam"]) {
    assert.ok(!notes.includes(naa), `the NAA wording must be gone: ${naa}`);
  }
});

test("[15.1][N-3.2][R-4.1.1] everything else is unchanged: id, title, passage, 10 slides, 20 min, the point titles", () => {
  const { sermon } = C.readSermonText(exampleText());
  assert.equal(sermon.id, "sermao-exemplo");
  assert.equal(sermon.title, "Sem área VIP na casa do Rei");
  assert.equal(sermon.passage, "Tiago 2.1-13");
  assert.equal(sermon.slides.length - 1, 10);
  assert.equal(C.estimatedMinutes(sermon), 20);
  const titles = sermon.slides.map((s) => s.title);
  for (const t of ["Oração inicial", "A régua do coração", "A misericórdia triunfa sobre o juízo", "Deus honra quem o mundo despreza", "Oração final"]) {
    assert.ok(titles.includes(t), t);
  }
});

test("[N-3.1] the Portuguese example is the asset app/assets/examples/pt-BR.json, and the language files no longer carry an example", () => {
  assert.equal(C.readSermonText(exampleText()).sermon.id, C.EXAMPLE_ID);
  assert.equal("example" in readI18n("pt-BR") || "example" in readI18n("en"), false);
});

test("[N-3.1][R-4.1.1] the example shows every slide type, every block kind and both markups; 20 min; cover label line", () => {
  const { sermon } = C.readSermonText(exampleText());
  const types = new Set(sermon.slides.map((s) => s.type));
  assert.deepEqual([...types].sort(), ["cover", "item", "reading"]);
  const blocks = sermon.slides.flatMap((s) => s.details ?? []);
  assert.ok(blocks.some((b) => "items" in b), "an items block");
  assert.ok(blocks.some((b) => "text" in b), "a text block");
  assert.ok(blocks.some((b) => "paragraphs" in b), "a paragraphs block");
  const strings = JSON.stringify(sermon);
  assert.match(strings, /\*\*[^*]+\*\*/, "bold markup");
  assert.match(strings, /(^|[^*])\*[^*]+\*([^*]|$)/, "italic markup");
  assert.equal(C.estimatedMinutes(sermon), 20);
  assert.equal(C.coverLabelLine(sermon), "Tiago 2.1-13 · Tempo estimado: 20 min");
  assert.equal(sermon.slides.length - 1, 10, "ten slides after the cover");
});

// ---------------------------------------------------------------------------
// Private guard (PLAN 12.1). Skipped when the original app is absent. Everything
// it compares is read from the private file at run time: nothing about the
// original sermon is stored in this repository.
// ---------------------------------------------------------------------------
function readOriginalSermon() {
  const html = fs.readFileSync(PRIVATE_FILE, "utf8");
  const m = /const\s+SERMON\s*=\s*/.exec(html);
  if (!m) throw new Error("private guard: could not find `const SERMON =` in the private file");
  const lines = html.slice(m.index + m[0].length).split("\n");
  const collected = [];
  for (const line of lines) {
    if (line.trim() === "};") break;
    collected.push(line);
  }
  const literal = collected.join("\n") + "\n}";
  let evaluated;
  try {
    evaluated = vm.runInNewContext("(" + literal + ")");
  } catch (e) {
    throw new Error("private guard: could not evaluate the SERMON literal (" + e.name + ")");
  }
  // same-realm copy, so deepStrictEqual and prototype checks behave
  return JSON.parse(JSON.stringify(evaluated));
}

function windows(text, size = 40) {
  const out = [];
  for (let i = 0; i + size <= text.length; i++) out.push(text.slice(i, i + size));
  return out;
}

test(
  "[N-2.7][N-3.1] private guard: the original sermon is valid as schema v1 and none of its personal content leaked",
  { skip: !fs.existsSync(PRIVATE_FILE) && "private/auxiliar-pulpito.html is absent" },
  () => {
    const orig = readOriginalSermon();

    // (a) the original object, with schemaVersion added, validates cleanly
    const r = C.validateSermon({ schemaVersion: 1, ...orig });
    assert.deepEqual(r.errors.map((e) => e.message), [], "errors");
    assert.deepEqual(r.warnings.map((w) => w.message), [], "warnings");
    assert.equal(r.ok, true);

    const published = [readIndexHtml(), readSources(), JSON.stringify(readI18n("pt-BR")), JSON.stringify(readI18n("en")), exampleText(), enExampleText()];

    // (b) no 40-character window of any verse text appears in the published files. The example carries the
    // BLT text (PLAN 15.3): it must be the fixture's, and the BLT verses are cut out of the published files
    // first, because the BLT shares one 42-character phrase with the private NAA text by coincidence.
    assert.deepEqual(exampleJson().reading.verses, BLT.verses, "the example's verses are the BLT fixture's");
    const withoutBlt = published.map((file) => BLT.verses.reduce((text, v) => text.split(v.text).join("\n"), file));
    const verseTexts = (orig.reading?.verses ?? []).map((v) => v.text).filter((t) => typeof t === "string");
    assert.ok(verseTexts.length > 0, "the original has verses to compare against");
    for (const text of verseTexts) {
      for (const w of windows(text)) {
        for (const file of withoutBlt) assert.ok(!file.includes(w), "a verse text leaked into a published file");
      }
    }

    // (c) the removed first-person anecdote must not be present
    const anecdote = orig.slides?.[2]?.details?.[1]?.paragraphs?.[0];
    assert.equal(typeof anecdote, "string", "the original has the paragraph to compare against");
    // *...* spans are titles of works (public, kept in the example as a third-person illustration): break the text there
    const anecdoteWindows = windows(anecdote.replace(/\*[^*\n]+\*/g, "\n")).filter((w) => !w.includes("\n"));
    assert.ok(anecdoteWindows.length > 0, "positive control: there are windows left to compare");
    for (const w of anecdoteWindows) {
      for (const file of published) assert.ok(!file.includes(w), "the removed anecdote leaked into a published file");
    }

    // (d) the original id is not used anywhere
    assert.equal(typeof orig.id, "string");
    assert.notEqual(orig.id, "");
    for (const file of published) assert.ok(!file.includes(orig.id), "the original id leaked into a published file");
  }
);

// ---------------------------------------------------------------------------
// The English example (shown when the app is in English): app/assets/examples/en.json. Same structure as the Portuguese one, its own id,
// and the World English Bible (public domain) for the reading.
// ---------------------------------------------------------------------------
const EN_EXAMPLE_PATH = path.join(ROOT, "app", "assets", "examples", "en.json");
const enExampleText = () => fs.readFileSync(EN_EXAMPLE_PATH, "utf8");
const WEB = fixtureJson("web-james-2.json");

test("[i18n] the English example file validates (0 errors, 0 warnings), is canonical", () => {
  const text = enExampleText();
  const r = C.readSermonText(text);
  assert.equal(r.ok, true);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
  assert.equal(C.serializeSermon(r.sermon), text, "byte-for-byte");
});

test("[context] both examples show item context and links to notes, on the same items", () => {
  const shape = (text) =>
    C.readSermonText(text).sermon.slides.flatMap((slide, i) =>
      (slide.points ?? []).flatMap((point, j) => (typeof point === "string" ? [] : [[i, j, Boolean(point.context), Boolean(point.note)]]))
    );
  assert.deepEqual(shape(exampleText()), [[2, 1, false, true], [2, 2, true, true]]);
  assert.deepEqual(shape(enExampleText()), shape(exampleText()));
});

test("[i18n] the English example has its own id, which isExampleSermon also recognises; the Portuguese id is unchanged", () => {
  const { sermon } = C.readSermonText(enExampleText());
  assert.equal(sermon.id, "sermon-example");
  assert.equal(C.EXAMPLE_ID_EN, "sermon-example");
  assert.equal(C.EXAMPLE_ID, "sermao-exemplo");
  assert.equal(C.isExampleSermon(sermon), true);
  assert.equal(C.isExampleSermon({ id: "sermao-exemplo" }), true);
  assert.equal(C.isExampleSermon({ id: "sermon-example-2" }), false);
});

test("[i18n] the English example's reading is James 2:1-13 in the World English Bible, verbatim, with its credit", () => {
  const { sermon } = C.readSermonText(enExampleText());
  assert.equal(sermon.passage, "James 2:1-13");
  assert.equal(sermon.reading.reference, "James 2:1-13");
  assert.equal(sermon.reading.version, "WEB");
  assert.deepEqual(sermon.reading.verses, WEB.verses);
  assert.deepEqual(WEB.verses.map((v) => v.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  const slide = sermon.slides.find((s) => s.type === "reading");
  assert.equal(slide.title, "James 2:1-13");
  assert.equal(slide.details.length, 1);
  assert.equal(slide.details[0].label, "Bible text");
  assert.match(slide.details[0].text, /World English Bible \(WEB\).*public domain/);
});

test("[i18n] the English example mirrors the Portuguese one: same slide types, labels count, minutes, points and block kinds", () => {
  const en = C.readSermonText(enExampleText()).sermon;
  const pt = C.readSermonText(exampleText()).sermon;
  assert.equal(C.estimatedMinutes(en), 20);
  assert.equal(en.slides.length, pt.slides.length);
  en.slides.forEach((slide, i) => {
    const other = pt.slides[i];
    assert.equal(slide.type, other.type, `slide ${i} type`);
    assert.equal(slide.minutes, other.minutes, `slide ${i} minutes`);
    assert.equal((slide.points ?? []).length, (other.points ?? []).length, `slide ${i} points`);
    assert.deepEqual((slide.details ?? []).map((b) => Object.keys(b).sort()), (other.details ?? []).map((b) => Object.keys(b).sort()), `slide ${i} blocks`);
  });
  assert.ok(!/[ãçõé]/.test(JSON.stringify(en.slides)), "no Portuguese left in the slides");
});
