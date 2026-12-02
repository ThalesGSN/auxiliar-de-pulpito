// Lighthouse app UI: language.
import { getLocale, t } from "./core/locale.js";
import { writeLocale } from "./core/storage.js";
import { body, el } from "./dom.js";
import { S } from "./state.js";

/* ---------- 2b. Language: the page's own text, and switching ---------- */

const TRANSLATED_ATTRIBUTES = ["title", "aria-label", "placeholder"];

/**
 * Puts the page's written-in text (the markup, before anything is rendered into it) in the current language.
 * An element marked data-i18n="key" gets its text from t(key); data-i18n-title / -aria-label / -placeholder do the same
 * for that attribute. The markup keeps the English text, shown when a key is missing.
 */
export function translateStatic(root) {
  for (const element of root.querySelectorAll("[data-i18n]")) {
    const key = element.getAttribute("data-i18n");
    const text = t(key);
    if (text !== key) element.textContent = element.textContent.match(/^\s*/)[0] + text + element.textContent.match(/\s*$/)[0];
  }
  for (const name of TRANSLATED_ATTRIBUTES) {
    for (const element of root.querySelectorAll(`[data-i18n-${name}]`)) {
      const key = element.getAttribute(`data-i18n-${name}`);
      const text = t(key);
      if (text !== key) element.setAttribute(name, text);
    }
  }
}

/**
 * The language buttons (cover and editor) show the current code (PT / EN); their name and tooltip say which language they
 * switch to. Language names stay in their own language, so they read right to whoever needs them.
 */
export function refreshLanguageButtons() {
  const english = getLocale() === "en";
  const vars = english ? { current: "English", code: "EN", other: "Português" } : { current: "Português", code: "PT", other: "English" };
  const label = t("lang.switch", vars);
  // The name read by assistive technology marks the other language's own name with its own lang.
  const at = label.lastIndexOf(vars.other);
  const otherLang = english ? "pt-BR" : "en";
  for (const button of document.querySelectorAll("[data-lang-switch]")) {
    button.querySelector(".lang-code").textContent = vars.code;
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
    const name = el("span", { id: `${button.id}Name`, hidden: true }, label.slice(0, at), el("span", { lang: otherLang }, vars.other), label.slice(at + vars.other.length));
    button.setAttribute("aria-labelledby", name.id);
    body.appendChild(name);
  }
}

/** Stores the other language and reloads (every view is rebuilt in it; the sermon and its timers are already stored). */
export function switchLanguage() {
  const next = getLocale() === "en" ? "pt" : "en";
  const url = new URL(location.href);
  url.searchParams.delete("lang");
  // Without storage the choice would not survive the reload: it travels in the address instead.
  if (!S.storageAvailable || !writeLocale(S.storage, next).ok) url.searchParams.set("lang", next);
  if (url.href === location.href) location.reload();
  else location.assign(url.href);
}
