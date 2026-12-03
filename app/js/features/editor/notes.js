// Lighthouse app UI: features/editor/notes.
import { LIMITS } from "../../core/constants.js";
import { blockHasContent, changeBlockKind, joinEntry, moveItem, removeNote, splitEntry } from "../../core/editor-ops.js";
import { pointText, withPointText } from "../../core/helpers.js";
import { t } from "../../core/locale.js";
import { $, appendNodes, el } from "../../dom.js";
import { S } from "../../state.js";
import { pointNode, refreshPointsControls, renderPoints } from "./canvas.js";
import { FIELDS, blockOf, ctxOf, entriesOf, field, focusField, selectionOffsets } from "./fields.js";
import { NOTE_KINDS, edSlide, edit, noteKind, quietly, wide } from "./index.js";
import { refreshItemButton } from "./item.js";
import { openMenu } from "./menu.js";
import { showToast } from "./toast.js";

/* 14.9 Notes */

function panelTitleNode(slide) {
  if (slide.type === "reading") return field("panelTitle", { k: S.selected }, { id: "edPanelTitle" });
  return el("div", { id: "edPanelTitle" }, slide.type === "cover" ? S.working.sermon.title : slide.title || "");
}

function noteNode(block, b) {
  const kind = noteKind(block);
  const name = NOTE_KINDS[kind];
  const ctx = { k: S.selected, b };
  const entries = kind === "items" ? block.items : block.paragraphs;
  const entry = (text, e) => field("noteEntry", { ...ctx, e, kind: kind === "items" ? "items" : "paragraphs" }, { tag: kind === "items" ? "li" : "p", className: "ed-note-entry" });
  const ghost = () => field("noteEntry", { ...ctx, e: -1, kind: kind === "items" ? "items" : "paragraphs" }, { tag: kind === "items" ? "li" : "p", className: "ed-note-entry ed-ghost", ghost: true });
  let body;
  if (kind === "text") body = field("noteText", ctx, { tag: "p", className: "ed-note-text" });
  else if (kind === "items") body = el("ol", { class: "ed-note-items" }, entries.length ? entries.map(entry) : [ghost()]);
  else body = entries.length ? entries.map(entry) : [ghost()];
  return el(
    "article", { class: "ed-note", "data-block": b, "data-kind": kind },
    el(
      "div", { class: "ed-note-head" },
      field("noteLabel", ctx, { tag: "h3", className: "ed-note-label" }),
      el("button", { type: "button", class: "ed-note-menu", "aria-haspopup": "menu", "aria-label": t("edit.note.options", { name, b: b + 1 }) }, `${name} ▾`)
    ),
    body
  );
}

export function renderNotes() {
  const slide = edSlide();
  const blocks = slide.details || [];
  const body = $("edNotesBody");
  const empty = el("p", { class: "nada", id: "edNotesEmpty" }, t(slide.type === "reading" ? "present.details.reading" : "present.details.empty"));
  const add = el("button", { type: "button", id: "edAddNote", "aria-label": t("edit.note.add"), disabled: blocks.length >= LIMITS.maxBlocks }, t("edit.note.addButton"));
  quietly(() => {
    body.replaceChildren();
    appendNodes(body, [panelTitleNode(slide), blocks.map(noteNode), blocks.length === 0 && empty, add]);
  });
  refreshNotesToggle();
}

/** Open by default on wide screens and closed on narrow ones, until the user chooses (kept for the page session, not stored). */
export const notesShown = () => (S.notesOpen === null ? wide() : S.notesOpen);

export function refreshNotesToggle() {
  const open = notesShown();
  $("edNotesToggle").setAttribute("aria-expanded", String(open));
  $("edNotesBody").hidden = !open;
  document.querySelector("#edNotes .ed-notes-count").textContent = `(${(edSlide().details || []).length})`;
}

/* 14.10 Lists of entries: reminders (points) and note entries */

export const listMax = (name) => (name === "point" ? LIMITS.maxPoints : LIMITS.maxBlockEntries);
const listLength = (name) => (name === "point" ? LIMITS.len.point : LIMITS.len.blockText);
export const listOf = (sermon, name, c) => (name === "point" ? sermon.slides[c.k].points : entriesOf(sermon, c));
export const indexOfEntry = (name, c) => (name === "point" ? c.j : c.e);
const withIndex = (name, c, index) => (name === "point" ? { ...c, j: index } : { ...c, e: index });

function entryNodes(name, c) {
  return name === "point"
    ? [...document.querySelectorAll("#edPoints .ed-point")]
    : [...document.querySelectorAll(`#edNotesBody article[data-block="${c.b}"] .ed-note-entry`)];
}

/** Rebuilds the list after a structural change. */
export function renderList(name, c) {
  if (name === "point") renderPoints();
  else renderNotes();
}

export function focusEntry(name, c, index, offset) {
  const nodes = entryNodes(name, c);
  focusField(nodes[Math.min(Math.max(index, 0), nodes.length - 1)], offset);
}

/** Writes a whole list back into the model (points, or the items/paragraphs of a note). */
function assignList(sermon, name, c, list) {
  if (name === "point") sermon.slides[c.k].points = list;
  else {
    const block = blockOf(sermon, c);
    block[block.items ? "items" : "paragraphs"] = list;
  }
}

export function splitAtCaret(node) {
  if (node.dataset.ghost === "true") return;
  const name = node.dataset.field;
  const c = ctxOf(node);
  const j = indexOfEntry(name, c);
  const text = node.textContent;
  const sel = selectionOffsets(node) || { start: text.length, end: text.length };
  const list = listOf(S.working.sermon, name, c).slice();
  list[j] = withPointText(list[j], text.slice(0, sel.start) + text.slice(sel.end));
  const result = splitEntry(list, j, sel.start, listMax(name));
  if (result.index === j || result.index < 0) return;
  edit((s) => assignList(s, name, c, result.list));
  renderList(name, c);
  focusEntry(name, c, result.index, result.offset);
}

/** Backspace with the caret at the very start of an entry: join with the previous one, or delete an empty first one. Returns true when handled. */
export function backspaceInEntry(node) {
  const sel = selectionOffsets(node);
  if (!sel || sel.start !== 0 || sel.end !== 0) return false;
  const name = node.dataset.field;
  const c = ctxOf(node);
  const j = node.dataset.ghost === "true" ? -1 : indexOfEntry(name, c);
  if (j >= 1) {
    const result = joinEntry(listOf(S.working.sermon, name, c), j, listLength(name));
    if (result.index === j) return true;
    edit((s) => assignList(s, name, c, result.list));
    renderList(name, c);
    focusEntry(name, c, result.index, result.offset);
    return true;
  }
  if (node.textContent !== "") return false;
  if (j === 0) {
    edit((s) => listOf(s, name, c).splice(0, 1));
    renderList(name, c);
  }
  focusField(name === "point" ? $("edSlideTitle") : noteLabelOf(c.b), "end");
  return true;
}

const noteLabelOf = (b) => document.querySelector(`#edNotesBody article[data-block="${b}"] .ed-note-label`);

export function moveEntry(node, delta) {
  const name = node.dataset.field;
  const c = ctxOf(node);
  const j = indexOfEntry(name, c);
  const to = j + delta;
  const length = listOf(S.working.sermon, name, c).length;
  if (node.dataset.ghost === "true" || to < 0 || to >= length) return;
  const sel = selectionOffsets(node);
  edit((s) => assignList(s, name, c, moveItem(listOf(s, name, c), j, to)));
  renderList(name, c);
  focusEntry(name, c, to, sel ? sel.start : "end");
}

/** An entry left empty when focus leaves it is dropped from the list (merged into the step that created it). */
export function dropEmptyEntry(node) {
  const name = node.dataset.field;
  const c = ctxOf(node);
  const j = indexOfEntry(name, c);
  if (j < 0 || pointText(listOf(S.working.sermon, name, c)[j]) !== "") return;
  edit((s) => listOf(s, name, c).splice(j, 1), { merge: true, thumbs: "none" });
  quietly(() => {
    const row = name === "point" ? node.parentElement : node;
    const parent = row.parentElement;
    row.remove();
    const rest = name === "point" ? [...parent.querySelectorAll(".ed-point")] : [...parent.querySelectorAll(":scope > .ed-note-entry")];
    rest.forEach((item, n) => {
      const next = withIndex(name, c, n);
      item.dataset[name === "point" ? "point" : "entry"] = String(n);
      item.setAttribute("aria-label", FIELDS[name].label(next));
      if (name === "point") refreshItemButton(item.parentElement, n);
    });
    if (rest.length === 0) parent.appendChild(name === "point" ? pointNode(0) : emptyEntryGhost(c));
  });
  refreshPointsControls();
}

function emptyEntryGhost(c) {
  const block = blockOf(S.working.sermon, c);
  const kind = noteKind(block);
  return field("noteEntry", { ...c, e: -1, kind }, { tag: kind === "items" ? "li" : "p", className: "ed-note-entry ed-ghost", ghost: true });
}

export function addPoint() {
  const k = S.selected;
  edit((s) => s.slides[k].points.push(""));
  renderPoints();
  focusEntry("point", { k }, edSlide().points.length - 1, 0);
}

/** Adds an empty note; `also` may change the slide in the same step (linking an item to the new note). */
export function addNote(also) {
  const k = S.selected;
  edit((s) => {
    s.slides[k].details = [...(s.slides[k].details || []), { label: "", text: "" }];
    if (also) s.slides[k] = also(s.slides[k]);
  });
  renderNotes();
  focusField(noteLabelOf(edSlide().details.length - 1), 0);
}

export function noteBodyEmpty(block) {
  const kind = noteKind(block);
  return kind === "text" ? block.text === "" : block[kind].every((entry) => entry === "");
}

/** The last editable of note b (an entry or its text), else its label. */
function lastEditableOf(b) {
  const article = document.querySelector(`#edNotesBody article[data-block="${b}"]`);
  const nodes = article ? [...article.querySelectorAll("[data-field]")] : [];
  return nodes[nodes.length - 1] || null;
}

export function deleteNote(b, { toast = true } = {}) {
  const k = S.selected;
  const block = edSlide().details[b];
  const content = blockHasContent(block);
  edit((s) => {
    s.slides[k] = removeNote(s.slides[k], b);
  });
  renderPoints(); // links to the note went with it
  renderNotes();
  const target = b > 0 ? lastEditableOf(b - 1) : null;
  if (target) focusField(target, "end");
  else $("edAddNote").focus();
  if (content && toast) showToast(t("edit.note.deleted"));
}

export function moveNote(b, delta, caret = "end") {
  const k = S.selected;
  const to = b + delta;
  const details = edSlide().details || [];
  if (to < 0 || to >= details.length) return;
  edit((s) => {
    s.slides[k].details = moveItem(s.slides[k].details, b, to);
  });
  renderNotes();
  focusField(noteLabelOf(to), caret);
}

function changeNoteKind(b, kind) {
  const k = S.selected;
  if (noteKind(edSlide().details[b]) === kind) return;
  edit((s) => {
    s.slides[k].details[b] = changeBlockKind(s.slides[k].details[b], kind);
  });
  renderNotes();
  const button = document.querySelector(`#edNotesBody article[data-block="${b}"] .ed-note-menu`);
  if (button) button.focus();
}

export function openNoteMenu(button) {
  const article = button.closest("article");
  const b = Number(article.dataset.block);
  const kind = article.dataset.kind;
  const total = (edSlide().details || []).length;
  const kinds = [["kind-items", "items"], ["kind-text", "text"], ["kind-paragraphs", "paragraphs"]];
  openMenu({
    anchor: button,
    items: [
      ...kinds.map(([action, value]) => ({ action, text: NOTE_KINDS[value], radio: true, checked: value === kind })),
      { action: "up", text: "edit.moveUp", disabled: b === 0 },
      { action: "down", text: "edit.moveDown", disabled: b === total - 1 },
      { action: "delete", text: "edit.note.delete" },
    ],
    onPick(action) {
      if (action.startsWith("kind-")) changeNoteKind(b, action.slice(5));
      else if (action === "up") moveNote(b, -1);
      else if (action === "down") moveNote(b, 1);
      else if (action === "delete") deleteNote(b);
    },
  });
}
