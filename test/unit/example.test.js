"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { loadCore, readBlock, readIndexHtml, ROOT } = require("./helpers/load-core");
const { exampleText } = require("./helpers/fixtures");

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
  assert.deepEqual(r.sermon.reading.verses, []);
  assert.equal(r.sermon.reading.version, "NAA");
});

test("[N-3.1] the embedded example-sermon block, trimmed, equals the file, trimmed", () => {
  const block = readBlock("example-sermon");
  assert.notEqual(block.trim(), "", "the example-sermon block must not be empty");
  assert.equal(block.trim(), exampleText().trim());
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

    const published = [readIndexHtml(), exampleText()];

    // (b) no 40-character window of any verse text appears in the published files
    const verseTexts = (orig.reading?.verses ?? []).map((v) => v.text).filter((t) => typeof t === "string");
    assert.ok(verseTexts.length > 0, "the original has verses to compare against");
    for (const text of verseTexts) {
      for (const w of windows(text)) {
        for (const file of published) assert.ok(!file.includes(w), "a verse text leaked into a published file");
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
