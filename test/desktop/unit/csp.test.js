"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { lazy, ROOT } = require("./helpers/lazy");

const C = lazy("desktop/lib/csp.js");

const html = fs.readFileSync(path.join(ROOT, "app", "index.html"), "utf8");

/** Expected hashes, computed here from the page itself so the test survives edits to the scripts. */
function expectedHashes(page) {
  return [...page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
    .filter((m) => !/type="application\/json"/.test(m[1]))
    .map((m) => `'sha256-${crypto.createHash("sha256").update(m[2], "utf8").digest("base64")}'`);
}
const metaCsp = (page) => /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(page)[1];

test("scriptHashes: one sha256 per executable inline script of app/index.html, in order (not the JSON blocks)", () => {
  const want = expectedHashes(html);
  assert.equal(want.length, 3, "pulpit-core, pulpit-boot, pulpit-ui");
  assert.deepEqual(C.scriptHashes(html), want);
});

test("buildDesktopCsp: the meta policy with script-src hashes instead of 'unsafe-inline'", () => {
  const meta = metaCsp(html);
  assert.ok(meta.includes("script-src 'unsafe-inline';"));
  const want = meta.replace("script-src 'unsafe-inline'", `script-src ${expectedHashes(html).join(" ")}`);
  const got = C.buildDesktopCsp(html);
  assert.equal(got, want);
  const scriptSrc = got.split(";").map((d) => d.trim()).find((d) => d.startsWith("script-src"));
  assert.ok(!scriptSrc.includes("unsafe-inline"));
  assert.ok(!scriptSrc.includes("unsafe-eval"));
  assert.ok(got.includes("style-src 'unsafe-inline'"), "inline styles are still needed");
  assert.ok(got.includes("default-src 'none'"));
  assert.ok(got.includes("connect-src https://www.googleapis.com"));
});

test("buildDesktopCsp follows edits: a changed script changes its hash", () => {
  const edited = html.replace('<script id="pulpit-boot">', '<script id="pulpit-boot">/*x*/');
  assert.notEqual(C.buildDesktopCsp(edited), C.buildDesktopCsp(html));
  assert.deepEqual(C.scriptHashes(edited), expectedHashes(edited));
});

test("buildDesktopCsp works on a small page and throws without a CSP meta", () => {
  const page =
    `<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">` +
    `<script type="application/json" id="d">{"a":1}</script><script id="s">let a = 1;</script></head><body></body></html>`;
  const h = `'sha256-${crypto.createHash("sha256").update("let a = 1;").digest("base64")}'`;
  assert.equal(C.buildDesktopCsp(page), `default-src 'none'; script-src ${h}; style-src 'unsafe-inline'`);
  assert.throws(() => C.buildDesktopCsp("<html><script>1</script></html>"));
});

test("buildDesktopCsp fails closed: a policy without script-src 'unsafe-inline' to replace throws", () => {
  const page = (policy) => `<html><head><meta http-equiv="Content-Security-Policy" content="${policy}"><script id="s">1</script></head></html>`;
  assert.throws(() => C.buildDesktopCsp(page("default-src 'none'; style-src 'unsafe-inline'")), "no script-src at all");
  assert.throws(() => C.buildDesktopCsp(page("default-src 'none'; script-src 'self'")), "script-src without 'unsafe-inline'");
  assert.throws(() => C.buildDesktopCsp(page("default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'")), "other script sources would survive");
  assert.throws(() => C.buildDesktopCsp(page("default-src 'none'; script-src-elem 'unsafe-inline'; script-src 'self'")), "only script-src-elem");
});

test("buildDesktopCsp: a page with no executable script still gets a hash-only (no 'unsafe-inline') script-src or throws", () => {
  const page = `<html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'"><script type="application/json" id="d">{}</script></head></html>`;
  let out;
  try {
    out = C.buildDesktopCsp(page);
  } catch {
    return; // throwing is fine
  }
  assert.ok(!/script-src[^;]*unsafe-inline/.test(out), out);
});
