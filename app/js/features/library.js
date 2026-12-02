// Lighthouse app UI: features/library.
import { t } from "../core/locale.js";
import { driveFileSummary } from "../core/drive.js";
import { isExampleSermon } from "../core/serialize.js";
import { libraryDelete, readLibrary, removeSermonData } from "../core/storage.js";
import { coverLabelLine, estimatedMinutes, formatDateTimeBR, formatMinutes } from "../core/time.js";
import { $, appendNodes, body, el, inPresenter } from "../dom.js";
import { hooks } from "../lazy.js";
import { APP_TITLE, MSG, desktop } from "../messages.js";
import { setPanel } from "../presenter/actions.js";
import { S, activate, freshExample, saveWorking, showStatus } from "../state.js";
import { disconnectDrive, driveConnected, driveEnabled, driveRunners, fetchDriveSermon, openFromDrive, resumePending, refreshDrive, runDrive, trashOnDrive } from "./drive.js";

/* ---------- 11. Side panel: Sermões salvos (one list: browser library, sermons folder, Google Drive) ---------- */

const SOURCES = {
  local: { icon: "browser", label: () => t("Salvo neste navegador") },
  folder: { icon: "folder", label: () => t("Pasta de sermões do computador") },
  drive: { icon: "cloud", label: () => t("Google Drive") },
};

/** A copy of an icon from the #icons template (inline SVG, so no namespace URL in the script). */
const icon = (name) => $("icons").content.querySelector(`svg[data-icon="${name}"]`).cloneNode(true);

/** Every saved sermon the panel can show: the browser library (web), the sermons folder (desktop) and Google Drive (when connected). */
function libraryItems() {
  const items = [];
  if (desktop) {
    for (const e of S.desktopEntries) items.push({ source: "folder", key: e.file, id: e.id, title: e.name, savedAt: e.savedAt, passage: e.passage, invalid: Boolean(e.invalid) });
  } else {
    for (const e of readLibrary(S.storage)) items.push({ source: "local", key: e.id, id: e.id, title: e.name, savedAt: e.savedAt, passage: e.sermon.passage, sermon: e.sermon });
  }
  if (driveConnected()) {
    for (const file of S.driveFiles.values()) {
      const summary = driveFileSummary(file);
      items.push({ source: "drive", key: file.id, title: summary.title, savedAt: file.modifiedTime, passage: summary.passage, minutes: summary.minutes, file });
    }
  }
  const time = (item) => new Date(item.savedAt).getTime() || 0;
  return items.sort((a, b) => time(b) - time(a));
}

const findItem = (source, key) => libraryItems().find((item) => item.source === source && item.key === key);

const iconButton = (action, name, label, extra = "") =>
  el("button", { type: "button", class: `icon-btn ${extra}`.trim(), "data-action": action, "aria-label": label, title: label }, icon(name));

function libraryCard(item) {
  const saved = new Date(item.savedAt);
  const savedText = Number.isNaN(saved.getTime()) ? "" : t("salvo em {date}", { date: formatDateTimeBR(saved) });
  const hover = [item.title, item.invalid ? MSG.invalidFile : item.passage, savedText].filter(Boolean).join(" · ");
  const source = SOURCES[item.source];
  const current = Boolean(item.id) && item.id === S.working.sermon.id;
  // the cover already shows the title and the passage, so the card only needs the picture
  const minutes = item.sermon ? estimatedMinutes(item.sermon) : item.minutes;
  // shown on hover or keyboard focus: the title, the biblical reference and the estimated time
  const hoverInfo = el(
    "span", { class: "lib-hover", "aria-hidden": "true" },
    el("span", { class: "lib-hover-title" }, item.title),
    item.passage && el("span", null, item.passage),
    el("span", { class: "lib-hover-time" }, minutes ? t("Tempo estimado: ") + formatMinutes(minutes) : null)
  );
  const thumb = el("span", { class: "lib-thumb ed-thumb-view" }, el("span", { class: "ed-frame lib-frame" }), item.invalid && el("span", { class: "lib-bad" }, MSG.invalidFile), hoverInfo);
  return el(
    "li", { class: "lib-card", "data-source": item.source, "data-key": item.key, "data-id": item.id, "data-current": current ? "true" : null, "data-invalid": item.invalid ? "true" : null },
    el("button", { type: "button", class: "lib-open", "data-action": "open", "aria-label": t("Abrir {title}", { title: item.title }), title: hover }, thumb),
    el(
      "div", { class: "lib-foot" },
      el("span", { class: "lib-src", title: source.label(), role: "img", "aria-label": source.label() }, icon(source.icon)),
      el(
        "span", { class: "lib-actions" },
        !item.invalid && iconButton("edit", "edit", t("Editar {title}", { title: item.title })),
        iconButton("delete", "trash", t("Excluir {title}", { title: item.title }), "danger")
      )
    )
  );
}

const drivePending = () => resumePending;

/* -- covers: loaded when a card scrolls into view, kept while the page lives -- */

const covers = new Map(); // "source:key:savedAt" -> sermon (null: could not be read)
let coverQueue = Promise.resolve();
let coverObserver = null;

async function loadSermonOf(item) {
  if (item.sermon) return item.sermon;
  if (item.source === "folder") return hooks.desktopReadSermon?.(item.key) ?? null;
  if (item.source === "drive") return fetchDriveSermon(item.file);
  return null;
}

/** The cover as the presenter draws it (the editor's thumbnails draw the same; that chunk cannot be imported from here). */
function coverPreview(sermon) {
  return el(
    "section", { class: "slide capa" },
    isExampleSermon(sermon) && el("p", { class: "exemplo" }, t("Sermão de exemplo")),
    el("div", { class: "rotulo" }, coverLabelLine(sermon)),
    el("div", { class: "titulo" }, sermon.title)
  );
}

function paintCover(card, sermon) {
  const frame = card.querySelector(".lib-frame");
  if (frame && sermon) frame.replaceChildren(coverPreview(sermon));
  const time = card.querySelector(".lib-hover-time");
  if (time && sermon && !time.textContent) time.textContent = t("Tempo estimado: ") + formatMinutes(estimatedMinutes(sermon));
}

function loadCover(card) {
  const item = findItem(card.dataset.source, card.dataset.key);
  if (!item || item.invalid) return;
  const key = `${item.source}:${item.key}:${item.savedAt}`;
  if (covers.has(key)) return paintCover(card, covers.get(key));
  coverQueue = coverQueue.then(async () => {
    let sermon = null;
    try {
      sermon = await loadSermonOf(item);
    } catch (e) {
      sermon = null;
    }
    covers.set(key, sermon);
    if (card.isConnected) paintCover(card, sermon);
  });
}

function observeCovers(cards) {
  coverObserver?.disconnect();
  if (typeof IntersectionObserver !== "function") return cards.forEach(loadCover);
  coverObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      coverObserver.unobserve(entry.target);
      loadCover(entry.target);
    }
  }, { root: $("libraryBody") });
  for (const card of cards) coverObserver.observe(card);
}

export function renderLibrary() {
  const items = libraryItems();
  $("libraryEmpty").hidden = items.length > 0;
  const list = $("libraryList");
  list.replaceChildren();
  const cards = items.map(libraryCard);
  appendNodes(list, cards);
  observeCovers(cards);
  fitThumbs();
  syncLibMenu();
}

/** The covers are drawn 1280 px wide and scaled down: the scale follows the width the grid gives them (set as a CSS variable). */
export function fitThumbs() {
  const thumb = $("libraryList").querySelector(".lib-thumb");
  const width = thumb ? thumb.offsetWidth : 0;
  if (width > 0) $("libraryList").style.setProperty("--ed-thumb-scale", String(width / 1280));
}

/* -- the buttons on a card -- */

/** The warning before saving in this browser (web only): resolves true when the person confirms. */
function askSave() {
  $("libSaveDialog").showModal();
  $("btnLibSaveCancel").focus();
  return new Promise((resolve) => {
    saveDone = resolve;
  });
}
let saveDone = null;

function finishSave(confirmed) {
  if (!saveDone) return;
  const done = saveDone;
  saveDone = null;
  if ($("libSaveDialog").open) $("libSaveDialog").close();
  done(confirmed);
}

/** The delete box: resolves true when the person confirms. */
function askDelete(item) {
  const dialog = $("libDeleteDialog");
  $("libDeleteName").textContent = item.title;
  dialog.showModal();
  $("btnLibDeleteCancel").focus();
  return new Promise((resolve) => {
    deleteDone = resolve;
  });
}
let deleteDone = null;

function finishDelete(confirmed) {
  if (!deleteDone) return;
  const done = deleteDone;
  deleteDone = null;
  const dialog = $("libDeleteDialog");
  if (dialog.open) dialog.close();
  done(confirmed);
}

async function removeItem(item) {
  const status = $("libraryStatus");
  if (item.source === "local") {
    if (!libraryDelete(S.storage, item.key).ok) {
      status.textContent = MSG.libraryWriteFailed;
      return;
    }
    let written = { ok: true };
    if (item.id === S.working.sermon.id) {
      S.working.dirty = true; // no longer saved anywhere: protect it with the confirm again
      written = saveWorking();
    } else {
      removeSermonData(S.storage, item.id);
    }
    showStatus(status, MSG.deleted(item.title), written);
  } else if (item.source === "folder") {
    await hooks.desktopRemoveEntry?.(item);
  } else {
    await runDrive("list", () => trashOnDrive(item.file));
  }
  renderLibrary();
  $("libraryHeading").focus({ preventScroll: true });
}

export async function libraryClick(button) {
  const li = button.closest("li[data-source]");
  const item = li && findItem(li.dataset.source, li.dataset.key);
  if (!item) return;
  const action = button.dataset.action;
  if (action === "delete") {
    if (await askDelete(item)) await removeItem(item);
    else button.focus({ preventScroll: true });
    return;
  }
  const edit = action === "edit";
  if (item.source === "local") openSermon(item.sermon, { edit });
  else if (item.source === "folder") await hooks.desktopOpenEntry?.(item.key, { edit });
  else await runDrive("list", () => openFromDrive(item.file, { edit }));
}

/** Makes the sermon current from the side panel and shows it. */
export function openSermon(sermon, { edit = false } = {}) {
  const written = activate(sermon);
  if (!written) return; // cancelled: the panel stays open
  showStatus($("libraryStatus"), "", written);
  if (!written.ok) return; // the warning stays readable in the open panel
  closeLibrary();
  if (edit) location.hash = "#/editar";
  else if (!inPresenter()) location.hash = "#/";
}

const loadExample = () => openSermon(freshExample());

let libraryOpener = null; // the element that gets focus back when the panel closes
const libraryOpen = () => body.classList.contains("library-open");
const libraryBackground = () => [$("homeBar"), $("stage"), document.querySelector(".top"), $("panel"), $("zPrev"), $("zNext"), document.querySelector(".progress")];
/** Element.checkVisibility is missing before Safari 17.4. */
const shown = (node) => (typeof node.checkVisibility === "function" ? node.checkVisibility() : node.getClientRects().length > 0);

/* -- the ⋯ menu in the header: opening a file from the computer and the Google Drive options -- */

const menuItems = () => [...$("libMenu").querySelectorAll("button:not([hidden])")];
const menuOpen = () => !$("libMenu").hidden;

function syncLibMenu() {
  const offered = driveEnabled();
  const connected = driveConnected();
  $("miDriveConnect").hidden = !offered || connected;
  $("miDriveSave").hidden = !offered || !connected;
  $("miDriveDisconnect").hidden = !offered || !connected;
}

export function toggleLibMenu(open = !menuOpen(), { focus = false } = {}) {
  syncLibMenu();
  $("libMenu").hidden = !open;
  $("btnLibMenu").setAttribute("aria-expanded", String(open));
  if (open && focus) menuItems()[0]?.focus();
}

function onLibMenuKey(e) {
  if (!menuOpen()) return false;
  const items = menuItems();
  const at = items.indexOf(document.activeElement);
  if (e.key === "Escape") {
    toggleLibMenu(false);
    $("btnLibMenu").focus();
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Home" || e.key === "End") {
    const next = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  } else if (e.key === "Tab") {
    toggleLibMenu(false);
    return false;
  } else return false;
  e.preventDefault();
  e.stopPropagation();
  return true;
}

/** A pick from the ⋯ menu. */
export async function pickLibMenu(id) {
  toggleLibMenu(false);
  const status = $("libraryStatus");
  if (id === "miSaveLibrary") {
    // on the web the sermon goes to this browser's storage, which is not permanent: say so first
    if (!desktop && !isExampleSermon(S.working.sermon) && !(await askSave())) return $("btnLibMenu").focus({ preventScroll: true });
    return hooks.saveToLibrary(status);
  }
  if (id === "miSaveFile") return hooks.exportWorking(status);
  if (id === "miOpenComputer") return desktop ? hooks.desktopOpenFile?.() : $("fileInput").click();
  if (id === "miLoadExample") return loadExample();
  if (id === "miDriveConnect") return driveRunners.list();
  if (id === "miDriveSave") return driveRunners.save();
  if (id === "miDriveDisconnect") return disconnectDrive();
}

export function openLibrary({ opener = document.activeElement } = {}) {
  if (libraryOpen()) return;
  if (body.classList.contains("panel-open") && !body.classList.contains("pinned")) setPanel(false);
  renderLibrary();
  if (desktop) hooks.desktopRefreshList?.();
  refreshDrive();
  if (driveConnected() && !drivePending()) driveRunners.refresh();
  toggleLibMenu(false);
  body.classList.add("library-open");
  $("libraryPanel").inert = false;
  $("btnLibrary").setAttribute("aria-expanded", "true");
  for (const node of libraryBackground()) node.inert = true;
  document.title = `${t("Sermões salvos")} · ${APP_TITLE}`;
  libraryOpener = opener;
  $("libraryBody").scrollTop = 0;
  fitThumbs();
  $("libraryHeading").focus({ preventScroll: true });
}

export function closeLibrary({ restoreFocus = true } = {}) {
  if (!libraryOpen()) return;
  toggleLibMenu(false);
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
  if (document.querySelector("#libraryPanel dialog[open]")) return; // a box handles its own keys
  if (menuOpen() && onLibMenuKey(e)) return;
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
Object.assign(hooks, { closeLibrary, finishDelete, finishSave, fitThumbs, handleLibraryKey, libraryClick, libraryOpen, loadExample, openLibrary, openSermon, pickLibMenu, renderLibrary, toggleLibMenu });

