"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { readIndexHtml, readSources, jsFiles, APP } = require("./helpers/load-core");

const html = readIndexHtml();

const CSP =
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src data: 'self'; connect-src 'self' https://www.googleapis.com; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'">`;

const css = fs.readFileSync(path.join(APP, "css", "index.css"), "utf8");
const sources = readSources(); // every module under app/js

function metaTags() {
  return [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => {
    const attrs = {};
    for (const a of m[0].matchAll(/([a-zA-Z-]+)\s*=\s*"([^"]*)"/g)) attrs[a[1].toLowerCase()] = a[2];
    return { raw: m[0], ...attrs };
  });
}
const metaByName = (name) => metaTags().find((m) => m.name === name);

test("[N-13.2] none of the forbidden tokens appears anywhere in index.html, the CSS or the modules, comments and strings included", () => {
  const forbidden = [
    "innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", "eval(", "new Function", "srcdoc",
    "javascript:", "fetch(", "XMLHttpRequest", "sendBeacon", "WebSocket", "EventSource", "import(",
    "http://", "https://", "url(", "@import", "<iframe", "<object", "<embed", '<link rel="stylesheet"', "src=",
  ];
  // Link previews need absolute URLs: only the og:url and og:image metas of the Pages site may use https://.
  const og = /<meta property="og:(?:url|image)" content="https:\/\/thalesgsn\.github\.io\/lighthouse-app\/[^"<>]*">/g;
  // The page's own files: the entry module and the stylesheet.
  const own = ['<script type="module" src="js/boot.js"></script>', '<link rel="stylesheet" href="css/index.css">'];
  // The web banner that points to the desktop app's releases (a link the visitor clicks; the app never requests it).
  const release = 'href="https://github.com/ThalesGSN/lighthouse-app/releases/latest"';
  // The chatbots the "Gerar slides com IA" buttons open in a new tab (links the visitor clicks; never requested by the app).
  const chatbots = ['base: "https://claude.ai/new"', 'base: "https://chatgpt.com/"', 'base: "https://copilot.microsoft.com/"'];
  // Google Drive (opt-in): only the sign-in page, the API base and the drive.file scope, and one fetch( in driveFetch.
  const drive = [
    "https://accounts.google.com/o/oauth2/v2/auth\"", "https://www.googleapis.com/auth/drive.file\"",
    "https://www.googleapis.com/\"", "connect-src 'self' https://www.googleapis.com;",
  ];
  // The OpenDyslexic faces are the only url(, each a same-origin file under fonts/.
  const fontData = /url\(\.\.\/fonts\/opendyslexic-(?:400|700)\.woff2\)/g;
  assert.equal((css.match(fontData) || []).length, 2, "the two OpenDyslexic faces");
  let scanned = (html.replace(og, "") + "\n" + css.replace(fontData, "") + "\n" + sources);
  assert.ok(html.replace(og, "").length < html.length, "the Open Graph metas are present");
  for (const allowed of [...own, release, ...chatbots, ...drive]) {
    assert.equal(scanned.split(allowed).length - 1, 1, `exactly one ${allowed}`);
    scanned = scanned.replace(allowed, "");
  }
  // Three requests exist: Google Drive's (driveFetch) and the app's own language file and example sermon (i18n.js). Two dynamic import( calls, both of the app's own modules: boot.js (main.js) and lazy.js (its chunks).
  assert.equal(scanned.split("fetch(").length - 1, 3, "exactly three fetch( (driveFetch, the language file and the example)");
  assert.ok(/async function driveFetch\(path, init = \{\}\) \{[^]*?await fetch\(DRIVE\.apiBase \+ path,/.test(scanned), "one fetch( is driveFetch's, on DRIVE.apiBase");
  assert.ok(/await fetch\(new URL\(`\.\.\/i18n\/\$\{FILES\[language\]\}\.json`, import\.meta\.url\)\)/.test(scanned), "the other fetch( is the language file, next to the modules");
  assert.ok(/await fetch\(new URL\(`\.\.\/assets\/examples\/\$\{file\}\.json`, import\.meta\.url\)\)/.test(scanned), "the third fetch( is the example sermon, next to the modules");
  scanned = scanned.replace(/await fetch\(new URL\(`\.\.\/assets\/examples\/\$\{file\}\.json`, import\.meta\.url\)\)/, "");
  scanned = scanned.replace(/await fetch\(DRIVE\.apiBase \+ path,/, "").replace(/await fetch\(new URL\(`\.\.\/i18n\/\$\{FILES\[language\]\}\.json`, import\.meta\.url\)\)/, "");
  assert.equal(scanned.split("import(").length - 1, 2, "exactly two import( (the entry and the chunk loader)");
  assert.ok(scanned.includes('await import("./main.js")'), "one import( is boot.js loading main.js");
  assert.ok(/CHUNKS\[chunk\]\.map\(\(path\) => import\(path\)\)/.test(scanned), "the import( is lazy.js's, over its fixed CHUNKS list");
  scanned = scanned.replace("import(path)", "").replace('import("./main.js")', "");
  const found = forbidden.filter((t) => scanned.includes(t));
  assert.deepEqual(found, []);
});

test("[E-2.6][N-13.2] the paste path never parses HTML: insertHTML, text/html, DOMParser and createContextualFragment are absent (PLAN-editor 4.4)", () => {
  assert.ok(html.length > 0 && sources.length > 0, "the page and its modules are readable");
  const forbidden = ["insertHTML", "text/html", "DOMParser", "createContextualFragment"];
  assert.deepEqual(forbidden.filter((t) => html.includes(t) || sources.includes(t)), []);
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

// The page runs one script (the entry module) and one stylesheet; everything else is imported from same-origin files.
test("[N-1.2][N-1.3] one script element, the entry module, with a src; no inline script or style; one stylesheet", () => {
  const opens = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
  assert.deepEqual(opens, ['<script type="module" src="js/boot.js">']);
  assert.equal((html.match(/<\/script/g) || []).length, 1);
  assert.ok(!/<style\b/i.test(html), "no inline <style>");
  assert.deepEqual([...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/gi)].map((m) => m[0]), ['<link rel="stylesheet" href="css/index.css">']);
  for (const m of html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)) assert.ok(fs.existsSync(path.join(APP, m[1])), `${m[1]} exists`);
  assert.ok(html.indexOf("<script") < html.indexOf("</head>"), "the entry module is in the head");
});

test("[N-6.3] the page stays hidden until it has rendered (no flash): data-booting, its CSS rule, and boot.js lifting it", () => {
  assert.match(html, /<html lang="pt-BR" data-booting>/);
  assert.ok(css.includes("html[data-booting] body { visibility: hidden; }"));
  assert.ok(fs.readFileSync(path.join(APP, "js", "boot.js"), "utf8").includes('removeAttribute("data-booting")'));
});

test("[N-8.1] the only @font-face rules are OpenDyslexic's, regular and bold, served from fonts/ next to the page", () => {
  const faces = [...css.matchAll(/@font-face \{([^}]*)\}/g)].map((m) => m[1]);
  assert.equal(faces.length, 2);
  faces.forEach((face, i) => {
    assert.ok(face.includes('font-family: "OpenDyslexic";'));
    assert.ok(face.includes(`font-weight: ${[400, 700][i]};`));
    assert.ok(face.includes(`src: url(../fonts/opendyslexic-${[400, 700][i]}.woff2) format("woff2");`));
  });
  const dir = path.join(__dirname, "..", "..", "app", "fonts");
  for (const file of ["opendyslexic-400.woff2", "opendyslexic-700.woff2", "OpenDyslexic-OFL.txt"]) assert.ok(fs.existsSync(path.join(dir, file)), file);
  assert.equal(fs.readFileSync(path.join(dir, "opendyslexic-400.woff2")).subarray(0, 4).toString("latin1"), "wOF2");
});

test("[N-1.2] the body holds no script: the page ends with its markup", () => {
  assert.ok(!html.slice(html.indexOf("<body")).includes("<script"));
  assert.equal(html.slice(html.lastIndexOf("</section>")).replace(/\s+/g, ""), "</section></body></html>");
});

test("[R-9.4][R-9.6] the original head metas are present: viewport, apple and mobile capable, status bar, theme-color", () => {
  assert.equal(metaByName("viewport")?.content, "width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no");
  assert.equal(metaByName("apple-mobile-web-app-capable")?.content, "yes");
  assert.equal(metaByName("mobile-web-app-capable")?.content, "yes");
  assert.equal(metaByName("apple-mobile-web-app-status-bar-style")?.content, "black-translucent");
  assert.equal(metaByName("theme-color")?.content, "#0e0f11");
});

test("[R-2.4][N-1.6] <html lang=pt-BR>, the exact <title>, the charset and the data: favicon", () => {
  assert.match(html, /<html lang="pt-BR" data-booting>/);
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
  assert.match(sources, /function registerServiceWorker\(\) \{[^]*?navigator\.serviceWorker\.register\("sw\.js"\)/);
  assert.ok(fs.existsSync(path.join(app, "sw.js")));
});
