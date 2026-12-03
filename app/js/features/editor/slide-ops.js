// Lighthouse app UI: features/editor/slide-ops.
import { applyLook } from "../../appearance.js";
import { LIMITS } from "../../core/constants.js";
import { changeSlideType, createEmptySlide, deleteSlide, duplicateSlide, insertSlideAfter, moveSlide } from "../../core/editor-ops.js";
import { pointText } from "../../core/helpers.js";
import { canRedo, canUndo, historyRedo, historyUndo } from "../../core/history.js";
import { syncReadingOverride } from "../../core/storage.js";
import { $, on } from "../../dom.js";
import { MSG } from "../../messages.js";
import { S, saveWorking, slides } from "../../state.js";
import { refreshSlideBar, renderCanvas, renderSlideArea } from "./canvas.js";
import { focusField } from "./fields.js";
import { LAYOUT_NAMES, announce, clampSelected, edit, reducedMotion, renderEditor, thumbEl, thumbList } from "./index.js";
import { closeContextEditor } from "./item.js";
import { closeMenu, openMenu } from "./menu.js";
import { renderNotes } from "./notes.js";
import { buildThumb, focusSelectedThumb, refreshThumb, renumberThumbs, selectSlide } from "./thumbs.js";
import { hideToast, showToast } from "./toast.js";

/* 14.12 Slide actions: add, duplicate, delete, move, layout */

export function addSlideAfter(k) {
  if (slides().length >= LIMITS.maxSlides) return;
  const position = Math.max(0, Math.min(k, slides().length - 1)) + 1;
  edit((s) => {
    s.slides = insertSlideAfter(s.slides, k, createEmptySlide("item"));
  }, { select: position, thumbs: "none" });
  thumbList().insertBefore(buildThumb(slides()[position], position), thumbList().children[position] || null);
  selectSlide(position);
  refreshThumb(0);
  thumbEl(position).scrollIntoView({ block: "nearest", inline: "nearest" });
  focusField($("edSlideTitle"), 0);
  announce(MSG.added(position));
}

export function duplicateAt(k) {
  if (k < 1 || k >= slides().length || slides().length >= LIMITS.maxSlides) return;
  edit((s) => {
    s.slides = duplicateSlide(s.slides, k);
  }, { select: k + 1, thumbs: "none" });
  thumbList().insertBefore(buildThumb(slides()[k + 1], k + 1), thumbList().children[k + 1] || null);
  selectSlide(k + 1, { focus: true });
  refreshThumb(0);
  announce(MSG.duplicated(k + 1));
}

export function deleteAt(k) {
  if (k < 1 || k >= slides().length) return;
  const next = Math.min(k, slides().length - 2);
  edit((s) => {
    s.slides = deleteSlide(s.slides, k);
  }, { select: next, thumbs: "none" });
  thumbEl(k).remove();
  selectSlide(next, { focus: true });
  refreshThumb(0);
  showToast(MSG.slideDeleted);
}

/** Moves slide `from` to position `to`: the thumbnail nodes move in the DOM and glide there (FLIP). */
export function moveSlideTo(from, to, { keepFocus = true } = {}) {
  const last = slides().length - 1;
  if (from < 1 || to < 1 || to > last || from === to) return;
  const list = thumbList();
  const first = new Map([...list.children].map((li) => [li, li.getBoundingClientRect()]));
  edit((s) => {
    s.slides = moveSlide(s.slides, from, to);
  }, { select: to, thumbs: "none" });
  const li = list.children[from];
  li.classList.remove("ed-dragging");
  li.style.transform = "";
  list.removeChild(li);
  list.insertBefore(li, list.children[to] || null);
  renumberThumbs();
  flip(first);
  renderSlideArea();
  if (keepFocus) li.focus({ preventScroll: true });
  li.scrollIntoView({ block: "nearest", inline: "nearest" });
  announce(MSG.moved(to));
}

/** First, Last, Invert, Play: each thumbnail slides from where it was to where it is. */
function flip(first) {
  if (reducedMotion()) return;
  const moving = [];
  for (const li of thumbList().children) {
    const before = first.get(li);
    const after = li.getBoundingClientRect();
    const dx = before.left - after.left;
    const dy = before.top - after.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    li.style.transition = "none";
    li.style.transform = `translate(${dx}px, ${dy}px)`;
    moving.push(li);
  }
  if (moving.length === 0) return;
  thumbList().getBoundingClientRect();
  for (const li of moving) {
    li.style.transition = "transform .18s var(--ease)";
    li.style.transform = "";
    on(li, "transitionend", () => {
      li.style.transition = "";
    }, { once: true });
  }
}

function changeLayout(k, type) {
  const slide = slides()[k];
  if (!slide || slide.type === type || slide.type === "cover") return;
  const dropsPoints = type === "reading" && (slide.points || []).some((point) => pointText(point).trim() !== "");
  edit((s) => {
    s.slides[k] = changeSlideType(s.slides[k], type);
  }, { thumbs: "none", select: k });
  refreshThumb(k);
  refreshSlideBar();
  renderCanvas();
  renderNotes();
  announce(MSG.layoutChanged(LAYOUT_NAMES[type]));
  if (dropsPoints) showToast(MSG.pointsRemoved);
}

export function openLayoutMenu(button, k, returnTo = button) {
  const type = slides()[k].type;
  openMenu({
    anchor: button, returnTo,
    items: [
      { action: "layout-item", text: LAYOUT_NAMES.item, radio: true, checked: type === "item" },
      { action: "layout-reading", text: LAYOUT_NAMES.reading, radio: true, checked: type === "reading" },
    ],
    onPick: (action) => changeLayout(k, action.slice(7)),
  });
}

export function openThumbMenu(anchor, li) {
  const k = Number(li.dataset.index);
  if (k === 0) return;
  const last = slides().length - 1;
  const type = slides()[k].type;
  openMenu({
    anchor, returnTo: li,
    items: [
      { action: "duplicate", text: "common.duplicate", disabled: slides().length >= LIMITS.maxSlides },
      { action: "up", text: "edit.moveUp", disabled: k === 1 },
      { action: "down", text: "edit.moveDown", disabled: k === last },
      { action: "layout-item", text: LAYOUT_NAMES.item, radio: true, checked: type === "item" },
      { action: "layout-reading", text: LAYOUT_NAMES.reading, radio: true, checked: type === "reading" },
      { action: "delete", text: "edit.slide.delete" },
    ],
    onPick(action) {
      if (action === "duplicate") duplicateAt(k);
      else if (action === "up") moveSlideTo(k, k - 1);
      else if (action === "down") moveSlideTo(k, k + 1);
      else if (action === "delete") deleteAt(k);
      else changeLayout(k, action.slice(7));
    },
  });
}

/* 14.13 Undo and redo */

/** A selector that finds the same editable again after the editor is rebuilt (undo and redo). */
function fieldKeyOf(node) {
  if (!node || !(node.closest("#edCanvas") || node.closest("#edNotes"))) return null;
  if (node.id) return `#${node.id}`;
  const block = node.closest("[data-block]");
  const article = block ? `#edNotesBody article[data-block="${block.dataset.block}"] ` : "";
  if (node.dataset.point !== undefined) return `#edPoints [data-point="${node.dataset.point}"]`;
  if (node.dataset.entry !== undefined) return `${article}[data-entry="${node.dataset.entry}"]`;
  return block ? `${article}[data-field="${node.dataset.field}"]` : null;
}

export function applyHistory(direction) {
  hideToast();
  closeMenu();
  closeContextEditor();
  if (direction < 0 ? !canUndo(S.history) : !canRedo(S.history)) return;
  const active = document.activeElement;
  const inside = (id) => $(id).contains(active);
  const keepFocus = active && active !== document.body && !inside("edCanvas") && !inside("edNotes") && !inside("edThumbs");
  const fieldKey = active && active.closest ? fieldKeyOf(active.closest("[data-field]")) : null;
  S.history = direction < 0 ? historyUndo(S.history) : historyRedo(S.history);
  S.customAccent = false;
  S.working.sermon = JSON.parse(JSON.stringify(S.history.present.sermon));
  S.selected = S.history.present.selected;
  S.working.dirty = true;
  saveWorking();
  syncReadingOverride(S.storage, S.working.sermon);
  clampSelected();
  applyLook();
  renderEditor();
  const again = fieldKey ? document.querySelector(fieldKey) : null;
  if (again) focusField(again, "end");
  else if (!keepFocus || !active.isConnected) focusSelectedThumb();
  announce(direction < 0 ? MSG.undone : MSG.redone);
}
