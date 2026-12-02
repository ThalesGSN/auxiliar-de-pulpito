// Lighthouse app core: storage. Pure logic (no DOM). Split from the former single-file core.
import { normalizeHex } from "./appearance.js";
import { DEFAULT_SETTINGS, FONTS, LIMITS, STORAGE_KEYS, THEMES } from "./constants.js";
import { clone, cut, isObject, isString } from "./helpers.js";
import { LOCALE_KEY, chooseLocale, localeFromTag } from "./locale.js";
import { normalizeStoredVerses } from "./markup.js";
import { normalizeSession } from "./timers.js";
import { validateSermon } from "./validate.js";

/* ---------- 12. Storage (injected; never throws) ---------- */

export function createMemoryStorage(initial) {
  const data = new Map(Object.entries(initial || {}).map(([key, value]) => [key, String(value)]));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => void data.set(key, String(value)),
    removeItem: (key) => void data.delete(key),
    key: (index) => [...data.keys()][index] ?? null,
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
  };
}

export const sessionKey = (id) => "pulpito:" + id;
export const readingKey = (id) => "pulpito:" + id + ":leitura";

export function readRaw(storage, key) {
  try {
    return storage.getItem(key);
  } catch (e) {
    return null;
  }
}

/** The parsed JSON stored under `key`, or undefined when absent, unreadable or not JSON. */
export function readJson(storage, key) {
  const raw = readRaw(storage, key);
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return undefined;
  }
}

export function writeResult(action) {
  try {
    action();
    return { ok: true };
  } catch (e) {
    const quota = e && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED" || e.code === 22 || e.code === 1014);
    return { ok: false, error: quota ? "quota" : "unavailable" };
  }
}

export const writeJson = (storage, key, value) => writeResult(() => storage.setItem(key, JSON.stringify(value)));
export const removeKey = (storage, key) => writeResult(() => storage.removeItem(key));

/* 12.1 Session and pasted reading text (keyed by sermon id) */

export const readSession = (storage, id, slideCount) => normalizeSession(readJson(storage, sessionKey(id)), slideCount);
export const writeSession = (storage, id, st) => writeJson(storage, sessionKey(id), st);
export const readReadingOverride = (storage, id) => normalizeStoredVerses(readJson(storage, readingKey(id)));
export const hasReadingOverride = (storage, id) => readRaw(storage, readingKey(id)) !== null;
export const writeReadingOverride = (storage, id, verses) =>
  writeJson(storage, readingKey(id), verses.map((v) => ({ n: v.n, text: v.text })));
export const removeReadingOverride = (storage, id) => removeKey(storage, readingKey(id));

/** A copy of the sermon whose empty reading text is filled from the stored override, if any. */
export function applyReadingOverride(storage, sermon) {
  const copy = clone(sermon);
  if (copy.reading.verses.length === 0) copy.reading.verses = readReadingOverride(storage, copy.id);
  return copy;
}

/** Keeps an existing override equal to the sermon's verses. Returns null when there is no override. */
export function syncReadingOverride(storage, sermon) {
  const id = sermon.id;
  if (!hasReadingOverride(storage, id)) return null;
  const verses = sermon.reading.verses;
  return verses.length > 0 ? writeReadingOverride(storage, id, verses) : removeReadingOverride(storage, id);
}

export function removeSermonData(storage, id) {
  const results = [removeKey(storage, sessionKey(id)), removeReadingOverride(storage, id)];
  return results.find((r) => !r.ok) || { ok: true };
}

/* 12.2 Settings */

export function normalizeSettings(raw) {
  const settings = { ...DEFAULT_SETTINGS };
  if (!isObject(raw)) return settings;
  if (THEMES.includes(raw.theme)) settings.theme = raw.theme;
  settings.accent = normalizeHex(raw.accent) || settings.accent;
  if (FONTS.some((font) => font.id === raw.font)) settings.font = raw.font;
  return settings;
}

export const readSettings = (storage) => normalizeSettings(readJson(storage, STORAGE_KEYS.settings));
export const writeSettings = (storage, settings) => writeJson(storage, STORAGE_KEYS.settings, normalizeSettings(settings));

/* 12.2b Language chosen on this device ("pt" or "en"; absent means "follow the browser") */

export const readLocale = (storage, preferred) => chooseLocale(readRaw(storage, LOCALE_KEY), preferred);
export const writeLocale = (storage, tag) => writeResult(() => storage.setItem(LOCALE_KEY, localeFromTag(tag) || "pt"));

/* 12.3 Working copy: the sermon being presented and edited */

export function readWorkingCopy(storage) {
  const raw = readJson(storage, STORAGE_KEYS.current);
  if (!isObject(raw) || raw.version !== 1) return null;
  const checked = validateSermon(raw.sermon);
  return checked.ok ? { sermon: checked.sermon, dirty: raw.dirty === true } : null;
}

export const writeWorkingCopy = (storage, working) =>
  writeJson(storage, STORAGE_KEYS.current, { version: 1, dirty: working.dirty === true, sermon: working.sermon });

/* 12.4 Library */

export function readLibraryEntry(raw) {
  if (!isObject(raw) || !isString(raw.id) || !isString(raw.name) || !isString(raw.savedAt)) return null;
  const checked = validateSermon(raw.sermon);
  return checked.ok && checked.sermon.id === raw.id
    ? { id: raw.id, name: raw.name, savedAt: raw.savedAt, sermon: checked.sermon }
    : null;
}

export function readLibrary(storage) {
  const raw = readJson(storage, STORAGE_KEYS.library);
  if (!isObject(raw) || raw.version !== 1 || !Array.isArray(raw.entries)) return [];
  const byDateThenName = (a, b) =>
    a.savedAt === b.savedAt ? a.name.localeCompare(b.name, "pt-BR") : a.savedAt < b.savedAt ? 1 : -1;
  return raw.entries.map(readLibraryEntry).filter(Boolean).sort(byDateThenName);
}

/** The entries array exactly as stored (readable or not); empty when the stored value has another shape. */
export function rawLibraryEntries(storage) {
  const raw = readJson(storage, STORAGE_KEYS.library);
  return isObject(raw) && raw.version === 1 && Array.isArray(raw.entries) ? raw.entries : [];
}

export const writeLibrary = (storage, entries) => writeJson(storage, STORAGE_KEYS.library, { version: 1, entries });
export const libraryIds = (storage) => readLibrary(storage).map((entry) => entry.id);
export const libraryGet = (storage, id) => readLibrary(storage).find((entry) => entry.id === id) || null;

/**
 * Writes the library with `replacement` in place of the raw entry whose id is `id` (removed when null,
 * appended when there was none). Every other raw entry stays exactly as stored, readable or not.
 */
export function writeLibraryChange(storage, id, replacement) {
  const raw = rawLibraryEntries(storage);
  const matches = (entry) => isObject(entry) && entry.id === id;
  const rest = raw.flatMap((entry) => (matches(entry) ? (replacement ? [replacement] : []) : [entry]));
  return writeLibrary(storage, raw.some(matches) || !replacement ? rest : [...rest, replacement]);
}

/** Saves (inserts or updates by id). An existing entry keeps its name. */
export function librarySave(storage, sermon, nowMs) {
  const existing = libraryGet(storage, sermon.id);
  const name = existing ? existing.name : cut(sermon.title.trim() || sermon.id, LIMITS.len.libraryName);
  const entry = { id: sermon.id, name, savedAt: new Date(nowMs).toISOString(), sermon: clone(sermon) };
  const result = writeLibraryChange(storage, sermon.id, entry);
  return result.ok ? { ok: true, created: !existing, entry } : result;
}

export function libraryRename(storage, id, name) {
  const clean = cut(String(name).trim(), LIMITS.len.libraryName);
  if (clean === "") return { ok: false, error: "empty-name" };
  const existing = libraryGet(storage, id);
  if (!existing) return { ok: false, error: "not-found" };
  const entry = { ...existing, name: clean };
  const result = writeLibraryChange(storage, id, entry);
  return result.ok ? { ok: true, entry } : result;
}

export function libraryDelete(storage, id) {
  if (!libraryGet(storage, id)) return { ok: false, error: "not-found" };
  return writeLibraryChange(storage, id, null);
}
