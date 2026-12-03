// Lighthouse app UI: features/editor/index.
import { applyLook } from "../../appearance.js";
import { LIMITS } from "../../core/constants.js";
import { EDITOR_HISTORY, canRedo, canUndo, createHistory, historyRecord } from "../../core/history.js";
import { forkSermon } from "../../core/ids.js";
import { getLocale, t } from "../../core/locale.js";
import { isExampleSermon, sermonsEqual } from "../../core/serialize.js";
import { removeSermonData, syncReadingOverride } from "../../core/storage.js";
import { estimatedMinutes, formatMinutes } from "../../core/time.js";
import { $, body, on } from "../../dom.js";
import { callLazy, hooks, load } from "../../lazy.js";
import { MSG } from "../../messages.js";
import { S, loadSessionOf, saveWorking, slides, takenIds } from "../../state.js";
import { bindTime, fitCanvas, refreshMinutes, renderSlideArea } from "./canvas.js";
import { barPreviewNode, bindDesign, designOpen, fillBarPreview, refreshDesign, setDesign, setTimers, timersOpen } from "./design.js";
import { bindDrag, endDrag, onRailClick, onThumbKey } from "./drag.js";
import { bindFields, onFieldKeydown } from "./fields.js";
import { closeContextEditor, openItemMenu } from "./item.js";
import { bindMenu, closeMenu, menuKey, menuOpen } from "./menu.js";
import { addNote, addPoint, notesShown, openNoteMenu, refreshNotesToggle } from "./notes.js";
import { addSlideAfter, applyHistory, deleteAt, duplicateAt, openLayoutMenu, openThumbMenu } from "./slide-ops.js";
import { refreshThumb, renderThumbs } from "./thumbs.js";
import { bindToast, hideToast } from "./toast.js";

export const LAYOUT_NAMES = { item: t("edit.type.item"), reading: t("edit.type.reading") };
export const NOTE_KINDS = { items: t("edit.kind.list"), text: t("edit.kind.text"), paragraphs: t("edit.kind.paragraphs") };
export const EDIT_MODE = (() => {
  try {
    const probe = document.createElement("div");
    probe.contentEditable = "plaintext-only";
    return probe.contentEditable === "plaintext-only" ? "plaintext-only" : "true";
  } catch (e) {
    return "true";
  }
})();

export const wide = () => matchMedia("(min-width: 760px)").matches;
export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const edSlide = () => slides()[S.selected];
export const thumbList = () => $("edThumbs");
export const thumbEl = (k) => thumbList().children[k] || null;
export const announce = (text) => {
  const region = $("editorLive");
  region.textContent = "";
  region.textContent = text;
};
export const quietly = (fn) => {
  S.quiet += 1;
  try {
    return fn();
  } finally {
    S.quiet -= 1;
  }
};
export const formatTime = (minutes) => (getLocale() === "en" ? String(minutes) : String(minutes).replace(".", ","));
export const clampSelected = () => {
  S.selected = Math.max(0, Math.min(S.selected, slides().length - 1));
};

/** The text after the slide label: " · 3,5 min" with a label, "3,5 min" alone, or nothing. */
export function labelTimeText(slide) {
  if (!slide.minutes) return "";
  return slide.label ? ` · ${formatMinutes(slide.minutes)}` : formatMinutes(slide.minutes);
}

export function noteKind(block) {
  return Array.isArray(block.items) ? "items" : Array.isArray(block.paragraphs) ? "paragraphs" : "text";
}

/* 14.2 edit(): every change to the working copy goes through here */

/** Applies a change to the working sermon (forking the example first), records it for undo, stores it and refreshes what depends on it. */
export function edit(change, { key = null, merge = false, verses = false, select = null, thumbs = "current" } = {}) {
  hideToast();
  if (isExampleSermon(S.working.sermon)) forkExample();
  const before = S.selected;
  const lookBefore = JSON.stringify(S.working.sermon.appearance || null);
  const replacement = change(S.working.sermon);
  if (replacement && Array.isArray(replacement.slides)) S.working.sermon = replacement;
  if (select !== null) S.selected = select;
  S.working.dirty = true;
  saveWorking();
  if (verses) syncReadingOverride(S.storage, S.working.sermon);
  S.history = historyRecord(S.history, { sermon: S.working.sermon, selected: S.selected }, { key, now: Date.now(), merge, selectedBefore: before });
  if (JSON.stringify(S.working.sermon.appearance || null) !== lookBefore) applyLook();
  refreshAfterEdit(thumbs);
}

function forkExample() {
  const fork = forkSermon(S.working.sermon, takenIds());
  removeSermonData(S.storage, fork.id);
  S.working = { sermon: fork, dirty: true };
  S.session = loadSessionOf(fork);
  S.history = createHistory({ sermon: fork, selected: S.selected }, EDITOR_HISTORY.limit);
  $("editorExampleNotice").hidden = true;
  $("editorStatus").textContent = MSG.fork;
  document.querySelectorAll("#view-editor p.exemplo").forEach((badge) => badge.remove());
}

/** Brings the parts of the editor that depend on the model up to date, without touching the field being typed in. */
function refreshAfterEdit(thumbs) {
  refreshHistoryButtons();
  refreshTotal();
  syncMirrors();
  fillBarPreview();
  refreshMinutes();
  $("btnAddSlide").disabled = slides().length >= LIMITS.maxSlides;
  const cover = 0;
  if (thumbs === "current") [S.selected, cover].forEach(refreshThumb);
  else if (thumbs === "reading") slides().forEach((slide, k) => (slide.type === "reading" || k === cover ? refreshThumb(k) : null));
  else if (thumbs === "all") slides().forEach((slide, k) => refreshThumb(k));
}

function refreshHistoryButtons() {
  $("btnUndo").disabled = !canUndo(S.history);
  $("btnRedo").disabled = !canRedo(S.history);
}

function refreshTotal() {
  $("edTotal").textContent = t("edit.totalTime", { time: formatMinutes(estimatedMinutes(S.working.sermon)) });
}

/** Copies of the same value shown in several places: the title (top bar, cover, panel), the cover estimate, the label time. */
function syncMirrors() {
  const sermon = S.working.sermon;
  const slide = edSlide();
  const idle = (node) => node && document.activeElement !== node;
  if (idle($("edTitle"))) $("edTitle").value = sermon.title;
  const coverTitle = $("edCoverTitle");
  if (idle(coverTitle) && coverTitle.textContent !== sermon.title) coverTitle.textContent = sermon.title;
  const estimate = document.querySelector("#edCanvas .ed-cover-estimate");
  if (estimate) estimate.textContent = (sermon.passage === "" ? "" : " · ") + t("time.estimated") + formatMinutes(estimatedMinutes(sermon));
  const labelTime = document.querySelector("#edCanvas .ed-label-time");
  if (labelTime && slide.type !== "cover") labelTime.textContent = labelTimeText(slide);
  const panelTitle = $("edPanelTitle");
  if (panelTitle && !panelTitle.hasAttribute("data-field")) panelTitle.textContent = slide.type === "cover" ? sermon.title : slide.title || "";
  const count = document.querySelector("#edNotes .ed-notes-count");
  if (count) count.textContent = `(${(slide.details || []).length})`;
}

function onViewKey(e) {
  const target = e.target instanceof Element ? e.target : document.body;
  if (target.closest("#edContext")) return; // the context box keeps the browser's own editing keys
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (e.key === "Escape") {
    if (menuOpen()) {
      e.preventDefault();
      return closeMenu({ focus: true });
    }
    if (designOpen()) {
      e.preventDefault();
      return setDesign(false, { focus: true });
    }
    if (timersOpen()) {
      e.preventDefault();
      return setTimers(false, { focus: true });
    }
    if (S.drag && S.drag.phase === "active") {
      e.preventDefault();
      return endDrag(false);
    }
  }
  if (mod && !e.altKey && key === "z") {
    e.preventDefault();
    return applyHistory(e.shiftKey ? 1 : -1);
  }
  if (e.ctrlKey && !e.altKey && !e.metaKey && key === "y") {
    e.preventDefault();
    return applyHistory(1);
  }
  if (mod && !e.altKey && !e.shiftKey && key === "d") {
    e.preventDefault();
    return duplicateAt(S.selected);
  }
  if (menuOpen() && target.closest("#edMenu")) return menuKey(e);
  const field = target.closest("[data-field]");
  if (field) return onFieldKeydown(field, e);
  const li = target.closest("li.ed-thumb");
  if (li && target === li) onThumbKey(e, li);
}

function bindEditor() {
  const view = $("view-editor");
  bindFields();
  bindDrag();
  bindTime();
  bindToast();
  bindMenu();
  bindDesign();
  on(view, "keydown", onViewKey);
  on($("edThumbs"), "click", onRailClick);
  on($("edThumbs"), "contextmenu", (e) => {
    const li = e.target.closest("li.ed-thumb");
    if (!li) return;
    e.preventDefault();
    if (S.lastPointer !== "touch" && S.lastPointer !== "pen") openThumbMenu(li, li);
  });
  on($("btnAddSlide"), "click", () => addSlideAfter(S.selected));
  const apple = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || "");
  $("btnUndo").title = t("edit.undoKeys", { keys: apple ? "⌘Z" : "Ctrl+Z" });
  $("btnRedo").title = t("edit.redoKeys", { keys: apple ? "⇧⌘Z" : "Ctrl+Shift+Z" });
  on($("btnUndo"), "click", () => applyHistory(-1));
  on($("btnRedo"), "click", () => applyHistory(1));
  on($("btnEditorPresent"), "click", () => {
    location.hash = "#/";
  });
  const saveDialog = $("edSaveDialog");
  on($("btnEditorSaveMenu"), "click", () => {
    hooks.refreshDrive?.();
    saveDialog.showModal();
  });
  on($("btnEdSaveClose"), "click", () => saveDialog.close());
  on(saveDialog, "click", (e) => {
    if (e.target === saveDialog) saveDialog.close();
  });
  on($("btnEditorSave"), "click", () => {
    saveDialog.close();
    if (!requireTitle()) return;
    callLazy("library", "saveToLibrary", $("editorStatus"));
  });
  on($("btnEditorExport"), "click", () => {
    saveDialog.close();
    if (!requireTitle()) return;
    callLazy("library", "exportWorking", $("editorStatus"));
  });
  on($("btnEditorDrive"), "click", async () => {
    saveDialog.close();
    if (!requireTitle()) return;
    S.driveStatusOverride = $("editorStatus");
    try {
      await load("library");
      await hooks.driveRunners.save();
    } finally {
      S.driveStatusOverride = null;
    }
  });
  on($("edDuplicate"), "click", () => duplicateAt(S.selected));
  on($("edDelete"), "click", () => deleteAt(S.selected));
  on($("edLayout"), "click", (e) => (S.menuState && S.menuState.anchor === e.currentTarget ? closeMenu({ focus: true }) : openLayoutMenu(e.currentTarget, S.selected)));
  on($("edNotesToggle"), "click", () => {
    S.notesOpen = !notesShown();
    refreshNotesToggle();
  });
  on($("edNotesBody"), "click", (e) => {
    if (e.target.closest("#edAddNote")) return addNote();
    const menu = e.target.closest(".ed-note-menu");
    if (menu) return S.menuState && S.menuState.anchor === menu ? closeMenu({ focus: true }) : openNoteMenu(menu);
  });
  on($("edCanvas"), "click", (e) => {
    if (e.target.closest("#edAddPoint")) addPoint();
    const item = e.target.closest(".ed-item-menu");
    if (item) return S.menuState && S.menuState.anchor === item ? closeMenu({ focus: true }) : openItemMenu(item);
  });
  on(matchMedia("(min-width: 760px)"), "change", () => {
    thumbList().setAttribute("aria-orientation", wide() ? "vertical" : "horizontal");
    refreshNotesToggle();
    fitCanvas();
  });
  if (typeof ResizeObserver === "function") new ResizeObserver(fitCanvas).observe($("edCanvas"));
  on(window, "resize", () => body.dataset.view === "editor" && fitCanvas());
}

/** Fills the editor from the working copy (entering the view, undo and redo). */
export function renderEditor() {
  clampSelected();
  for (const id of ["edDesign", "edTimers"]) {
    if (!$(id).querySelector(".ed-bar-preview")) $(id).querySelector(".ed-design-head").after(barPreviewNode(true));
  }
  const sermon = S.working.sermon;
  $("editorExampleNotice").hidden = !isExampleSermon(sermon);
  quietly(() => {
    $("edTitle").value = sermon.title;
    renderThumbs();
    renderSlideArea();
  });
  refreshTotal();
  refreshHistoryButtons();
  refreshDesign();
}

/** The editor's slides are only in the page while the editor is shown, so other views never find them. */
function clearEditor() {
  closeContextEditor();
  document.querySelectorAll("#edDesign .ed-bar-preview, #edTimers .ed-bar-preview").forEach((node) => node.remove());
  quietly(() => {
    thumbList().replaceChildren();
    $("edCanvas").replaceChildren();
    $("edNotesBody").replaceChildren();
  });
}

let bound = false;

/** A sermon needs a title to be saved (file, library, Drive): without one the title field is shown with the reason. */
function requireTitle() {
  if (S.working.sermon.title.trim() !== "") return true;
  $("editorStatus").textContent = MSG.titleRequired;
  $("edTitle").focus();
  return false;
}

function refreshEditor() {
  if (!bound) {
    bound = true; // the editor's events are bound the first time it is shown
    bindEditor();
  }
  if (!sermonsEqual(S.history.present.sermon, S.working.sermon)) S.history = createHistory({ sermon: S.working.sermon, selected: S.selected }, EDITOR_HISTORY.limit);
  const status = $("editorStatus");
  if (!status.textContent.includes(MSG.workingSaveFailed)) status.textContent = "";
  renderEditor();
}

// Other chunks reach these through the hooks registry (lazy.js).
Object.assign(hooks, { bindEditor, clearEditor, refreshEditor });

