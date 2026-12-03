// Lighthouse app core: helpers. Pure logic (no DOM). Split from the former single-file core.
import { t } from "./locale.js";

/* ==========================================================================
   Lighthouse app: pure logic (no DOM, no browser APIs).
   Everything here takes plain values (and an injected Storage-like object)
   and returns plain values. Nothing in this block ever throws on bad input.
   ========================================================================== */

/* ---------- 1. Constants ---------- */

export function deepFreeze(value) {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

/* ---------- 2. Small shared helpers ---------- */

export const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
export const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
export const isString = (v) => typeof v === "string";
export const isAbsent = (v) => v === undefined || v === null;
export const ownValue = (obj, key) => (hasOwn(obj, key) ? obj[key] : undefined);
export const clone = (value) => JSON.parse(JSON.stringify(value));
export const clamp = (n, min, max) => Math.min(Math.max(n, min), max);
export const round2 = (n) => Math.round(n * 100) / 100;
export const cut = (text, max) => (text.length > max ? text.slice(0, max) : text);

/* A point of an item slide is a plain string, or { text, context?, note? } when it has context or a link to a note. */
export const pointText = (point) => (isString(point) ? point : (point?.text ?? ""));
export const pointContext = (point) => (isString(point) ? "" : (point?.context ?? ""));
export const pointNote = (point) => (isString(point) ? "" : (point?.note ?? ""));
/** The shortest form of a point: a string unless there is context or a link. */
export function makePoint(text, context = "", note = "") {
  if (!context && !note) return text;
  return { text, ...(context ? { context } : {}), ...(note ? { note } : {}) };
}
export const withPointText = (point, text) => makePoint(text, pointContext(point), pointNote(point));

/** Builds an issue; `slide` is the 0-based input index when the path starts with slides[i]. */
export function makeIssue(level, code, path, description, displayPath, sermonInput) {
  const slideMatch = /^slides\[(\d+)\](?:\.(.*))?$/.exec(path);
  const slide = slideMatch ? Number(slideMatch[1]) : null;
  return { level, code, path, slide, message: describeLocation(displayPath || path, slideMatch, sermonInput) + description };
}

export function shorten(text) {
  const s = String(text);
  return s.length > 40 ? s.slice(0, 40) + "…" : s;
}

export function describeLocation(path, slideMatch, sermonInput) {
  if (path === "") return "";
  if (!slideMatch) return t("validate.prefix.field", { path });
  const index = Number(slideMatch[1]);
  const input = isObject(sermonInput) && Array.isArray(sermonInput.slides) ? sermonInput.slides[index] : null;
  const title = isObject(input) && isString(input.title) && input.title !== "" ? ` (“${shorten(input.title)}”)` : "";
  const rest = path.replace(/^slides\[\d+\]\.?/, "");
  const n = index + 1;
  return rest === "" ? t("validate.prefix.slide", { n, title }) : t("validate.prefix.slideField", { n, title, field: rest });
}
