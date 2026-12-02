// Lighthouse app core: locale. Pure logic (no DOM). Split from the former single-file core.
import { deepFreeze } from "./helpers.js";

/* ---------- 1b. Language: Portuguese and English ----------
   Every user-facing text has a short key ("edit.customColor.invalid") in each language file (i18n/<lang>.json);
   t(key) looks it up in the current language. "{name}" placeholders are filled from `vars` after the lookup. */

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

/** The text for `key` in the current language, with "{name}" placeholders filled from `vars`. Unknown keys are returned as they are. */
export function t(key, vars) {
  const own = MESSAGES[locale];
  const template = own && Object.prototype.hasOwnProperty.call(own, key) ? own[key] : key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name) => (Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match));
}

/* The texts of each loaded language (i18n/<lang>.json, loaded by i18n.js; the tests load both). */
const MESSAGES = {};
export function setMessages(messages, language = locale) { MESSAGES[language] = Object.freeze(messages); }
