// Lighthouse app UI: features/editor/fields.
import { LIMITS } from "../../core/constants.js";
import { pointText, withPointText } from "../../core/helpers.js";
import { t } from "../../core/locale.js";
import { formatVerseLines, parseVerseLines, tokenizeInline } from "../../core/markup.js";
import { $, appendNodes, el, on, renderInline } from "../../dom.js";
import { S } from "../../state.js";
import { EDIT_MODE, edSlide, edit, quietly } from "./index.js";
import { backspaceInEntry, deleteNote, dropEmptyEntry, focusEntry, indexOfEntry, listMax, listOf, moveEntry, moveNote, noteBodyEmpty, renderList, splitAtCaret } from "./notes.js";
import { refreshItemButton } from "./item.js";
import { applyHistory } from "./slide-ops.js";
import { focusSelectedThumb } from "./thumbs.js";

/* 14.5 Fields: contenteditable text, shown as the slide shows it and raw while it has focus */

/** Where each editable field lives in the model, and how it behaves (PLAN-editor 1.6). */
const slideOf = (c) => S.working.sermon.slides[c.k];
export const blockOf = (sermon, c) => sermon.slides[c.k].details[c.b];
export const entriesOf = (sermon, c) => {
  const block = blockOf(sermon, c);
  return block.items || block.paragraphs;
};

export const FIELDS = {
  title: {
    max: LIMITS.len.title, ph: () => t("edit.cover.title.placeholder"), label: () => t("edit.cover.title.label"), key: () => "title",
    get: () => S.working.sermon.title, set: (s, c, v) => { s.title = v; },
  },
  passage: {
    max: LIMITS.len.passage, ph: () => t("edit.cover.passage.placeholder"), label: () => t("edit.cover.passage.label"), key: () => "passage",
    get: () => S.working.sermon.passage, set: (s, c, v) => { s.passage = v; },
  },
  label: {
    max: LIMITS.len.label, ph: () => t("edit.slide.label.placeholder"), label: () => t("edit.slide.label.label"), key: (c) => `slide:${c.k}:label`,
    get: (c) => slideOf(c).label, set: (s, c, v) => { s.slides[c.k].label = v; },
  },
  slideTitle: {
    max: LIMITS.len.slideTitle, inline: true, ph: () => t("edit.slide.title.placeholder"), label: () => t("edit.slide.title.label"), key: (c) => `slide:${c.k}:title`,
    get: (c) => slideOf(c).title, set: (s, c, v) => { s.slides[c.k].title = v; },
  },
  point: {
    max: LIMITS.len.point, inline: true, list: true, ph: () => t("edit.reminder.placeholder"), label: (c) => t("edit.reminder.label", { n: Math.max(c.j, 0) + 1 }),
    key: (c) => `slide:${c.k}:point:${c.j}`, get: (c) => pointText((slideOf(c).points || [])[c.j] ?? ""),
    set: (s, c, v) => {
      const slide = s.slides[c.k];
      if (c.j < 0) slide.points = [v];
      else slide.points[c.j] = withPointText(slide.points[c.j] ?? "", v);
    },
  },
  reference: {
    max: LIMITS.len.reference, ph: () => t("edit.reading.reference.placeholder"), label: () => t("edit.reading.reference.label"), key: () => "reading:reference", reading: true,
    get: () => S.working.sermon.reading.reference, set: (s, c, v) => { s.reading.reference = v; },
  },
  version: {
    max: LIMITS.len.version, ph: () => t("edit.reading.version.placeholder"), label: () => t("edit.reading.version.label"), key: () => "reading:version", reading: true,
    get: () => S.working.sermon.reading.version, set: (s, c, v) => { s.reading.version = v; },
  },
  verses: {
    multi: true, verses: true, reading: true, ph: () => t("edit.reading.text.placeholder"),
    label: () => t("edit.reading.text.label"), key: () => "reading:verses", get: () => formatVerseLines(S.working.sermon.reading.verses),
    set: (s, c, v) => { s.reading.verses = parseVerseLines(v); },
  },
  panelTitle: {
    max: LIMITS.len.slideTitle, ph: () => t("edit.slide.title.placeholder"), label: () => t("edit.panel.slideTitle"), key: (c) => `slide:${c.k}:title`,
    get: (c) => slideOf(c).title, set: (s, c, v) => { s.slides[c.k].title = v; },
  },
  noteLabel: {
    max: LIMITS.len.blockLabel, ph: () => t("edit.note.title.placeholder"), label: (c) => t("edit.note.title.label", { b: c.b + 1 }), key: (c) => `slide:${c.k}:note:${c.b}:label`,
    get: (c) => blockOf(S.working.sermon, c).label, set: (s, c, v) => { blockOf(s, c).label = v; },
  },
  noteEntry: {
    max: LIMITS.len.blockText, inline: true, list: true,
    ph: (c) => t(c.kind === "items" ? "edit.note.item.placeholder" : "edit.note.paragraph.placeholder"),
    label: (c) => t(c.kind === "items" ? "edit.note.item.label" : "edit.note.paragraph.label", { e: Math.max(c.e, 0) + 1, b: c.b + 1 }),
    key: (c) => `slide:${c.k}:note:${c.b}:entry:${c.e}`, get: (c) => (entriesOf(S.working.sermon, c) || [])[c.e] ?? "",
    set: (s, c, v) => {
      const block = blockOf(s, c);
      const key = block.items ? "items" : "paragraphs";
      if (c.e < 0) block[key] = [v];
      else block[key][c.e] = v;
    },
  },
  noteText: {
    max: LIMITS.len.blockText, inline: true, multi: true, ph: () => t("edit.note.text.placeholder"), label: (c) => t("edit.note.text.label", { b: c.b + 1 }),
    key: (c) => `slide:${c.k}:note:${c.b}:text`, get: (c) => blockOf(S.working.sermon, c).text ?? "", set: (s, c, v) => { blockOf(s, c).text = v; },
  },
};

export function ctxOf(node) {
  const block = node.closest("[data-block]");
  return {
    k: S.selected,
    j: node.dataset.point === undefined ? -1 : Number(node.dataset.point),
    b: block ? Number(block.dataset.block) : -1,
    e: node.dataset.entry === undefined ? -1 : Number(node.dataset.entry),
    kind: node.tagName === "LI" ? "items" : "paragraphs",
  };
}

const defOf = (node) => FIELDS[node.dataset.field];

export function appendVerses(parent, verses) {
  verses.forEach((verse, k) => appendNodes(parent, [el("sup", null, String(verse.n)), k < verses.length - 1 ? verse.text + " " : verse.text]));
}

/** Paints the field as the slide shows it (inline markup, verse numbers) or as plain text. */
function paintField(node, value) {
  const def = defOf(node);
  quietly(() => {
    node.replaceChildren();
    if (def.verses) appendVerses(node, S.working.sermon.reading.verses);
    else if (value !== "" && def.inline) renderInline(node, value);
    else if (value !== "") node.appendChild(document.createTextNode(value));
  });
}

/** An editable element. `ctx` says where it lives in the model; `ghost` marks the empty placeholder entry of an empty list. */
export function field(name, ctx, { tag = "div", id, className, ghost = false } = {}) {
  const def = FIELDS[name];
  const node = el(tag, {
    id, class: className, role: "textbox", contenteditable: EDIT_MODE, spellcheck: "true", "aria-label": def.label(ctx),
    "aria-multiline": def.multi ? "true" : null, "data-field": name, "data-maxlength": def.max === undefined ? null : def.max,
    "data-placeholder": def.ph(ctx), "data-ghost": ghost ? "true" : null,
    "data-point": name === "point" && !ghost ? ctx.j : null, "data-entry": name === "noteEntry" && !ghost ? ctx.e : null,
  });
  paintField(node, ghost ? "" : def.get(ctx));
  return node;
}

/** Plain-text offsets of the selection inside `node` (null when the selection is elsewhere). */
export function selectionOffsets(node) {
  const sel = getSelection();
  if (!sel || sel.rangeCount === 0 || !node.contains(sel.anchorNode) || !node.contains(sel.focusNode)) return null;
  const range = sel.getRangeAt(0);
  const probe = document.createRange();
  probe.selectNodeContents(node);
  probe.setEnd(range.startContainer, range.startOffset);
  const start = probe.toString().length;
  probe.setEnd(range.endContainer, range.endOffset);
  return { start, end: probe.toString().length };
}

function placeCaret(node, offset) {
  const sel = getSelection();
  const range = document.createRange();
  const text = node.firstChild && node.firstChild.nodeType === 3 ? node.firstChild : null;
  if (!text) {
    range.selectNodeContents(node);
    range.collapse(offset !== "end" && offset === 0);
  } else {
    range.setStart(text, offset === "end" ? text.length : Math.min(offset, text.length));
    range.collapse(true);
  }
  sel.removeAllRanges();
  sel.addRange(range);
}

/** Focuses an editable (showing its raw text) with the caret at `offset` (a number or "end"). */
export function focusField(node, offset = "end") {
  if (!node) return;
  node.focus();
  if (node.firstElementChild) quietly(() => { node.textContent = defOf(node).get(ctxOf(node)); });
  placeCaret(node, offset);
}

/** Offset in `raw` (with * and ** markers) of the caret that was at `shown` in the rendered text. */
function rawOffset(raw, shown) {
  const rendered = tokenizeInline(raw).map((segment) => segment.text).join("");
  let r = 0;
  let i = 0;
  while (i < raw.length && r < shown) {
    if (raw[i] === rendered[r]) r += 1;
    i += 1;
  }
  return i;
}

function renderedOffsetAt(node, x, y) {
  let container = null;
  let offset = 0;
  if (document.caretPositionFromPoint) {
    const pos = document.caretPositionFromPoint(x, y);
    if (pos) ({ offsetNode: container, offset } = pos);
  } else if (document.caretRangeFromPoint) {
    const range = document.caretRangeFromPoint(x, y);
    if (range) ({ startContainer: container, startOffset: offset } = range);
  }
  if (!container || !node.contains(container)) return null;
  const probe = document.createRange();
  probe.selectNodeContents(node);
  probe.setEnd(container, offset);
  return probe.toString().length;
}

/** Plain text of a paste or drop. Only text/plain is ever read. */
function plainTextOf(transfer) {
  return transfer ? String(transfer.getData("text/plain") || "").replace(/\r\n?/g, "\n") : "";
}

/** Inserts plain text at the selection of `node`, cut to what the field still has room for. */
function insertPlain(node, text) {
  const def = defOf(node);
  let clean = def.multi ? text : text.replace(/\s*\n\s*/g, " ");
  const sel = selectionOffsets(node) || { start: node.textContent.length, end: node.textContent.length };
  if (def.max) clean = clean.slice(0, Math.max(0, def.max - (node.textContent.length - (sel.end - sel.start))));
  if (clean === "") return;
  if (document.activeElement !== node) node.focus();
  if (!selectionOffsets(node)) placeCaret(node, "end");
  const range = getSelection().getRangeAt(0);
  range.deleteContents();
  let { startContainer: target, startOffset: at } = range;
  if (target.nodeType !== 3) {
    const piece = document.createTextNode("");
    range.insertNode(piece);
    target = piece;
    at = 0;
  }
  target.insertData(at, clean);
  getSelection().collapse(target, at + clean.length);
  node.dispatchEvent(new Event("input", { bubbles: true }));
}

/* 14.11 Field events: input, keys, paste, drop, focus */

/** What Enter does in a single-line field: where focus goes next, and where the caret lands there. */
function enterTarget(node) {
  switch (node.dataset.field) {
    case "label": return [$("edSlideTitle") || $("edReadingRef"), "end"];
    case "slideTitle": return [document.querySelector("#edPoints .ed-point"), 0];
    case "passage": return [$("edCoverTitle"), "end"];
    case "reference":
    case "version": return [$("edVerses"), 0];
    case "panelTitle": return [document.querySelector("#edNotesBody .ed-note-label") || $("edAddNote"), 0];
    case "noteLabel": return [noteBodyFirst(node.closest("article")), 0];
    default: return [null, 0];
  }
}

const noteBodyFirst = (article) => article.querySelector(".ed-note-entry, .ed-note-text");

/** A new line inside a multi-line field: the browser's own line break in plain-text mode (it keeps the caret on the new line), else a typed "\n". */
function insertBreak(node) {
  if (EDIT_MODE === "plaintext-only" && document.execCommand("insertLineBreak")) return;
  insertPlain(node, "\n");
}

function enterPressed(node) {
  const def = defOf(node);
  if (def.list) return splitAtCaret(node);
  if (def.multi) return insertBreak(node);
  const [target, offset] = enterTarget(node);
  if (target && target.hasAttribute("data-field")) focusField(target, offset);
  else if (target) target.focus();
}

function commitField(node, def, c, value) {
  const ghost = node.dataset.ghost === "true";
  const where = ghost ? { ...c, j: 0, e: 0 } : c;
  edit((s) => def.set(s, c, value), { key: def.key(where), verses: def.verses === true, thumbs: def.reading ? "reading" : "current" });
  if (ghost) {
    node.removeAttribute("data-ghost");
    node.classList.remove("ed-ghost");
    node.dataset[node.dataset.field === "point" ? "point" : "entry"] = "0";
    node.setAttribute("aria-label", def.label(where));
  }
  if (node.dataset.field === "point") refreshItemButton(node.parentElement, where.j);
}

function onFieldInput(node, e) {
  const def = defOf(node);
  let text = node.textContent;
  let fixed = def.multi ? text : text.replace(/\s*\n\s*/g, " ");
  if (!e.isComposing && def.max && fixed.length > def.max) fixed = fixed.slice(0, def.max);
  if (fixed !== text) {
    node.textContent = fixed;
    placeCaret(node, "end");
    text = fixed;
  } else if (text === "" && node.firstChild) {
    node.replaceChildren();
  }
  commitField(node, def, ctxOf(node), text);
}

function onFieldBeforeInput(node, e) {
  const type = e.inputType || "";
  const def = defOf(node);
  if (type.startsWith("format")) return e.preventDefault();
  if (type === "historyUndo" || type === "historyRedo") {
    e.preventDefault();
    return applyHistory(type === "historyUndo" ? -1 : 1);
  }
  if (type === "insertParagraph" || type === "insertLineBreak") {
    const sel = selectionOffsets(node) || { start: 0, end: 0 };
    const full = def.max && node.textContent.length - (sel.end - sel.start) >= def.max;
    if (def.multi && EDIT_MODE === "plaintext-only" && !full) return; // the browser's own line break keeps the caret on the new line
    e.preventDefault();
    return full ? undefined : enterPressed(node);
  }
  if (type === "insertText" && typeof e.data === "string" && /[\r\n]/.test(e.data)) {
    e.preventDefault();
    return pastePlain(node, e.data.replace(/\r\n?/g, "\n"));
  }
  if (type === "deleteContentBackward" && def.list && backspaceInEntry(node)) return e.preventDefault();
  if (type === "deleteContentBackward" && node.dataset.field === "noteLabel" && backspaceInLabel(node)) return e.preventDefault();
  if (def.max && type.startsWith("insert") && !e.isComposing) {
    const data = typeof e.data === "string" ? e.data : e.dataTransfer ? plainTextOf(e.dataTransfer) : "";
    const sel = selectionOffsets(node) || { start: 0, end: 0 };
    if (data.length > def.max - (node.textContent.length - (sel.end - sel.start))) e.preventDefault();
  }
}

/** Backspace in an empty note label of an empty note deletes the note. */
function backspaceInLabel(node) {
  const sel = selectionOffsets(node);
  const b = ctxOf(node).b;
  const block = (edSlide().details || [])[b];
  if (!block || !sel || sel.start !== 0 || sel.end !== 0 || node.textContent !== "" || !noteBodyEmpty(block)) return false;
  deleteNote(b, { toast: false });
  return true;
}

export function onFieldKeydown(node, e) {
  if (e.isComposing || e.keyCode === 229) return;
  const def = defOf(node);
  const mod = e.ctrlKey || e.metaKey;
  if (mod && !e.altKey && ["b", "i", "u", "B", "I", "U"].includes(e.key)) return e.preventDefault();
  if (e.key === "Escape") {
    e.preventDefault();
    node.blur();
    return focusSelectedThumb();
  }
  if (e.altKey && !mod && !e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
    e.preventDefault();
    const delta = e.key === "ArrowUp" ? -1 : 1;
    if (def.list) moveEntry(node, delta);
    else if (node.dataset.field === "noteLabel") {
      const sel = selectionOffsets(node);
      moveNote(ctxOf(node).b, delta, sel ? sel.start : "end");
    }
    return;
  }
  if (e.key === "Enter" && !mod && !e.altKey) {
    e.preventDefault();
    return enterPressed(node);
  }
  if (e.key === "Backspace" && !mod && !e.altKey) {
    if (def.list && backspaceInEntry(node)) return e.preventDefault();
    if (node.dataset.field === "noteLabel" && backspaceInLabel(node)) return e.preventDefault();
  }
}

/** Plain text arriving as one piece (paste, a long insert): several lines become several entries in a list, else it is inserted as is. */
function pastePlain(node, text) {
  if (text === "") return;
  if (defOf(node).list && /\n/.test(text.replace(/\n+$/, ""))) pasteIntoList(node, text);
  else insertPlain(node, text);
}

function onFieldPaste(node, e) {
  e.preventDefault();
  pastePlain(node, plainTextOf(e.clipboardData));
}

/** A multi-line paste into a list entry becomes several entries (blank lines dropped). */
function pasteIntoList(node, text) {
  const name = node.dataset.field;
  const c = ctxOf(node);
  const lines = text.split("\n").filter((line) => line.trim() !== "");
  if (lines.length === 0) return;
  const ghost = node.dataset.ghost === "true";
  const value = node.textContent;
  const sel = selectionOffsets(node) || { start: value.length, end: value.length };
  const entries = lines.map((line, n) => (n === 0 ? value.slice(0, sel.start) + line : line));
  const caretAt = entries[entries.length - 1].length;
  entries[entries.length - 1] += value.slice(sel.end);
  const j = ghost ? 0 : indexOfEntry(name, c);
  const count = listOf(S.working.sermon, name, c).length;
  const room = Math.max(1, listMax(name) - count + (ghost ? 0 : 1));
  const cap = FIELDS[name].max;
  const inserted = entries.slice(0, room).map((entry) => entry.slice(0, cap));
  edit((s) => {
    const list = listOf(s, name, c);
    let next = inserted;
    if (name === "point" && !ghost) {
      // the item's context and link stay with its first half that has text, as when it is split
      const keeper = sel.start === 0 && value.slice(sel.end) !== "" ? inserted.length - 1 : 0;
      next = inserted.map((entry, n) => (n === keeper ? withPointText(list[j], entry) : entry));
    }
    list.splice(j, ghost ? 0 : 1, ...next);
  });
  renderList(name, c);
  focusEntry(name, c, j + inserted.length - 1, Math.min(caretAt, inserted[inserted.length - 1].length));
}

function onFieldDrop(node, e) {
  e.preventDefault();
  const text = plainTextOf(e.dataTransfer);
  if (text === "") return;
  let range = null;
  if (document.caretPositionFromPoint) {
    const pos = document.caretPositionFromPoint(e.clientX, e.clientY);
    if (pos && node.contains(pos.offsetNode)) {
      range = document.createRange();
      range.setStart(pos.offsetNode, pos.offset);
    }
  } else if (document.caretRangeFromPoint) {
    range = document.caretRangeFromPoint(e.clientX, e.clientY);
    if (range && !node.contains(range.startContainer)) range = null;
  }
  node.focus();
  if (range) {
    range.collapse(true);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  }
  insertPlain(node, text);
}

/** Focus shows the raw text (markers visible); blur shows the slide's rendering again and drops an empty entry. */
function onFieldFocusIn(node) {
  if (S.quiet || !node.firstElementChild) return;
  const def = defOf(node);
  quietly(() => {
    node.textContent = def.get(ctxOf(node));
  });
}

function onFieldFocusOut(node) {
  if (S.quiet || !node.isConnected || !document.hasFocus()) return; // the window lost focus (another app or tab): the field stays as it is
  const def = defOf(node);
  const c = ctxOf(node);
  if (def.inline || def.verses) paintField(node, def.get(c));
  if (def.list && node.dataset.ghost !== "true" && node.textContent === "") dropEmptyEntry(node);
}

/** A click on a rendered field with markup: show the raw text and keep the caret where the click was. */
function onFieldMouseDown(node, e) {
  if (e.button !== 0 || document.activeElement === node || !node.firstElementChild) return;
  const shown = renderedOffsetAt(node, e.clientX, e.clientY);
  e.preventDefault();
  node.focus();
  const raw = defOf(node).get(ctxOf(node));
  if (node.firstElementChild) quietly(() => { node.textContent = raw; });
  placeCaret(node, shown === null ? "end" : rawOffset(raw, shown));
}

export function bindFields() {
  const view = $("view-editor");
  const fieldOf = (e) => {
    const target = e.target instanceof Element ? e.target : e.target && e.target.parentElement;
    return target ? target.closest("[data-field]") : null;
  };
  // Text never leaves a field by dragging (the drop would copy it); only plain text dropped from outside is inserted.
  on(view, "dragstart", (e) => {
    if (fieldOf(e)) e.preventDefault();
  });
  on(view, "input", (e) => {
    const node = fieldOf(e);
    if (node) onFieldInput(node, e);
  });
  on(view, "beforeinput", (e) => {
    const node = fieldOf(e);
    if (node) onFieldBeforeInput(node, e);
  });
  on(view, "compositionend", (e) => {
    const node = fieldOf(e);
    if (node) onFieldInput(node, { isComposing: false });
  });
  on(view, "paste", (e) => {
    const node = fieldOf(e);
    if (node) onFieldPaste(node, e);
  });
  on(view, "dragover", (e) => {
    if (fieldOf(e)) e.preventDefault();
  });
  on(view, "drop", (e) => {
    const node = fieldOf(e);
    if (node) onFieldDrop(node, e);
  });
  on(view, "focusin", (e) => {
    const node = fieldOf(e);
    if (node) onFieldFocusIn(node);
  });
  on(view, "focusout", (e) => {
    const node = fieldOf(e);
    if (node) onFieldFocusOut(node);
  });
  on(view, "mousedown", (e) => {
    const node = fieldOf(e);
    if (node) onFieldMouseDown(node, e);
  });
  on($("edTitle"), "input", (e) => edit((sermon) => { sermon.title = e.target.value; }, { key: "title" }));
  on($("edTitle"), "keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      focusSelectedThumb();
    }
  });
}
