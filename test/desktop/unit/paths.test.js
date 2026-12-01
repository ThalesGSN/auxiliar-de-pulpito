"use strict";
const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { lazy } = require("./helpers/lazy");
const { mkTmp, cleanupTmp } = require("./helpers/tmp");

const P = lazy("desktop/lib/paths.js");

afterEach(cleanupTmp);

/** Asserts that resolveLibraryFile refuses `name` with E_LIBRARY_PATH. */
function refuses(root, name, why) {
  assert.throws(() => P.resolveLibraryFile(root, name), (e) => e && e.code === "E_LIBRARY_PATH", why || JSON.stringify(name));
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

test("constants: folder name, 1 MiB cap, app origin, releases url", () => {
  assert.equal(P.FOLDER_NAME, "Lighthouse Sermons");
  assert.equal(P.MAX_FILE_BYTES, 1048576);
  assert.equal(P.APP_ORIGIN, "app://lighthouse");
  assert.equal(P.RELEASES_URL, "https://github.com/ThalesGSN/lighthouse-app/releases/latest");
});

// ---------------------------------------------------------------------------
// sanitizeFilename
// ---------------------------------------------------------------------------

test("sanitizeFilename: a table of titles and their file names", () => {
  const table = [
    ["Estudo A", "Estudo A"],
    ["Sermão de Páscoa: ressurreição", "Sermão de Páscoa ressurreição"],
    ["Fé, esperança & amor (1 Co 13)", "Fé, esperança & amor (1 Co 13)"],
    ["Graça 🙏 e verdade", "Graça 🙏 e verdade"],
    ['a<b>c:d"e/f\\g|h?i*j', "abcdefghij"],
    ["linha\nnova\ttab\u0000nul\u007f", "linhanovatabnul"],
    ["  muitos    espaços  ", "muitos espaços"],
    ["...oculto", "oculto"],
    ["termina com pontos...", "termina com pontos"],
    ["termina com espaço e ponto . ", "termina com espaço e ponto"],
    ["Jo 3.16", "Jo 3.16"],
    ["O'Brien #1 - parte 2", "O'Brien #1 - parte 2"],
  ];
  for (const [title, want] of table) assert.equal(P.sanitizeFilename(title), want, JSON.stringify(title));
});

test("sanitizeFilename: decomposed accents become NFC", () => {
  const decomposed = "Serma\u0303o"; // a + combining tilde
  const out = P.sanitizeFilename(decomposed);
  assert.equal(out, "Sermão");
  assert.equal(out, out.normalize("NFC"));
});

test("sanitizeFilename: Windows reserved names get a trailing underscore, in any case", () => {
  const table = [
    ["CON", "CON_"],
    ["con", "con_"],
    ["Nul", "Nul_"],
    ["PRN", "PRN_"],
    ["aux", "aux_"],
    ["COM1", "COM1_"],
    ["com9", "com9_"],
    ["LPT1", "LPT1_"],
    ["lpt9", "lpt9_"],
    ["nul.backup", "nul.backup_"],
    ["CON.", "CON_"],
  ];
  for (const [title, want] of table) assert.equal(P.sanitizeFilename(title), want, title);
  // not reserved
  for (const title of ["CONSOLE", "COM10", "Console", "auxílio", "nulo"]) assert.equal(P.sanitizeFilename(title), title);
});

test("sanitizeFilename: empty or all-invalid titles give the fallback", () => {
  assert.equal(P.sanitizeFilename(""), "Sermão");
  assert.equal(P.sanitizeFilename("   "), "Sermão");
  assert.equal(P.sanitizeFilename("???"), "Sermão");
  assert.equal(P.sanitizeFilename("..."), "Sermão");
  assert.equal(P.sanitizeFilename("/\\:*"), "Sermão");
  assert.equal(P.sanitizeFilename(undefined), "Sermão");
  assert.equal(P.sanitizeFilename(null), "Sermão");
  assert.equal(P.sanitizeFilename(42), "Sermão");
  assert.equal(P.sanitizeFilename("", { fallback: "Sermon" }), "Sermon");
});

test("sanitizeFilename: capped at 120 code units, never splitting an emoji, trailing spaces trimmed after the cut", () => {
  const long = "a".repeat(300);
  assert.equal(P.sanitizeFilename(long), "a".repeat(120));
  const emoji = "a".repeat(119) + "🙏🙏";
  const out = P.sanitizeFilename(emoji);
  assert.ok(out.length <= 120, `length ${out.length}`);
  assert.ok(out.isWellFormed(), "no lone surrogate");
  assert.equal(out, "a".repeat(119));
  const spaced = "a".repeat(119) + "  bbbb"; // collapsed to one space, cut after it, then trimmed
  assert.equal(P.sanitizeFilename(spaced), "a".repeat(119));
  assert.equal(P.sanitizeFilename("b".repeat(50), { maxLength: 10 }), "b".repeat(10));
});

// ---------------------------------------------------------------------------
// resolveLibraryFile
// ---------------------------------------------------------------------------

test("resolveLibraryFile: a plain .srm basename resolves inside the (real) root", () => {
  const root = mkTmp();
  assert.equal(P.resolveLibraryFile(root, "Estudo A.srm"), path.join(root, "Estudo A.srm"));
  assert.equal(P.resolveLibraryFile(root, "Sermão de Páscoa (2).srm"), path.join(root, "Sermão de Páscoa (2).srm"));
  assert.equal(P.resolveLibraryFile(root, "Graça 🙏.srm"), path.join(root, "Graça 🙏.srm"));
  assert.equal(P.resolveLibraryFile(root, "Antigo.SRM"), path.join(root, "Antigo.SRM"));
  fs.writeFileSync(path.join(root, "Existe.srm"), "{}");
  assert.equal(P.resolveLibraryFile(root, "Existe.srm"), path.join(root, "Existe.srm"));
});

test("resolveLibraryFile: names up to 200 units (beyond the 120 used for new files) are accepted", () => {
  const root = mkTmp();
  const base = "x".repeat(150);
  assert.equal(P.resolveLibraryFile(root, `${base}.srm`), path.join(root, `${base}.srm`));
  refuses(root, `${"x".repeat(201)}.srm`, "over 200");
});

test("resolveLibraryFile: traversal, absolute, UNC, separators and null bytes are refused", () => {
  const root = mkTmp();
  for (const name of [
    "../fora.srm",
    "..\\fora.srm",
    "sub/dentro.srm",
    "sub\\dentro.srm",
    "/etc/passwd.srm",
    path.join(root, "Estudo.srm"),
    "C:\\Users\\x\\a.srm",
    "C:a.srm",
    "\\\\server\\share\\a.srm",
    "//server/share/a.srm",
    "a\u0000.srm",
    "..",
    ".",
    "..srm",
    ".srm",
    ".oculto.srm",
  ]) {
    refuses(root, name);
  }
});

test("resolveLibraryFile: wrong type, empty, wrong or missing extension are refused", () => {
  const root = mkTmp();
  for (const name of [undefined, null, 1, {}, ["a.srm"], "", "a", "a.json", "a.srm.txt", "a.srm.tmp", "a.srm ", "a.srm."]) {
    refuses(root, name);
  }
  refuses(root, "x".repeat(260) + ".srm", "too long");
});

test("resolveLibraryFile: names that sanitizing would change are refused (reserved, forbidden chars, trailing dots)", () => {
  const root = mkTmp();
  for (const name of ["CON.srm", "nul.srm", "com1.srm", "a:b.srm", "a?.srm", "a*b.srm", "a|b.srm", 'a"b.srm', "a<b>.srm", "a .srm", "a..srm", " a.srm", "a\tb.srm"]) {
    refuses(root, name);
  }
});

test("resolveLibraryFile: a symlink in the folder that points outside it is refused", { skip: process.platform === "win32" }, () => {
  const root = mkTmp();
  const outside = mkTmp();
  fs.writeFileSync(path.join(outside, "secreto.srm"), "{}");
  fs.symlinkSync(path.join(outside, "secreto.srm"), path.join(root, "Atalho.srm"));
  refuses(root, "Atalho.srm");
  // a symlink to a file inside the folder is fine
  fs.writeFileSync(path.join(root, "Real.srm"), "{}");
  fs.symlinkSync(path.join(root, "Real.srm"), path.join(root, "Interno.srm"));
  assert.equal(P.resolveLibraryFile(root, "Interno.srm"), path.join(root, "Interno.srm"));
});

test("resolveLibraryFile: a root reached through a symlink resolves to its real path", { skip: process.platform === "win32" }, () => {
  const real = mkTmp();
  const parent = mkTmp();
  const link = path.join(parent, "link-root");
  fs.symlinkSync(real, link);
  assert.equal(P.resolveLibraryFile(link, "Estudo.srm"), path.join(real, "Estudo.srm"));
});

// ---------------------------------------------------------------------------
// resolveAppAsset
// ---------------------------------------------------------------------------

test("resolveAppAsset: serves files under app/, index.html for /, nothing else", () => {
  const appDir = mkTmp();
  fs.writeFileSync(path.join(appDir, "index.html"), "<!doctype html>");
  fs.mkdirSync(path.join(appDir, "fonts"));
  fs.writeFileSync(path.join(appDir, "fonts", "f one.woff2"), "x");
  const outside = mkTmp();
  fs.writeFileSync(path.join(outside, "secret.txt"), "s");

  assert.equal(P.resolveAppAsset(appDir, "app://lighthouse/"), path.join(appDir, "index.html"));
  assert.equal(P.resolveAppAsset(appDir, "app://lighthouse/index.html"), path.join(appDir, "index.html"));
  assert.equal(P.resolveAppAsset(appDir, "app://lighthouse/index.html?x=1#/editar"), path.join(appDir, "index.html"));
  assert.equal(P.resolveAppAsset(appDir, "app://lighthouse/fonts/f%20one.woff2"), path.join(appDir, "fonts", "f one.woff2"));

  for (const url of [
    "app://lighthouse/missing.html",
    "app://lighthouse/fonts",
    "app://lighthouse/%2e%2e/secret.txt",
    "app://lighthouse/fonts/%2e%2e/%2e%2e/secret.txt",
    "app://lighthouse/..%2fsecret.txt",
    "app://lighthouse/..%5csecret.txt",
    "app://lighthouse/index.html%00.png",
    "app://evil/index.html",
    "file:///etc/passwd",
    "https://lighthouse/index.html",
    "not a url",
  ]) {
    assert.equal(P.resolveAppAsset(appDir, url), null, url);
  }
});

test("resolveAppAsset: a symlink under app/ that escapes it is refused", { skip: process.platform === "win32" }, () => {
  const appDir = mkTmp();
  const outside = mkTmp();
  fs.writeFileSync(path.join(outside, "secret.txt"), "s");
  fs.symlinkSync(path.join(outside, "secret.txt"), path.join(appDir, "link.txt"));
  assert.equal(P.resolveAppAsset(appDir, "app://lighthouse/link.txt"), null);
});

// ---------------------------------------------------------------------------
// IPC sender and external URLs
// ---------------------------------------------------------------------------

test("isTrustedSender: only app://lighthouse pages", () => {
  for (const url of ["app://lighthouse/index.html", "app://lighthouse/", "app://lighthouse/index.html#/editar"]) {
    assert.equal(P.isTrustedSender(url), true, url);
  }
  for (const url of [
    "app://lighthouse.evil/index.html",
    "app://evil/index.html",
    "app://lighthouse@evil/index.html",
    "app://user:pw@lighthouse/index.html",
    "app://lighthouse:8080/index.html",
    "https://lighthouse/index.html",
    "file:///Users/x/app/index.html",
    "http://127.0.0.1:4173/app/index.html",
    "devtools://devtools/bundled/inspector.html",
    "about:blank",
    "",
    undefined,
    null,
    42,
    {},
  ]) {
    assert.equal(P.isTrustedSender(url), false, String(url));
  }
});

test("isAllowedExternalUrl: GitHub releases of this repo and Google sign-in only", () => {
  for (const url of [
    "https://github.com/ThalesGSN/lighthouse-app/releases",
    "https://github.com/ThalesGSN/lighthouse-app/releases/latest",
    "https://github.com/ThalesGSN/lighthouse-app/releases/tag/v2.1.0",
    "https://accounts.google.com/o/oauth2/v2/auth?client_id=x",
  ]) {
    assert.equal(P.isAllowedExternalUrl(url), true, url);
  }
  for (const url of [
    "http://github.com/ThalesGSN/lighthouse-app/releases",
    "https://github.com/ThalesGSN/lighthouse-app",
    "https://github.com/ThalesGSN/other/releases",
    "https://github.com.evil.io/ThalesGSN/lighthouse-app/releases",
    "https://evil.io/https://github.com/ThalesGSN/lighthouse-app/releases",
    "https://accounts.google.com.evil.io/",
    "https://example.com/",
    "javascript:alert(1)",
    "file:///etc/passwd",
    "",
    undefined,
  ]) {
    assert.equal(P.isAllowedExternalUrl(url), false, String(url));
  }
});

// ---------------------------------------------------------------------------
// Folder resolution
// ---------------------------------------------------------------------------

test("libraryRoot: Documents/Lighthouse Sermons; the env override only when not packaged", () => {
  const documentsDir = path.join("/home", "ana", "Documents");
  const env = { LIGHTHOUSE_DOCUMENTS_DIR: "/tmp/docs" };
  assert.equal(P.libraryRoot({ isPackaged: true, env: {}, documentsDir }), path.join(documentsDir, "Lighthouse Sermons"));
  assert.equal(P.libraryRoot({ isPackaged: true, env, documentsDir }), path.join(documentsDir, "Lighthouse Sermons"));
  assert.equal(P.libraryRoot({ isPackaged: false, env, documentsDir }), path.join("/tmp/docs", "Lighthouse Sermons"));
  assert.equal(P.libraryRoot({ isPackaged: false, env: {}, documentsDir }), path.join(documentsDir, "Lighthouse Sermons"));
  assert.equal(P.libraryRoot({ isPackaged: false, env: { LIGHTHOUSE_DOCUMENTS_DIR: "" }, documentsDir }), path.join(documentsDir, "Lighthouse Sermons"));
});

test("userDataDir: the env override only when not packaged", () => {
  const defaultDir = "/home/ana/.config/Lighthouse Sermons";
  assert.equal(P.userDataDir({ isPackaged: true, env: { LIGHTHOUSE_USER_DATA: "/tmp/ud" }, defaultDir }), defaultDir);
  assert.equal(P.userDataDir({ isPackaged: false, env: { LIGHTHOUSE_USER_DATA: "/tmp/ud" }, defaultDir }), "/tmp/ud");
  assert.equal(P.userDataDir({ isPackaged: false, env: {}, defaultDir }), defaultDir);
  assert.equal(P.userDataDir({ isPackaged: false, env: { LIGHTHOUSE_USER_DATA: "" }, defaultDir }), defaultDir);
});
