"use strict";
// Loads the pure-logic core (app/js/core, ES modules) and reads the app's source files for the static tests.
// The core is required once in this realm (Node loads ES modules synchronously through require), so objects it returns
// work with assert.deepStrictEqual.
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const APP = path.join(ROOT, "app");
const INDEX_PATH = path.join(APP, "index.html");
const JS_DIR = path.join(APP, "js");

function readIndexHtml() {
  try {
    return fs.readFileSync(INDEX_PATH, "utf8");
  } catch {
    return "";
  }
}

/** Every file under `dir` (recursive), sorted, as paths relative to `dir` with "/" separators. */
function listFiles(dir = JS_DIR) {
  const out = [];
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(path.relative(dir, full).split(path.sep).join("/"));
    }
  };
  walk(dir);
  return out.sort();
}

const jsFiles = (sub = "") => listFiles(path.join(JS_DIR, sub)).filter((f) => f.endsWith(".js")).map((f) => path.posix.join(sub, f));

/** The text of every module under app/js (or app/js/<sub>), concatenated: for tests that scan the source. */
function readSources(sub = "") {
  return jsFiles(sub).map((f) => fs.readFileSync(path.join(JS_DIR, f), "utf8")).join("\n");
}

/** The pure-logic core's source (app/js/core), without the test-only barrel. */
const readCoreSource = () => readSources("core").replace(/^\/\/ The full former PulpitCore API[\s\S]*$/m, "");

/** The language file (app/i18n/<file>.json): { messages }. */
const readExample = (file) => JSON.parse(fs.readFileSync(path.join(APP, "assets", "examples", `${file}.json`), "utf8"));
const readI18n = (file) => JSON.parse(fs.readFileSync(path.join(APP, "i18n", `${file}.json`), "utf8"));

let cached;

/** The former PulpitCore API in one frozen object, or {} when it cannot be loaded (so tests fail one by one). */
function loadCore() {
  if (cached) return cached;
  try {
    cached = require(path.join(JS_DIR, "core", "index.js")).core;
    // t() looks texts up in the language files the app loads at start (one of them); the tests load both here, once.
    const locale = require(path.join(JS_DIR, "core", "locale.js"));
    locale.setMessages(readI18n("pt-BR").messages, "pt");
    locale.setMessages(readI18n("en").messages, "en");
  } catch (e) {
    console.error("core failed to load:", e);
    cached = {};
  }
  return cached;
}

module.exports = { loadCore, readIndexHtml, readSources, readCoreSource, readI18n, readExample, listFiles, jsFiles, ROOT, APP, JS_DIR, INDEX_PATH };
