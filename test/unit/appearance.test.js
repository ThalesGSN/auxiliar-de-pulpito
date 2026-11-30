"use strict";
// PLAN-editor 3.6 and 3.7: the optional per-sermon appearance.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");
const { exampleJson } = require("./helpers/fixtures");
const { assertCanonicalSermon } = require("./helpers/canonical");
const { createFakeStorage } = require("./helpers/fake-storage");

const C = loadCore();

const base = (over = {}) => ({
  schemaVersion: 1,
  id: "aparencia",
  title: "Com aparência",
  passage: "Sl 1",
  reading: { reference: "Sl 1", version: "BLT", verses: [] },
  slides: [{ type: "cover" }, { type: "item", label: "", title: "Um", points: [] }],
  ...over,
});
const withLook = (appearance) => base({ appearance });
const codes = (issues) => issues.map((i) => i.code);
const issue = (r, code) => r.warnings.find((w) => w.code === code);
const ROOT_KEYS = ["schemaVersion", "id", "title", "passage", "reading", "appearance", "slides"];

test("[A-1] a valid appearance is kept in canonical order; #ABC becomes #aabbcc with no warning", () => {
  // Input key order is deliberately scrambled.
  const input = { slides: base().slides, appearance: { font: "georgia", accent: "#5CC08A" }, reading: base().reading, title: "T", id: "x", passage: "", schemaVersion: 1 };
  const r = C.validateSermon(input);
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(Object.keys(r.sermon), ROOT_KEYS);
  assert.deepEqual(Object.keys(r.sermon.appearance), ["accent", "font"]);
  assert.deepEqual(r.sermon.appearance, { accent: "#5cc08a", font: "georgia" });
  assertCanonicalSermon(r.sermon, "with appearance");

  const short = C.validateSermon(withLook({ accent: "#ABC" }));
  assert.deepEqual(short.warnings, []);
  assert.deepEqual(short.sermon.appearance, { accent: "#aabbcc" });

  const fontOnly = C.validateSermon(withLook({ font: "verdana" }));
  assert.deepEqual(fontOnly.sermon.appearance, { font: "verdana" });
  for (const id of ["padrao", "charter", "georgia", "humanista", "verdana"]) {
    assert.deepEqual(C.validateSermon(withLook({ font: id })).sermon.appearance, { font: id }, id);
  }
});

test("[A-1] absent, null, {} and keys that are null or \"\" give no appearance key and no warning", () => {
  const cases = [undefined, null, {}, { accent: null }, { accent: "" }, { font: null }, { font: "" }, { accent: null, font: "" }];
  for (const appearance of cases) {
    const input = appearance === undefined ? base() : withLook(appearance);
    const r = C.validateSermon(input);
    assert.equal(r.ok, true, JSON.stringify(appearance));
    assert.deepEqual(r.warnings, [], JSON.stringify(appearance));
    assert.ok(!("appearance" in r.sermon), `no appearance for ${JSON.stringify(appearance)}`);
  }
  const partial = C.validateSermon(withLook({ accent: "", font: "charter" }));
  assert.deepEqual(partial.warnings, []);
  assert.deepEqual(partial.sermon.appearance, { font: "charter" });
});

test("[A-1] an invalid accent gives invalid-accent with the exact message; the valid font is kept", () => {
  for (const accent of ["red", 42, "#12345", "url(x)", true, ["#ffffff"]]) {
    const r = C.validateSermon(withLook({ accent, font: "georgia" }));
    assert.equal(r.ok, true, JSON.stringify(accent));
    assert.deepEqual(codes(r.warnings), ["invalid-accent"], JSON.stringify(accent));
    assert.deepEqual(issue(r, "invalid-accent"), {
      level: "warning", code: "invalid-accent", path: "appearance.accent", slide: null,
      message: 'Campo "appearance.accent": não é uma cor válida (use o formato #rrggbb); foi ignorado.',
    });
    assert.deepEqual(r.sermon.appearance, { font: "georgia" });
  }
});

test("[A-1] an invalid font gives invalid-font with the exact message (ids are exact and case-sensitive)", () => {
  for (const font of ["comic", 3, "Georgia", " georgia"]) {
    const r = C.validateSermon(withLook({ accent: "#6ea8fe", font }));
    assert.equal(r.ok, true);
    assert.deepEqual(codes(r.warnings), ["invalid-font"], JSON.stringify(font));
    assert.deepEqual(issue(r, "invalid-font"), {
      level: "warning", code: "invalid-font", path: "appearance.font", slide: null,
      message: 'Campo "appearance.font": não é uma fonte conhecida; foi ignorado.',
    });
    assert.deepEqual(r.sermon.appearance, { accent: "#6ea8fe" });
  }
  const both = C.validateSermon(withLook({ accent: "red", font: "comic" }));
  assert.deepEqual(codes(both.warnings).sort(), ["invalid-accent", "invalid-font"]);
  assert.ok(!("appearance" in both.sermon), "no valid key: no field");
});

test("[A-1] a non-object appearance gives invalid-appearance with the exact message; ok stays true", () => {
  for (const appearance of ["azul", [], 5, true, ["#ffffff"]]) {
    const r = C.validateSermon(withLook(appearance));
    assert.equal(r.ok, true, JSON.stringify(appearance));
    assert.deepEqual(r.errors, []);
    assert.deepEqual(codes(r.warnings), ["invalid-appearance"], JSON.stringify(appearance));
    assert.deepEqual(issue(r, "invalid-appearance"), {
      level: "warning", code: "invalid-appearance", path: "appearance", slide: null,
      message: 'Campo "appearance": deve ser um objeto; foi ignorado.',
    });
    assert.ok(!("appearance" in r.sermon));
  }
});

test("[A-1] an unknown appearance key is warned and dropped", () => {
  const r = C.validateSermon(withLook({ accent: "#5cc08a", theme: "dark" }));
  assert.equal(r.ok, true);
  assert.deepEqual(codes(r.warnings), ["unknown-field"]);
  assert.equal(issue(r, "unknown-field").path, "appearance.theme");
  assert.equal(issue(r, "unknown-field").message, 'Campo "appearance.theme": desconhecido; foi ignorado.');
  assert.deepEqual(r.sermon.appearance, { accent: "#5cc08a" });
  const root = C.validateSermon(base({ appearance: { font: "georgia" }, aparencia: {} }));
  assert.equal(issue(root, "unknown-field").path, "aparencia", "the root still warns about other unknown keys");
});

test("[A-1] idempotence and the serialize round trip hold with an appearance; the JSON text puts it between reading and slides", () => {
  const once = C.validateSermon(withLook({ font: "charter", accent: "#C47AE6" })).sermon;
  const twice = C.validateSermon(once);
  assert.deepEqual(twice.warnings, []);
  assert.deepEqual(twice.sermon, once);

  const text = C.serializeSermon(once);
  const back = C.readSermonText(text);
  assert.equal(back.ok, true);
  assert.deepEqual(back.sermon, once);
  assert.equal(C.serializeSermon(back.sermon), text);
  const at = (k) => text.indexOf(`\n  "${k}": `);
  assert.ok(at("reading") > 0 && at("reading") < at("appearance") && at("appearance") < at("slides"), "order in the text");
  assert.ok(text.includes('  "appearance": {\n    "accent": "#c47ae6",\n    "font": "charter"\n  },\n'), "2-space indent, accent then font");

  const handBuilt = { ...base(), appearance: { accent: "bad", font: "georgia" } };
  const parsed = JSON.parse(C.serializeSermon(handBuilt));
  assert.deepEqual(parsed.appearance, { font: "georgia" }, "serializeSermon filters invalid values");
  const allBad = JSON.parse(C.serializeSermon({ ...base(), appearance: { accent: "url(x)", font: "Comic" } }));
  assert.ok(!("appearance" in allBad), "nothing valid: no field");
  assert.equal(C.exportFilename(withLook({ accent: "#5cc08a" })), C.exportFilename(base()), "exportFilename is unaffected");
});

test("[A-1] sermonsEqual tells sermons that differ only by appearance apart; resolveIdCollision renames such an import; forkSermon keeps it; createEmptySermon has none", () => {
  const plain = base();
  const green = withLook({ accent: "#5cc08a" });
  assert.equal(C.sermonsEqual(plain, green), false);
  assert.equal(C.sermonsEqual(green, withLook({ accent: "#5CC08A" })), true, "compared canonically");
  assert.equal(C.sermonsEqual(withLook({ font: "georgia" }), withLook({ font: "verdana" })), false);

  const r = C.resolveIdCollision(green, [plain]);
  assert.equal(r.sermon.id, "aparencia-2");
  assert.equal(r.warning.code, "id-renamed");
  assert.deepEqual(r.sermon.appearance, { accent: "#5cc08a" });

  const fork = C.forkSermon(withLook({ accent: "#5cc08a", font: "georgia" }), ["aparencia"]);
  assert.deepEqual(fork.appearance, { accent: "#5cc08a", font: "georgia" });

  const fresh = C.createEmptySermon("Novo", []);
  assert.ok(!("appearance" in fresh));
  assert.ok(!("appearance" in exampleJson()), "the example has no appearance");
});

test("[A-2] resolveAppearance vectors", () => {
  const rows = [
    [{ appearance: { accent: "#5cc08a", font: "georgia" } }, { accent: "#6ea8fe", font: "verdana" }, { accent: "#5cc08a", font: "georgia" }],
    [{ appearance: { accent: "#5CC08A" } }, { font: "verdana" }, { accent: "#5cc08a", font: "verdana" }],
    [{}, { accent: "#6ea8fe", font: "charter" }, { accent: "#6ea8fe", font: "charter" }],
    [null, null, { accent: "#e3b35b", font: "padrao" }],
    [{ appearance: { accent: "red", font: "x" } }, { accent: "url(x)", font: "y" }, { accent: "#e3b35b", font: "padrao" }],
    ["x", 5, { accent: "#e3b35b", font: "padrao" }],
    [undefined, undefined, { accent: "#e3b35b", font: "padrao" }],
    [{ appearance: null }, { accent: "#ABC" }, { accent: "#aabbcc", font: "padrao" }],
    [{ appearance: "azul" }, { font: "humanista" }, { accent: "#e3b35b", font: "humanista" }],
  ];
  for (const [sermon, legacy, look] of rows) {
    // timer-spec-v2 5: resolveAppearance also returns hideCounter (false unless the sermon stores true).
    const expected = { ...look, hideCounter: false };
    assert.deepEqual(C.resolveAppearance(sermon, legacy), expected, `${JSON.stringify(sermon)} / ${JSON.stringify(legacy)}`);
  }
  assert.equal(C.DEFAULT_SETTINGS.accent, "#e3b35b");
});

test("[A-3] changeAppearance: set, merge, null deletes a key, the last key removed deletes the field, invalid values ignored, input not mutated", () => {
  const plain = base();
  const a = C.changeAppearance(plain, { accent: "#5CC08A" });
  assert.deepEqual(a.appearance, { accent: "#5cc08a" });
  assert.ok(!("appearance" in plain), "input not mutated");
  assert.notEqual(a, plain);

  const b = C.changeAppearance(a, { font: "georgia" });
  assert.deepEqual(b.appearance, { accent: "#5cc08a", font: "georgia" });
  assert.deepEqual(a.appearance, { accent: "#5cc08a" }, "input not mutated");

  const c = C.changeAppearance(b, { accent: null });
  assert.deepEqual(c.appearance, { font: "georgia" });
  const d = C.changeAppearance(c, { font: null });
  assert.ok(!("appearance" in d), "the field is deleted when empty");
  assert.ok(!("appearance" in C.changeAppearance(b, { accent: null, font: null })));

  const e = C.changeAppearance(b, { accent: "red", font: "Comic" });
  assert.deepEqual(e.appearance, { accent: "#5cc08a", font: "georgia" }, "invalid values are ignored");
  const f = C.changeAppearance(plain, { accent: "url(x)" });
  assert.ok(!("appearance" in f));
  const g = C.changeAppearance(b, {});
  assert.deepEqual(g, b);
  assert.notEqual(g, b);
  assert.deepEqual(C.changeAppearance(b, { font: "verdana" }).appearance, { accent: "#5cc08a", font: "verdana" });
  assert.equal(C.validateSermon(b).ok, true);
  assert.deepEqual(C.validateSermon(b).warnings, []);
});

test("[A-1][N-12.1] the working copy and the library keep the appearance", () => {
  const storage = createFakeStorage();
  const s = C.validateSermon(withLook({ accent: "#5cc08a", font: "georgia" })).sermon;
  assert.deepEqual(C.writeWorkingCopy(storage, { sermon: s, dirty: true }), { ok: true });
  assert.deepEqual(C.readWorkingCopy(storage), { sermon: s, dirty: true });
  assert.deepEqual(C.readWorkingCopy(storage).sermon.appearance, { accent: "#5cc08a", font: "georgia" });

  const saved = C.librarySave(storage, s, 1_700_000_000_000);
  assert.equal(saved.ok, true);
  assert.deepEqual(C.libraryGet(storage, s.id).sermon.appearance, { accent: "#5cc08a", font: "georgia" });
  assert.deepEqual(C.readLibrary(storage)[0].sermon, s);

  // A stored working copy with a bad appearance still loads, without it.
  storage.setItem("pulpito-app:current", JSON.stringify({ version: 1, dirty: false, sermon: withLook({ accent: "red", font: "georgia" }) }));
  assert.deepEqual(C.readWorkingCopy(storage).sermon.appearance, { font: "georgia" });
});
