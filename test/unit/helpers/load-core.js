"use strict";
// Loads the pure-logic core (PulpitCore) out of index.html (PLAN.md 3.3).
// The core is evaluated ONCE in this realm (never in a new context), because
// cross-realm objects break assert.deepStrictEqual.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const INDEX_PATH = path.join(ROOT, "app", "index.html");

function readIndexHtml() {
  try {
    return fs.readFileSync(INDEX_PATH, "utf8");
  } catch {
    return "";
  }
}

function extractCoreSource(html = readIndexHtml()) {
  const m = /<script id="pulpit-core">([\s\S]*?)<\/script>/.exec(html);
  return m ? m[1] : "";
}

let cached;

/** Returns globalThis.PulpitCore, or {} when it is missing (so tests fail one by one). */
function loadCore() {
  if (cached) return cached;
  const code = extractCoreSource();
  if (code.trim() !== "") {
    vm.runInThisContext(code, { filename: "index.html#pulpit-core" });
  }
  cached = globalThis.PulpitCore ?? {};
  return cached;
}

/** Raw text of the <script ... id="<id>"> element, or "" when absent. */
function readBlock(id, html = readIndexHtml()) {
  const re = new RegExp('<script\\b[^>]*\\bid="' + id + '"[^>]*>([\\s\\S]*?)</script>');
  const m = re.exec(html);
  return m ? m[1] : "";
}

module.exports = { loadCore, readBlock, readIndexHtml, extractCoreSource, ROOT, INDEX_PATH };
