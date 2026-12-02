// Lighthouse app UI: language.
import { getLocale, t } from "./core/locale.js";
import { writeLocale } from "./core/storage.js";
import { body, el } from "./dom.js";
import { S } from "./state.js";

/* ---------- 2b. Language: the page's own text, and switching ---------- */

const TRANSLATED_ATTRIBUTES = ["title", "aria-label", "placeholder"];

/** Puts the page's written-in text (the markup, before anything is rendered into it) in the current language. */
export function translateStatic(root) {
  if (getLocale() === "pt") return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement.closest("script, style")) continue;
    const text = node.nodeValue.trim();
    const translated = text === "" ? text : t(text);
    if (translated !== text) node.nodeValue = node.nodeValue.replace(text, () => translated);
  }
  for (const element of root.querySelectorAll("[title], [aria-label], [placeholder]")) {
    for (const name of TRANSLATED_ATTRIBUTES) {
      if (element.hasAttribute(name)) element.setAttribute(name, t(element.getAttribute(name)));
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
  const label = t("Idioma: {current} ({code}). Mudar para {other}", vars);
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
