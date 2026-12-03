// Lighthouse app core: serialize. Pure logic (no DOM). Split from the former single-file core.
import { normalizeHex } from "./appearance.js";
import { EXAMPLE_ID, EXAMPLE_ID_EN, FONTS, LIMITS } from "./constants.js";
import { hasOwn, isObject, isString, makePoint, pointContext, pointNote, pointText } from "./helpers.js";
import { slugify } from "./ids.js";
import { extractJson, plainIssue } from "./json.js";
import { t } from "./locale.js";
import { resolveTimers, timersAreDefault } from "./timers.js";
import { CONTENT_KINDS, schemaVersionOf, validateSermon } from "./validate.js";

/* ---------- 6. Reading, serializing and comparing sermons ---------- */

export function readSermonText(text) {
  const source = isString(text) ? text : "";
  const failure = (error) => ({ ok: false, sermon: null, errors: [error], warnings: [] });
  if (source.length > LIMITS.maxTextChars) {
    return failure(plainIssue("too-large", t("validate.text.tooLarge", { length: source.length, max: LIMITS.maxTextChars })));
  }
  const extracted = extractJson(source);
  return extracted.ok ? validateSermon(extracted.value) : failure(extracted.error);
}

/** One block in canonical key order (id when linked to, label, then the content kind it holds). */
export function canonicalBlock(block, linked) {
  const out = { ...(linked?.has(block.id) ? { id: block.id } : {}), label: block.label ?? "" };
  for (const kind of CONTENT_KINDS) {
    if (hasOwn(block, kind)) out[kind] = block[kind];
  }
  return out;
}

/** One slide in canonical key order, with the fields that belong to its type. */
export function canonicalSlide(slide) {
  const out = { type: slide.type };
  if (slide.type !== "cover") {
    out.label = slide.label ?? "";
    out.title = slide.title ?? "";
    if (slide.minutes > 0) out.minutes = slide.minutes;
  }
  const details = Array.isArray(slide.details) ? slide.details : [];
  const ids = new Set(details.map((block) => block.id).filter(Boolean));
  const linked = new Set();
  if (slide.type === "item") {
    out.points = (slide.points ?? []).map((point) => {
      const note = ids.has(pointNote(point)) ? pointNote(point) : "";
      if (note) linked.add(note);
      return makePoint(pointText(point), pointContext(point), note);
    });
  }
  if (details.length > 0) out.details = details.map((block) => canonicalBlock(block, linked));
  return out;
}

/** The appearance with only its valid keys, in canonical order; undefined when none is left. */
export function canonicalAppearance(appearance) {
  if (!isObject(appearance)) return undefined;
  const out = {};
  const accent = normalizeHex(appearance.accent);
  if (accent) out.accent = accent;
  if (FONTS.some((f) => f.id === appearance.font)) out.font = appearance.font;
  if (appearance.hideCounter === true) out.hideCounter = true;
  return Object.keys(out).length > 0 ? out : undefined;
}

/** The timers as all four keys in canonical order; undefined when they equal the defaults. */
export function canonicalTimers(sermon) {
  const timers = resolveTimers(sermon);
  return timersAreDefault(timers) ? undefined : timers;
}

export function canonicalSermon(sermon) {
  const reading = sermon.reading;
  const appearance = canonicalAppearance(sermon.appearance);
  const timers = canonicalTimers(sermon);
  const slides = sermon.slides.map(canonicalSlide);
  return {
    schemaVersion: schemaVersionOf(slides),
    id: sermon.id,
    title: sermon.title,
    passage: sermon.passage,
    reading: {
      reference: reading.reference,
      version: reading.version,
      verses: reading.verses.map((verse) => ({ n: verse.n, text: verse.text })),
    },
    ...(appearance ? { appearance } : {}),
    ...(timers ? { timers } : {}),
    slides,
  };
}

export const serializeSermon = (sermon) => JSON.stringify(canonicalSermon(sermon), null, 2) + "\n";
export const SERMON_FILE_EXT = ".srm";
export const exportFilename = (sermon) => (slugify(sermon.title) || sermon.id || "sermao") + SERMON_FILE_EXT;
export const sermonsEqual = (a, b) => serializeSermon(a) === serializeSermon(b);
export const isExampleSermon = (sermon) => sermon != null && (sermon.id === EXAMPLE_ID || sermon.id === EXAMPLE_ID_EN);
