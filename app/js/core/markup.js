// Lighthouse app core: markup. Pure logic (no DOM). Split from the former single-file core.
import { LIMITS } from "./constants.js";
import { cut, isObject, isString } from "./helpers.js";

/* ---------- 8. Inline markup: *italic* and **bold** ---------- */

/**
 * Replaces each `delimiter + inner + delimiter` match by its inner units, flagged with `flag`.
 * Units are { ch, bold, italic }, one per UTF-16 unit, so flags from an earlier pass survive.
 */
export function applyMarkup(units, regex, delimiterLength, flag) {
  const text = units.map((u) => u.ch).join("");
  const out = [];
  let last = 0;
  for (const match of text.matchAll(regex)) {
    const innerStart = match.index + delimiterLength;
    out.push(...units.slice(last, match.index));
    out.push(...units.slice(innerStart, innerStart + match[1].length).map((u) => ({ ...u, [flag]: true })));
    last = match.index + match[0].length;
  }
  return out.concat(units.slice(last));
}

export function tokenizeInline(text) {
  const units = String(text).split("").map((ch) => ({ ch, bold: false, italic: false }));
  const segments = [];
  for (const unit of applyMarkup(applyMarkup(units, /\*\*(.+?)\*\*/g, 2, "bold"), /\*(.+?)\*/g, 1, "italic")) {
    const last = segments[segments.length - 1];
    if (last && last.bold === unit.bold && last.italic === unit.italic) last.text += unit.ch;
    else segments.push({ text: unit.ch, bold: unit.bold, italic: unit.italic });
  }
  return segments;
}

/* ---------- 9. Verses ---------- */

export const FOOTNOTE = /#\S+(\s[\d.,\-;]+)?/g;

/** Legacy paste parser, quirks included: finds verse 1, then 2, 3... in sequence. */
export function parseVerses(raw) {
  const text = String(raw ?? "").replace(FOOTNOTE, "").replace(/\s+/g, " ").trim();
  const marker = (n) => new RegExp("(^|[\\s.;:!?”\"’)])" + n + "(?=\\s*[A-ZÀ-Úa-zà-ú“\"‘(])");
  let next = 1;
  const first = text.match(marker(next));
  if (!first) return text ? [{ n: 1, text }] : [];
  const verses = [];
  let pos = first.index + first[1].length + String(next).length;
  for (;;) {
    const current = next++;
    const rest = text.slice(pos);
    const following = rest.match(marker(next));
    if (!following) {
      verses.push({ n: current, text: rest.trim() });
      break;
    }
    verses.push({ n: current, text: rest.slice(0, following.index + following[1].length).trim() });
    pos += following.index + following[1].length + String(current).length;
  }
  return verses;
}

/** Stored verses: a list of { n, text } (or the legacy { n, t }); invalid entries are skipped. */
export function normalizeStoredVerses(value) {
  if (!Array.isArray(value)) return [];
  const verses = [];
  for (const entry of value) {
    if (!isObject(entry)) continue;
    const n = isString(entry.n) && /^\d+$/.test(entry.n) ? Number(entry.n) : entry.n;
    const text = isString(entry.text) ? entry.text : entry.t;
    if (Number.isInteger(n) && n >= 1 && n <= LIMITS.maxVerseNumber && isString(text)) verses.push({ n, text });
  }
  return verses;
}

/** The editor format: one verse per line, starting with its number; other lines continue the previous verse. */
export function parseVerseLines(text) {
  const verses = [];
  for (const line of String(text).replace(/\r\n?/g, "\n").split("\n")) {
    if (line.trim() === "") continue;
    const match = /^\s*(\d{1,3})(?:\s+|(?=\D))(.*)$/.exec(line);
    const n = match ? Number(match[1]) : 0;
    if (match && n >= 1 && n <= LIMITS.maxVerseNumber) verses.push({ n, text: match[2].trim() });
    else if (verses.length > 0) verses[verses.length - 1].text += " " + line.trim();
    else verses.push({ n: 1, text: line.trim() });
  }
  return verses.slice(0, LIMITS.maxVerseNumber).map((v) => ({ n: v.n, text: cut(v.text, LIMITS.len.verseText) }));
}

export const formatVerseLines = (verses) => verses.map((v) => v.n + " " + v.text).join("\n");
