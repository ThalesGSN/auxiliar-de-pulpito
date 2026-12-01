"use strict";
// desktop/lib/library-service.js: coordinates the store and the autosaver (what main's IPC handlers call).
const { test, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { lazy } = require("./helpers/lazy");
const { mkTmp, cleanupTmp, sermonText } = require("./helpers/tmp");

const LS = lazy("desktop/lib/library-service.js");
const S = lazy("desktop/lib/library-store.js");

afterEach(() => {
  mock.timers.reset();
  cleanupTmp();
});

function setup(options = {}) {
  const root = path.join(mkTmp(), "Lighthouse Sermons");
  fs.mkdirSync(root, { recursive: true });
  const store = S.createLibraryStore({ root, trash: async (p) => fs.rmSync(p) });
  const autosaved = [];
  const errors = [];
  const service = LS.createLibraryService({ store, onAutosaved: (info) => autosaved.push(info), onAutosaveError: (e) => errors.push(e), ...options });
  return { root, store, service, autosaved, errors };
}
const srm = (root) => fs.readdirSync(root).filter((f) => f.endsWith(".srm")).sort();
const titleOf = (root, file) => JSON.parse(fs.readFileSync(path.join(root, file), "utf8")).title;
const settle = async (n = 20) => {
  for (let k = 0; k < n; k++) await new Promise((r) => setImmediate(r));
};

test("save creates '<title>.srm' the first time and then writes the same file (found by sermon id)", async () => {
  const { root, service } = setup();
  assert.deepEqual(await service.save({ text: sermonText({ id: "a", title: "Estudo A" }), title: "Estudo A" }), { id: "a", file: "Estudo A.srm" });
  assert.deepEqual(await service.save({ text: sermonText({ id: "a", title: "Título novo" }), title: "Título novo" }), { id: "a", file: "Estudo A.srm" });
  assert.deepEqual(srm(root), ["Estudo A.srm"]);
  assert.equal(titleOf(root, "Estudo A.srm"), "Título novo");
});

test("save refuses a text that is not a sermon with an id", async () => {
  const { service } = setup();
  await assert.rejects(service.save({ text: "{ nope", title: "x" }), (e) => e.code === "E_INVALID_SERMON");
  await assert.rejects(service.save({ text: "{}", title: "x" }), (e) => e.code === "E_INVALID_SERMON");
});

test("autosave is debounced (800 ms) and reports where it wrote", async () => {
  const { root, service, autosaved } = setup();
  mock.timers.enable({ apis: ["setTimeout"] });
  service.autosave({ text: sermonText({ id: "a", title: "v1" }), title: "v1", rev: 1 });
  service.autosave({ text: sermonText({ id: "a", title: "v2" }), title: "v2", rev: 2 });
  mock.timers.tick(799);
  await settle();
  assert.deepEqual(srm(root), []);
  mock.timers.tick(1);
  mock.timers.reset();
  await service.flush();
  assert.deepEqual(srm(root), ["v2.srm"]);
  assert.deepEqual(autosaved, [{ id: "a", file: "v2.srm", rev: 2 }]);
});

test("rename right after an edit: the pending autosave is written first, exactly one file remains, with the latest content", async () => {
  const { root, service } = setup();
  await service.save({ text: sermonText({ id: "a", title: "Original" }), title: "Original" });
  service.autosave({ text: sermonText({ id: "a", title: "Editado" }), title: "Editado", rev: 7 });
  assert.deepEqual(await service.rename("Original.srm", "Novo nome"), { file: "Novo nome.srm" });
  await service.flush();
  assert.deepEqual(srm(root), ["Novo nome.srm"]);
  assert.equal(titleOf(root, "Novo nome.srm"), "Editado");
});

test("autosaves after a rename go to the renamed file", async () => {
  const { root, service } = setup();
  await service.save({ text: sermonText({ id: "a", title: "Original" }), title: "Original" });
  const renaming = service.rename("Original.srm", "Novo nome");
  service.autosave({ text: sermonText({ id: "a", title: "Depois" }), title: "Depois", rev: 8 });
  await renaming;
  await service.flush();
  assert.deepEqual(srm(root), ["Novo nome.srm"]);
  assert.equal(titleOf(root, "Novo nome.srm"), "Depois");
});

test("a save and an autosave of a new sermon never create two files (serialized per sermon id)", async () => {
  const { root, service } = setup();
  service.autosave({ text: sermonText({ id: "n", title: "Novo" }), title: "Novo", rev: 1 });
  const [a, b] = await Promise.all([service.flush(), service.save({ text: sermonText({ id: "n", title: "Novo 2" }), title: "Novo 2" })]);
  void a;
  assert.equal(b.id, "n");
  assert.equal(srm(root).length, 1);
});

test("read remembers which file a sermon came from: later autosaves write there", async () => {
  const { root, service } = setup();
  fs.writeFileSync(path.join(root, "Arquivo antigo.srm"), sermonText({ id: "velho", title: "Outro título" }));
  await service.read("Arquivo antigo.srm");
  service.autosave({ text: sermonText({ id: "velho", title: "Editado" }), title: "Editado", rev: 1 });
  await service.flush();
  assert.deepEqual(srm(root), ["Arquivo antigo.srm"]);
  assert.equal(titleOf(root, "Arquivo antigo.srm"), "Editado");
});

test("remove writes pending autosaves first, so the file is not brought back", async () => {
  const { root, service } = setup();
  await service.save({ text: sermonText({ id: "a", title: "Apagar" }), title: "Apagar" });
  service.autosave({ text: sermonText({ id: "a", title: "Apagar" }), title: "Apagar", rev: 2 });
  assert.deepEqual(await service.remove("Apagar.srm"), { ok: true });
  await service.flush();
  await settle();
  assert.deepEqual(srm(root), []);
});

test("while quitting, autosaves write at once (no debounce)", async () => {
  const { root, service } = setup();
  mock.timers.enable({ apis: ["setTimeout"] });
  service.setQuitting(true);
  service.autosave({ text: sermonText({ id: "q", title: "Última" }), title: "Última", rev: 1 });
  mock.timers.reset();
  await service.flush();
  assert.deepEqual(srm(root), ["Última.srm"]);
});
