"use strict";
// desktop/lib/open-requests.js: .srm files handed to the app by the OS (double-click, argv, second instance, open-file).
const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { lazy } = require("./helpers/lazy");
const { mkTmp, cleanupTmp, sermonText } = require("./helpers/tmp");

const O = lazy("desktop/lib/open-requests.js");

afterEach(cleanupTmp);

test("extractFileArgs: existing .srm files only; the executable, the app path, flags, other files and missing paths are ignored", () => {
  const dir = mkTmp();
  const a = path.join(dir, "Um sermão.srm");
  const b = path.join(dir, "MAIUSCULO.SRM");
  fs.writeFileSync(a, sermonText());
  fs.writeFileSync(b, sermonText());
  fs.writeFileSync(path.join(dir, "notas.txt"), "x");
  fs.mkdirSync(path.join(dir, "pasta.srm"));
  const argv = ["/Applications/Lighthouse Sermons.app/Contents/MacOS/Lighthouse Sermons", ".", "--inspect=9229", "--lang=pt-BR", "-psn_0_12345", a, path.join(dir, "notas.txt"), path.join(dir, "falta.srm"), path.join(dir, "pasta.srm"), b];
  assert.deepEqual(O.extractFileArgs(argv), [a, b]);
});

test("extractFileArgs: relative paths resolve against cwd; duplicates are dropped", () => {
  const dir = mkTmp();
  fs.writeFileSync(path.join(dir, "rel.srm"), sermonText());
  assert.deepEqual(O.extractFileArgs(["exe", "rel.srm", path.join(dir, "rel.srm")], { cwd: dir }), [path.join(dir, "rel.srm")]);
});

test("extractFileArgs: files over 1 MiB are ignored; a flag that looks like a file is ignored", () => {
  const dir = mkTmp();
  const big = path.join(dir, "grande.srm");
  fs.writeFileSync(big, Buffer.alloc(1048577, 0x20));
  fs.writeFileSync(path.join(dir, "--x.srm"), sermonText());
  assert.deepEqual(O.extractFileArgs(["exe", big, "--x.srm"], { cwd: dir }), []);
  assert.deepEqual(O.extractFileArgs([]), []);
  assert.deepEqual(O.extractFileArgs(undefined), []);
});

test("readTextLimited: reads UTF-8 text up to the limit", async () => {
  const dir = mkTmp();
  const file = path.join(dir, "a.srm");
  fs.writeFileSync(file, "Graça 🙏");
  assert.equal(await O.readTextLimited(file), "Graça 🙏");
  fs.writeFileSync(file, Buffer.alloc(1048576, 0x20));
  assert.equal((await O.readTextLimited(file)).length, 1048576);
});

test("readTextLimited: rejects E_TOO_LARGE over the limit and E_NOT_A_FILE for a folder", async () => {
  const dir = mkTmp();
  const file = path.join(dir, "a.srm");
  fs.writeFileSync(file, "x".repeat(101));
  await assert.rejects(O.readTextLimited(file, { maxBytes: 100 }), (e) => e.code === "E_TOO_LARGE");
  await assert.rejects(O.readTextLimited(dir), (e) => e.code === "E_NOT_A_FILE");
});

test("readTextLimited: does not trust the size from stat (a file that grows after stat still cannot exceed the limit)", async () => {
  const dir = mkTmp();
  const file = path.join(dir, "cresce.srm");
  fs.writeFileSync(file, "x".repeat(5000));
  const lying = {
    ...fs,
    promises: {
      ...fs.promises,
      stat: async (p) => Object.assign(await fs.promises.stat(p), { size: 10 }),
      lstat: async (p) => Object.assign(await fs.promises.lstat(p), { size: 10 }),
    },
  };
  await assert.rejects(O.readTextLimited(file, { maxBytes: 100, fs: lying }), (e) => e.code === "E_TOO_LARGE");
});
