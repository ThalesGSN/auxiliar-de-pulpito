// Language: which one to use, and the one JSON file (i18n/<lang>.json) with its texts, looked up by key through t().
// The example sermon of each language is a separate file (assets/examples/<lang>.json), fetched only when it is needed.
import { chooseLocale, getLocale, localeFromTag, setLocale, LOCALE_KEY, setMessages } from "./core/locale.js";
import { writeLocale } from "./core/storage.js";

const FILES = { pt: "pt-BR", en: "en" };
let exampleText = null; // the example's JSON text, once fetched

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
  setMessages(file.messages, language);
}

/** A fresh copy of the current language's example sermon (the raw JSON, validated by state.freshExample). Fetched on first use. */
export async function loadExample() {
  if (exampleText === null) {
    const file = FILES[getLocale()];
    const response = await fetch(new URL(`../assets/examples/${file}.json`, import.meta.url));
    if (!response.ok) throw new Error(`assets/examples/${file}.json: ${response.status}`);
    exampleText = await response.text();
  }
  return JSON.parse(exampleText);
}
