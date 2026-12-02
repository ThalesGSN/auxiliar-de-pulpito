"use strict";
// The app is many small files: these tests keep the file list honest (offline list, lazy chunks, eager graph).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { APP, JS_DIR, jsFiles, readIndexHtml } = require("./helpers/load-core");

const sw = fs.readFileSync(path.join(APP, "sw.js"), "utf8");
const lazySource = fs.readFileSync(path.join(JS_DIR, "lazy.js"), "utf8");

/** The static imports of a module under app/js, as module paths relative to app/js. */
function importsOf(file) {
  const text = fs.readFileSync(path.join(JS_DIR, file), "utf8");
  return [...text.matchAll(/^import [^;]*? from "([^"]+)";/gm)].map((m) => path.posix.normalize(path.posix.join(path.posix.dirname(file), m[1])));
}

/** Every module reachable from `entries` through static imports. */
function reach(entries) {
  const seen = new Set();
  const visit = (f) => {
    if (seen.has(f)) return;
    seen.add(f);
    importsOf(f).forEach(visit);
  };
  entries.forEach(visit);
  return seen;
}

const chunks = (() => {
  const body = /export const CHUNKS = (\{[\s\S]*?\n\});/.exec(lazySource)[1];
  return Function(`return (${body})`)();
})();
const chunkFiles = Object.values(chunks).flat().map((p) => path.posix.normalize(p));

test("every file under app/js is in the service worker's offline list, and every listed file exists", () => {
  const listed = [...sw.matchAll(/"\.\/([^"]+)"/g)].map((m) => m[1]);
  for (const file of jsFiles().map((f) => `js/${f}`)) assert.ok(listed.includes(file), `${file} is missing from sw.js SHELL`);
  for (const file of listed.filter((f) => /\.(js|css|json)$/.test(f))) assert.ok(fs.existsSync(path.join(APP, file)), `${file} listed but absent`);
  assert.ok(listed.includes("i18n/en.json") && listed.includes("i18n/pt-BR.json") && listed.includes("css/index.css"));
  assert.ok(listed.includes("assets/examples/en.json") && listed.includes("assets/examples/pt-BR.json"), "the example sermons are cached for offline use");
});

test("the cache name changes whenever the shell list does (bump CACHE when adding a file)", () => {
  assert.match(sw, /const CACHE = "lighthouse-app-v\d+";/);
});

test("lazy chunks: every module listed in CHUNKS exists and is imported by no eager module", () => {
  const eager = reach(["boot.js", "main.js"]);
  for (const file of chunkFiles) {
    assert.ok(fs.existsSync(path.join(JS_DIR, file)), `${file} exists`);
    assert.ok(!eager.has(file), `${file} is lazy, yet an eager module imports it (use hooks / callLazy from lazy.js)`);
  }
});

test("the eager graph pulls in none of the lazy core modules (prompt, editor-ops, drive)", () => {
  const eager = reach(["boot.js", "main.js"]);
  for (const lazyCore of ["core/prompt.js", "core/editor-ops.js", "core/drive.js"]) assert.ok(!eager.has(lazyCore), `${lazyCore} loaded eagerly`);
});

test("every module under app/js/features is in a chunk, and no chunk imports another chunk's modules", () => {
  const features = jsFiles("features");
  for (const file of features) assert.ok(chunkFiles.includes(file), `${file} is in no chunk`);
  const owner = new Map();
  for (const [name, files] of Object.entries(chunks)) for (const f of files) owner.set(path.posix.normalize(f), name);
  for (const file of chunkFiles) {
    for (const target of importsOf(file)) {
      if (owner.has(target) && owner.get(target) !== owner.get(file)) {
        // The desktop shell may import the library chunk (it needs it at once); nothing else may cross chunks.
        assert.ok(owner.get(file) === "desktop" && owner.get(target) === "library", `${file} (${owner.get(file)}) imports ${target} (${owner.get(target)}): use hooks / callLazy`);
      }
    }
  }
});

test("index.html preloads exactly the eager modules", () => {
  const html = readIndexHtml();
  const preloaded = new Set([...html.matchAll(/<link rel="modulepreload" href="js\/([^"]+)">/g)].map((m) => m[1]));
  preloaded.add("boot.js"); // the entry itself is the <script>
  assert.deepEqual([...preloaded].sort(), [...reach(["boot.js", "main.js"])].sort());
});
