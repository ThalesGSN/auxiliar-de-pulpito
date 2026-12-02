// Lighthouse app core: editor-ops. Pure logic (no DOM). Split from the former single-file core.
import { normalizeHex } from "./appearance.js";
import { FONTS, LIMITS } from "./constants.js";
import { clamp, clone, cut, hasOwn, isObject } from "./helpers.js";
import { canonicalSlide } from "./serialize.js";

/* ---------- 15. Editor helpers ---------- */

export function moveItem(array, from, to) {
  const copy = array.slice();
  const inRange = (i) => Number.isInteger(i) && i >= 0 && i < copy.length;
  if (!inRange(from) || !inRange(to)) return copy;
  copy.splice(to, 0, copy.splice(from, 1)[0]);
  return copy;
}

/** Moves a slide; the cover (index 0) never moves and nothing moves before it. */
export function moveSlide(slides, from, to) {
  if (!Number.isInteger(from) || from < 1 || from >= slides.length) return slides.slice();
  return moveItem(slides, from, clamp(to, 1, slides.length - 1));
}

export const createEmptySlide = (type) =>
  type === "reading" ? { type: "reading", label: "", title: "" } : { type: "item", label: "", title: "", points: [] };

/** Switches between item and reading; anything else returns an unchanged copy. */
export function changeSlideType(slide, type) {
  const switchable = ["item", "reading"];
  if (slide.type === type || !switchable.includes(slide.type) || !switchable.includes(type)) return clone(slide);
  return clone(canonicalSlide({ ...slide, type }));
}

export function blockToEditor(block) {
  if (Array.isArray(block.items)) return { label: block.label, kind: "items", value: block.items.join("\n") };
  if (Array.isArray(block.paragraphs)) return { label: block.label, kind: "paragraphs", value: block.paragraphs.join("\n\n") };
  return { label: block.label, kind: "text", value: block.text ?? "" };
}

/** The reverse of blockToEditor, clamped to the schema limits so the result always validates. */
export function editorToBlock({ label, kind, value }) {
  const text = String(value ?? "").replace(/\r\n?/g, "\n");
  const block = { label: cut(String(label ?? ""), LIMITS.len.blockLabel) };
  const entries = (parts) =>
    parts.map((part) => cut(part.trim(), LIMITS.len.blockText)).filter(Boolean).slice(0, LIMITS.maxBlockEntries);
  if (kind === "items") block.items = entries(text.split("\n"));
  else if (kind === "paragraphs") block.paragraphs = entries(text.split(/\n[ \t]*\n/));
  else block.text = cut(text, LIMITS.len.blockText);
  return block;
}

export const blockHasContent = (block) => block.label.trim() !== "" || blockToEditor(block).value.trim() !== "";

export function slideHasContent(slide) {
  const points = slide.points || [];
  const details = slide.details || [];
  return slide.label.trim() !== "" || slide.title.trim() !== "" || slide.minutes > 0 || points.some((p) => p.trim() !== "") || details.length > 0;
}

/** A copy of the sermon with `accent`/`font` from the patch applied (null deletes, invalid values are ignored). */
export function changeAppearance(sermon, patch) {
  const copy = clone(sermon);
  const next = isObject(copy.appearance) ? copy.appearance : {};
  const wanted = isObject(patch) ? patch : {};
  if (hasOwn(wanted, "accent")) {
    if (wanted.accent === null) delete next.accent;
    else if (normalizeHex(wanted.accent)) next.accent = normalizeHex(wanted.accent);
  }
  if (hasOwn(wanted, "font")) {
    if (wanted.font === null) delete next.font;
    else if (FONTS.some((font) => font.id === wanted.font)) next.font = wanted.font;
  }
  if (hasOwn(wanted, "hideCounter")) {
    if (wanted.hideCounter === null || wanted.hideCounter === false) delete next.hideCounter;
    else if (wanted.hideCounter === true) next.hideCounter = true;
  }
  const ordered = {};
  if (next.accent) ordered.accent = next.accent;
  if (next.font) ordered.font = next.font;
  if (next.hideCounter === true) ordered.hideCounter = true;
  // Rebuilt so that `appearance` sits between `reading` and `slides`.
  const { appearance: ignored, slides, ...rest } = copy;
  return Object.keys(ordered).length === 0 ? { ...rest, slides } : { ...rest, appearance: ordered, slides };
}

export const isIndex = (k, min, length) => Number.isInteger(k) && k >= min && k < length;

/** Inserts a copy of `slide` after index `k` (clamped); a cover, or a full list, gives an unchanged copy. */
export function insertSlideAfter(slides, k, slide) {
  const copy = clone(slides);
  if (copy.length >= LIMITS.maxSlides || !isObject(slide) || slide.type === "cover") return copy;
  const position = Number.isInteger(k) ? clamp(k, 0, copy.length - 1) + 1 : copy.length;
  copy.splice(position, 0, clone(slide));
  return copy;
}

export function duplicateSlide(slides, k) {
  const copy = clone(slides);
  if (!isIndex(k, 1, copy.length) || copy.length >= LIMITS.maxSlides) return copy;
  copy.splice(k + 1, 0, clone(copy[k]));
  return copy;
}

export function deleteSlide(slides, k) {
  const copy = clone(slides);
  if (isIndex(k, 1, copy.length)) copy.splice(k, 1);
  return copy;
}

/** Splits entry `j` at `offset` into two entries (a new one at j+1), unless the list is full. */
export function splitEntry(list, j, offset, max) {
  const copy = list.slice();
  if (!isIndex(j, 0, copy.length)) return { list: copy, index: -1, offset: 0 };
  const at = clamp(Number.isFinite(offset) ? Math.trunc(offset) : 0, 0, copy[j].length);
  if (copy.length >= max) return { list: copy, index: j, offset: at };
  copy.splice(j, 1, copy[j].slice(0, at), copy[j].slice(at));
  return { list: copy, index: j + 1, offset: 0 };
}

/** Appends entry `j` to entry `j-1` when the result fits in `maxLength`. */
export function joinEntry(list, j, maxLength) {
  const copy = list.slice();
  if (!isIndex(j, 0, copy.length)) return { list: copy, index: -1, offset: 0 };
  if (j < 1 || copy[j - 1].length + copy[j].length > maxLength) return { list: copy, index: j, offset: 0 };
  const offset = copy[j - 1].length;
  copy.splice(j - 1, 2, copy[j - 1] + copy[j]);
  return { list: copy, index: j - 1, offset };
}

/** One half-minute step up or down; null means "no minutes". */
export function stepMinutes(minutes, direction) {
  const m = minutes > 0 ? minutes : 0;
  if (direction > 0) return Math.min(Math.floor(m * 2) / 2 + 0.5, LIMITS.maxMinutes);
  const next = Math.ceil(m * 2) / 2 - 0.5;
  return next <= 0 ? null : next;
}

export const changeBlockKind = (block, kind) => editorToBlock({ ...blockToEditor(block), kind });
