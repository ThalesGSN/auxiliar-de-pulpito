// Lighthouse app core: validate. Pure logic (no DOM). Split from the former single-file core.
import { normalizeHex } from "./appearance.js";
import { DEFAULT_TIMERS, FONTS, ITEM_EXTRAS_SCHEMA_VERSION, LIMITS, SCHEMA_VERSION, TIMER_CHECKS, TIMER_LIMITS } from "./constants.js";
import { isAbsent, isObject, isString, makeIssue, makePoint, ownValue, pointContext, pointNote, pointText, round2, shorten } from "./helpers.js";
import { slugify } from "./ids.js";
import { t } from "./locale.js";
import { timersAreDefault } from "./timers.js";

/* ---------- 5. Validation: any input to the canonical sermon ---------- */

export const KNOWN_KEYS = {
  root: ["schemaVersion", "id", "title", "passage", "reading", "appearance", "timers", "slides"],
  reading: ["reference", "version", "verses"],
  appearance: ["accent", "font", "hideCounter"],
  timers: ["enabled", "showTotal", "showItem", "totalMode", "itemMode", "totalWarn", "totalLate", "itemWarn", "itemLate", "warnPercent", "colorMode"],
  verse: ["n", "text", "t"],
  slide: ["type", "label", "title", "minutes", "points", "details"],
  block: ["id", "label", "items", "text", "paragraphs"],
  point: ["text", "context", "note"],
};
export const SLIDE_TYPES = ["cover", "item", "reading"];
export const CONTENT_KINDS = ["items", "text", "paragraphs"];

export function typeName(value) {
  if (value === null) return t("validate.type.null");
  if (Array.isArray(value)) return t("validate.type.list");
  const names = { string: "validate.type.text", number: "validate.type.number", object: "validate.type.object" };
  return t(names[typeof value] || "validate.type.boolean");
}

export const join = (path, key) => (path === "" ? key : `${path}.${key}`);
export const at = (path, index) => `${path}[${index}]`;

/** Collects issues (capped), builds messages and offers typed field readers. */
export function createValidation(input) {
  const issues = { error: [], warning: [] };
  let failed = false;

  function report(level, code, path, description, displayPath) {
    if (level === "error") failed = true;
    if (issues[level].length < LIMITS.maxIssues) {
      issues[level].push(makeIssue(level, code, path, t(description), displayPath, input));
    }
  }
  const error = (code, path, description) => report("error", code, path, description);
  const warn = (code, path, description, displayPath) => report("warning", code, path, description, displayPath);

  const wrongType = (path, expected, value) => error("type", path, t("validate.wrongType", { expected: t(expected), type: typeName(value) }));

  /** Reads an optional string (null counts as absent). Returns undefined when absent or invalid. */
  function optionalString(value, path, max) {
    if (isAbsent(value)) return undefined;
    if (!isString(value)) return void wrongType(path, "validate.expected.text", value);
    if (value.length > max) return void error("too-long", path, t("validate.tooLong", { length: value.length, max }));
    return value;
  }

  /** Reads a list; over the limit it reports too-many and keeps only the first `max` entries. */
  function readList(value, path, max) {
    if (!Array.isArray(value)) return void wrongType(path, "validate.expected.list", value);
    if (value.length > max) error("too-many", path, t("validate.tooMany", { count: value.length, max }));
    return value.slice(0, max);
  }

  /** Reads a list of strings; empty strings are kept. Returns undefined when the list itself is invalid. */
  function readStrings(value, path, maxEntries, maxLength) {
    const list = readList(value, path, maxEntries);
    return list && list.map((entry, k) => {
      const entryPath = at(path, k);
      return (isString(entry) ? optionalString(entry, entryPath, maxLength) : void wrongType(entryPath, "validate.expected.text", entry)) ?? "";
    });
  }

  /** After splitting and cover rules the canonical list may still be too long (unless the input list already was). */
  function checkCanonicalCount(input, canonical, path, max) {
    if (input.length <= max && canonical.length > max) error("too-many", path, t("validate.tooMany", { count: canonical.length, max }));
  }

  function warnUnknownKeys(object, known, path) {
    for (const key of Object.keys(object)) {
      if (!known.includes(key)) warn("unknown-field", join(path, key), "validate.unknownField", join(path, shorten(key)));
    }
  }

  return { issues, isOk: () => !failed, error, warn, wrongType, optionalString, readList, readStrings, checkCanonicalCount, warnUnknownKeys, report };
}

export function readSchemaVersion(raw, v) {
  if (isAbsent(raw)) {
    v.warn("missing-version", "schemaVersion", "validate.version.missing");
    return true;
  }
  if ([SCHEMA_VERSION, ITEM_EXTRAS_SCHEMA_VERSION].some((n) => raw === n || raw === String(n))) return true;
  if (typeof raw === "number" && Number.isInteger(raw) && raw > ITEM_EXTRAS_SCHEMA_VERSION) {
    v.error("unsupported-version", "schemaVersion", t("validate.version.unsupported", { version: raw }));
    return false;
  }
  v.wrongType("schemaVersion", "validate.expected.one", raw);
  return true;
}

export function readId(raw, title, v) {
  const fallback = slugify(isString(title) ? title : "") || "sermao";
  const original = typeof raw === "number" ? String(raw) : raw;
  const slug = isString(original) ? slugify(original) : "";
  if (slug === "") {
    v.warn("id-generated", "id", t("validate.id.generated", { id: fallback }));
    return fallback;
  }
  if (slug !== original) v.warn("id-sanitized", "id", t("validate.id.sanitized", { from: shorten(original), to: slug }));
  return slug;
}

export function readTitle(raw, v) {
  if (raw === undefined) return void v.error("required", "title", "validate.required");
  if (raw === null) return void v.wrongType("title", "validate.expected.text", raw);
  const title = v.optionalString(raw, "title", LIMITS.len.title);
  if (title === "") v.warn("empty-title", "title", "validate.empty");
  return title;
}

export function readVerseNumber(raw, path, v) {
  if (raw === undefined) return void v.error("required", path, "validate.required");
  const digits = isString(raw) && /^\d+$/.test(raw);
  if (!digits && !Number.isInteger(raw)) return void v.wrongType(path, "validate.expected.integer", raw);
  const n = digits ? Number(raw) : raw;
  if (n < 1 || n > LIMITS.maxVerseNumber) {
    return void v.error("range", path, t("validate.verse.range", { max: LIMITS.maxVerseNumber, value: n }));
  }
  return n;
}

export function readVerse(raw, path, v) {
  if (!isObject(raw)) return void v.wrongType(path, "validate.expected.object", raw);
  const n = readVerseNumber(ownValue(raw, "n"), join(path, "n"), v);
  const rawText = isAbsent(ownValue(raw, "text")) ? ownValue(raw, "t") : raw.text;
  const text = readVerseText(rawText, join(path, "text"), v);
  v.warnUnknownKeys(raw, KNOWN_KEYS.verse, path);
  return { n, text };
}

export function readVerseText(raw, path, v) {
  if (raw === undefined) return void v.error("required", path, "validate.required");
  if (raw === null) return void v.wrongType(path, "validate.expected.text", raw);
  return v.optionalString(raw, path, LIMITS.len.verseText);
}

/** Reads `reading`; `passage` is the fallback for the reference (and the reverse is handled by the caller). */
export function readReading(raw, passage, v) {
  if (!isAbsent(raw) && !isObject(raw)) {
    v.wrongType("reading", "validate.expected.object", raw);
    return { reference: "", version: "", verses: [] };
  }
  const reading = isObject(raw) ? raw : {};
  const rawReference = ownValue(reading, "reference");
  const reference = v.optionalString(rawReference, "reading.reference", LIMITS.len.reference) ?? (isString(passage) ? passage : "");
  const version = v.optionalString(ownValue(reading, "version"), "reading.version", LIMITS.len.version) ?? "";
  const rawVerses = ownValue(reading, "verses");
  const list = isAbsent(rawVerses) ? [] : v.readList(rawVerses, "reading.verses", LIMITS.maxVerses) || [];
  const verses = list.map((verse, k) => readVerse(verse, at("reading.verses", k), v));
  v.warnUnknownKeys(reading, KNOWN_KEYS.reading, "reading");
  return { reference, version, verses };
}

/** Optional per-sermon look. Never an error: bad values are warned about and dropped; returns undefined when nothing valid is left. */
export function readAppearance(raw, v) {
  if (isAbsent(raw)) return undefined;
  if (!isObject(raw)) {
    v.warn("invalid-appearance", "appearance", "validate.appearance.invalid");
    return undefined;
  }
  const out = {};
  const accent = ownValue(raw, "accent");
  if (!isAbsent(accent) && accent !== "") {
    const hex = normalizeHex(accent);
    if (hex) out.accent = hex;
    else v.warn("invalid-accent", "appearance.accent", "edit.customColor.invalid");
  }
  const font = ownValue(raw, "font");
  if (!isAbsent(font) && font !== "") {
    if (FONTS.some((f) => f.id === font)) out.font = font;
    else v.warn("invalid-font", "appearance.font", "validate.appearance.font");
  }
  const hideCounter = ownValue(raw, "hideCounter");
  if (!isAbsent(hideCounter)) {
    if (typeof hideCounter === "boolean") {
      if (hideCounter) out.hideCounter = true;
    } else v.warn("invalid-hide-counter", "appearance.hideCounter", "validate.appearance.hideCounter");
  }
  v.warnUnknownKeys(raw, KNOWN_KEYS.appearance, "appearance");
  return Object.keys(out).length > 0 ? out : undefined;
}

export const TIMER_WARNINGS = {
  enabled: ["invalid-timers-enabled", "validate.timers.enabled"],
  showTotal: ["invalid-timers-show-total", "validate.timers.showTotal"],
  showItem: ["invalid-timers-show-item", "validate.timers.showItem"],
  totalMode: ["invalid-timers-total-mode", "validate.timers.totalMode"],
  itemMode: ["invalid-timers-item-mode", "validate.timers.itemMode"],
  totalWarn: ["invalid-timers-total-warn", "validate.timers.totalWarn"],
  totalLate: ["invalid-timers-total-late", "validate.timers.totalLate"],
  itemWarn: ["invalid-timers-item-warn", "validate.timers.itemWarn"],
  itemLate: ["invalid-timers-item-late", "validate.timers.itemLate"],
  warnPercent: ["invalid-timers-warn-percent", "validate.timers.warnPercent"],
  colorMode: ["invalid-timers-color-mode", "validate.timers.colorMode"],
};

/** Optional per-sermon timer options. Never an error: bad values are warned about and replaced by the defaults; undefined when nothing differs from them. */
export function readTimers(raw, v) {
  if (isAbsent(raw)) return undefined;
  if (!isObject(raw)) {
    v.warn("invalid-timers", "timers", "validate.appearance.invalid");
    return undefined;
  }
  const out = { ...DEFAULT_TIMERS };
  for (const key of Object.keys(DEFAULT_TIMERS)) {
    const value = ownValue(raw, key);
    if (isAbsent(value)) continue;
    if (TIMER_CHECKS[key](value)) out[key] = value;
    else {
      const [code, text] = TIMER_WARNINGS[key];
      v.warn(code, "timers." + key, t(text, { min: TIMER_LIMITS.warnPercentMin, max: TIMER_LIMITS.warnPercentMax }));
    }
  }
  v.warnUnknownKeys(raw, KNOWN_KEYS.timers, "timers");
  return timersAreDefault(out) ? undefined : out;
}

/** `minutes`: a number or numeric text, 0 to 600, rounded to 2 decimals; 0 means absent. */
export function readMinutes(raw, path, v) {
  if (isAbsent(raw)) return undefined;
  let value = raw;
  if (isString(raw)) {
    const text = raw.trim().replace(",", ".");
    if (text === "") return undefined;
    if (!/^\d+(\.\d+)?$/.test(text)) return void v.wrongType(path, "validate.expected.number", raw);
    value = Number(text);
    v.warn("minutes-string", path, t("validate.minutes.fromText", { text: shorten(raw), value }));
  } else if (typeof raw !== "number") {
    return void v.wrongType(path, "validate.expected.number", raw);
  }
  if (!Number.isFinite(value) || value < 0 || value > LIMITS.maxMinutes) {
    return void v.error("range", path, t("validate.minutes.range", { max: LIMITS.maxMinutes, value: String(value) }));
  }
  const rounded = round2(value);
  return rounded > 0 ? rounded : undefined;
}

/** The id a note carries so that items can link to it. Never an error: a bad one is dropped. */
export function readNoteId(raw, path, v) {
  if (isAbsent(raw)) return "";
  if (isString(raw) && raw !== "" && raw.length <= LIMITS.len.noteId) return raw;
  v.warn("invalid-note-id", path, "validate.note.id");
  return "";
}

/** A block holds one kind of content; a block with several is split in the order items, text, paragraphs. */
export function readBlock(raw, path, v) {
  if (!isObject(raw)) return void v.wrongType(path, "validate.expected.object", raw);
  const label = v.optionalString(ownValue(raw, "label"), join(path, "label"), LIMITS.len.blockLabel) ?? "";
  const contents = [];
  const entries = (kind) => v.readStrings(raw[kind], join(path, kind), LIMITS.maxBlockEntries, LIMITS.len.blockText);
  for (const kind of CONTENT_KINDS) {
    if (isAbsent(ownValue(raw, kind))) continue;
    const value = kind === "text" ? v.optionalString(raw.text, join(path, "text"), LIMITS.len.blockText) : entries(kind);
    if (value !== undefined) contents.push({ [kind]: value });
  }
  v.warnUnknownKeys(raw, KNOWN_KEYS.block, path);
  const id = readNoteId(ownValue(raw, "id"), join(path, "id"), v);
  const idPart = id ? { id } : {};
  if (contents.length === 0) return [{ ...idPart, label, text: "" }];
  if (contents.length > 1) v.warn("block-split", path, t("validate.block.split", { count: contents.length }));
  return contents.map((content, k) => ({ ...(k === 0 ? idPart : {}), label: k === 0 ? label : "", ...content }));
}

export function readDetails(raw, path, v) {
  if (isAbsent(raw)) return [];
  const list = v.readList(raw, path, LIMITS.maxBlocks) || [];
  const blocks = list.flatMap((block, k) => readBlock(block, at(path, k), v) || []);
  const seen = new Set();
  blocks.forEach((block, k) => {
    if (block.id === undefined) return;
    if (seen.has(block.id)) {
      v.warn("duplicate-note-id", at(path, k), "validate.note.duplicate");
      delete block.id;
    } else seen.add(block.id);
  });
  v.checkCanonicalCount(raw, blocks, path, LIMITS.maxBlocks);
  return blocks;
}

export function readSlideType(raw, path, v) {
  if (isAbsent(raw)) {
    v.warn("type-assumed", path, "validate.slide.typeMissing");
    return "item";
  }
  if (!isString(raw)) {
    v.wrongType(path, "validate.expected.text", raw);
    return "item";
  }
  if (SLIDE_TYPES.includes(raw)) return raw;
  v.warn("unknown-type", path, t("validate.slide.typeUnknown", { type: shorten(raw) }));
  return "item";
}

/** Warns about a field that does not apply to this slide type, unless it is null, "" or []. */
export function ignoreField(object, key, path, v) {
  const value = ownValue(object, key);
  const empty = isAbsent(value) || value === "" || (Array.isArray(value) && value.length === 0);
  if (!empty) v.warn("ignored-field", join(path, key), "validate.slide.fieldIgnored");
}

export function readSlide(raw, index, referenceTitle, v) {
  const path = at("slides", index);
  if (!isObject(raw)) return void v.wrongType(path, "validate.expected.object", raw);
  const type = readSlideType(ownValue(raw, "type"), join(path, "type"), v);
  const slide = { type };
  if (type !== "cover") {
    slide.label = v.optionalString(ownValue(raw, "label"), join(path, "label"), LIMITS.len.label) ?? "";
    const rawTitle = ownValue(raw, "title");
    const titlePath = join(path, "title");
    const title = v.optionalString(rawTitle, titlePath, LIMITS.len.slideTitle);
    slide.title = title ?? (type === "reading" ? referenceTitle : "");
    if (type === "item" && (isAbsent(rawTitle) || title === "")) v.warn("empty-title", titlePath, "validate.empty");
    const minutes = readMinutes(ownValue(raw, "minutes"), join(path, "minutes"), v);
    if (minutes !== undefined) slide.minutes = minutes;
  } else {
    for (const key of ["label", "title", "minutes"]) ignoreField(raw, key, path, v);
  }
  if (type === "item") slide.points = readPoints(ownValue(raw, "points"), join(path, "points"), v);
  else ignoreField(raw, "points", path, v);
  const details = readDetails(ownValue(raw, "details"), join(path, "details"), v);
  if (details.length > 0) slide.details = details;
  linkNotes(slide, details, join(path, "points"), v);
  v.warnUnknownKeys(raw, KNOWN_KEYS.slide, path);
  return slide;
}

/** Drops links to notes the slide does not have, and ids no item links to. */
function linkNotes(slide, details, path, v) {
  const ids = new Set(details.map((block) => block.id).filter(Boolean));
  if (slide.points) {
    slide.points = slide.points.map((point, k) => {
      const note = pointNote(point);
      if (!note || ids.has(note)) return point;
      v.warn("missing-note", join(at(path, k), "note"), "validate.point.link");
      return makePoint(pointText(point), pointContext(point));
    });
  }
  const linked = new Set((slide.points || []).map(pointNote).filter(Boolean));
  for (const block of details) if (!linked.has(block.id)) delete block.id;
}

/** One point: a text, or { text, context?, note? }. Empty strings are kept. */
function readPoint(raw, path, v) {
  if (isString(raw)) return v.optionalString(raw, path, LIMITS.len.point) ?? "";
  if (!isObject(raw)) return void v.wrongType(path, "validate.expected.text", raw) ?? "";
  const rawText = ownValue(raw, "text");
  if (rawText === undefined) v.error("required", join(path, "text"), "validate.required");
  else if (!isString(rawText)) v.wrongType(join(path, "text"), "validate.expected.text", rawText);
  const text = (isString(rawText) && v.optionalString(rawText, join(path, "text"), LIMITS.len.point)) || "";
  const context = v.optionalString(ownValue(raw, "context"), join(path, "context"), LIMITS.len.pointContext) ?? "";
  const rawNote = ownValue(raw, "note");
  let note = "";
  if (isString(rawNote)) note = rawNote;
  else if (!isAbsent(rawNote)) v.warn("missing-note", join(path, "note"), "validate.point.link");
  v.warnUnknownKeys(raw, KNOWN_KEYS.point, path);
  return makePoint(text, context, note);
}

export function readPoints(raw, path, v) {
  if (isAbsent(raw)) return [];
  const list = v.readList(raw, path, LIMITS.maxPoints) || [];
  const points = list.map((entry, k) => readPoint(entry, at(path, k), v));
  if (Array.isArray(raw) && raw.length > LIMITS.recommendedPoints) {
    v.warn("many-points", path, t("validate.slide.manyPoints", { count: raw.length, max: LIMITS.recommendedPoints }));
  }
  return points;
}

/** Reads every slide: covers after the first position are removed, a missing cover is added. */
export function readSlides(raw, referenceTitle, v) {
  if (raw === undefined) return void v.error("required", "slides", "validate.required");
  const list = v.readList(raw, "slides", LIMITS.maxSlides);
  if (!list) return undefined;
  const kept = [];
  list.forEach((entry, index) => {
    const slide = readSlide(entry, index, referenceTitle, v);
    if (slide && slide.type === "cover" && index > 0) {
      v.warn("cover-removed", at("slides", index), "validate.slides.coverRemoved");
    } else if (slide) {
      kept.push(slide);
    }
  });
  if (kept.length === 0 || kept[0].type !== "cover") {
    v.warn("cover-added", "slides", "validate.slides.coverAdded");
    kept.unshift({ type: "cover" });
  }
  v.checkCanonicalCount(raw, kept, "slides", LIMITS.maxSlides);
  return kept;
}

/** Version 1 unless an item has context or a link. */
export const schemaVersionOf = (slides) =>
  slides.some((slide) => (slide.points || []).some((point) => !isString(point))) ? ITEM_EXTRAS_SCHEMA_VERSION : SCHEMA_VERSION;

export function validateSermon(input) {
  const v = createValidation(input);
  const fail = () => ({ ok: false, sermon: null, errors: v.issues.error, warnings: v.issues.warning });
  if (!isObject(input)) {
    v.report("error", "root-type", "", "validate.rootType");
    return fail();
  }
  if (!readSchemaVersion(ownValue(input, "schemaVersion"), v)) return fail();
  const title = readTitle(ownValue(input, "title"), v);
  const id = readId(ownValue(input, "id"), title, v);
  const rawReading = ownValue(input, "reading");
  const rawReference = isObject(rawReading) ? ownValue(rawReading, "reference") : undefined;
  const passage = v.optionalString(ownValue(input, "passage"), "passage", LIMITS.len.passage) ?? (isString(rawReference) ? rawReference : "");
  const reading = readReading(rawReading, passage, v);
  const appearance = readAppearance(ownValue(input, "appearance"), v);
  const timers = readTimers(ownValue(input, "timers"), v);
  const slides = readSlides(ownValue(input, "slides"), reading.reference, v);
  if (reading.reference === "" && slides && slides.some((s) => s.type === "reading")) {
    v.warn("reading-missing", "reading.reference", "validate.reading.missing");
  }
  v.warnUnknownKeys(input, KNOWN_KEYS.root, "");
  if (!v.isOk()) return fail();
  const sermon = { schemaVersion: schemaVersionOf(slides), id, title, passage, reading, ...(appearance ? { appearance } : {}), ...(timers ? { timers } : {}), slides };
  return { ok: true, sermon, errors: [], warnings: v.issues.warning };
}
