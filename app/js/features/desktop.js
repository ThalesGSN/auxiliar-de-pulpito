// Lighthouse app UI: features/desktop.
import { t } from "../core/locale.js";
import { exportFilename, isExampleSermon, readSermonText, serializeSermon, sermonsEqual } from "../core/serialize.js";
import { readLibrary, writeWorkingCopy } from "../core/storage.js";
import { formatDateTimeBR } from "../core/time.js";
import { $, appendNodes, el, inPresenter, on } from "../dom.js";
import { hooks } from "../lazy.js";
import { MSG, desktop } from "../messages.js";
import { render } from "../presenter/render.js";
import { DRIVE_ACTIONS, DRIVE_KEYS, S, saveWorking, showStatus } from "../state.js";
import { openLibrary, openSermon, setLibraryTab } from "./library.js";
import { importFailure, importSermonText, showImportResult } from "./import.js";
import { driveRunners, driveStatusEl, sessionWrite, setDriveBusy } from "./drive.js";

let desktopFolder = { status: "ok", path: "" };
let desktopListRequest = 0;
let autosaveRevision = 0;
let autosaveOn = true; // the editor's toggle; off means the file only changes on Ctrl/Cmd+S
let autosaveTimer = null;
let presentingNow = null; // null until the first report, so the main process always hears the page's state once
let updateNotice = null; // the last "available" or "downloaded" notice
let updateProgress = null;
let updateDismissed = false;
let updateFailed = false;
let dndTipWanted = false;
let dndTipNode = null; // kept here: while the tip sits in a cover that is replaced, it is out of the page
let renameDone = null;

/** The markup parts that are part of the desktop app are shown, the browser-only warnings are not. Runs before the first view. */
function prepareDesktop() {
  dndTipNode = $("desktopDndTip");
  if (desktop.platform === "darwin") {
    document.documentElement.classList.add("mac-titlebar");
    if (desktop.window) desktop.window.onFullScreen((full) => document.documentElement.classList.toggle("mac-fullscreen", full === true));
  }
  // no browser library on the desktop: the folder list takes its place in the Computador tab
  $("tabLocal").hidden = true;
  $("computerListSlot").append($("libraryEmpty"), $("libraryList"));
  $("editorStorageNotice").hidden = true;
  $("autosaveToggle").hidden = false;
  $("desktopFolderNotice").hidden = false;
  setLibraryTab("computer");
  $("desktopVersion").textContent = MSG.version(desktop.version);
  $("desktopVersion").hidden = false;
  $("desktopDndTipText").textContent = desktop.platform === "darwin" ? MSG.dndTipMac : desktop.platform === "win32" ? MSG.dndTipWindows : MSG.dndTipOther;
}

/* -- folder and list -- */

function applyFolderInfo(info) {
  if (!info || info.ok === false || typeof info.path !== "string") return;
  desktopFolder = info;
  $("desktopFolderPath").textContent = info.path;
  showFolderError(info.status === "ok" ? "" : MSG.folderUnavailable(info.path));
}

function showFolderError(message) {
  $("desktopFolderErrorText").textContent = message;
  $("desktopFolderError").hidden = message === "";
}

const entryShape = (e) => e && typeof e === "object" && typeof e.file === "string" && typeof e.name === "string" && typeof e.savedAt === "string";

async function desktopRefreshList() {
  const request = ++desktopListRequest;
  try {
    const result = await desktop.library.list();
    if (request !== desktopListRequest) return; // a newer listing is on its way
    if (result && result.ok && Array.isArray(result.entries)) S.desktopEntries = result.entries.filter(entryShape);
  } catch (e) {
    // keep the last listing
  }
  desktopRenderLibrary();
}

function desktopLibraryItem(entry) {
  const saved = new Date(entry.savedAt);
  const savedText = Number.isNaN(saved.getTime()) ? "" : t("salvo em {date}", { date: formatDateTimeBR(saved) });
  const meta = entry.invalid ? MSG.invalidFile : [entry.passage, savedText].filter(Boolean).join(" · ");
  const action = (name, text) => el("button", { type: "button", "data-action": name, "aria-label": `${text} ${entry.name}` }, text);
  return el(
    "li", { class: "lib-item", "data-file": entry.file, "data-id": entry.id, "data-invalid": entry.invalid ? "true" : null },
    el("span", { class: "lib-name" }, entry.name),
    el("span", { class: "lib-meta" }, meta),
    entry.id && entry.id === S.working.sermon.id && el("span", { class: "lib-current" }, t("(atual)")),
    el("span", { class: "lib-actions" }, action("open", t("Abrir")), action("rename", t("Renomear")), action("delete", t("Excluir")))
  );
}

function desktopRenderLibrary() {
  $("libCurrentTitle").textContent = S.working.sermon.title;
  $("libCurrentExample").hidden = !isExampleSermon(S.working.sermon);
  $("libCurrentDirty").hidden = !S.working.dirty;
  $("libraryEmpty").hidden = S.desktopEntries.length > 0;
  const list = $("libraryList");
  list.replaceChildren();
  appendNodes(list, S.desktopEntries.map(desktopLibraryItem));
}

/** Puts focus on the Renomear button of the entry for `file` (the list is rebuilt after every change); false when it is gone. */
function focusDesktopAction(file) {
  const button = [...$("libraryList").querySelectorAll("li")].find((li) => li.dataset.file === file)?.querySelector('button[data-action="rename"]');
  if (button) button.focus({ preventScroll: true });
  return Boolean(button);
}

/* -- saving the current sermon -- */

function queueAutosave() {
  refreshAutosaveHint();
  if (!S.working.dirty || isExampleSermon(S.working.sermon)) return;
  autosaveRevision += 1;
  if (!autosaveOn) return;
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(sendAutosave, 250);
}

/** The reminder under the editor shows only while autosave is off and there is something unsaved. */
function refreshAutosaveHint() {
  const hint = $("autosaveHint");
  hint.hidden = !(desktop && !autosaveOn && S.working.dirty);
}

async function setAutosave(on) {
  autosaveOn = on;
  $("autosaveToggle").setAttribute("aria-checked", String(on));
  desktop.prefs.set("autosave", on).catch(() => {});
  if (on) {
    queueAutosave(); // what piled up while it was off goes out now
  } else {
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
  }
  refreshAutosaveHint();
}

/** Ctrl/Cmd+S: writes the current sermon to its file now, whatever the toggle says. */
async function desktopManualSave() {
  if (presentingNow === true) return;
  if (isExampleSermon(S.working.sermon)) return showToastText(MSG.exampleNotSaved);
  const sermon = S.working.sermon;
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
  let result = null;
  try {
    result = await desktop.library.save({ text: serializeSermon(sermon), title: sermon.title.trim() || sermon.id });
  } catch (e) {
    result = null;
  }
  if (!result || !result.ok) return showToastText(MSG.folderSaveFailed);
  if (sermonsEqual(S.working.sermon, sermon)) {
    S.working.dirty = false;
    writeWorkingCopy(S.storage, S.working);
    $("libCurrentDirty").hidden = true;
  }
  refreshAutosaveHint();
  showToastText(MSG.saved);
}

/** Ctrl/Cmd+S and Ctrl/Cmd+O on the desktop. */
function onDesktopShortcut(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.repeat) return;
  const key = e.key.toLowerCase();
  if (key !== "s" && key !== "o") return;
  e.preventDefault();
  if (presentingNow === true || document.querySelector("dialog[open]")) return;
  if (key === "s") desktopManualSave();
  else {
    desktopOpenFile().then((outcome) => {
      if (outcome && outcome.state === "success") location.hash = "#/";
    });
  }
}

function showToastText(text) {
  const root = $("edToast");
  root.replaceChildren(el("div", { class: "ed-toast-box" }, el("span", { class: "ed-toast-text" }, text)));
  root.dataset.state = "shown";
  hooks.armToast?.();
}

function sendAutosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
  if (!autosaveOn || !S.working.dirty || isExampleSermon(S.working.sermon)) return;
  const sermon = S.working.sermon;
  return desktop.library.autosave({ text: serializeSermon(sermon), title: sermon.title.trim() || sermon.id, rev: autosaveRevision }).catch(() => {});
}

/** The main process wrote the sermon: when nothing changed since, the working copy counts as saved. */
function onAutosaved(saved) {
  if (!saved || saved.id !== S.working.sermon.id || saved.rev !== autosaveRevision || !S.working.dirty) return;
  S.working.dirty = false;
  writeWorkingCopy(S.storage, S.working);
  $("libCurrentDirty").hidden = true;
}

async function onAutosaveError() {
  try {
    applyFolderInfo(await desktop.library.retry());
  } catch (e) {
    // the message below says enough
  }
  if ($("desktopFolderError").hidden) showFolderError(MSG.autosaveFailed);
}

async function desktopSaveToLibrary(status) {
  if (isExampleSermon(S.working.sermon)) {
    status.textContent = MSG.exampleNotSaved;
    return;
  }
  const sermon = S.working.sermon;
  let result = null;
  try {
    result = await desktop.library.save({ text: serializeSermon(sermon), title: sermon.title.trim() || sermon.id });
  } catch (e) {
    result = null;
  }
  if (!result || !result.ok) {
    status.textContent = MSG.folderSaveFailed;
    return;
  }
  if (sermonsEqual(S.working.sermon, sermon)) S.working.dirty = false;
  showStatus(status, MSG.saved, saveWorking());
  await desktopRefreshList();
}

async function desktopExport(status) {
  const sermon = S.working.sermon;
  let result = null;
  try {
    result = await desktop.files.saveAs(serializeSermon(sermon), exportFilename(sermon));
  } catch (e) {
    result = null;
  }
  if (result && result.cancelled) return;
  if (!result || !result.ok) {
    status.textContent = MSG.folderSaveFailed;
    return;
  }
  if (sermonsEqual(S.working.sermon, sermon)) S.working.dirty = false;
  showStatus(status, MSG.fileSaved(result.name), saveWorking());
  hooks.renderLibrary?.();
}

async function desktopOpenFile() {
  const container = $("libraryImportResult");
  let result = null;
  try {
    result = await desktop.files.open();
  } catch (e) {
    result = null;
  }
  if (result && result.cancelled) return;
  if (!result || !result.ok) {
    const tooLarge = result && result.error === "E_TOO_LARGE";
    return importFailure(container, tooLarge ? "file-too-large" : "file-read", tooLarge ? MSG.fileTooLarge : MSG.fileRead);
  }
  return importDesktopText(result.text, container);
}

/**
 * Imports text that came from a file outside the folder. A sermon in the folder with the same id is read first, so the web's
 * rule applies to it too: identical content keeps the id, different content is imported under a new id.
 */
async function importDesktopText(text, container) {
  const read = readSermonText(text);
  const sermons = [];
  if (read.ok) {
    for (const entry of S.desktopEntries.filter((item) => item.id === read.sermon.id && !item.invalid).slice(0, 5)) {
      try {
        const result = await desktop.library.read(entry.file);
        const parsed = result && result.ok ? readSermonText(result.text) : null;
        if (parsed && parsed.ok) sermons.push(parsed.sermon);
      } catch (e) {
        // an unreadable file cannot clash: the id is compared with what could be read
      }
    }
  }
  return importSermonText(text, container, sermons);
}

/** A file the system asked the app to open (double-click, "Open with"): imported like Abrir arquivo, then shown. */
async function onFileOpened(file) {
  if (!file || typeof file.text !== "string" || presentingNow === true) return; // never swap the sermon in the middle of a presentation
  const outcome = await importDesktopText(file.text, $("libraryImportResult"));
  if (!outcome || outcome.state !== "success") {
    openLibrary({ opener: $("btnLibrary") }); // the errors are in the panel
    return;
  }
  if (inPresenter()) hooks.closeLibrary?.();
  else location.hash = "#/";
}

/** Main is quitting: the pending autosave goes out now, then main may continue. */
async function onFlushRequest() {
  try {
    await sendAutosave();
  } finally {
    desktop.library.flushDone();
  }
}

/* -- the list's buttons -- */

/** In-page rename box (Electron has no window.prompt). Resolves the typed name, or null when cancelled. */
function askDesktopName(entry) {
  const dialog = $("desktopRenameDialog");
  const input = $("desktopRenameInput");
  $("desktopRenameLabel").textContent = MSG.rename(entry.name);
  input.value = entry.name;
  dialog.hidden = false;
  dialog.showModal();
  input.focus();
  input.select();
  return new Promise((resolve) => {
    renameDone = resolve;
  });
}

function finishRename(value) {
  if (!renameDone) return;
  const done = renameDone;
  renameDone = null;
  const dialog = $("desktopRenameDialog");
  if (dialog.open) dialog.close();
  dialog.hidden = true;
  done(value);
}

const desktopActions = {
  async open(entry) {
    const container = $("libraryImportResult");
    let result = null;
    try {
      result = await desktop.library.read(entry.file);
    } catch (e) {
      result = null;
    }
    if (!result || !result.ok) {
      const tooLarge = result && result.error === "E_TOO_LARGE";
      return importFailure(container, tooLarge ? "file-too-large" : "file-read", tooLarge ? MSG.fileTooLarge : MSG.folderFileUnreadable);
    }
    const read = readSermonText(result.text);
    if (!read.ok) return showImportResult(container, { state: "error", errors: read.errors });
    openSermon(read.sermon);
  },
  async rename(entry) {
    const name = await askDesktopName(entry);
    if (name === null) return focusDesktopAction(entry.file);
    const status = $("libraryStatus");
    if (name.trim() === "") status.textContent = MSG.emptyName;
    else {
      let result = null;
      try {
        result = await desktop.library.rename(entry.file, name);
      } catch (e) {
        result = null;
      }
      status.textContent = result && result.ok ? MSG.renamed : result && result.error === "E_EMPTY_NAME" ? MSG.emptyName : MSG.folderWriteFailed;
      await desktopRefreshList();
      return focusDesktopAction(result && result.ok ? result.file : entry.file);
    }
    focusDesktopAction(entry.file);
  },
  async delete(entry) {
    let result = null;
    try {
      result = await desktop.library.remove(entry.file);
    } catch (e) {
      result = null;
    }
    if (result && result.cancelled) return;
    if (!result || !result.ok) {
      $("libraryStatus").textContent = MSG.folderWriteFailed;
      return;
    }
    $("libraryStatus").textContent = MSG.trashed(entry.name);
    await desktopRefreshList();
    if (!focusDesktopAction(entry.file)) $("libraryHeading").focus({ preventScroll: true });
  },
};

function desktopLibraryClick(button) {
  const entry = button && S.desktopEntries.find((item) => item.file === button.closest("li").dataset.file);
  if (entry) desktopActions[button.dataset.action](entry);
}

/* -- presenting: the main process keeps the display awake and holds notices back -- */

function syncPresenting() {
  if (!desktop) return;
  const next = inPresenter() && Boolean(S.session && S.session.started);
  if (next === presentingNow) return;
  presentingNow = next;
  desktop.presentation.set(next).catch(() => {});
  renderUpdateBanner();
}

/** The one-time tip about Do Not Disturb, on the cover before Start, where the app cannot switch it on itself. */
function attachDndTip(cover) {
  if (!dndTipWanted || S.session.started) return;
  dndTipNode.hidden = false;
  cover.appendChild(dndTipNode);
}

function dismissDndTip() {
  dndTipWanted = false;
  dndTipNode.hidden = true;
  desktop.prefs.set("dndTipSeen", true).catch(() => {});
}

/* -- updates -- */

function onUpdateNotice(notice) {
  if (!notice || typeof notice !== "object") return;
  if (notice.kind === "progress") updateProgress = Math.max(0, Math.min(100, Math.round(Number(notice.percent) || 0)));
  else if (notice.kind === "available" || notice.kind === "downloaded") {
    updateNotice = notice;
    updateProgress = null;
    updateDismissed = false;
    updateFailed = false;
  }
  renderUpdateBanner();
}

function renderUpdateBanner() {
  if (!desktop) return;
  const notice = updateNotice;
  $("desktopUpdateBanner").hidden = !notice || updateDismissed || presentingNow === true;
  if (!notice) return;
  const version = String(notice.version || "");
  const ready = notice.kind === "downloaded";
  const available = notice.kind === "available";
  $("desktopUpdateText").textContent = updateFailed ? MSG.updateFailed : ready ? MSG.updateReady(version) : updateProgress !== null ? MSG.updateDownloading(updateProgress) : MSG.updateAvailable(version);
  $("btnUpdateDownload").hidden = !(available && notice.mode === "install" && updateProgress === null);
  $("btnUpdateOpenPage").hidden = !(available && notice.mode !== "install");
  $("btnUpdateInstall").hidden = !ready;
}

async function downloadUpdate() {
  updateProgress = 0;
  updateFailed = false;
  renderUpdateBanner();
  let result = null;
  try {
    result = await desktop.updates.download();
  } catch (e) {
    result = null;
  }
  if (!result || !result.ok) {
    updateProgress = null;
    updateFailed = true;
    renderUpdateBanner();
  }
}

/* -- one-time import of what the app's own storage holds -- */

function offerMigration(info) {
  const entries = readLibrary(S.storage);
  if (!info || info.migrationDone === true || entries.length === 0) return;
  $("btnDesktopMigrate").textContent = MSG.migrateButton(entries.length);
  $("desktopMigrate").hidden = false;
}

async function migrateLibrary() {
  const entries = readLibrary(S.storage).map((entry) => ({ id: entry.id, name: entry.name, text: serializeSermon(entry.sermon) }));
  const button = $("btnDesktopMigrate");
  button.disabled = true;
  let result = null;
  try {
    result = await desktop.library.migrate(entries);
  } catch (e) {
    result = null;
  }
  button.disabled = false;
  if (result && result.ok && result.failed === 0) {
    $("desktopMigrate").hidden = true;
    $("libraryStatus").textContent = MSG.migrated(result.imported);
  } else {
    $("libraryStatus").textContent = MSG.migrateFailed;
  }
  await desktopRefreshList();
}

/* -- Google Drive: the system browser does the sign-in, the app only receives the token -- */

async function desktopDriveSignIn(action) {
  const status = driveStatusEl();
  setDriveBusy(true);
  status.textContent = MSG.driveSigningIn;
  let result = null;
  try {
    result = await desktop.drive.signIn();
  } catch (e) {
    result = null;
  }
  setDriveBusy(false);
  if (result && result.ok && typeof result.accessToken === "string") {
    const stored = sessionWrite(DRIVE_KEYS.token, { token: result.accessToken, expiresAt: Date.now() + (Number(result.expiresIn) || 3600) * 1000 });
    status.textContent = stored ? "" : MSG.driveSessionUnavailable;
    hooks.refreshDrive?.();
    if (stored && DRIVE_ACTIONS.includes(action)) driveRunners[action]();
    return;
  }
  const error = result && result.error;
  if (error === "cancelled") {
    status.textContent = "";
    hooks.refreshDrive?.();
    return;
  }
  status.textContent = error === "E_DENIED" ? MSG.driveDenied : error === "E_TIMEOUT" ? MSG.driveSignInTimeout : error === "E_STATE" ? MSG.driveStateMismatch : MSG.driveAuthFailed;
  hooks.refreshDrive?.();
}

/* -- start-up and wiring -- */

function bindDesktop() {
  on($("btnOpenFolder"), "click", () => desktop.library.openFolder().catch(() => {}));
  on($("btnFolderRetry"), "click", async () => {
    try {
      applyFolderInfo(await desktop.library.retry());
    } catch (e) {
      // still unavailable: the banner stays
    }
    await desktopRefreshList();
  });
  on($("btnDesktopMigrate"), "click", migrateLibrary);
  on($("btnUpdateDownload"), "click", downloadUpdate);
  on($("btnUpdateOpenPage"), "click", () => desktop.updates.openReleasePage().catch(() => {}));
  on($("btnUpdateInstall"), "click", () => desktop.updates.install().catch(() => {}));
  on($("btnUpdateLater"), "click", () => {
    updateDismissed = true;
    renderUpdateBanner();
  });
  on($("btnDndTipDismiss"), "click", dismissDndTip);
  const dialog = $("desktopRenameDialog");
  const input = $("desktopRenameInput");
  on($("btnDesktopRenameOk"), "click", () => finishRename(input.value));
  on($("btnDesktopRenameCancel"), "click", () => finishRename(null));
  on(input, "keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    finishRename(input.value);
  });
  on(dialog, "keydown", (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    finishRename(null);
  });
  on(dialog, "cancel", (e) => {
    e.preventDefault();
    finishRename(null);
  });
  on(window, "pagehide", sendAutosave);
  on(window, "keydown", onDesktopShortcut);
  on($("autosaveToggle"), "click", () => setAutosave(!autosaveOn));
  desktop.library.onChanged(desktopRefreshList);
  desktop.library.onAutosaved(onAutosaved);
  desktop.library.onAutosaveError(onAutosaveError);
  desktop.library.onFlushRequest(onFlushRequest);
  desktop.files.onOpened(onFileOpened);
  desktop.updates.onNotice(onUpdateNotice);
}

/** After the first view: reads the folder state, offers the import, decides on the tip, and saves what an earlier run left unsaved. */
async function startDesktop() {
  bindDesktop();
  let info = null;
  try {
    info = await desktop.library.info();
  } catch (e) {
    info = null;
  }
  applyFolderInfo(info);
  await desktopRefreshList();
  offerMigration(info);
  try {
    const pref = await desktop.prefs.get("autosave");
    autosaveOn = !(pref && pref.value === false);
  } catch (e) {
    autosaveOn = true;
  }
  $("autosaveToggle").setAttribute("aria-checked", String(autosaveOn));
  queueAutosave(); // a copy left dirty by a crash is written at once
  try {
    const [seen, support] = await Promise.all([desktop.prefs.get("dndTipSeen"), desktop.presentation.info()]);
    dndTipWanted = !(seen && seen.value === true) && Boolean(support) && support.dndSupported === false;
  } catch (e) {
    dndTipWanted = false;
  }
  if (dndTipWanted && inPresenter()) render();
}

// Other chunks reach these through the hooks registry (lazy.js).
Object.assign(hooks, { attachDndTip, desktopDriveSignIn, desktopExport, desktopLibraryClick, desktopOpenFile, desktopRefreshList, desktopRenderLibrary, desktopSaveToLibrary, prepareDesktop, queueAutosave, startDesktop, syncPresenting });

