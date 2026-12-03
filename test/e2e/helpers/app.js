"use strict";
const { expect } = require("@playwright/test");

/** A fixed wall-clock instant for the fake clock: 2026-03-01 15:00:00 in Sao Paulo (UTC-3). */
const T0 = new Date("2026-03-01T15:00:00-03:00").getTime();

const KEYS = {
  settings: "pulpito-app:settings",
  current: "pulpito-app:current",
  library: "pulpito-app:library",
};

/** Collects page errors and console errors; call assertNone() at the end of a test. */
function trackErrors(page) {
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console.error: ${m.text()}`);
  });
  return { errors, assertNone: () => expect(errors, "page and console errors").toEqual([]) };
}

const asString = (v) => (typeof v === "string" ? v : JSON.stringify(v));

/** Writes localStorage entries (objects are JSON-encoded) on the already loaded origin. */
async function writeStorage(page, map) {
  const entries = Object.fromEntries(Object.entries(map).map(([k, v]) => [k, asString(v)]));
  await page.evaluate((m) => {
    for (const [k, v] of Object.entries(m)) localStorage.setItem(k, v);
  }, entries);
}

/**
 * Waits until the app is listening. `goto` and `reload` return earlier: boot.js loads the language file and the app with
 * top-level await, which the load event does not wait for. boot.js drops `data-booting` once main() has finished.
 */
const booted = (page) => expect(page.locator("html")).not.toHaveAttribute("data-booting");

/** page.goto / page.reload that return once the app is ready for input. */
async function visit(page, url) {
  await page.goto(url);
  await booted(page);
}
async function reload(page) {
  await page.reload();
  await booted(page);
}

/** PLAN 12.2 seedStorage: go to the app, set the keys, reload. */
async function seedStorage(page, map) {
  if (page.url() === "about:blank") await page.goto("/app/index.html");
  await booted(page); // a still-booting app could write over the seed
  await writeStorage(page, map);
  await reload(page);
}

/** PLAN 12.2 seedWorkingCopy: go to the app, set pulpito-app:current, reload. */
async function seedWorkingCopy(page, sermon, { dirty = false, extra = {} } = {}) {
  await seedStorage(page, { [KEYS.current]: { version: 1, dirty, sermon }, ...extra });
}

/**
 * Opens the app.
 * - clock: install the fake clock BEFORE the first goto, then freeze it (runFor advances it).
 * - sermon / seed: seed the working copy and/or extra storage keys, then reload.
 * - hash: set after loading, through a hash change.
 */
async function openApp(page, { sermon, dirty = false, seed, hash, clock = false, hintAllowed = false } = {}) {
  if (clock) await page.clock.install({ time: T0 });
  // The desktop-app hint is covered by its own spec; keep it out of the way of every other flow.
  if (!hintAllowed) await page.addInitScript(() => localStorage.getItem("pulpito-app:download-hint") === null && localStorage.setItem("pulpito-app:download-hint", "hidden"));
  await visit(page, "/app/index.html");
  if (sermon || seed) {
    const map = { ...(seed || {}) };
    if (sermon) map[KEYS.current] = { version: 1, dirty, sermon };
    await seedStorage(page, map);
  }
  if (hash) await go(page, hash);
  if (clock) await page.clock.pauseAt(T0 + 10_000);
}

/** Changes the hash without reloading (same-document navigation). */
async function go(page, hash) {
  await page.evaluate((h) => {
    location.hash = h;
  }, hash);
}

async function readKey(page, key) {
  return page.evaluate((k) => {
    const v = localStorage.getItem(k);
    if (v === null) return null;
    try {
      return JSON.parse(v);
    } catch {
      return v;
    }
  }, key);
}

const rawKey = (page, key) => page.evaluate((k) => localStorage.getItem(k), key);

async function storageKeys(page) {
  return page.evaluate(() => Object.keys(localStorage).sort());
}

/** The current working copy sermon as stored (null if absent). */
async function workingCopy(page) {
  const v = await readKey(page, KEYS.current);
  return v ? v : null;
}

/** ArrowRight n times: the first one starts the session and lands on slide 1. */
async function toSlide(page, n) {
  for (let k = 0; k < n; k++) await page.keyboard.press("ArrowRight");
  if (n > 0) await expect(page.locator("#count")).toHaveText(new RegExp(`^${n} / \\d+$`));
}

const counter = (page) => page.locator("#count");

/** PLAN 12.2 importText: go to #/prompt, fill #jsonInput and click #btnLoadJson. */
async function importText(page, text) {
  await go(page, "#/prompt");
  await expect(page.locator("body")).toHaveAttribute("data-view", "prompt");
  await page.locator("#jsonInput").fill(text);
  await page.locator("#btnLoadJson").click();
}

/**
 * Answers the next dialog. Returns a promise for { message, defaultValue, type }.
 * action: "accept" | "dismiss"; value is the prompt() answer.
 */
function answerNextDialog(page, action = "accept", value) {
  return new Promise((resolve) => {
    page.once("dialog", async (d) => {
      const info = { message: d.message(), defaultValue: d.defaultValue(), type: d.type() };
      if (action === "accept") await d.accept(value);
      else await d.dismiss();
      resolve(info);
    });
  });
}

/** Counts dialogs that open while `fn` runs (they are dismissed). */
async function countDialogs(page, fn) {
  let n = 0;
  const handler = (d) => {
    n += 1;
    d.dismiss().catch(() => {});
  };
  page.on("dialog", handler);
  try {
    await fn();
  } finally {
    page.off("dialog", handler);
  }
  return n;
}

/** True when the element is not interactable for a user: display none, hidden or no pointer events. */
function isInert(locator) {
  return locator.evaluate((el) => {
    const cs = getComputedStyle(el);
    return cs.display === "none" || cs.visibility === "hidden" || cs.pointerEvents === "none";
  });
}

/** True when the scrim would be seen and clickable. */
function scrimActive(page) {
  return page.locator("#scrim").evaluate((el) => {
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0 && cs.pointerEvents !== "none";
  });
}

/**
 * Makes localStorage.setItem throw a DOMException for the given keys (default QuotaExceededError).
 * Lives on Storage.prototype for the current document only; call restoreWrites() to undo it.
 */
async function failWrites(page, keys, name = "QuotaExceededError") {
  await page.evaluate(
    ({ keys: list, name: errorName }) => {
      if (!window.__origSetItem) window.__origSetItem = Storage.prototype.setItem;
      window.__failKeys = list;
      Storage.prototype.setItem = function (key, value) {
        if (window.__failKeys && window.__failKeys.includes(key)) throw new DOMException("The write was refused.", errorName);
        return window.__origSetItem.call(this, key, value);
      };
    },
    { keys: Array.isArray(keys) ? keys : [keys], name }
  );
}

async function restoreWrites(page) {
  await page.evaluate(() => {
    if (window.__origSetItem) Storage.prototype.setItem = window.__origSetItem;
  });
}

/** PLAN-home 6: the Sermões salvos side panel. */
const libraryPanel = (page) => page.locator("#libraryPanel");

/** Opens the side panel with the burger on the cover and waits until it shows. */
async function openLibraryPanel(page) {
  await page.locator("#btnLibrary").click();
  await expect(libraryPanel(page)).toBeVisible();
}

/** Clicks an item of the ⋯ menu in the saved-sermons panel's header (e.g. "#miSaveFile"). */
async function libMenu(page, id) {
  await page.locator("#btnLibMenu").click();
  await page.locator(id).click();
}

/** "Salvar na biblioteca" from the ⋯ menu; on the web it first shows the non-permanence warning, which \`warn: false\` skips (the example). */
async function libSave(page, { warn = true } = {}) {
  await libMenu(page, "#miSaveLibrary");
  if (warn) {
    await expect(page.locator("#libSaveDialog")).toBeVisible();
    await page.locator("#btnLibSaveConfirm").click();
    await expect(page.locator("#libSaveDialog")).toBeHidden();
  }
}

/** Opens the "⋯" menu that holds the language and theme switches (prefix "btn" on the cover, "ed" in the editor). */
async function openMore(page, prefix = "btn") {
  if ((await page.locator(`#${prefix}More`).getAttribute("aria-expanded")) !== "true") await page.locator(`#${prefix}More`).click();
}

/** Clicks a control that lives in the "⋯" menu (#btnLang, #btnTheme, #edLang, #edTheme), opening the menu first. */
async function clickMore(page, sel) {
  await openMore(page, sel.startsWith("#ed") ? "ed" : "btn");
  await page.locator(sel).click();
}

module.exports = {
  booted, visit, reload,
  openMore, clickMore,
  libMenu, libSave,
  libraryPanel, openLibraryPanel,
  failWrites, restoreWrites,
  T0, KEYS, trackErrors, writeStorage, seedStorage, seedWorkingCopy, openApp, go, readKey, rawKey, storageKeys,
  workingCopy, toSlide, counter, importText, answerNextDialog, countDialogs, isInert, scrimActive,
};
