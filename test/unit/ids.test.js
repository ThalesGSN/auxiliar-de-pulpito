"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");
const { exampleText, fixtureText } = require("./helpers/fixtures");

const C = loadCore();
const example = () => C.readSermonText(exampleText()).sermon;
const sermonOf = (name) => C.readSermonText(fixtureText(name)).sermon;

test("[N-12.2] slugify vectors", () => {
  const vectors = [
    ["Sem área VIP na casa do Rei", "sem-area-vip-na-casa-do-rei"],
    ["  João 3:16!! ", "joao-3-16"],
    ["Ação & Graça", "acao-graca"],
    ["Ελληνικά", ""],
    ["a".repeat(70), "a".repeat(64)],
    ["x".repeat(63) + " y", "x".repeat(63)],
    ["", ""],
    ["---a--b---", "a-b"],
  ];
  for (const [input, expected] of vectors) assert.equal(C.slugify(input), expected, JSON.stringify(input));
  assert.equal(C.slugify(42), "42", "non-strings go through String()");
});

test("[N-12.2][N-13.1] every slug matches the safe id pattern and has no colon", () => {
  for (const text of ["<img src=x onerror=1>", "a:b:c", "ÀÉÎÕÜ ñ ç", "../../x", "UPPER lower 123", "\u0000​x"]) {
    const s = C.slugify(text);
    assert.match(s, /^$|^[a-z0-9]+(-[a-z0-9]+)*$/, text);
    assert.ok(s.length <= 64);
  }
});

test("[N-5.3][N-9.7] uniqueId vectors", () => {
  assert.equal(C.uniqueId("o-bom-pastor", ["o-bom-pastor"]), "o-bom-pastor-2");
  assert.equal(C.uniqueId("x", ["x", "x-2"]), "x-3");
  assert.equal(C.uniqueId("", []), "sermao");
  assert.equal(C.uniqueId("livre", []), "livre");
  assert.equal(C.uniqueId("O Bom Pastor", []), "o-bom-pastor", "the base is slugified");
  const b64 = "a".repeat(64);
  assert.equal(C.uniqueId(b64, [b64]), "a".repeat(62) + "-2");
  assert.equal(C.uniqueId("a".repeat(61) + "-bcd", ["a".repeat(61) + "-bc"]), "a".repeat(61) + "-2", "trailing hyphen is trimmed before the suffix");
  assert.equal(C.uniqueId("x", new Set(["x"])), "x-2", "any iterable");
});

test("[N-5.3] resolveIdCollision: no holder with that id leaves the sermon alone (a copy, no warning)", () => {
  const a = sermonOf("collision-a.json");
  const r = C.resolveIdCollision(a, [example()]);
  assert.equal(r.warning, null);
  assert.deepEqual(r.sermon, a);
  assert.notEqual(r.sermon, a, "returns a copy");
});

test("[N-5.3] resolveIdCollision: a holder that is equal keeps the id", () => {
  const a = sermonOf("collision-a.json");
  const holder = JSON.parse(JSON.stringify(a));
  const r = C.resolveIdCollision(a, [example(), holder]);
  assert.equal(r.warning, null);
  assert.equal(r.sermon.id, "mesmo-id");
});

test("[N-5.3] resolveIdCollision: a different sermon with the same id is renamed, with the exact id-renamed issue", () => {
  const a = sermonOf("collision-a.json");
  const b = sermonOf("collision-b.json");
  const r = C.resolveIdCollision(b, [example(), a]);
  assert.equal(r.sermon.id, "mesmo-id-2");
  assert.deepEqual(r.warning, {
    level: "warning", code: "id-renamed", path: "id", slide: null,
    message: 'Campo "id": já existe outro sermão com o id "mesmo-id"; este foi carregado como "mesmo-id-2".',
  });
  assert.equal(b.id, "mesmo-id", "the input is not mutated");
  assert.deepEqual({ ...r.sermon, id: "mesmo-id" }, b, "only the id changes");
});

test("[N-5.3] resolveIdCollision: the new id avoids every holder id", () => {
  const a = sermonOf("collision-a.json");
  const b = sermonOf("collision-b.json");
  const taken2 = { ...a, id: "mesmo-id-2" };
  assert.equal(C.resolveIdCollision(b, [a, taken2]).sermon.id, "mesmo-id-3");
});

test("[N-3.5] the example id is reserved: only an equal sermon keeps it", () => {
  const ex = example();
  const same = C.resolveIdCollision(JSON.parse(JSON.stringify(ex)), [ex]);
  assert.equal(same.warning, null);
  assert.equal(same.sermon.id, "sermao-exemplo");
  const impostor = { ...sermonOf("collision-a.json"), id: "sermao-exemplo" };
  const r = C.resolveIdCollision(impostor, [ex]);
  assert.equal(r.sermon.id, "sermao-exemplo-2");
  assert.equal(r.warning.code, "id-renamed");
});

test("[N-9.7][N-12.2] createEmptySermon: only a cover, a fresh unique id, the title as given", () => {
  assert.deepEqual(C.createEmptySermon("Meu sermão", []), {
    schemaVersion: 1, id: "meu-sermao", title: "Meu sermão", passage: "",
    reading: { reference: "", version: "", verses: [] }, slides: [{ type: "cover" }],
  });
  assert.equal(C.createEmptySermon("Meu sermão", ["meu-sermao"]).id, "meu-sermao-2");
  assert.equal(C.createEmptySermon("!!!", []).id, "sermao");
  const r = C.validateSermon(C.createEmptySermon("Meu sermão", []));
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings, []);
});

test("[N-3.4] forkSermon of the example takes the title slug; -2 when taken; deep copy", () => {
  const ex = example();
  const fork = C.forkSermon(ex, ["sermao-exemplo"]);
  assert.equal(fork.id, "sem-area-vip-na-casa-do-rei");
  assert.deepEqual({ ...fork, id: "sermao-exemplo" }, ex);
  assert.notEqual(fork.slides, ex.slides);
  assert.notEqual(fork.slides[2], ex.slides[2]);
  assert.equal(ex.id, "sermao-exemplo", "the original is not changed");
  assert.equal(C.forkSermon(ex, ["sermao-exemplo", "sem-area-vip-na-casa-do-rei"]).id, "sem-area-vip-na-casa-do-rei-2");
});
