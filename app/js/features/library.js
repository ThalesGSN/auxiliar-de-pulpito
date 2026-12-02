// Lighthouse app UI: features/library.
import { t } from "../core/locale.js";
import { isExampleSermon } from "../core/serialize.js";
import { libraryDelete, libraryRename, readLibrary, removeSermonData } from "../core/storage.js";
import { formatDateTimeBR } from "../core/time.js";
import { $, appendNodes, body, el, inPresenter } from "../dom.js";
import { hooks } from "../lazy.js";
import { APP_TITLE, MSG, desktop } from "../messages.js";
import { setPanel } from "../presenter/actions.js";
import { S, activate, freshExample, saveWorking, showStatus } from "../state.js";
import { refreshDrive } from "./drive.js";

/* ---------- 11. Side panel: Sermões salvos ---------- */

function libraryItem(entry) {
  const saved = new Date(entry.savedAt);
  const savedText = Number.isNaN(saved.getTime()) ? "" : t("salvo em {date}", { date: formatDateTimeBR(saved) });
  const meta = [entry.sermon.passage, savedText].filter(Boolean).join(" · ");
  const action = (name, text) => el("button", { type: "button", "data-action": name, "aria-label": `${text} ${entry.name}` }, text);
  return el(
    "li", { class: "lib-item", "data-id": entry.id },
    el("span", { class: "lib-name" }, entry.name),
    el("span", { class: "lib-meta" }, meta),
    entry.id === S.working.sermon.id && el("span", { class: "lib-current" }, t("(atual)")),
    el("span", { class: "lib-actions" }, action("open", t("Abrir")), action("rename", t("Renomear")), action("delete", t("Excluir")))
  );
}

export function renderLibrary() {
  if (desktop) return hooks.desktopRenderLibrary?.();
  const entries = readLibrary(S.storage);
  $("libCurrentTitle").textContent = S.working.sermon.title;
  $("libCurrentExample").hidden = !isExampleSermon(S.working.sermon);
  $("libCurrentDirty").hidden = !S.working.dirty;
  $("libraryEmpty").hidden = entries.length > 0;
  const list = $("libraryList");
  list.replaceChildren();
  appendNodes(list, entries.map(libraryItem));
}

const libraryActions = {
  open(entry) {
    openSermon(entry.sermon);
  },
  rename(entry) {
    const name = window.prompt(MSG.rename(entry.name), entry.name);
    if (name === null) return;
    const result = libraryRename(S.storage, entry.id, name);
    const failure = result.error === "empty-name" ? MSG.emptyName : MSG.libraryWriteFailed;
    $("libraryStatus").textContent = result.ok ? MSG.renamed : failure;
    renderLibrary();
    focusEntryAction(entry.id);
  },
  delete(entry) {
    if (!window.confirm(MSG.deleteEntry(entry.name))) return;
    if (!libraryDelete(S.storage, entry.id).ok) {
      $("libraryStatus").textContent = MSG.libraryWriteFailed;
      focusEntryAction(entry.id);
      return;
    }
    let written = { ok: true };
    if (entry.id === S.working.sermon.id) {
      S.working.dirty = true; // no longer saved anywhere: protect it with the confirm again
      written = saveWorking();
    } else {
      removeSermonData(S.storage, entry.id);
    }
    showStatus($("libraryStatus"), MSG.deleted(entry.name), written);
    renderLibrary();
    if (!focusEntryAction(entry.id)) $("libraryHeading").focus({ preventScroll: true });
  },
};

/** Puts focus on the Renomear button of a list entry (the list is rebuilt after every change); false when the entry is gone. */
function focusEntryAction(id) {
  const button = [...$("libraryList").querySelectorAll("li")].find((li) => li.dataset.id === id)?.querySelector('button[data-action="rename"]');
  if (button) button.focus({ preventScroll: true });
  return Boolean(button);
}

/** Makes the sermon current from the side panel and shows it. */
export function openSermon(sermon) {
  const written = activate(sermon);
  if (!written) return; // cancelled: the panel stays open
  showStatus($("libraryStatus"), "", written);
  if (!written.ok) return; // the warning stays readable in the open panel
  closeLibrary();
  if (!inPresenter()) location.hash = "#/";
}

const loadExample = () => openSermon(freshExample());

let libraryOpener = null; // the element that gets focus back when the panel closes
const libraryOpen = () => body.classList.contains("library-open");
const libraryBackground = () => [$("homeBar"), $("stage"), document.querySelector(".top"), $("panel"), $("zPrev"), $("zNext"), document.querySelector(".progress")];
/** Element.checkVisibility is missing before Safari 17.4. */
const shown = (node) => (typeof node.checkVisibility === "function" ? node.checkVisibility() : node.getClientRects().length > 0);

/** Shows one of the panel's tabs: the saved-in-this-browser library (web only), files on the computer, or Google Drive. */
export function setLibraryTab(name, { focus = false } = {}) {
  S.libraryTab = name;
  for (const tab of document.querySelectorAll("#libTabs [data-tab]")) {
    const on = tab.dataset.tab === name;
    tab.setAttribute("aria-selected", String(on));
    tab.tabIndex = on ? 0 : -1;
    if (on && focus) tab.focus();
  }
  for (const panel of document.querySelectorAll("#libraryBody [data-panel]")) panel.hidden = panel.dataset.panel !== name;
}

function onTabKey(e) {
  const tabs = [...document.querySelectorAll("#libTabs [data-tab]")].filter((tab) => !tab.hidden);
  const at = tabs.indexOf(document.activeElement);
  if (at < 0) return;
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  const next = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : step === undefined ? -1 : (at + step + tabs.length) % tabs.length;
  if (next < 0) return;
  e.preventDefault();
  setLibraryTab(tabs[next].dataset.tab, { focus: true });
  if (tabs[next].dataset.tab === "drive") refreshDrive();
}

export function openLibrary({ opener = document.activeElement } = {}) {
  if (libraryOpen()) return;
  if (body.classList.contains("panel-open") && !body.classList.contains("pinned")) setPanel(false);
  renderLibrary();
  if (desktop) hooks.desktopRefreshList?.();
  refreshDrive();
  body.classList.add("library-open");
  $("libraryPanel").inert = false;
  $("btnLibrary").setAttribute("aria-expanded", "true");
  for (const node of libraryBackground()) node.inert = true;
  document.title = `${t("Sermões salvos")} · ${APP_TITLE}`;
  libraryOpener = opener;
  $("libraryBody").scrollTop = 0;
  $("libraryHeading").focus({ preventScroll: true });
}

export function closeLibrary({ restoreFocus = true } = {}) {
  if (!libraryOpen()) return;
  body.classList.remove("library-open");
  $("libraryPanel").inert = true;
  $("btnLibrary").setAttribute("aria-expanded", "false");
  for (const node of libraryBackground()) node.inert = node === $("panel") && !body.classList.contains("panel-open"); // a closed details panel stays inert
  if (inPresenter()) document.title = APP_TITLE;
  if (restoreFocus && libraryOpener && libraryOpener.isConnected && shown(libraryOpener)) libraryOpener.focus();
  else if ($("libraryPanel").contains(document.activeElement)) document.activeElement.blur();
  libraryOpener = null;
}

const LIBRARY_FOCUSABLE = 'a[href], button:not(:disabled), input:not([type=hidden]):not(:disabled), [tabindex]:not([tabindex="-1"])';

/** While the panel is open: Esc closes it and Tab stays inside it. */
function handleLibraryKey(e) {
  if (!libraryOpen()) return;
  if (e.key === "Escape") {
    e.preventDefault();
    closeLibrary();
  } else if (e.key === "Tab") {
    const panel = $("libraryPanel");
    const items = [...panel.querySelectorAll(LIBRARY_FOCUSABLE)].filter(shown);
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (!panel.contains(active) || (e.shiftKey && (active === first || active === $("libraryHeading"))) || (!e.shiftKey && active === last)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  }
}

// Other chunks reach these through the hooks registry (lazy.js).
Object.assign(hooks, { closeLibrary, handleLibraryKey, libraryActions, libraryOpen, loadExample, onTabKey, openLibrary, openSermon, renderLibrary, setLibraryTab });

