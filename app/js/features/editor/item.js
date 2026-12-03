// Lighthouse app UI: features/editor/item. An item's context and its link to a note.
import { LIMITS } from "../../core/constants.js";
import { linkPoint, setPointContext } from "../../core/editor-ops.js";
import { pointContext, pointNote, pointText } from "../../core/helpers.js";
import { t } from "../../core/locale.js";
import { $, el, on } from "../../dom.js";
import { S } from "../../state.js";
import { edSlide, edit } from "./index.js";
import { openMenu } from "./menu.js";
import { addNote, refreshNotesToggle } from "./notes.js";

const buttonOf = (j) => document.querySelector(`#edPoints [data-item="${j}"]`);

/** The button beside item j: it shows what the item has, and is off while the item has no text. */
export function itemButton(j) {
  const button = el("button", { type: "button", class: "ed-item-menu", "data-item": j, "aria-haspopup": "menu", "aria-expanded": "false" });
  paintItemButton(button, j);
  return button;
}

function paintItemButton(button, j) {
  const point = edSlide().points[j] ?? "";
  const context = pointContext(point) !== "";
  const link = pointNote(point) !== "";
  const states = [context && t("edit.item.hasContext"), link && t("edit.item.hasLink")].filter(Boolean);
  const label = [t("edit.item.options", { n: j + 1 }), ...states].join(", ");
  button.setAttribute("aria-label", label);
  button.title = label;
  button.disabled = pointText(point) === "";
  button.classList.toggle("ed-has-extra", context || link);
  button.replaceChildren(
    ...(context ? [el("span", { class: "ed-mark-context", "aria-hidden": "true" }, "i")] : []),
    ...(link ? [el("span", { class: "ed-mark-link", "aria-hidden": "true" }, "↗")] : []),
    ...(context || link ? [] : [el("span", { "aria-hidden": "true" }, "⋯")])
  );
}

/** Repaints the button of item j, giving it its index (the empty placeholder item has none until typed in). */
export function refreshItemButton(row, j) {
  const button = row.querySelector(".ed-item-menu");
  if (!button) return;
  button.dataset.item = String(j);
  paintItemButton(button, j);
}

const noteTitle = (block, b) => {
  const title = block.label.trim() || t("edit.item.link.untitled", { n: b + 1 });
  return title.length > 40 ? title.slice(0, 40) + "…" : title;
};

function applyToSlide(operation, j, value) {
  const k = S.selected;
  edit((s) => {
    s.slides[k] = operation(s.slides[k], j, value);
  });
  const button = buttonOf(j);
  if (button) paintItemButton(button, j);
}

function newNoteAndLink(j) {
  const k = S.selected;
  S.notesOpen = true;
  refreshNotesToggle();
  addNote((slide) => linkPoint(slide, j, slide.details.length - 1));
  const button = document.querySelector(`#edPoints [data-item="${j}"]`);
  if (button && S.selected === k) paintItemButton(button, j);
}

export function openItemMenu(button) {
  closeContextEditor();
  const j = Number(button.dataset.item);
  const point = edSlide().points[j];
  const notes = edSlide().details || [];
  const context = pointContext(point);
  const linked = pointNote(point);
  openMenu({
    anchor: button,
    items: [
      { action: "context", text: context ? "edit.item.context.edit" : "edit.item.context.add" },
      ...(context ? [{ action: "context-remove", text: "edit.item.context.remove" }] : []),
      ...notes.map((block, b) => ({ action: `link-${b}`, label: t("edit.item.link.to", { title: noteTitle(block, b) }), radio: true, checked: linked !== "" && block.id === linked })),
      { action: "link-new", text: "edit.item.link.new", disabled: notes.length >= LIMITS.maxBlocks },
      ...(linked ? [{ action: "link-remove", text: "edit.item.link.remove" }] : []),
    ],
    onPick(action) {
      if (action === "context") openContextEditor(j);
      else if (action === "context-remove") applyToSlide(setPointContext, j, "");
      else if (action === "link-new") newNoteAndLink(j);
      else if (action === "link-remove") applyToSlide(linkPoint, j, null);
      else applyToSlide(linkPoint, j, Number(action.slice(5)));
    },
  });
}

/* -- the context editor: a small box beside the item -- */

let box = null; // { node, j, typed, outside }

export function closeContextEditor({ focus = false } = {}) {
  if (!box) return;
  const { node, j, outside } = box;
  box = null;
  document.removeEventListener("pointerdown", outside, true);
  node.remove();
  if (focus) buttonOf(j)?.focus({ preventScroll: true });
}

function openContextEditor(j) {
  closeContextEditor();
  const anchor = buttonOf(j);
  if (!anchor) return;
  const label = t("edit.item.context.label", { n: j + 1 });
  const area = el("textarea", { id: "edContextText", rows: "4", maxlength: LIMITS.len.pointContext, "aria-label": label, placeholder: t("edit.item.context.placeholder") });
  area.value = pointContext(edSlide().points[j]);
  const count = el("span", { class: "ed-context-count" });
  const refreshCount = () => (count.textContent = `${area.value.length} / ${LIMITS.len.pointContext}`);
  refreshCount();
  const done = el("button", { type: "button", id: "edContextDone" }, t("edit.item.context.done"));
  const node = el("div", { id: "edContext", class: "ed-context", role: "dialog", "aria-label": label }, area, el("div", { class: "ed-context-foot" }, count, done));
  const outside = (e) => !node.contains(e.target) && closeContextEditor();
  box = { node, j, typed: false, outside };
  const k = S.selected;
  on(area, "input", () => {
    refreshCount();
    // one editing session is one undo step, however long the pauses
    edit((s) => {
      s.slides[k] = setPointContext(s.slides[k], j, area.value);
    }, { merge: box.typed });
    box.typed = true;
    const button = buttonOf(j);
    if (button) paintItemButton(button, j);
  });
  on(node, "keydown", (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    closeContextEditor({ focus: true });
  });
  on(done, "click", () => closeContextEditor({ focus: true }));
  document.addEventListener("pointerdown", outside, true);
  $("view-editor").appendChild(node);
  const rect = anchor.getBoundingClientRect();
  const left = Math.min(rect.right - node.offsetWidth, innerWidth - node.offsetWidth - 8);
  let top = rect.bottom + 6;
  if (top + node.offsetHeight > innerHeight - 8) top = rect.top - node.offsetHeight - 6;
  node.style.left = `${Math.max(8, left)}px`;
  node.style.top = `${Math.max(8, Math.min(top, innerHeight - node.offsetHeight - 8))}px`;
  area.focus({ preventScroll: true });
}
