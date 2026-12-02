// Lighthouse app core: locale. Pure logic (no DOM). Split from the former single-file core.
import { deepFreeze } from "./helpers.js";

/* ---------- 1b. Language: Portuguese (the source text) and English ----------
   Every user-facing text is written in Portuguese and passed through t(); in English, t() looks the
   Portuguese text up in EN (section 18). "{name}" placeholders are filled from `vars` after the lookup. */

export const LOCALES = deepFreeze(["pt", "en"]);
export const LOCALE_KEY = "pulpito-app:lang";
export let locale = "pt";

/** "pt" or "en" for a language tag such as "pt-BR" or "en-US"; null for any other. */
export function localeFromTag(tag) {
  if (typeof tag !== "string") return null;
  const base = tag.trim().toLowerCase().split(/[-_]/)[0];
  return LOCALES.includes(base) ? base : null;
}

/** The language to use: the one chosen on this device, else the first pt/en in the browser's preferences, else English. */
export function chooseLocale(stored, preferred) {
  const own = localeFromTag(stored);
  if (own) return own;
  for (const tag of Array.isArray(preferred) ? preferred : [preferred]) {
    const found = localeFromTag(tag);
    if (found) return found;
  }
  return "en";
}

export function setLocale(tag) {
  locale = localeFromTag(tag) || "pt";
  return locale;
}

export const getLocale = () => locale;

/** The text in the current language, with "{name}" placeholders filled from `vars`. Unknown texts are returned as they are. */
export function t(text, vars) {
  const template = locale === "en" && Object.prototype.hasOwnProperty.call(EN, text) ? EN[text] : text;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name) => (Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match));
}

/* English text: moved to i18n/en.json (loaded by i18n.js into EN) */
export let EN = Object.freeze({});
export function setMessages(messages) { EN = Object.freeze(messages); }
