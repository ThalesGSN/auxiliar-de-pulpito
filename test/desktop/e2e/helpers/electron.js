"use strict";
// Launches the desktop app in test mode (see test/desktop/CONTRACT.md, "Main process in test mode").
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { _electron: electron, expect } = require("@playwright/test");

const ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const PKG = require(path.join(ROOT, "package.json"));
const FOLDER = "Lighthouse Sermons";
const KEYS = { current: "pulpito-app:current", library: "pulpito-app:library", lang: "pulpito-app:lang" };

const made = [];
function mkTmp(prefix = "lh-e2e-") {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  made.push(dir);
  return dir;
}
function cleanupTmp() {
  while (made.length) fs.rmSync(made.pop(), { recursive: true, force: true });
}

/**
 * Starts Electron on the repo root with temp Documents and userData dirs.
 * `docs` / `userData` can be given to relaunch on the same dirs. Portuguese is forced through the
 * app's own language key so text assertions do not depend on the machine's locale.
 */
async function launch({ docs = mkTmp(), userData = mkTmp(), env = {}, args = [] } = {}) {
  const app = await electron.launch({
    args: [".", ...args],
    cwd: ROOT,
    env: {
      ...process.env,
      LIGHTHOUSE_DOCUMENTS_DIR: docs,
      LIGHTHOUSE_USER_DATA: userData,
      LIGHTHOUSE_TEST: "1",
      XDG_CURRENT_DESKTOP: "", // tip mode for DND everywhere, never touch the real desktop's settings
      ...env,
    },
  });
  const win = await app.firstWindow();
  await win.waitForLoadState("domcontentloaded");
  // The app boots in modules after domcontentloaded (language file, then the app): let it finish before anything reloads
  // the page, or a file the system asked to open (args) would be delivered to a page that is about to go away.
  await win.waitForFunction(() => !document.documentElement.hasAttribute("data-booting"));
  if (args.length > 0) {
    await win
      .waitForFunction((k) => {
        const current = JSON.parse(localStorage.getItem(k) || "null");
        return current !== null && !/^(sermao-exemplo|sermon-example)$/.test(current.sermon.id);
      }, KEYS.current, { timeout: 2000 })
      .catch(() => {}); // a path that is not a sermon opens nothing
  }
  const lang = await win.evaluate((k) => localStorage.getItem(k), KEYS.lang);
  if (lang !== "pt") {
    await win.evaluate((k) => localStorage.setItem(k, "pt"), KEYS.lang);
    await win.reload();
    await win.waitForLoadState("domcontentloaded");
  }
  return { app, win, docs, userData, root: path.join(docs, FOLDER) };
}

/** Collects page errors and console errors of a window; assertNone() at the end. */
function trackErrors(win) {
  const errors = [];
  win.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  win.on("console", (m) => {
    if (m.type() === "error") errors.push(`console.error: ${m.text()}`);
  });
  return { errors, assertNone: () => expect(errors, "page and console errors").toEqual([]) };
}

/** Reads globalThis.__lighthouse in the main process. */
const lh = (app, fn, arg) => app.evaluate(fn, arg);

/** Sets localStorage keys (objects JSON-encoded) and reloads. */
async function seed(win, map) {
  await win.evaluate((m) => {
    for (const [k, v] of Object.entries(m)) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
  }, map);
  await win.reload();
  await win.waitForLoadState("domcontentloaded");
}

async function go(win, hash) {
  await win.evaluate((h) => {
    location.hash = h;
  }, hash);
}

async function openLibrary(win) {
  await go(win, "#/biblioteca");
  await expect(win.locator("#libraryPanel")).toBeVisible();
}

const cover = () => ({ type: "cover" });
const item = (title) => ({ type: "item", label: "", title, points: [] });
function sermon({ id = "estudo-desktop", title = "Estudo Desktop", passage = "Sl 1" } = {}) {
  return { schemaVersion: 1, id, title, passage, reading: { reference: passage, version: "TST", verses: [] }, slides: [cover(), item("Primeiro"), item("Segundo")] };
}
const sermonText = (opts) => JSON.stringify(sermon(opts), null, 2);
const workingCopy = (s, dirty = false) => ({ [KEYS.current]: { version: 1, dirty, sermon: s } });

/** The .srm files in a folder, sorted. */
function srmFiles(dir) {
  try {
    return fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".srm")).sort();
  } catch {
    return [];
  }
}
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

module.exports = { trackErrors, ROOT, PKG, FOLDER, KEYS, mkTmp, cleanupTmp, launch, lh, seed, go, openLibrary, sermon, sermonText, workingCopy, srmFiles, readJson };
