"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");
const { fixtureJson, fixtureText, VALID_FIXTURE_TEXTS } = require("./helpers/fixtures");
const { assertCanonicalSermon } = require("./helpers/canonical");

const C = loadCore();

const COVER = { type: "cover" };
const item = (title, extra = {}) => ({ type: "item", title, ...extra });
const make = (over = {}) => ({ schemaVersion: 1, id: "t", title: "T", slides: [COVER], ...over });
const withSlides = (...slides) => make({ slides: [COVER, ...slides] });
const codes = (issues) => issues.map((i) => i.code).sort();
const byCode = (issues, code, path) => issues.find((i) => i.code === code && (path === undefined || i.path === path));
const messages = (issues) => issues.map((i) => i.message);
const long = (n) => "x".repeat(n);
// advice about the content itself, still true of a canonical sermon
const CONTENT_WARNINGS = new Set(["many-points", "reading-missing", "empty-title"]);

// ---------------------------------------------------------------------------
// Legacy shape and canonical form
// ---------------------------------------------------------------------------

test("[N-2.7][N-2.2][R-2.3] the original object shape plus schemaVersion:1 validates with zero warnings", () => {
  const legacy = fixtureJson("legacy-shape.json");
  assert.equal("schemaVersion" in legacy, false, "the fixture mirrors the old shape");
  const r = C.validateSermon({ schemaVersion: 1, ...legacy });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.ok, true);
  assert.equal(C.estimatedMinutes(r.sermon), 10);
  assert.deepEqual(r.sermon.slides[1], { type: "item", label: "", title: "Oração inicial", minutes: 2, points: [] });
  assert.equal(r.sermon.slides.length, 6);
  assertCanonicalSermon(r.sermon);
});

test("[N-2.7][N-2.2][R-2.3] the same object without schemaVersion gives exactly one warning: missing-version", () => {
  const r = C.validateSermon(fixtureJson("legacy-shape.json"));
  assert.equal(r.ok, true);
  assert.deepEqual(codes(r.warnings), ["missing-version"]);
  assert.deepEqual(r.warnings[0], {
    level: "warning", code: "missing-version", path: "schemaVersion", slide: null,
    message: 'Campo "schemaVersion": ausente; foi considerada a versão 1.',
  });
  assert.equal(r.sermon.schemaVersion, 1);
});

test("[N-2.1][N-2.7] canonical key order, omissions and always-present points for every valid fixture", () => {
  for (const [name, text] of VALID_FIXTURE_TEXTS()) {
    const r = C.readSermonText(text);
    assert.equal(r.ok, true, `${name} must validate: ${JSON.stringify(r.errors)}`);
    assertCanonicalSermon(r.sermon, name);
  }
});

test("[N-2.1][N-2.7] normalizing a normalized sermon is the identity, with zero warnings (idempotence)", () => {
  for (const [name, text] of VALID_FIXTURE_TEXTS()) {
    const first = C.readSermonText(text);
    const second = C.validateSermon(first.sermon);
    assert.deepEqual(second.sermon, first.sermon, name);
    assert.deepEqual(second.errors, [], name);
    // content advice (more than 3 points, ...) is repeated by design; nothing structural is
    assert.deepEqual(second.warnings.filter((w) => !CONTENT_WARNINGS.has(w.code)), [], name);
    if (name !== "warnings.json") assert.deepEqual(second.warnings, [], name);
  }
});

test("[N-2.1] minimal input gets every default and is returned in canonical shape", () => {
  const r = C.validateSermon({ title: "T", slides: [] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.sermon, {
    schemaVersion: 1, id: "t", title: "T", passage: "",
    reading: { reference: "", version: "", verses: [] }, slides: [{ type: "cover" }],
  });
  assert.deepEqual(codes(r.warnings), ["cover-added", "id-generated", "missing-version"]);
});

test("[N-2.1] strings are never trimmed or altered, and empty strings in arrays are kept", () => {
  const r = C.validateSermon(make({
    title: "  T  ", passage: " P ",
    slides: [COVER, item("  Título  ", { label: " L ", points: ["", "  a  "], details: [{ label: " B ", items: ["", " x "] }] })],
  }));
  assert.equal(r.ok, true);
  assert.equal(r.sermon.title, "  T  ");
  assert.equal(r.sermon.passage, " P ");
  const s = r.sermon.slides[1];
  assert.equal(s.title, "  Título  ");
  assert.equal(s.label, " L ");
  assert.deepEqual(s.points, ["", "  a  "]);
  assert.deepEqual(s.details, [{ label: " B ", items: ["", " x "] }]);
});

test("[N-13.1] the result is fresh: the input is never mutated nor returned", () => {
  const input = JSON.parse(fixtureText("warnings.json"));
  const snapshot = JSON.parse(JSON.stringify(input));
  const r = C.validateSermon(input);
  assert.deepEqual(input, snapshot);
  assert.notEqual(r.sermon, input);
  r.sermon.slides[1].points.push("mutated");
  assert.deepEqual(input, snapshot);
});

test("[N-2.5] ok is true exactly when there are no errors; sermon is null otherwise; every issue has the documented shape", () => {
  const bad = C.validateSermon({ slides: [COVER, { type: "item", title: "A", minutes: -1 }], extra: 1 });
  assert.equal(bad.ok, false);
  assert.equal(bad.sermon, null);
  for (const issue of [...bad.errors, ...bad.warnings]) {
    assert.deepEqual(Object.keys(issue).sort(), ["code", "level", "message", "path", "slide"]);
    assert.ok(issue.level === "error" || issue.level === "warning");
    assert.equal(typeof issue.message, "string");
    assert.ok(issue.slide === null || Number.isInteger(issue.slide));
  }
  assert.ok(bad.errors.every((e) => e.level === "error"));
  assert.ok(bad.warnings.every((w) => w.level === "warning"));
  const good = C.validateSermon(make());
  assert.equal(good.ok, true);
  assert.notEqual(good.sermon, null);
});

test("[N-2.5] issue.slide is the 0-based input index for slides[i] paths and null otherwise", () => {
  const r = C.validateSermon({ title: "T", slides: [COVER, item("A", { minutes: "2,5", foo: 1 })] });
  assert.equal(byCode(r.warnings, "minutes-string").slide, 1);
  assert.equal(byCode(r.warnings, "minutes-string").path, "slides[1].minutes");
  assert.equal(byCode(r.warnings, "unknown-field").slide, 1);
  assert.equal(byCode(r.warnings, "missing-version").slide, null);
  assert.equal(byCode(r.warnings, "id-generated").slide, null);
});

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

test("[N-2.2] passage and reading.reference default to each other, in both directions", () => {
  const a = C.validateSermon(make({ reading: { reference: "Jo 1" } }));
  assert.equal(a.sermon.passage, "Jo 1");
  assert.equal(a.sermon.reading.reference, "Jo 1");
  const b = C.validateSermon(make({ passage: "Sl 1" }));
  assert.equal(b.sermon.passage, "Sl 1");
  assert.equal(b.sermon.reading.reference, "Sl 1");
  const c = C.validateSermon(make({ passage: "Sl 1", reading: { reference: "Sl 2" } }));
  assert.equal(c.sermon.passage, "Sl 1");
  assert.equal(c.sermon.reading.reference, "Sl 2");
});

test("[N-2.2] a missing reading becomes an empty one; missing label, points and details get their defaults", () => {
  const r = C.validateSermon(withSlides({ type: "item", title: "Só título" }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.sermon.reading, { reference: "", version: "", verses: [] });
  assert.deepEqual(r.sermon.slides[1], { type: "item", label: "", title: "Só título", points: [] });
});

test("[N-2.2] null counts as absent for every optional field", () => {
  const r = C.validateSermon({
    schemaVersion: null, id: null, title: "T", passage: null, reading: null,
    slides: [COVER, { type: "item", title: "x", label: null, minutes: null, points: null, details: null }],
  });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.sermon.slides[1], { type: "item", label: "", title: "x", points: [] });
  assert.equal(r.sermon.passage, "");
  assert.deepEqual(codes(r.warnings), ["id-generated", "missing-version"]);
});

test("[N-2.2][N-2.5] null for a required field is a type error (title) and absence is required", () => {
  const nul = C.validateSermon({ title: null, slides: [] });
  assert.equal(nul.ok, false);
  assert.equal(nul.errors[0].code, "type");
  assert.equal(nul.errors[0].message, 'Campo "title": deve ser um texto (recebido: nulo).');
  assert.equal(C.validateSermon({ slides: [] }).errors[0].message, 'Campo "title": é obrigatório.');
  assert.equal(C.validateSermon({ title: "T" }).errors[0].message, 'Campo "slides": é obrigatório.');
});

test("[N-2.2] a reading slide without a title takes reading.reference", () => {
  const r = C.validateSermon({ title: "T", reading: { reference: "Sl 1" }, slides: [{ type: "reading" }] });
  assert.equal(r.ok, true);
  assert.equal(r.sermon.slides[1].title, "Sl 1");
});

// ---------------------------------------------------------------------------
// Cover rules
// ---------------------------------------------------------------------------

test("[N-2.2][R-3.2] a missing cover is inserted at the front with cover-added", () => {
  const r = C.validateSermon({ schemaVersion: 1, id: "t", title: "T", slides: [item("A")] });
  assert.equal(r.sermon.slides[0].type, "cover");
  assert.equal(r.sermon.slides.length, 2);
  const w = byCode(r.warnings, "cover-added");
  assert.equal(w.path, "slides");
  assert.equal(w.slide, null);
  assert.equal(w.message, 'Campo "slides": o primeiro slide não era a capa; uma capa foi adicionada no início.');
});

test("[N-2.2][R-3.2] covers after the first position are removed with cover-removed", () => {
  const r = C.validateSermon({ schemaVersion: 1, id: "t", title: "T", slides: [COVER, item("A"), COVER] });
  assert.equal(r.sermon.slides.length, 2);
  const w = byCode(r.warnings, "cover-removed");
  assert.equal(w.path, "slides[2]");
  assert.equal(w.slide, 2);
  assert.equal(w.message, "Slide 3: capa fora da primeira posição; foi removida.");
});

test("[N-2.2][R-3.2] an empty slides array becomes only a cover (cover-added)", () => {
  const r = C.validateSermon({ schemaVersion: 1, id: "t", title: "T", slides: [] });
  assert.deepEqual(r.sermon.slides, [{ type: "cover" }]);
  assert.ok(byCode(r.warnings, "cover-added"));
});

test("[N-2.2] a cover keeps its details", () => {
  const r = C.validateSermon(make({ slides: [{ type: "cover", details: [{ label: "L", text: "t" }] }] }));
  assert.deepEqual(r.sermon.slides[0], { type: "cover", details: [{ label: "L", text: "t" }] });
});

test("[N-2.3] fields that do not apply to a cover are dropped with ignored-field, unless null, empty string or empty list", () => {
  const r = C.validateSermon(make({ slides: [{ type: "cover", label: "x", title: "y", minutes: 3, points: ["a"] }] }));
  assert.deepEqual(r.sermon.slides[0], { type: "cover" });
  assert.deepEqual(r.warnings.filter((w) => w.code === "ignored-field").map((w) => w.path).sort(),
    ["slides[0].label", "slides[0].minutes", "slides[0].points", "slides[0].title"]);
  const quiet = C.validateSermon(make({ slides: [{ type: "cover", label: "", title: null, points: [] }] }));
  assert.deepEqual(quiet.sermon.slides[0], { type: "cover" });
  assert.equal(quiet.warnings.filter((w) => w.code === "ignored-field").length, 0);
});

test("[N-2.3] points on a reading slide are dropped with ignored-field and the exact message", () => {
  const r = C.validateSermon(withSlides({ type: "reading", title: "R", points: ["a"] }));
  assert.deepEqual(r.sermon.slides[1], { type: "reading", label: "", title: "R" });
  assert.equal(
    byCode(r.warnings, "ignored-field", "slides[1].points").message,
    'Slide 2 (“R”), campo "points": não se aplica a este tipo de slide; foi ignorado.'
  );
});

// ---------------------------------------------------------------------------
// Type rules
// ---------------------------------------------------------------------------

test("[N-2.2] a missing slide type is assumed item with type-assumed", () => {
  const r = C.validateSermon(withSlides({ title: "Sem tipo" }));
  assert.equal(r.sermon.slides[1].type, "item");
  assert.equal(
    byCode(r.warnings, "type-assumed", "slides[1].type").message,
    'Slide 2 (“Sem tipo”), campo "type": ausente; foi considerado "item".'
  );
});

test("[N-2.2] an unknown type string becomes item with unknown-type", () => {
  const r = C.validateSermon(withSlides({ type: "secao", title: "Estranho" }));
  assert.equal(r.sermon.slides[1].type, "item");
  assert.equal(
    byCode(r.warnings, "unknown-type", "slides[1].type").message,
    'Slide 2 (“Estranho”), campo "type": "secao" não é um tipo conhecido; foi considerado "item".'
  );
});

test("[N-2.5] a non-string type is a type error", () => {
  const r = C.validateSermon(withSlides({ type: 5, title: "x" }));
  assert.equal(r.ok, false);
  assert.equal(byCode(r.errors, "type", "slides[1].type").message, 'Slide 2 (“x”), campo "type": deve ser um texto (recebido: número).');
});

test("[N-2.5] a slide that is not an object is a type error", () => {
  const r = C.validateSermon(make({ slides: [COVER, 5] }));
  assert.equal(r.ok, false);
  assert.equal(byCode(r.errors, "type", "slides[1]").message, "Slide 2: deve ser um objeto (recebido: número).");
});

// ---------------------------------------------------------------------------
// Minutes
// ---------------------------------------------------------------------------

const minutesOf = (value) => C.validateSermon(withSlides({ type: "item", title: "A", minutes: value }));

test("[N-2.2] minutes: 3.5 is kept; 0.004 and 0 are dropped silently; 1.333 rounds to 1.33; 600 is allowed", () => {
  assert.equal(minutesOf(3.5).sermon.slides[1].minutes, 3.5);
  assert.equal(minutesOf(1.333).sermon.slides[1].minutes, 1.33);
  assert.equal(minutesOf(600).sermon.slides[1].minutes, 600);
  for (const v of [0, 0.004]) {
    const r = minutesOf(v);
    assert.equal("minutes" in r.sermon.slides[1], false, String(v));
    assert.equal(r.warnings.some((w) => w.path.endsWith("minutes")), false, String(v));
  }
});

test('[N-2.2] minutes given as text: "2,5" becomes 2.5 with minutes-string; "" and null are absent', () => {
  const r = C.validateSermon(withSlides({ type: "item", title: "A", minutes: "2,5" }));
  assert.equal(r.sermon.slides[1].minutes, 2.5);
  assert.equal(
    byCode(r.warnings, "minutes-string", "slides[1].minutes").message,
    'Slide 2 (“A”), campo "minutes": o texto "2,5" foi convertido para o número 2.5.'
  );
  for (const v of ["", null]) {
    const e = minutesOf(v);
    assert.equal("minutes" in e.sermon.slides[1], false);
    assert.equal(e.warnings.some((w) => w.code === "minutes-string"), false);
  }
  const trimmed = minutesOf("  3 ");
  assert.equal(trimmed.sermon.slides[1].minutes, 3);
  assert.ok(byCode(trimmed.warnings, "minutes-string"));
  assert.equal(minutesOf("1.5").sermon.slides[1].minutes, 1.5);
});

test("[N-2.2][N-2.4] minutes errors: -1, 601 and Infinity are range errors; abc and booleans are type errors", () => {
  for (const [value, got] of [[-1, "-1"], [601, "601"], [Infinity, "Infinity"]]) {
    const r = minutesOf(value);
    assert.equal(r.ok, false, String(value));
    assert.equal(
      byCode(r.errors, "range", "slides[1].minutes").message,
      `Slide 2 (“A”), campo "minutes": deve estar entre 0 e 600 (recebido: ${got}).`
    );
  }
  const abc = minutesOf("abc");
  assert.equal(abc.ok, false);
  assert.equal(
    byCode(abc.errors, "type", "slides[1].minutes").message,
    'Slide 2 (“A”), campo "minutes": deve ser um número (recebido: texto).'
  );
  assert.equal(byCode(minutesOf(true).errors, "type", "slides[1].minutes").message.endsWith("(recebido: verdadeiro/falso)."), true);
});

test("[N-2.2] minutes on a reading slide follow the same rules", () => {
  const r = C.validateSermon(withSlides({ type: "reading", title: "R", minutes: "2,5" }));
  assert.equal(r.sermon.slides[1].minutes, 2.5);
});

// ---------------------------------------------------------------------------
// Verses
// ---------------------------------------------------------------------------

const versesOf = (verses) => C.validateSermon(make({ reading: { reference: "R", verses } }));

test('[N-2.2] verses: "3" becomes 3, the t alias is read only when text is absent, key order is n then text', () => {
  const r = versesOf([{ n: "3", text: "A" }, { n: 1, t: "B" }, { n: 2, text: "C", t: "ignored alias" }]);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.sermon.reading.verses, [{ n: 3, text: "A" }, { n: 1, text: "B" }, { n: 2, text: "C" }]);
  assert.equal(r.warnings.some((w) => w.code === "minutes-string" || (w.path.startsWith("reading.verses") && w.code !== "unknown-field")), false);
  assert.equal(r.warnings.some((w) => w.path.endsWith(".t")), false, "t is a known key");
});

test("[N-2.2][N-2.4] verse numbers 0 and 1000 are range errors; 1 and 999 are fine", () => {
  const zero = versesOf([{ n: 0, text: "a" }]);
  assert.equal(zero.ok, false);
  assert.equal(
    byCode(zero.errors, "range", "reading.verses[0].n").message,
    'Campo "reading.verses[0].n": deve estar entre 1 e 999 (recebido: 0).'
  );
  assert.ok(byCode(versesOf([{ n: 1000, text: "a" }]).errors, "range", "reading.verses[0].n"));
  assert.equal(versesOf([{ n: 1, text: "a" }, { n: 999, text: "b" }]).ok, true);
});

test("[N-2.2][N-2.5] verse shape errors: fractional n, missing n or text, non-string text", () => {
  assert.equal(
    byCode(versesOf([{ n: 1.5, text: "a" }]).errors, "type", "reading.verses[0].n").message,
    'Campo "reading.verses[0].n": deve ser um número inteiro (recebido: número).'
  );
  assert.ok(byCode(versesOf([{ text: "a" }]).errors, "required", "reading.verses[0].n"));
  assert.ok(byCode(versesOf([{ n: 1 }]).errors, "required", "reading.verses[0].text"));
  assert.ok(byCode(versesOf([{ n: 1, text: 5 }]).errors, "type", "reading.verses[0].text"));
  assert.ok(byCode(versesOf(["x"]).errors, "type", "reading.verses[0]"));
  const nonDigits = versesOf([{ n: "abc", text: "a" }]);
  assert.equal(nonDigits.ok, false);
  assert.ok(["type", "range"].includes(nonDigits.errors[0].code));
});

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------

test("[N-2.2] a block with three kinds of content is split into three blocks, with the block-split warning", () => {
  const r = C.validateSermon(withSlides(item("T", {
    details: [{ label: "L", paragraphs: ["p1", "p2"], text: "t", items: ["a", "b"] }],
  })));
  assert.deepEqual(r.sermon.slides[1].details, [
    { label: "L", items: ["a", "b"] },
    { label: "", text: "t" },
    { label: "", paragraphs: ["p1", "p2"] },
  ]);
  assert.equal(
    byCode(r.warnings, "block-split", "slides[1].details[0]").message,
    'Slide 2 (“T”), campo "details[0]": tinha mais de um tipo de conteúdo e foi dividido em 3 blocos.'
  );
});

test("[N-2.2] a block with two kinds is split into two blocks (items, then paragraphs)", () => {
  const r = C.validateSermon(withSlides(item("T", { details: [{ label: "L", paragraphs: ["p"], items: ["a"] }] })));
  assert.deepEqual(r.sermon.slides[1].details, [{ label: "L", items: ["a"] }, { label: "", paragraphs: ["p"] }]);
  assert.match(byCode(r.warnings, "block-split").message, /dividido em 2 blocos\.$/);
});

test("[N-2.2] a block with no content becomes {label, text:''} silently", () => {
  const r = C.validateSermon(withSlides(item("T", { details: [{ label: "X" }, {}] })));
  assert.deepEqual(r.sermon.slides[1].details, [{ label: "X", text: "" }, { label: "", text: "" }]);
  assert.equal(r.warnings.some((w) => w.code === "block-split"), false);
});

test("[N-2.2] an empty details array is omitted", () => {
  const r = C.validateSermon(withSlides(item("T", { details: [] })));
  assert.equal("details" in r.sermon.slides[1], false);
});

test("[N-2.5] malformed blocks are type errors with the exact message", () => {
  const notList = C.validateSermon(withSlides(item("T", { details: "x" })));
  assert.equal(byCode(notList.errors, "type", "slides[1].details").message,
    'Slide 2 (“T”), campo "details": deve ser uma lista (recebido: texto).');
  assert.ok(byCode(C.validateSermon(withSlides(item("T", { details: [5] }))).errors, "type", "slides[1].details[0]"));
  assert.ok(byCode(C.validateSermon(withSlides(item("T", { details: [{ items: "a" }] }))).errors, "type", "slides[1].details[0].items"));
  assert.ok(byCode(C.validateSermon(withSlides(item("T", { details: [{ items: ["a", 1] }] }))).errors, "type", "slides[1].details[0].items[1]"));
});

// ---------------------------------------------------------------------------
// Unknown fields, version, structure
// ---------------------------------------------------------------------------

test("[N-2.3] unknown fields are warned and dropped at root, reading, verse, slide and block level", () => {
  const r = C.validateSermon({
    schemaVersion: 1, id: "t", title: "T", foo: 1,
    reading: { reference: "R", bar: 1, verses: [{ n: 1, text: "a", baz: 1 }] },
    slides: [COVER, item("A", { detials: [], details: [{ label: "L", text: "t", qux: 1 }] })],
  });
  assert.equal(r.ok, true);
  assert.deepEqual(
    r.warnings.filter((w) => w.code === "unknown-field").map((w) => w.path).sort(),
    ["foo", "reading.bar", "reading.verses[0].baz", "slides[1].detials", "slides[1].details[0].qux"].sort()
  );
  assert.equal(byCode(r.warnings, "unknown-field", "foo").message, 'Campo "foo": desconhecido; foi ignorado.');
  assert.equal(
    byCode(r.warnings, "unknown-field", "slides[1].detials").message,
    'Slide 2 (“A”), campo "detials": desconhecido; foi ignorado.'
  );
  const json = JSON.stringify(r.sermon);
  for (const dropped of ["foo", "bar", "baz", "qux", "detials"]) assert.equal(json.includes(`"${dropped}"`), false, dropped);
});

test("[N-2.3] the plan example for an unknown field message (slide 3)", () => {
  const r = C.validateSermon({ schemaVersion: 1, id: "t", title: "T", slides: [COVER, item("a"), { type: "item", detials: 1 }] });
  assert.equal(byCode(r.warnings, "unknown-field").message, 'Slide 3, campo "detials": desconhecido; foi ignorado.');
});

test("[N-2.3] schemaVersion 3 and later are refused with unsupported-version; 2 is read", () => {
  assert.equal(C.validateSermon(make({ schemaVersion: 2 })).ok, true);
  const r = C.validateSermon(make({ schemaVersion: 3 }));
  assert.equal(r.ok, false);
  assert.equal(r.sermon, null);
  assert.equal(r.errors[0].code, "unsupported-version");
  assert.equal(r.errors[0].path, "schemaVersion");
  assert.equal(r.errors[0].message, 'Campo "schemaVersion": a versão 3 não é suportada; este app lê as versões 1 e 2.');
  assert.equal(C.validateSermon(make({ schemaVersion: 4 })).errors[0].code, "unsupported-version");
});

test('[N-2.3] schemaVersion "1" is accepted silently and stored as the number 1; 0, 1.5 and "x" are type errors', () => {
  const ok = C.validateSermon(make({ schemaVersion: "1" }));
  assert.equal(ok.ok, true);
  assert.equal(ok.sermon.schemaVersion, 1);
  assert.equal(ok.warnings.some((w) => w.code === "missing-version"), false);
  const zero = C.validateSermon(make({ schemaVersion: 0 }));
  assert.equal(zero.errors[0].code, "type");
  assert.equal(zero.errors[0].message, 'Campo "schemaVersion": deve ser o número 1 (recebido: número).');
  assert.equal(C.validateSermon(make({ schemaVersion: "x" })).errors[0].message,
    'Campo "schemaVersion": deve ser o número 1 (recebido: texto).');
  assert.equal(C.validateSermon(make({ schemaVersion: 1.5 })).errors[0].code, "type");
});

test("[N-2.5] a root that is not an object is root-type, with no location prefix", () => {
  for (const bad of [null, undefined, [], "x", 5, true]) {
    const r = C.validateSermon(bad);
    assert.equal(r.ok, false);
    assert.equal(r.errors[0].code, "root-type");
    assert.equal(r.errors[0].path, "");
    assert.equal(r.errors[0].slide, null);
    assert.equal(r.errors[0].message, "O conteúdo precisa ser um objeto JSON (entre { e }).");
  }
});

test("[N-2.5] type error vocabulary: expected and received words", () => {
  const msg = (value) => C.validateSermon({ title: value, slides: [] }).errors[0].message;
  assert.equal(msg(true), 'Campo "title": deve ser um texto (recebido: verdadeiro/falso).');
  assert.equal(msg(5), 'Campo "title": deve ser um texto (recebido: número).');
  assert.equal(msg([]), 'Campo "title": deve ser um texto (recebido: lista).');
  assert.equal(msg({}), 'Campo "title": deve ser um texto (recebido: objeto).');
  assert.equal(C.validateSermon({ title: "T", slides: "x" }).errors[0].message, 'Campo "slides": deve ser uma lista (recebido: texto).');
  assert.equal(C.validateSermon({ title: "T", slides: [], reading: "x" }).errors[0].message,
    'Campo "reading": deve ser um objeto (recebido: texto).');
});

// ---------------------------------------------------------------------------
// Exact messages and locations (2.4)
// ---------------------------------------------------------------------------

test("[N-2.5] the exact example messages of PLAN 2.4", () => {
  const all = C.validateSermon({
    slides: [
      item("a"),
      { type: 5 },
      { type: "item", minutes: -1, detials: 1 },
      { type: "item", title: "Contexto", points: ["ok", 2] },
    ],
  });
  const wanted = [
    'Campo "title": é obrigatório.',
    'Slide 4 (“Contexto”), campo "points[1]": deve ser um texto (recebido: número).',
    'Slide 2, campo "type": deve ser um texto (recebido: número).',
    'Slide 3, campo "minutes": deve estar entre 0 e 600 (recebido: -1).',
  ];
  for (const w of wanted) assert.ok(messages(all.errors).includes(w), `missing: ${w}`);
  assert.ok(messages(all.warnings).includes('Slide 3, campo "detials": desconhecido; foi ignorado.'));
  const cov = C.validateSermon({ title: "T", slides: [item("a")] });
  assert.ok(messages(cov.warnings).includes('Campo "slides": o primeiro slide não era a capa; uma capa foi adicionada no início.'));
});

test("[N-2.5] slide numbers are 1-based in input order, even with a cover removed or added", () => {
  const r = C.validateSermon({ schemaVersion: 1, id: "t", title: "T", slides: [item("A"), COVER, { type: "item", title: "C", minutes: -3 }] });
  assert.equal(byCode(r.errors, "range").message, 'Slide 3 (“C”), campo "minutes": deve estar entre 0 e 600 (recebido: -3).');
  assert.equal(byCode(r.warnings, "cover-removed").message, "Slide 2: capa fora da primeira posição; foi removida.");
});

test("[N-2.5] the title in a location is cut at 40 characters with an ellipsis; exactly 40 is not cut", () => {
  const t40 = "y".repeat(40);
  const t50 = "z".repeat(50);
  const r = C.validateSermon(withSlides({ type: "item", title: t40, minutes: -1 }, { type: "item", title: t50, minutes: -1 }));
  const [a, b] = r.errors.map((e) => e.message);
  assert.equal(a, `Slide 2 (“${t40}”), campo "minutes": deve estar entre 0 e 600 (recebido: -1).`);
  assert.equal(b, `Slide 3 (“${"z".repeat(40)}…”), campo "minutes": deve estar entre 0 e 600 (recebido: -1).`);
});

test("[N-2.5] a slide with an empty or non-string title has no title snippet", () => {
  const r = C.validateSermon(withSlides({ type: "item", title: "", minutes: -1 }, { type: "item", title: 5, minutes: -1 }));
  const msgs = messages(r.errors.filter((e) => e.code === "range"));
  assert.deepEqual(msgs, [
    'Slide 2, campo "minutes": deve estar entre 0 e 600 (recebido: -1).',
    'Slide 3, campo "minutes": deve estar entre 0 e 600 (recebido: -1).',
  ]);
});

// ---------------------------------------------------------------------------
// Limits
// ---------------------------------------------------------------------------

const slideWith = (extra) => withSlides({ type: "item", title: "A", ...extra });

test("[N-2.4][N-13.1] every text limit exceeded by one is too-long, with the exact message", () => {
  const cases = [
    ["title", make({ title: long(301) }), "title", 'Campo "title": é longo demais (301 caracteres; máximo 300).'],
    ["passage", make({ passage: long(201) }), "passage", 'Campo "passage": é longo demais (201 caracteres; máximo 200).'],
    ["reference", make({ reading: { reference: long(201) } }), "reading.reference", 'Campo "reading.reference": é longo demais (201 caracteres; máximo 200).'],
    ["version", make({ reading: { version: long(51) } }), "reading.version", 'Campo "reading.version": é longo demais (51 caracteres; máximo 50).'],
    ["verse text", make({ reading: { verses: [{ n: 1, text: long(100001) }] } }), "reading.verses[0].text", 'Campo "reading.verses[0].text": é longo demais (100001 caracteres; máximo 100000).'],
    ["label", slideWith({ label: long(201) }), "slides[1].label", 'Slide 2 (“A”), campo "label": é longo demais (201 caracteres; máximo 200).'],
    ["slide title", withSlides({ type: "item", title: long(301) }), "slides[1].title", `Slide 2 (“${long(40)}…”), campo "title": é longo demais (301 caracteres; máximo 300).`],
    ["point", slideWith({ points: [long(501)] }), "slides[1].points[0]", 'Slide 2 (“A”), campo "points[0]": é longo demais (501 caracteres; máximo 500).'],
    ["block label", slideWith({ details: [{ label: long(201), text: "t" }] }), "slides[1].details[0].label", 'Slide 2 (“A”), campo "details[0].label": é longo demais (201 caracteres; máximo 200).'],
    ["block text", slideWith({ details: [{ label: "", text: long(10001) }] }), "slides[1].details[0].text", 'Slide 2 (“A”), campo "details[0].text": é longo demais (10001 caracteres; máximo 10000).'],
    ["items entry", slideWith({ details: [{ label: "", items: [long(10001)] }] }), "slides[1].details[0].items[0]", 'Slide 2 (“A”), campo "details[0].items[0]": é longo demais (10001 caracteres; máximo 10000).'],
    ["paragraph entry", slideWith({ details: [{ label: "", paragraphs: [long(10001)] }] }), "slides[1].details[0].paragraphs[0]", 'Slide 2 (“A”), campo "details[0].paragraphs[0]": é longo demais (10001 caracteres; máximo 10000).'],
  ];
  for (const [name, input, path, message] of cases) {
    const r = C.validateSermon(input);
    assert.equal(r.ok, false, name);
    const e = byCode(r.errors, "too-long", path);
    assert.ok(e, `${name}: too-long at ${path}; got ${JSON.stringify(r.errors)}`);
    assert.equal(e.message, message, name);
    assert.equal(r.sermon, null, name);
  }
});

test("[N-2.4] every count limit exceeded by one is too-many, with the exact message", () => {
  const cases = [
    ["slides", make({ slides: [COVER, ...Array.from({ length: 200 }, () => item("a"))] }), "slides", 'Campo "slides": tem itens demais (201; máximo 200).'],
    ["points", slideWith({ points: Array(21).fill("p") }), "slides[1].points", 'Slide 2 (“A”), campo "points": tem itens demais (21; máximo 20).'],
    ["blocks", slideWith({ details: Array.from({ length: 51 }, () => ({ label: "", text: "t" })) }), "slides[1].details", 'Slide 2 (“A”), campo "details": tem itens demais (51; máximo 50).'],
    ["items", slideWith({ details: [{ label: "", items: Array(101).fill("i") }] }), "slides[1].details[0].items", 'Slide 2 (“A”), campo "details[0].items": tem itens demais (101; máximo 100).'],
    ["paragraphs", slideWith({ details: [{ label: "", paragraphs: Array(101).fill("p") }] }), "slides[1].details[0].paragraphs", 'Slide 2 (“A”), campo "details[0].paragraphs": tem itens demais (101; máximo 100).'],
    ["verses", make({ reading: { verses: Array.from({ length: 1001 }, (_, k) => ({ n: (k % 999) + 1, text: "v" })) } }), "reading.verses", 'Campo "reading.verses": tem itens demais (1001; máximo 1000).'],
  ];
  for (const [name, input, path, message] of cases) {
    const r = C.validateSermon(input);
    assert.equal(r.ok, false, name);
    const e = byCode(r.errors, "too-many", path);
    assert.ok(e, `${name}: too-many at ${path}; got ${JSON.stringify(r.errors.slice(0, 3))}`);
    assert.equal(e.message, message, name);
  }
});

test("[N-2.4] values exactly at every limit are accepted", () => {
  const r = C.validateSermon({
    schemaVersion: 1, id: "limites", title: long(300), passage: long(200),
    reading: { reference: long(200), version: long(50), verses: Array.from({ length: 1000 }, (_, k) => ({ n: (k % 999) + 1, text: k === 0 ? long(100000) : "v" })) },
    slides: [
      COVER,
      {
        type: "item", label: long(200), title: long(300), minutes: 600, points: Array(20).fill(long(500)),
        details: Array.from({ length: 50 }, (_, k) => k === 0
          ? { label: long(200), items: Array(100).fill(long(10000)) }
          : { label: "", text: long(10000) }),
      },
      ...Array.from({ length: 198 }, () => item("a")),
    ],
  });
  assert.deepEqual(r.errors, []);
  assert.equal(r.ok, true);
  assert.equal(r.sermon.slides.length, 200);
});

test("[N-2.4] an array over its limit is validated only up to the maximum", () => {
  const slides = [COVER, ...Array.from({ length: 200 }, () => item("a"))];
  slides[3] = { type: 5 };
  slides[200] = { type: 5 };
  const r = C.validateSermon(make({ slides }));
  assert.ok(byCode(r.errors, "too-many", "slides"));
  assert.ok(byCode(r.errors, "type", "slides[3].type"), "inside the first 200");
  assert.equal(r.errors.some((e) => e.path.startsWith("slides[200]")), false, "beyond the limit is not validated");

  const points = Array(20).fill("p");
  points.push(7);
  const p = C.validateSermon(slideWith({ points }));
  assert.ok(byCode(p.errors, "too-many", "slides[1].points"));
  assert.equal(p.errors.some((e) => e.path === "slides[1].points[20]"), false);
});

test("[N-2.4][N-13.1] at most 100 errors and 100 warnings are collected; ok stays false", () => {
  const manyErrors = C.validateSermon(make({ slides: [COVER, ...Array.from({ length: 150 }, () => ({ type: 5, title: "x" }))] }));
  assert.equal(manyErrors.errors.length, 100);
  assert.equal(manyErrors.ok, false);
  const manyWarnings = C.validateSermon(make({ slides: [COVER, ...Array.from({ length: 150 }, () => ({ type: "zz", title: "x" }))] }));
  assert.equal(manyWarnings.warnings.length, 100);
  assert.equal(manyWarnings.ok, true);
  assert.equal(manyWarnings.errors.length, 0);
});

// ---------------------------------------------------------------------------
// Prototype pollution
// ---------------------------------------------------------------------------

test("[N-13.1] __proto__ and constructor payloads are dropped with unknown-field; nothing is polluted", () => {
  const input = JSON.parse(
    '{"__proto__":{"polluted":true},"schemaVersion":1,"id":"t","title":"T",' +
    '"reading":{"__proto__":{"polluted":true},"reference":"R","verses":[{"n":1,"text":"a","__proto__":{"polluted":true}}]},' +
    '"slides":[{"type":"cover"},{"type":"item","title":"x","constructor":{"prototype":{"polluted":true}},' +
    '"details":[{"label":"l","text":"t","__proto__":{"polluted":true},"prototype":{"polluted":true}}]}]}'
  );
  const r = C.validateSermon(input);
  assert.equal(r.ok, true);
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.prototype.polluted, undefined);
  const unknown = r.warnings.filter((w) => w.code === "unknown-field").map((w) => w.path);
  for (const p of ["__proto__", "reading.__proto__", "reading.verses[0].__proto__", "slides[1].constructor", "slides[1].details[0].__proto__", "slides[1].details[0].prototype"]) {
    assert.ok(unknown.includes(p), `unknown-field at ${p}`);
  }
  const everyObject = [r.sermon, r.sermon.reading, r.sermon.reading.verses[0], ...r.sermon.slides, ...r.sermon.slides[1].details];
  for (const o of everyObject) {
    assert.equal(Object.getPrototypeOf(o), Object.prototype);
    assert.equal(Object.prototype.hasOwnProperty.call(o, "__proto__"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(o, "constructor"), false);
  }
});

// ---------------------------------------------------------------------------
// Ids, titles and other warnings
// ---------------------------------------------------------------------------

test("[N-2.2][N-12.2] a valid id is kept without warnings about it", () => {
  const r = C.validateSermon(make({ id: "meu-id-2" }));
  assert.equal(r.sermon.id, "meu-id-2");
  assert.equal(r.warnings.some((w) => w.path === "id"), false);
});

test('[N-2.2][N-12.2] "Meu Sermão!" becomes meu-sermao with id-sanitized and the exact message', () => {
  const r = C.validateSermon(make({ id: "Meu Sermão!" }));
  assert.equal(r.sermon.id, "meu-sermao");
  const w = byCode(r.warnings, "id-sanitized", "id");
  assert.equal(w.message, 'Campo "id": ajustado de "Meu Sermão!" para "meu-sermao".');
  assert.equal(w.slide, null);
});

test("[N-2.2][N-12.2] a missing id is generated from the title (id-generated); an unusable id falls back too", () => {
  const r = C.validateSermon({ schemaVersion: 1, title: "Sem área VIP", slides: [] });
  assert.equal(r.sermon.id, "sem-area-vip");
  assert.equal(byCode(r.warnings, "id-generated", "id").message, 'Campo "id": ausente ou inválido; foi usado "sem-area-vip".');
  for (const bad of ["***", "", true, {}, []]) {
    const x = C.validateSermon({ schemaVersion: 1, id: bad, title: "Outro Título", slides: [] });
    assert.equal(x.ok, true, JSON.stringify(bad));
    assert.equal(x.sermon.id, "outro-titulo", JSON.stringify(bad));
    assert.ok(byCode(x.warnings, "id-generated", "id"), JSON.stringify(bad));
  }
});

test('[N-2.2][N-12.2] an empty title with no id gives the id "sermao"', () => {
  const r = C.validateSermon({ schemaVersion: 1, title: "", slides: [] });
  assert.equal(r.sermon.id, "sermao");
  assert.ok(byCode(r.warnings, "id-generated", "id"));
});

test("[N-2.2][N-12.2] a number id is converted with String; an id over 64 characters is cut with id-sanitized", () => {
  assert.equal(C.validateSermon(make({ id: 42 })).sermon.id, "42");
  const r = C.validateSermon(make({ id: "a".repeat(100) }));
  assert.equal(r.sermon.id, "a".repeat(64));
  assert.ok(byCode(r.warnings, "id-sanitized", "id"));
  assert.equal(r.ok, true, "an id problem is never an error");
});

test("[N-2.2] empty-title: an empty or missing sermon title, and an empty or missing item title", () => {
  const sermon = C.validateSermon(make({ title: "" }));
  assert.equal(sermon.ok, true);
  assert.equal(byCode(sermon.warnings, "empty-title", "title").message, 'Campo "title": está vazio.');
  const slides = C.validateSermon(withSlides({ type: "item", title: "" }, { type: "item" }));
  assert.equal(slides.ok, true);
  assert.equal(byCode(slides.warnings, "empty-title", "slides[1].title").message, 'Slide 2, campo "title": está vazio.');
  assert.ok(byCode(slides.warnings, "empty-title", "slides[2].title"));
});

test("[N-2.2] many-points: more than 3 points warns; 3 does not", () => {
  const r = C.validateSermon(slideWith({ points: ["a", "b", "c", "d"] }));
  assert.equal(
    byCode(r.warnings, "many-points", "slides[1].points").message,
    'Slide 2 (“A”), campo "points": tem 4 lembretes; o recomendado é no máximo 3.'
  );
  assert.equal(r.sermon.slides[1].points.length, 4, "points are kept");
  assert.equal(C.validateSermon(slideWith({ points: ["a", "b", "c"] })).warnings.some((w) => w.code === "many-points"), false);
});

test("[N-2.2] reading-missing: a reading slide with an empty reference warns", () => {
  const r = C.validateSermon({ schemaVersion: 1, id: "t", title: "T", slides: [COVER, { type: "reading", title: "R" }] });
  assert.equal(r.ok, true);
  assert.equal(byCode(r.warnings, "reading-missing", "reading.reference").message, 'Campo "reading.reference": está vazio, mas há um slide de leitura.');
  const fine = C.validateSermon({ schemaVersion: 1, id: "t", title: "T", passage: "Sl 1", slides: [COVER, { type: "reading", title: "R" }] });
  assert.equal(fine.warnings.some((w) => w.code === "reading-missing"), false);
});

test("[N-2.2] the warnings.json fixture: canonical result and the nine documented messages", () => {
  const r = C.readSermonText(fixtureText("warnings.json"));
  assert.equal(r.ok, true);
  assert.equal(r.sermon.id, "avisos");
  assert.equal(r.sermon.slides.length, 4);
  assert.deepEqual(r.sermon.slides.map((s) => s.type), ["cover", "item", "item", "item"]);
  assert.equal(r.sermon.slides[1].minutes, 2.5);
  assert.equal(r.sermon.slides[1].points.length, 4);
  assert.deepEqual(new Set(messages(r.warnings)), new Set([
    'Campo "schemaVersion": ausente; foi considerada a versão 1.',
    'Campo "id": ausente ou inválido; foi usado "avisos".',
    'Slide 1 (“Sem capa”), campo "minutes": o texto "2,5" foi convertido para o número 2.5.',
    'Slide 1 (“Sem capa”), campo "points": tem 4 lembretes; o recomendado é no máximo 3.',
    'Slide 1 (“Sem capa”), campo "detials": desconhecido; foi ignorado.',
    'Slide 2 (“Sem tipo”), campo "type": ausente; foi considerado "item".',
    "Slide 3: capa fora da primeira posição; foi removida.",
    'Slide 4 (“Tipo estranho”), campo "type": "secao" não é um tipo conhecido; foi considerado "item".',
    'Campo "slides": o primeiro slide não era a capa; uma capa foi adicionada no início.',
  ]));
  assert.equal(r.warnings.length, 9);
});

test("[N-2.5] the invalid-schema.json fixture gives the four documented errors, in this order", () => {
  const r = C.readSermonText(fixtureText("invalid-schema.json"));
  assert.equal(r.ok, false);
  assert.deepEqual(messages(r.errors), [
    'Campo "title": é obrigatório.',
    'Slide 2 (“Ok”), campo "points[1]": deve ser um texto (recebido: número).',
    'Slide 3, campo "type": deve ser um texto (recebido: número).',
    'Slide 4 (“Tempo”), campo "minutes": deve estar entre 0 e 600 (recebido: -1).',
  ]);
});

test("[N-13.1][N-2.3] the malicious.json fixture validates with warnings and a sanitized id; payload strings are kept verbatim", () => {
  const r = C.readSermonText(fixtureText("malicious.json"));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.sermon.id, "img-src-x-onerror-window-xss-1");
  assert.ok(byCode(r.warnings, "id-sanitized", "id"));
  assert.equal(r.sermon.title, "<script>window.__xss=1</script>");
  assert.equal(r.sermon.slides[1].title, "**<img src=x onerror=window.__xss=1>**");
  assert.ok(byCode(r.warnings, "unknown-field", "__proto__"));
  assert.ok(byCode(r.warnings, "unknown-field", "slides[1].constructor"));
  assert.equal(({}).polluted, undefined);
});

// ---------------------------------------------------------------------------
// 14.1 Limits apply to the canonical output
// ---------------------------------------------------------------------------

const tooMany = (res, path) => res.errors.filter((e) => e.code === "too-many" && e.path === path);
const bothKinds = (k) => ({ label: `B${k}`, text: `t${k}`, items: [`i${k}`] });

test("[14.1][N-2.4] 200 items and no cover: the inserted cover makes 201 slides, an error, with the usual cover-added warning", () => {
  const r = C.validateSermon({ schemaVersion: 1, id: "t", title: "T", slides: Array.from({ length: 200 }, (_, k) => item(`S${k}`)) });
  assert.equal(r.ok, false);
  assert.equal(r.sermon, null);
  const errors = tooMany(r, "slides");
  assert.equal(errors.length, 1, "reported once");
  assert.equal(errors[0].message, 'Campo "slides": tem itens demais (201; máximo 200).');
  assert.ok(byCode(r.warnings, "cover-added", "slides"));
});

test("[14.1][N-2.4] 199 items and no cover: ok, with exactly 200 slides", () => {
  const r = C.validateSermon({ schemaVersion: 1, id: "t", title: "T", slides: Array.from({ length: 199 }, (_, k) => item(`S${k}`)) });
  assert.equal(r.ok, true);
  assert.equal(r.sermon.slides.length, 200);
  assert.ok(byCode(r.warnings, "cover-added", "slides"));
});

test("[14.1][N-2.4] 26 blocks that each have text and items split into 52: error on slides[1].details; 25 split into 50: ok", () => {
  const over = C.validateSermon(withSlides(item("X", { details: Array.from({ length: 26 }, (_, k) => bothKinds(k)) })));
  assert.equal(over.ok, false);
  const errors = tooMany(over, "slides[1].details");
  assert.equal(errors.length, 1);
  assert.equal(errors[0].message, 'Slide 2 (“X”), campo "details": tem itens demais (52; máximo 50).');
  assert.equal(errors[0].slide, 1);
  assert.ok(over.warnings.some((w) => w.code === "block-split"), "the split warnings are still given");

  const fine = C.validateSermon(withSlides(item("X", { details: Array.from({ length: 25 }, (_, k) => bothKinds(k)) })));
  assert.equal(fine.ok, true);
  assert.equal(fine.sermon.slides[1].details.length, 50);
});

test("[14.1][N-2.4] the canonical check does not repeat an error that rule 6 already gave on the same path", () => {
  const slides = C.validateSermon(make({ slides: [COVER, ...Array.from({ length: 200 }, () => item("a"))] }));
  assert.equal(tooMany(slides, "slides").length, 1);
  assert.equal(tooMany(slides, "slides")[0].message, 'Campo "slides": tem itens demais (201; máximo 200).');
  const blocks = C.validateSermon(withSlides(item("X", { details: Array.from({ length: 51 }, () => ({ label: "", text: "t" })) })));
  assert.equal(tooMany(blocks, "slides[1].details").length, 1);
  assert.equal(tooMany(blocks, "slides[1].details")[0].message, 'Slide 2 (“X”), campo "details": tem itens demais (51; máximo 50).');
});

test("[14.1][N-2.7] invariant: whenever validateSermon(x).ok, validating its sermon is ok with zero warnings", () => {
  const inputs = [
    { schemaVersion: 1, id: "t", title: "T", slides: Array.from({ length: 199 }, (_, k) => item(`S${k}`)) },
    withSlides(item("X", { details: Array.from({ length: 25 }, (_, k) => bothKinds(k)) })),
    withSlides(item("X", { details: Array.from({ length: 50 }, (_, k) => ({ label: "", text: `t${k}` })) })),
    withSlides(item("Y", { details: [{ label: "L", items: ["a"], text: "t", paragraphs: ["p"] }] })),
    { title: "Sem id nem versão", slides: [item("A"), { type: "cover" }, item("B")] },
  ];
  for (const x of inputs) {
    const first = C.validateSermon(x);
    assert.equal(first.ok, true, JSON.stringify(first.errors));
    const again = C.validateSermon(first.sermon);
    assert.equal(again.ok, true);
    assert.deepEqual(again.warnings, []);
    assert.deepEqual(again.sermon, first.sermon);
  }
});

test("[14.1][N-2.7] invariant on every fixture: a sermon that validates keeps validating (only content advice may repeat)", () => {
  for (const [name, text] of VALID_FIXTURE_TEXTS()) {
    const first = C.readSermonText(text);
    assert.equal(first.ok, true, name);
    const again = C.validateSermon(first.sermon);
    assert.equal(again.ok, true, name);
    assert.deepEqual(again.warnings.filter((w) => !CONTENT_WARNINGS.has(w.code)), [], name);
  }
});
