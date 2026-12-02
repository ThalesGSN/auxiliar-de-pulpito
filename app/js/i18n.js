// Language: which one to use, and the one JSON file (i18n/<lang>.json) with its texts and its example sermon.
// Text in the code is written in Portuguese and passed through t(); the English file maps it to English.
import { chooseLocale, localeFromTag, setLocale, LOCALE_KEY, setMessages } from "./core/locale.js";
import { writeLocale } from "./core/storage.js";

/** The loaded language file's example sermon (the raw JSON, validated by state.freshExample). */
export const i18n = { example: null };

const FILES = { pt: "pt-BR", en: "en" };

/** The language: ?lang=pt|en in the address (then stored and removed from it), else the stored choice, else the browser's. */
function chooseLanguage() {
  const preferred = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
  let asked = null;
  let stored = null;
  try {
    asked = localeFromTag(new URLSearchParams(location.search).get("lang"));
  } catch (e) {
    asked = null;
  }
  try {
    if (asked && writeLocale(localStorage, asked).ok) {
      const url = new URL(location.href);
      url.searchParams.delete("lang");
      history.replaceState(history.state, "", url.href);
    }
    stored = localStorage.getItem(LOCALE_KEY);
  } catch (e) {
    stored = null; // storage unavailable: the address or the browser decides
  }
  return chooseLocale(asked || stored, preferred);
}

/** Picks the language, marks <html lang> and loads that language's file. Resolves once t() can translate. */
export async function loadI18n() {
  let language = "pt";
  try {
    language = setLocale(chooseLanguage());
    document.documentElement.lang = language === "en" ? "en" : "pt-BR";
  } catch (e) {
    // keep Portuguese
  }
  const response = await fetch(new URL(`../i18n/${FILES[language]}.json`, import.meta.url));
  if (!response.ok) throw new Error(`i18n/${FILES[language]}.json: ${response.status}`);
  const file = await response.json();
  setMessages(file.messages);
  i18n.example = file.example;
}
