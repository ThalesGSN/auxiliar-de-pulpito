"use strict";
const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { lazy } = require("./helpers/lazy");
const { mkTmp, cleanupTmp, sermonText } = require("./helpers/tmp");

const M = lazy("desktop/lib/migrate.js");
const S = lazy("desktop/lib/library-store.js");
const PR = lazy("desktop/lib/prefs.js");

afterEach(cleanupTmp);

function setup() {
  const docs = mkTmp();
  const ud = mkTmp();
  const root = path.join(docs, "Lighthouse Sermons");
  const store = S.createLibraryStore({ root, trash: async () => {} });
  const prefs = PR.createPrefs({ file: path.join(ud, "prefs.json") });
  return { root, ud, store, prefs };
}

const entry = (id, name, title = name) => ({ id, name, text: sermonText({ id, title }) });
const srm = (root) => fs.readdirSync(root).filter((f) => f.endsWith(".srm")).sort();

test("prefs: missing or corrupt file reads as empty; set persists across instances", async () => {
  const ud = mkTmp();
  const file = path.join(ud, "sub", "prefs.json");
  const prefs = PR.createPrefs({ file });
  assert.equal(await prefs.get("dndTipSeen"), undefined);
  await prefs.set("dndTipSeen", true);
  assert.equal(await PR.createPrefs({ file }).get("dndTipSeen"), true);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { dndTipSeen: true });
  fs.writeFileSync(file, "{ corrupt");
  assert.equal(await PR.createPrefs({ file }).get("dndTipSeen"), undefined);
  await PR.createPrefs({ file }).set("migrationDone", true);
  assert.equal(await PR.createPrefs({ file }).get("migrationDone"), true);
});

test("migration writes one file per entry, records the done flag and returns the counts", async () => {
  const { root, store, prefs } = setup();
  await store.ensureFolder();
  const result = await M.migrateLibrary({ entries: [entry("a", "Estudo A"), entry("b", "Estudo B")], store, prefs });
  assert.deepEqual(result, { imported: 2, skipped: 0, failed: 0, alreadyDone: false });
  assert.deepEqual(srm(root), ["Estudo A.srm", "Estudo B.srm"]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "Estudo A.srm"), "utf8")).id, "a");
  assert.equal(await prefs.get("migrationDone"), true);
});

test("migration is idempotent: a second run does nothing", async () => {
  const { root, store, prefs } = setup();
  await store.ensureFolder();
  const entries = [entry("a", "Estudo A"), entry("b", "Estudo B")];
  await M.migrateLibrary({ entries, store, prefs });
  const again = await M.migrateLibrary({ entries, store, prefs });
  assert.deepEqual(again, { imported: 0, skipped: 0, failed: 0, alreadyDone: true });
  assert.deepEqual(srm(root), ["Estudo A.srm", "Estudo B.srm"]);
});

test("ids already in the folder, and repeated ids, are skipped (even without the done flag)", async () => {
  const { root, store, prefs } = setup();
  await store.ensureFolder();
  fs.writeFileSync(path.join(root, "Já existe.srm"), sermonText({ id: "a", title: "Outro nome" }));
  const result = await M.migrateLibrary({ entries: [entry("a", "Estudo A"), entry("b", "Estudo B"), entry("b", "Estudo B de novo")], store, prefs });
  assert.deepEqual(result, { imported: 1, skipped: 2, failed: 0, alreadyDone: false });
  assert.deepEqual(srm(root), ["Estudo B.srm", "Já existe.srm"]);
});

test("same names with different ids get ' (2)' instead of overwriting", async () => {
  const { root, store, prefs } = setup();
  await store.ensureFolder();
  await M.migrateLibrary({ entries: [entry("a", "Estudo"), entry("b", "Estudo")], store, prefs });
  assert.deepEqual(srm(root), ["Estudo (2).srm", "Estudo.srm"]);
});

test("a failing entry is counted, the rest go on, and the done flag is not set", async () => {
  const { store, prefs } = setup();
  await store.ensureFolder();
  const flaky = {
    list: () => store.list(),
    create: (arg) => (arg.title === "Quebra" ? Promise.reject(new Error("boom")) : store.create(arg)),
  };
  const result = await M.migrateLibrary({ entries: [entry("a", "Quebra"), entry("b", "Estudo B")], store: flaky, prefs });
  assert.deepEqual(result, { imported: 1, skipped: 0, failed: 1, alreadyDone: false });
  assert.notEqual(await prefs.get("migrationDone"), true);
});
