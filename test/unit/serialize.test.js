"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");
const { exampleText, fixtureText, VALID_FIXTURE_TEXTS } = require("./helpers/fixtures");

const C = loadCore();

test("[N-2.7][N-10.1] serializeSermon: 2-space indent, trailing newline, canonical key order", () => {
  const sermon = C.readSermonText(fixtureText("collision-a.json")).sermon;
  const out = C.serializeSermon(sermon);
  assert.equal(out, JSON.stringify(sermon, null, 2) + "\n");
  assert.ok(out.endsWith("}\n"));
  assert.ok(out.startsWith('{\n  "schemaVersion": 1,\n  "id": "mesmo-id",\n  "title"'));
});

test("[N-2.1][N-10.1] serializeSermon rebuilds the canonical order and applies the omissions without validating", () => {
  const messy = {
    slides: [
      { details: [], type: "cover" },
      { details: [{ text: "t", label: "B" }], points: [], title: "x", minutes: 0, label: "", type: "item" },
      { minutes: 2, title: "R", type: "reading", label: "L", points: ["ignored"] },
    ],
    reading: { verses: [{ text: "v", n: 1 }], version: "V", reference: "R" },
    passage: "P", title: "T", id: "t", schemaVersion: 1,
  };
  const expected = {
    schemaVersion: 1, id: "t", title: "T", passage: "P",
    reading: { reference: "R", version: "V", verses: [{ n: 1, text: "v" }] },
    slides: [
      { type: "cover" },
      { type: "item", label: "", title: "x", points: [], details: [{ label: "B", text: "t" }] },
      { type: "reading", label: "L", title: "R", minutes: 2 },
    ],
  };
  assert.equal(C.serializeSermon(messy), JSON.stringify(expected, null, 2) + "\n");
});

test("[N-2.7][N-10.1][N-3.1] the example serializes to exactly the file bytes", () => {
  const sermon = C.readSermonText(exampleText()).sermon;
  assert.equal(C.serializeSermon(sermon), exampleText());
});

test("[N-2.7] round trip: readSermonText(serializeSermon(x)).sermon deep-equals x for every valid fixture", () => {
  for (const [name, text] of VALID_FIXTURE_TEXTS()) {
    const x = C.readSermonText(text).sermon;
    const back = C.readSermonText(C.serializeSermon(x));
    assert.equal(back.ok, true, name);
    assert.deepEqual(back.sermon, x, name);
    assert.deepEqual(
      back.warnings.filter((w) => !["many-points", "reading-missing", "empty-title"].includes(w.code)),
      [],
      `${name}: a canonical sermon has no structural warnings`
    );
  }
});

test("[N-10.1][N-13.1] exportFilename: slug of the title, then the id, then sermao; always a safe .json name", () => {
  const example = C.readSermonText(exampleText()).sermon;
  assert.equal(C.exportFilename(example), "sem-area-vip-na-casa-do-rei.json");
  assert.equal(C.exportFilename({ title: "", id: "meu-id" }), "meu-id.json");
  assert.equal(C.exportFilename({ title: "", id: "" }), "sermao.json");
  assert.equal(C.exportFilename({ title: "João 3:16!!", id: "x" }), "joao-3-16.json");
  assert.equal(C.exportFilename({ title: "../../etc/passwd", id: "x" }), "etc-passwd.json");
  assert.equal(C.exportFilename({ title: "<script>window.__xss=1</script>", id: "x" }), "script-window-xss-1-script.json");
  for (const title of ["a/b\\c", "Ελληνικά", "  ", "***", "\u0000x"]) {
    assert.match(C.exportFilename({ title, id: "ok" }), /^[a-z0-9]+(-[a-z0-9]+)*\.json$/, title);
  }
});

test("[N-3.2] sermonsEqual compares the canonical serialization; isExampleSermon checks the reserved id", () => {
  const a = C.readSermonText(fixtureText("collision-a.json")).sermon;
  const aCopy = JSON.parse(JSON.stringify(a));
  assert.equal(C.sermonsEqual(a, aCopy), true);
  const reordered = { slides: aCopy.slides, title: aCopy.title, id: aCopy.id, schemaVersion: 1, passage: aCopy.passage, reading: aCopy.reading };
  assert.equal(C.sermonsEqual(a, reordered), true, "key order does not matter");
  assert.equal(C.sermonsEqual(a, C.readSermonText(fixtureText("collision-b.json")).sermon), false);
  assert.equal(C.sermonsEqual(a, { ...aCopy, passage: "outra" }), false);

  assert.equal(C.isExampleSermon({ id: "sermao-exemplo" }), true);
  assert.equal(C.isExampleSermon({ id: "outro" }), false);
  assert.equal(C.isExampleSermon(null), false);
  assert.equal(C.isExampleSermon(undefined), false);
});

test("[A-1][N-2.7] a canonical sermon with an appearance serializes byte-identical to its file (appearance between reading and slides)", () => {
  const text = fixtureText("appearance.json");
  const r = C.readSermonText(text);
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.sermon.appearance, { accent: "#5cc08a", font: "georgia" });
  assert.equal(C.serializeSermon(r.sermon), text);
});
