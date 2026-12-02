"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { lazy, ROOT } = require("./helpers/lazy");

const C = lazy("desktop/lib/csp.js");

const html = fs.readFileSync(path.join(ROOT, "app", "index.html"), "utf8");
const metaCsp = (page) => /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(page)[1];
const page = (policy, body = "") => `<html><head><meta http-equiv="Content-Security-Policy" content="${policy}">${body}</head></html>`;

test("app/index.html has no inline script: every script is a same-origin file", () => {
  assert.deepEqual(C.inlineScripts(html), []);
  assert.ok(/<script type="module" src="js\/boot\.js"><\/script>/.test(html));
});

test("buildDesktopCsp returns the page's own policy: script-src 'self', no 'unsafe-inline' for scripts", () => {
  const got = C.buildDesktopCsp(html);
  assert.equal(got, metaCsp(html));
  const scriptSrc = got.split(";").map((d) => d.trim()).find((d) => d.startsWith("script-src"));
  assert.equal(scriptSrc, "script-src 'self'");
  assert.ok(got.includes("default-src 'none'"));
  assert.ok(got.includes("connect-src 'self' https://www.googleapis.com"));
});

test("buildDesktopCsp fails closed: an inline script, or a script-src that is not exactly 'self', throws", () => {
  const ok = "default-src 'none'; script-src 'self'";
  assert.equal(C.buildDesktopCsp(page(ok, '<script type="application/json" id="d">{}</script><script src="a.js"></script>')), ok);
  assert.throws(() => C.buildDesktopCsp(page(ok, "<script>1</script>")), "an inline script");
  assert.throws(() => C.buildDesktopCsp(page("default-src 'none'")), "no script-src at all");
  assert.throws(() => C.buildDesktopCsp(page("default-src 'none'; script-src 'unsafe-inline'")), "'unsafe-inline'");
  assert.throws(() => C.buildDesktopCsp(page("default-src 'none'; script-src 'self' 'unsafe-eval'")), "other sources");
  assert.throws(() => C.buildDesktopCsp(page("default-src 'none'; script-src-elem 'unsafe-inline'; script-src 'self'")), "script-src-elem");
  assert.throws(() => C.buildDesktopCsp("<html><script>1</script></html>"), "no meta");
});
