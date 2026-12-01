"use strict";
// Helpers for the WYSIWYG editor (PLAN-editor 2, "How tests find things").
const { expect } = require("@playwright/test");
const { openApp, workingCopy } = require("./app");

const MSG = {
  fork: "Uma cópia do exemplo foi criada para você editar. O exemplo original continua disponível em “Sermões salvos”.",
  exampleNotice: "Este é o sermão de exemplo. Ao alterar qualquer campo, uma cópia sua será criada e o exemplo original continuará disponível.",
  storageNotice: "Os dados ficam apenas neste navegador. Use “Salvar arquivo” para guardar uma cópia segura no seu computador.",
  workingSaveFailed: "Atenção: não foi possível guardar as alterações neste navegador. Use “Salvar arquivo” para não perder o trabalho.",
};

const FORK_ID = "sem-area-vip-na-casa-do-rei";

const openEditor = (page, options = {}) => openApp(page, { ...options, hash: "#/editar" });

const thumbs = (page) => page.locator("#edThumbs > li.ed-thumb");
const thumb = (page, k) => page.locator(`#edThumbs > li.ed-thumb[data-index="${k}"]`);
const selectedThumb = (page) => page.locator('#edThumbs > li.ed-thumb[aria-selected="true"]');
const thumbTitles = (page) => page.locator("#edThumbs > li.ed-thumb .ed-thumb-title").evaluateAll((els) => els.map((e) => e.textContent));
const canvas = (page) => page.locator("#edCanvas");
const point = (page, j) => page.locator(`#edPoints li.ed-point[data-point="${j}"]`);
const points = (page) => page.locator("#edPoints li.ed-point:not(.ed-ghost)");
const ghostPoint = (page) => page.locator("#edPoints li.ed-point.ed-ghost");
const note = (page, b) => page.locator(`#edNotesBody article.ed-note[data-block="${b}"]`);
const notes = (page) => page.locator("#edNotesBody article.ed-note");
const toast = (page) => page.locator("#edToast");
const toastText = (page) => page.locator('#edToast[data-state="shown"] .ed-toast-text');
const toastUndo = (page) => page.locator("#edToast button.ed-toast-undo");
const menu = (page) => page.locator("#edMenu");
const menuItem = (page, action) => page.locator(`#edMenu [data-action="${action}"]`);
const live = (page) => page.locator("#editorLive");
const design = (page) => page.locator("#edDesign");

/** Clicks a thumbnail and waits until it is the selected one. */
async function selectSlide(page, k) {
  await thumb(page, k).click();
  await expect(thumb(page, k)).toHaveAttribute("aria-selected", "true");
  await expect(canvas(page)).toHaveAttribute("data-index", String(k));
}

/** The stored working copy's slide titles after the cover. */
async function storedTitles(page) {
  const wc = await workingCopy(page);
  return wc.sermon.slides.slice(1).map((s) => s.title);
}
const storedSermon = async (page) => (await workingCopy(page)).sermon;
const storedSlide = async (page, k) => (await storedSermon(page)).slides[k];

/** Puts the caret at `offset` in the (focused) editable's text, or at the end when offset is "end". */
async function caret(locator, offset = "end") {
  await locator.focus();
  await locator.evaluate((el, off) => {
    const range = document.createRange();
    const text = el.firstChild && el.firstChild.nodeType === 3 ? el.firstChild : null;
    if (!text) {
      range.selectNodeContents(el);
      range.collapse(off !== "end" ? true : false);
    } else {
      const at = off === "end" ? text.length : Math.min(off, text.length);
      range.setStart(text, at);
      range.collapse(true);
    }
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }, offset);
}

/** Caret offset inside an editable (collapsed selection), or -1 when focus is elsewhere. */
const caretOffset = (locator) =>
  locator.evaluate((el) => {
    const sel = getSelection();
    if (!sel.rangeCount || !el.contains(sel.anchorNode)) return -1;
    const r = document.createRange();
    r.selectNodeContents(el);
    r.setEnd(sel.anchorNode, sel.anchorOffset);
    return r.toString().length;
  });

/** Replaces the whole text of an editable by typing (select all inside it, then type). */
async function retype(page, locator, text) {
  await locator.click();
  await page.keyboard.press("ControlOrMeta+a");
  if (text === "") await page.keyboard.press("Backspace");
  else await page.keyboard.type(text);
}

/** Types at the end of an editable. */
async function typeAtEnd(page, locator, text) {
  await caret(locator, "end");
  await page.keyboard.type(text);
}

/** Dispatches a synthetic paste event with the given clipboard types on the element. */
async function paste(locator, data) {
  await locator.focus();
  return locator.evaluate((el, d) => {
    const dt = new DataTransfer();
    for (const [type, value] of Object.entries(d)) dt.setData(type, value);
    const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
    el.dispatchEvent(ev);
    return ev.defaultPrevented;
  }, data);
}

/** Dispatches a synthetic drop with the given data types on the element. */
async function drop(locator, data) {
  return locator.evaluate((el, d) => {
    const dt = new DataTransfer();
    for (const [type, value] of Object.entries(d)) dt.setData(type, value);
    const r = el.getBoundingClientRect();
    const opts = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + 2, clientY: r.top + 2 };
    el.dispatchEvent(new DragEvent("dragover", opts));
    const ev = new DragEvent("drop", opts);
    el.dispatchEvent(ev);
    return ev.defaultPrevented;
  }, data);
}

const center = async (locator) => {
  const b = await locator.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b };
};

/**
 * Mouse drag of thumbnail `from` toward a point; `steps` intermediate moves.
 * Returns before mouse.up when `release` is false.
 */
async function mouseDragThumb(page, from, to, { release = true, steps = 10 } = {}) {
  const start = await center(thumb(page, from));
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let k = 1; k <= steps; k++) await page.mouse.move(start.x + ((to.x - start.x) * k) / steps, start.y + ((to.y - start.y) * k) / steps);
  if (release) await page.mouse.up();
  return start;
}

/** CDP touch helper (Chromium). */
async function touchSession(page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
  return { start: (x, y) => send("touchStart", x, y), move: (x, y) => send("touchMove", x, y), end: (x, y) => send("touchEnd", x, y) };
}

/** Opens a menu-like control and returns the visible menu. */
async function openThumbMenu(page, k) {
  await thumb(page, k).hover();
  await thumb(page, k).locator("button.ed-thumb-menu").click();
  await expect(menu(page)).toBeVisible();
  return menu(page);
}

async function openDesign(page) {
  if (await design(page).isHidden()) await page.locator("#btnDesign").click();
  await expect(design(page)).toBeVisible();
  return design(page);
}

const cssVar = (page, name) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

/** The editor's single Salvar button opens a modal; click one of its options (#btnEditorExport, #btnEditorSave, #btnEditorDrive). */
const saveVia = async (page, selector) => {
  await page.locator("#btnEditorSaveMenu").click();
  await page.locator(selector).click();
};

module.exports = {
  saveVia, MSG, FORK_ID, openEditor, thumbs, thumb, selectedThumb, thumbTitles, canvas, point, points, ghostPoint, note, notes,
  toast, toastText, toastUndo, menu, menuItem, live, design, selectSlide, storedTitles, storedSermon, storedSlide,
  caret, caretOffset, retype, typeAtEnd, paste, drop, center, mouseDragThumb, touchSession, openThumbMenu, openDesign, cssVar,
};
