"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { readIndexHtml } = require("./helpers/load-core");

const html = readIndexHtml();

const CSP =
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src 'self'; img-src data: 'self'; connect-src https://www.googleapis.com; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'">`;

const SCRIPT_OPEN_TAGS = [
  '<script type="application/json" id="example-sermon">',
  '<script type="application/json" id="example-sermon-en">',
  '<script id="pulpit-core">',
  '<script id="pulpit-boot">',
  '<script id="pulpit-ui">',
];

function metaTags() {
  return [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => {
    const attrs = {};
    for (const a of m[0].matchAll(/([a-zA-Z-]+)\s*=\s*"([^"]*)"/g)) attrs[a[1].toLowerCase()] = a[2];
    return { raw: m[0], ...attrs };
  });
}
const metaByName = (name) => metaTags().find((m) => m.name === name);

test("[N-13.2] none of the forbidden tokens appears anywhere in index.html, comments and strings included", () => {
  const forbidden = [
    "innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", "eval(", "new Function", "srcdoc",
    "javascript:", "fetch(", "XMLHttpRequest", "sendBeacon", "WebSocket", "EventSource", "import(",
    "http://", "https://", "url(", "@import", "<iframe", "<object", "<embed", '<link rel="stylesheet"', "src=",
  ];
  // Link previews need absolute URLs: only the og:url and og:image metas of the Pages site may use https://.
  const og = /<meta property="og:(?:url|image)" content="https:\/\/thalesgsn\.github\.io\/lighthouse-app\/[^"<>]*">/g;
  // Google Drive (opt-in): only the sign-in page, the API base and the drive.file scope, and one fetch( in driveFetch.
  const drive = [
    "https://accounts.google.com/o/oauth2/v2/auth\"", "https://www.googleapis.com/auth/drive.file\"",
    "https://www.googleapis.com/\"", "connect-src https://www.googleapis.com;",
  ];
  // The OpenDyslexic faces are the only url(, each a same-origin file under fonts/.
  const fontData = /url\(fonts\/opendyslexic-(?:400|700)\.woff2\)/g;
  assert.equal((html.match(fontData) || []).length, 2, "the two OpenDyslexic faces");
  const withoutOg = html.replace(og, "").replace(fontData, "");
  assert.equal(html.length - withoutOg.length > 0, true, "the Open Graph metas are present");
  let scanned = withoutOg;
  for (const allowed of drive) {
    assert.equal(scanned.split(allowed).length - 1, 1, `exactly one ${allowed}`);
    scanned = scanned.replace(allowed, "");
  }
  assert.equal(scanned.split("fetch(").length - 1, 1, "exactly one fetch( (driveFetch)");
  assert.ok(/async function driveFetch\(path, init = \{\}\) \{[^]*?await fetch\(core\.DRIVE\.apiBase \+ path,/.test(scanned), "the fetch( is driveFetch's, on DRIVE.apiBase");
  scanned = scanned.replace("fetch(", "");
  const found = forbidden.filter((t) => scanned.includes(t));
  assert.deepEqual(found, []);
});

test("[E-2.6][N-13.2] the paste path never parses HTML: insertHTML, text/html, DOMParser and createContextualFragment are absent (PLAN-editor 4.4)", () => {
  assert.ok(html.length > 0, "index.html is readable");
  const forbidden = ["insertHTML", "text/html", "DOMParser", "createContextualFragment"];
  assert.deepEqual(forbidden.filter((t) => html.includes(t)), []);
});

test("[N-13.2] there are no inline event-handler attributes", () => {
  assert.equal(/<[^>]*\son[a-z]+\s*=/i.test(html), false);
});

test("[N-13.4] the Content Security Policy meta is exact and comes before the first <script", () => {
  const at = html.indexOf(CSP);
  assert.ok(at >= 0, "the exact CSP meta is present");
  const firstScript = html.indexOf("<script");
  assert.ok(firstScript >= 0 && at < firstScript, "CSP precedes every script");
});

// The two example blocks are data (the Portuguese and the English example); the three others are the code of PLAN 3.1.
test("[N-1.2][N-1.3] exactly five script elements, with the PLAN 3.1 opening tags plus the English example, in order; no src, no module", () => {
  const opens = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
  assert.deepEqual(opens, SCRIPT_OPEN_TAGS);
  assert.equal((html.match(/<\/script/g) || []).length, 5, "no </script inside a block");
  assert.ok(!/type="module"/.test(html));
  assert.ok(!/<link\b[^>]*rel="stylesheet"/i.test(html));
});

test("[N-6.3] pulpit-boot comes before the first <style (no flash)", () => {
  const boot = html.indexOf('<script id="pulpit-boot">');
  const style = html.indexOf("<style");
  assert.ok(boot >= 0, "boot block present");
  assert.ok(style >= 0, "a <style> block is present");
  assert.ok(boot < style);
});

test("[N-8.1] the only @font-face rules are OpenDyslexic's, regular and bold, served from fonts/ next to the page", () => {
  const faces = [...html.matchAll(/@font-face \{([^}]*)\}/g)].map((m) => m[1]);
  assert.equal(faces.length, 2);
  faces.forEach((face, i) => {
    assert.ok(face.includes('font-family: "OpenDyslexic";'));
    assert.ok(face.includes(`font-weight: ${[400, 700][i]};`));
    assert.ok(face.includes(`src: url(fonts/opendyslexic-${[400, 700][i]}.woff2) format("woff2");`));
  });
  const dir = path.join(__dirname, "..", "..", "app", "fonts");
  for (const file of ["opendyslexic-400.woff2", "opendyslexic-700.woff2", "OpenDyslexic-OFL.txt"]) assert.ok(fs.existsSync(path.join(dir, file)), file);
  assert.equal(fs.readFileSync(path.join(dir, "opendyslexic-400.woff2")).subarray(0, 4).toString("latin1"), "wOF2");
});

test("[N-1.2] the ui script is the last element of the body", () => {
  const ui = html.indexOf('<script id="pulpit-ui">');
  const body = html.indexOf("<body");
  assert.ok(ui > body && body > 0, "pulpit-ui is inside <body>");
  assert.equal(html.slice(html.lastIndexOf("</script>")).replace(/\s+/g, ""), "</script></body></html>");
});

test("[R-9.4][R-9.6] the original head metas are present: viewport, apple and mobile capable, status bar, theme-color", () => {
  assert.equal(metaByName("viewport")?.content, "width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no");
  assert.equal(metaByName("apple-mobile-web-app-capable")?.content, "yes");
  assert.equal(metaByName("mobile-web-app-capable")?.content, "yes");
  assert.equal(metaByName("apple-mobile-web-app-status-bar-style")?.content, "black-translucent");
  assert.equal(metaByName("theme-color")?.content, "#0e0f11");
});

test("[R-2.4][N-1.6] <html lang=pt-BR>, the exact <title>, the charset and the data: favicon", () => {
  assert.match(html, /<html lang="pt-BR">/);
  assert.ok(html.includes("<title>Lighthouse app</title>"));
  assert.ok(html.includes('<meta charset="utf-8">'));
  assert.match(html, /<link rel="icon" type="image\/png" sizes="180x180" href="data:image\/png;base64,[A-Za-z0-9+\/=]+">/);
  assert.match(html, /<link rel="apple-touch-icon" href="data:image\/png;base64,[A-Za-z0-9+\/=]+">/);
  assert.ok(html.trimStart().startsWith("<!DOCTYPE html>"));
});

test("[R-2.1] the body starts as the cover in the presenter view", () => {
  assert.match(html, /<body class="on-capa" data-view="presenter">/);
});

test("[N-1.7] the app links its manifest; the manifest makes it installable with its own icons", () => {
  const app = path.resolve(__dirname, "../../app");
  assert.ok(html.includes('<link rel="manifest" href="manifest.webmanifest">'));
  const manifest = JSON.parse(fs.readFileSync(path.join(app, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.name, "Lighthouse app");
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.display, "standalone");
  const sizes = manifest.icons.map((i) => `${i.sizes}:${i.purpose}`);
  for (const want of ["192x192:any", "512x512:any", "512x512:maskable"]) assert.ok(sizes.includes(want), want);
  for (const icon of [...manifest.icons, ...manifest.screenshots]) {
    const file = path.resolve(app, icon.src);
    const png = fs.readFileSync(file);
    const [w, h] = icon.sizes.split("x").map(Number);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [w, h], `${icon.src} is ${icon.sizes}`);
  }
  assert.match(html, /function registerServiceWorker\(\) \{[^]*?navigator\.serviceWorker\.register\("sw\.js"\)/);
  assert.ok(fs.existsSync(path.join(app, "sw.js")));
});
