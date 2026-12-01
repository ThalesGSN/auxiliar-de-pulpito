"use strict";
const { test, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { lazy } = require("./helpers/lazy");
const { mkTmp, cleanupTmp, canTestPermissions, sermonText, touch } = require("./helpers/tmp");

const S = lazy("desktop/lib/library-store.js");

afterEach(() => {
  mock.timers.reset();
  cleanupTmp();
});

/** A fake trash that records paths and moves the file out of the folder. */
function fakeTrash(dir) {
  const calls = [];
  const trash = async (p) => {
    calls.push(p);
    fs.renameSync(p, path.join(dir, path.basename(p)));
  };
  return { trash, calls };
}

function setup({ fsImpl, maxBytes, platform } = {}) {
  const docs = mkTmp();
  const trashDir = mkTmp();
  const root = path.join(docs, "Lighthouse Sermons");
  const { trash, calls } = fakeTrash(trashDir);
  const options = { root, trash };
  if (fsImpl) options.fs = fsImpl;
  if (maxBytes) options.maxBytes = maxBytes;
  if (platform) options.platform = platform;
  const store = S.createLibraryStore(options);
  return { docs, root, trashDir, trashCalls: calls, store };
}

const files = (dir) => fs.readdirSync(dir).sort();
const rejectsWith = (promise, code) => assert.rejects(promise, (e) => e && e.code === code);

// ---------------------------------------------------------------------------
// ensureFolder
// ---------------------------------------------------------------------------

test("ensureFolder creates the folder and reports ok with its path", async () => {
  const { root, store } = setup();
  assert.equal(fs.existsSync(root), false);
  assert.deepEqual(await store.ensureFolder(), { status: "ok", path: root });
  assert.ok(fs.statSync(root).isDirectory());
  assert.deepEqual(await store.ensureFolder(), { status: "ok", path: root }, "idempotent");
});

test("ensureFolder reports missing when the folder cannot be created (its parent is a file)", async () => {
  const docs = mkTmp();
  const parent = path.join(docs, "Documents");
  fs.writeFileSync(parent, "not a folder");
  const root = path.join(parent, "Lighthouse Sermons");
  const store = S.createLibraryStore({ root, trash: async () => {} });
  const result = await store.ensureFolder();
  assert.equal(result.status, "missing");
  assert.equal(result.path, root);
});

test("ensureFolder reports unwritable for a read-only folder", { skip: !canTestPermissions }, async () => {
  const { root, store } = setup();
  fs.mkdirSync(root, { recursive: true });
  fs.chmodSync(root, 0o555);
  const result = await store.ensureFolder();
  assert.equal(result.status, "unwritable");
  assert.equal(result.path, root);
});

// ---------------------------------------------------------------------------
// list
// ---------------------------------------------------------------------------

test("list: a missing folder is an empty list", async () => {
  const { store } = setup();
  assert.deepEqual(await store.list(), []);
});

test("list: .srm files newest first, with name, savedAt, size and the sermon's id, title and passage", async () => {
  const { root, store } = setup();
  await store.ensureFolder();
  const a = path.join(root, "Estudo A.srm");
  const b = path.join(root, "Estudo B.srm");
  fs.writeFileSync(a, sermonText({ id: "estudo-a", title: "Estudo A", passage: "Sl 1" }));
  fs.writeFileSync(b, sermonText({ id: "estudo-b", title: "Título B", passage: "Sl 2" }));
  touch(a, 1_700_000_000);
  touch(b, 1_700_000_500);
  const list = await store.list();
  assert.deepEqual(
    list.map((e) => e.file),
    ["Estudo B.srm", "Estudo A.srm"]
  );
  assert.deepEqual(list[0], {
    ...list[0],
    file: "Estudo B.srm",
    name: "Estudo B",
    savedAt: new Date(1_700_000_500 * 1000).toISOString(),
    size: fs.statSync(b).size,
    invalid: false,
    id: "estudo-b",
    title: "Título B",
    passage: "Sl 2",
  });
});

test("list: equal mtimes are ordered by file name", async () => {
  const { root, store } = setup();
  await store.ensureFolder();
  for (const name of ["C.srm", "A.srm", "B.srm"]) {
    fs.writeFileSync(path.join(root, name), sermonText());
    touch(path.join(root, name), 1_700_000_000);
  }
  assert.deepEqual((await store.list()).map((e) => e.file), ["A.srm", "B.srm", "C.srm"]);
});

test("list: ignores temp files, dotfiles, other extensions and folders; accepts .SRM", async () => {
  const { root, store } = setup();
  await store.ensureFolder();
  fs.writeFileSync(path.join(root, "Bom.srm"), sermonText());
  fs.writeFileSync(path.join(root, "Maiusculo.SRM"), sermonText());
  fs.writeFileSync(path.join(root, ".Bom.srm.abc123.tmp"), sermonText());
  fs.writeFileSync(path.join(root, "solto.tmp"), sermonText());
  fs.writeFileSync(path.join(root, ".oculto.srm"), sermonText());
  fs.writeFileSync(path.join(root, ".DS_Store"), "x");
  fs.writeFileSync(path.join(root, "notas.txt"), "x");
  fs.writeFileSync(path.join(root, "dados.json"), sermonText());
  fs.mkdirSync(path.join(root, "Pasta.srm"));
  assert.deepEqual((await store.list()).map((e) => e.file).sort(), ["Bom.srm", "Maiusculo.SRM"]);
});

test("list: unparseable files are listed and flagged invalid, without id or title", async () => {
  const { root, store } = setup();
  await store.ensureFolder();
  fs.writeFileSync(path.join(root, "Ruim.srm"), "{ isto não é json");
  fs.writeFileSync(path.join(root, "Lista.srm"), "[1, 2]");
  const list = await store.list();
  const ruim = list.find((e) => e.file === "Ruim.srm");
  assert.ok(ruim, "the bad file is listed");
  assert.equal(ruim.invalid, true);
  assert.equal(ruim.name, "Ruim");
  assert.equal("id" in ruim && ruim.id !== undefined, false);
  assert.equal("title" in ruim && ruim.title !== undefined, false);
  assert.equal(list.find((e) => e.file === "Lista.srm").invalid, true, "JSON that is not an object");
});

test("list: files over the size cap are skipped", async () => {
  const { root, store } = setup({ maxBytes: 2048 });
  await store.ensureFolder();
  fs.writeFileSync(path.join(root, "Pequeno.srm"), sermonText());
  fs.writeFileSync(path.join(root, "Grande.srm"), " ".repeat(2049));
  assert.deepEqual((await store.list()).map((e) => e.file), ["Pequeno.srm"]);
});

test("list: the default cap is 1 MiB", async () => {
  const { root, store } = setup();
  await store.ensureFolder();
  fs.writeFileSync(path.join(root, "Limite.srm"), Buffer.alloc(1048576, 0x20));
  fs.writeFileSync(path.join(root, "Acima.srm"), Buffer.alloc(1048577, 0x20));
  assert.deepEqual((await store.list()).map((e) => e.file), ["Limite.srm"]);
});

// ---------------------------------------------------------------------------
// read
// ---------------------------------------------------------------------------

test("read returns the file text; invalid names, missing and oversized files reject", async () => {
  const { root, store } = setup({ maxBytes: 4096 });
  await store.ensureFolder();
  const text = sermonText({ title: "Graça 🙏" });
  fs.writeFileSync(path.join(root, "Graça.srm"), text);
  assert.equal(await store.read("Graça.srm"), text);
  await rejectsWith(store.read("../Graça.srm"), "E_LIBRARY_PATH");
  await rejectsWith(store.read("Nada.srm"), "ENOENT");
  fs.writeFileSync(path.join(root, "Grande.srm"), " ".repeat(4097));
  await rejectsWith(store.read("Grande.srm"), "E_TOO_LARGE");
});

// ---------------------------------------------------------------------------
// create and write
// ---------------------------------------------------------------------------

test("create names the file after the title and never overwrites: ' (2)', ' (3)'", async () => {
  const { root, store } = setup();
  await store.ensureFolder();
  assert.deepEqual(await store.create({ title: "Estudo: A", text: "um" }), { file: "Estudo A.srm" });
  assert.deepEqual(await store.create({ title: "Estudo A", text: "dois" }), { file: "Estudo A (2).srm" });
  assert.deepEqual(await store.create({ title: "Estudo A", text: "três" }), { file: "Estudo A (3).srm" });
  assert.equal(fs.readFileSync(path.join(root, "Estudo A.srm"), "utf8"), "um");
  assert.equal(fs.readFileSync(path.join(root, "Estudo A (2).srm"), "utf8"), "dois");
  assert.equal(fs.readFileSync(path.join(root, "Estudo A (3).srm"), "utf8"), "três");
  assert.deepEqual(files(root), ["Estudo A (2).srm", "Estudo A (3).srm", "Estudo A.srm"]);
});

test("create: an empty title uses the fallback name", async () => {
  const { root, store } = setup();
  assert.deepEqual(await store.create({ title: "   ", text: "x" }), { file: "Sermão.srm" });
  const docs = mkTmp();
  const en = S.createLibraryStore({ root: path.join(docs, "L"), trash: async () => {}, fallbackName: "Sermon" });
  assert.deepEqual(await en.create({ title: "", text: "x" }), { file: "Sermon.srm" });
  assert.ok(fs.existsSync(path.join(root, "Sermão.srm")));
});

test("write replaces the content and leaves no temp file", async () => {
  const { root, store } = setup();
  await store.ensureFolder();
  fs.writeFileSync(path.join(root, "Estudo.srm"), "velho");
  assert.deepEqual(await store.write("Estudo.srm", "novo"), { file: "Estudo.srm" });
  assert.equal(fs.readFileSync(path.join(root, "Estudo.srm"), "utf8"), "novo");
  assert.deepEqual(files(root), ["Estudo.srm"]);
});

test("write refuses bad names and text over the cap", async () => {
  const { root, store } = setup({ maxBytes: 100 });
  await store.ensureFolder();
  await rejectsWith(store.write("../fora.srm", "x"), "E_LIBRARY_PATH");
  await rejectsWith(store.write("CON.srm", "x"), "E_LIBRARY_PATH");
  await rejectsWith(store.write("a.json", "x"), "E_LIBRARY_PATH");
  await rejectsWith(store.write("Grande.srm", "é".repeat(51)), "E_TOO_LARGE"); // 102 bytes
  assert.deepEqual(files(root), []);
  assert.equal(fs.existsSync(path.join(path.dirname(root), "fora.srm")), false);
});

test("write re-creates the folder when it was deleted", async () => {
  const { root, store } = setup();
  await store.ensureFolder();
  fs.rmSync(root, { recursive: true });
  await store.write("Volta.srm", "ok");
  assert.equal(fs.readFileSync(path.join(root, "Volta.srm"), "utf8"), "ok");
});

test("atomic write: when the rename fails, the original is intact, no temp remains, and the error is passed on", async () => {
  const failing = {
    ...fs,
    promises: {
      ...fs.promises,
      rename: async () => {
        throw Object.assign(new Error("simulated rename failure"), { code: "EIO" });
      },
    },
  };
  const { root, store } = setup({ fsImpl: failing });
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, "Estudo.srm"), "original");
  await rejectsWith(store.write("Estudo.srm", "novo conteúdo"), "EIO");
  assert.equal(fs.readFileSync(path.join(root, "Estudo.srm"), "utf8"), "original");
  assert.deepEqual(files(root), ["Estudo.srm"], "no temp file is left");
});

test("atomic write: the temp file is written in the same folder and renamed onto the target", async () => {
  const renames = [];
  const spying = {
    ...fs,
    promises: {
      ...fs.promises,
      rename: async (from, to) => {
        renames.push([from, to]);
        return fs.promises.rename(from, to);
      },
    },
  };
  const { root, store } = setup({ fsImpl: spying });
  await store.ensureFolder();
  await store.write("Estudo.srm", "x");
  assert.equal(renames.length, 1);
  const [from, to] = renames[0];
  assert.equal(path.dirname(from), root);
  assert.match(path.basename(from), /^\.lh-[0-9a-f]+\.tmp$/, "a short temp name, whatever the title");
  assert.ok(path.basename(from).length <= 32);
  assert.equal(to, path.join(root, "Estudo.srm"));
});

// ---------------------------------------------------------------------------
// rename and remove
// ---------------------------------------------------------------------------

test("rename gives the file a new sanitized name and keeps its content", async () => {
  const { root, store } = setup();
  await store.ensureFolder();
  fs.writeFileSync(path.join(root, "Velho.srm"), "conteúdo");
  assert.deepEqual(await store.rename("Velho.srm", "Novo: nome"), { file: "Novo nome.srm" });
  assert.deepEqual(files(root), ["Novo nome.srm"]);
  assert.equal(fs.readFileSync(path.join(root, "Novo nome.srm"), "utf8"), "conteúdo");
});

test("rename never overwrites: a taken name gets ' (2)', then ' (3)'", async () => {
  const { root, store } = setup();
  await store.ensureFolder();
  fs.writeFileSync(path.join(root, "Outro.srm"), "outro");
  fs.writeFileSync(path.join(root, "Outro (2).srm"), "outro 2");
  fs.writeFileSync(path.join(root, "Velho.srm"), "velho");
  assert.deepEqual(await store.rename("Velho.srm", "Outro"), { file: "Outro (3).srm" });
  assert.equal(fs.readFileSync(path.join(root, "Outro.srm"), "utf8"), "outro");
  assert.equal(fs.readFileSync(path.join(root, "Outro (2).srm"), "utf8"), "outro 2");
  assert.equal(fs.readFileSync(path.join(root, "Outro (3).srm"), "utf8"), "velho");
});

test("rename to the same name changes nothing; a blank name and bad names are refused", async () => {
  const { root, store } = setup();
  await store.ensureFolder();
  fs.writeFileSync(path.join(root, "Mesmo.srm"), "x");
  assert.deepEqual(await store.rename("Mesmo.srm", "Mesmo"), { file: "Mesmo.srm" });
  assert.deepEqual(files(root), ["Mesmo.srm"]);
  await rejectsWith(store.rename("Mesmo.srm", "   "), "E_EMPTY_NAME");
  await rejectsWith(store.rename("../Mesmo.srm", "X"), "E_LIBRARY_PATH");
  assert.deepEqual(files(root), ["Mesmo.srm"]);
});

test("remove sends the file to the injected trash and never deletes it itself", async () => {
  const { root, store, trashDir, trashCalls } = setup();
  await store.ensureFolder();
  fs.writeFileSync(path.join(root, "Apagar.srm"), "x");
  assert.deepEqual(await store.remove("Apagar.srm"), { ok: true });
  assert.deepEqual(trashCalls, [path.join(root, "Apagar.srm")]);
  assert.deepEqual(files(root), []);
  assert.deepEqual(files(trashDir), ["Apagar.srm"]);
  await rejectsWith(store.remove("../Apagar.srm"), "E_LIBRARY_PATH");
  assert.equal(trashCalls.length, 1);
});

// ---------------------------------------------------------------------------
// watch
// ---------------------------------------------------------------------------

/** fs with a controllable fs.watch: returns the fake watcher and the listener given to it. */
function watchableFs() {
  const state = { watcher: null, listener: null, dir: null, closed: false };
  const fake = {
    ...fs,
    watch(dir, ...rest) {
      state.dir = dir;
      state.listener = rest.find((r) => typeof r === "function");
      const w = new EventEmitter();
      w.close = () => {
        state.closed = true;
      };
      state.watcher = w;
      return w;
    },
  };
  return { fake, state };
}

test("watch: debounced 300 ms after the last change, one call for a burst", async () => {
  const { fake, state } = watchableFs();
  const { root, store } = setup({ fsImpl: fake });
  fs.mkdirSync(root, { recursive: true });
  mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  const handle = store.watch(() => calls++);
  assert.equal(state.dir, root);
  assert.equal(typeof state.listener, "function");
  state.listener("rename", "Novo.srm");
  mock.timers.tick(200);
  state.listener("change", "Novo.srm");
  mock.timers.tick(299);
  assert.equal(calls, 0, "still settling");
  mock.timers.tick(1);
  assert.equal(calls, 1);
  mock.timers.tick(1000);
  assert.equal(calls, 1);
  handle.close();
  assert.equal(state.closed, true);
});

test("watch: temp files and dotfiles are ignored; close cancels a pending call", async () => {
  const { fake, state } = watchableFs();
  const { root, store } = setup({ fsImpl: fake });
  fs.mkdirSync(root, { recursive: true });
  mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  const handle = store.watch(() => calls++);
  state.listener("rename", ".Estudo.srm.a1b2.tmp");
  state.listener("change", "solto.tmp");
  state.listener("change", ".DS_Store");
  mock.timers.tick(1000);
  assert.equal(calls, 0);
  state.listener("change", "Estudo.srm");
  handle.close();
  mock.timers.tick(1000);
  assert.equal(calls, 0, "closed before the debounce fired");
});

// ---------------------------------------------------------------------------
// Review findings: names the app did not generate, long titles, retries, watcher recovery
// ---------------------------------------------------------------------------

test("files with non-canonical names (NFD accents, double spaces, long) are listed, read, renamed and removed", async () => {
  const { root, store, trashCalls } = setup();
  await store.ensureFolder();
  const nfd = "Serma\u0303o de Pa\u0301scoa.srm";
  const spaces = "Dois  espaços.srm";
  const long = "y".repeat(180) + ".srm";
  for (const [name, id] of [[nfd, "nfd"], [spaces, "spaces"], [long, "long"]]) fs.writeFileSync(path.join(root, name), sermonText({ id }));
  const list = await store.list();
  assert.deepEqual(list.map((e) => e.file).sort(), [nfd, spaces, long].sort());
  assert.equal(list.find((e) => e.file === nfd).name, nfd.slice(0, -4), "the name keeps the file's own spelling");
  assert.equal(JSON.parse(await store.read(nfd)).id, "nfd");
  assert.equal(JSON.parse(await store.read(spaces)).id, "spaces");
  assert.equal(JSON.parse(await store.read(long)).id, "long");
  assert.deepEqual(await store.rename(spaces, "Um espaço"), { file: "Um espaço.srm" });
  assert.deepEqual(await store.remove(nfd), { ok: true });
  assert.deepEqual(trashCalls, [path.join(root, nfd)]);
  assert.deepEqual(await store.remove(long), { ok: true });
  assert.deepEqual(files(root), ["Um espaço.srm"]);
});

test("read/rename/remove need the exact on-disk spelling: the NFC spelling of an NFD file is not found", async () => {
  const { root, store, trashCalls } = setup();
  await store.ensureFolder();
  fs.writeFileSync(path.join(root, "Serma\u0303o.srm"), sermonText());
  await assert.rejects(store.read("Sermão.srm"), (e) => e.code === "ENOENT");
  await assert.rejects(store.remove("Sermão.srm"), (e) => e.code === "ENOENT");
  assert.deepEqual(trashCalls, []);
});

test("a 120-character CJK or emoji title creates a file whose name fits in 255 bytes", async () => {
  const { root, store } = setup();
  await store.ensureFolder();
  const { file } = await store.create({ title: "主".repeat(120), text: "a" });
  assert.equal(file, "主".repeat(66) + ".srm");
  const second = await store.create({ title: "主".repeat(120), text: "b" });
  assert.equal(second.file, "主".repeat(66) + " (2).srm");
  const emoji = await store.create({ title: "🙏".repeat(120), text: "c" });
  assert.ok(Buffer.byteLength(emoji.file) <= 255);
  assert.deepEqual(files(root).sort(), [file, second.file, emoji.file].sort());
  assert.equal(fs.readFileSync(path.join(root, file), "utf8"), "a");
});

test("listing and the watcher ignore the short temp files", async () => {
  const { fake, state } = watchableFs();
  const { root, store } = setup({ fsImpl: fake });
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, ".lh-0a1b2c3d4e5f.tmp"), "x");
  fs.writeFileSync(path.join(root, "Bom.srm"), sermonText());
  assert.deepEqual((await store.list()).map((e) => e.file), ["Bom.srm"]);
  mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  store.watch(() => calls++);
  state.listener("rename", ".lh-0a1b2c3d4e5f.tmp");
  mock.timers.tick(1000);
  assert.equal(calls, 0);
});

/** An fs whose rename fails with `code` for the first `failures` calls; records each attempt with the (mocked) time. */
function flakyRenameFs(code, failures) {
  const attempts = [];
  const fake = {
    ...fs,
    promises: {
      ...fs.promises,
      rename: async (from, to) => {
        attempts.push(Date.now());
        if (attempts.length <= failures) throw Object.assign(new Error(`simulated ${code}`), { code });
        return fs.promises.rename(from, to);
      },
    },
  };
  return { fake, attempts };
}

/** Real I/O completes between event-loop turns; setImmediate is not mocked. */
const turn = () => new Promise((r) => setImmediate(r));

/**
 * Lets real I/O and microtasks run between fake-clock steps until `promise` settles (or 5 fake seconds pass).
 * Call with mock.timers already enabled for setTimeout and Date.
 */
async function drive(promise, attempts) {
  let settled = false;
  promise.then(() => (settled = true), () => (settled = true));
  for (let k = 0; k < 2000 && attempts.length === 0 && !settled; k++) await turn(); // the temp file is written with real I/O
  for (let elapsed = 0; !settled && elapsed < 5000; elapsed += 5) {
    for (let k = 0; k < 5; k++) await turn();
    mock.timers.tick(5);
  }
  for (let k = 0; k < 5; k++) await turn();
}

test("win32: a rename failing with EPERM/EBUSY/EACCES is retried with growing waits and then succeeds", async () => {
  for (const code of ["EPERM", "EBUSY", "EACCES"]) {
    const { fake, attempts } = flakyRenameFs(code, 3);
    const { root, store } = setup({ fsImpl: fake, platform: "win32" });
    fs.mkdirSync(root, { recursive: true });
    mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
    const p = store.write("Estudo.srm", "novo");
    await drive(p, attempts);
    assert.deepEqual(await p, { file: "Estudo.srm" }, code);
    assert.equal(attempts.length, 4, `${code}: 3 failures then success`);
    assert.equal(fs.readFileSync(path.join(root, "Estudo.srm"), "utf8"), "novo");
    mock.timers.reset();
  }
});

test("win32: after 6 retries the error is passed on, the temp file is removed, and the waits grow (about 1.5 s in all)", async () => {
  const { fake, attempts } = flakyRenameFs("EBUSY", Infinity);
  const { root, store } = setup({ fsImpl: fake, platform: "win32" });
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, "Estudo.srm"), "original");
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  const p = store.write("Estudo.srm", "novo");
  await drive(p, attempts);
  await assert.rejects(p, (e) => e.code === "EBUSY");
  assert.equal(attempts.length, 7, "1 attempt + 6 retries");
  const gaps = attempts.slice(1).map((t, i) => t - attempts[i]);
  for (let i = 1; i < gaps.length; i++) assert.ok(gaps[i] > gaps[i - 1], `waits grow: ${gaps}`);
  const total = attempts.at(-1) - attempts[0];
  assert.ok(total >= 1000 && total <= 2500, `total ${total} ms`);
  assert.equal(fs.readFileSync(path.join(root, "Estudo.srm"), "utf8"), "original");
  assert.deepEqual(files(root), ["Estudo.srm"], "no temp file is left");
});

test("other platforms and other errors are not retried", async () => {
  {
    const { fake, attempts } = flakyRenameFs("EPERM", Infinity);
    const { root, store } = setup({ fsImpl: fake, platform: "darwin" });
    fs.mkdirSync(root, { recursive: true });
    await assert.rejects(store.write("A.srm", "x"), (e) => e.code === "EPERM");
    assert.equal(attempts.length, 1);
  }
  {
    const { fake, attempts } = flakyRenameFs("ENOSPC", Infinity);
    const { root, store } = setup({ fsImpl: fake, platform: "win32" });
    fs.mkdirSync(root, { recursive: true });
    await assert.rejects(store.write("A.srm", "x"), (e) => e.code === "ENOSPC");
    assert.equal(attempts.length, 1);
  }
});

/** fs.watch that records every watcher created; `failNext` makes the next fs.watch call throw ENOENT. */
function recoveringFs() {
  const state = { watchers: [], failNext: 0 };
  const fake = {
    ...fs,
    watch(dir, ...rest) {
      if (state.failNext > 0) {
        state.failNext -= 1;
        throw Object.assign(new Error("no such folder"), { code: "ENOENT" });
      }
      const w = new EventEmitter();
      w.listener = rest.find((r) => typeof r === "function");
      w.closed = false;
      w.close = () => {
        w.closed = true;
      };
      state.watchers.push(w);
      return w;
    },
  };
  return { fake, state };
}

test("watch: a watcher error (folder deleted or replaced) closes it and watches again, retrying every second; changes are reported", async () => {
  const { fake, state } = recoveringFs();
  const { root, store } = setup({ fsImpl: fake });
  fs.mkdirSync(root, { recursive: true });
  mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  let calls = 0;
  const handle = store.watch(() => calls++);
  assert.equal(state.watchers.length, 1);
  state.failNext = 1; // the folder is gone at the first retry
  state.watchers[0].emit("error", Object.assign(new Error("EPERM"), { code: "EPERM" }));
  assert.equal(state.watchers[0].closed, true, "the broken watcher is closed");
  mock.timers.tick(1000);
  assert.equal(state.watchers.length, 1, "first retry failed");
  mock.timers.tick(1000);
  assert.equal(state.watchers.length, 2, "watching again");
  mock.timers.tick(300);
  assert.ok(calls >= 1, "the list is refreshed after recovering (its content may have changed)");
  const before = calls;
  state.watchers[1].listener("rename", "Novo.srm");
  mock.timers.tick(300);
  assert.equal(calls, before + 1, "the new watcher reports changes");
  handle.close();
  assert.equal(state.watchers[1].closed, true);
  state.watchers[1].emit("error", new Error("late"));
  mock.timers.tick(5000);
  assert.equal(state.watchers.length, 2, "closed: no more retries");
});
