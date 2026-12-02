// Lighthouse app UI: main.
import { applyLook, toggleTheme } from "./appearance.js";
import { EDITOR_HISTORY, createHistory } from "./core/history.js";
import { getLocale } from "./core/locale.js";
import { applyReadingOverride, libraryGet, readSettings, syncReadingOverride } from "./core/storage.js";
import { $, body, inPresenter, on } from "./dom.js";
import { refreshLanguageButtons, switchLanguage, translateStatic } from "./language.js";
import { DRIVE, EXAMPLE_ID, EXAMPLE_ID_EN } from "./core/constants.js";
import { callLazy, hooks, lazyFn, load } from "./lazy.js";
import { MSG, desktop } from "./messages.js";
import { go, restorePinnedPanel, setPanel, togglePanel, togglePause, togglePin } from "./presenter/actions.js";
import { keepAwake, tick } from "./presenter/clock.js";
import { handleKey, handleTouchEnd, handleTouchStart } from "./presenter/input.js";
import { render } from "./presenter/render.js";
import { route } from "./router.js";
import { DOWNLOAD_HINT_KEY, S, freshExample, initStorage, loadSessionOf, loadWorking } from "./state.js";

/* ---------- 16. Start ---------- */

function bindPresenter() {
  on($("timer"), "click", togglePause);
  on($("slideTimerBox"), "click", () => {
    if ($("slideTimerBox").classList.contains("pausable")) togglePause();
  });
  on($("btnDet"), "click", togglePanel);
  on($("btnClose"), "click", () => setPanel(false));
  on($("scrim"), "click", () => setPanel(false));
  on($("btnPin"), "click", togglePin);
  on($("zPrev"), "click", () => go(S.session.i - 1));
  on($("zNext"), "click", () => go(S.session.i + 1));
  on(window, "keydown", handleKey);
  on(window, "keydown", (e) => hooks.handleLibraryKey?.(e));
  on(document, "focusin", (e) => {
    if (hooks.libraryOpen?.() && !$("libraryPanel").contains(e.target)) $("libraryHeading").focus({ preventScroll: true });
  });
  on(window, "touchstart", handleTouchStart, { passive: true });
  on(window, "touchend", handleTouchEnd, { passive: true });
  on(window, "resize", () => inPresenter() && render());
  on(document, "visibilitychange", () => {
    if (document.visibilityState === "visible" && S.session.started) keepAwake();
  });
}

function bindViews() {
  on($("btnLibrary"), "click", () => callLazy("library", "openLibrary", { opener: $("btnLibrary") }));
  on($("btnLibraryClose"), "click", () => hooks.closeLibrary?.());
  on($("libraryScrim"), "click", () => hooks.closeLibrary?.());
  for (const button of document.querySelectorAll("[data-lang-switch]")) on(button, "click", switchLanguage);
  for (const id of ["btnTheme", "edTheme"]) on($(id), "click", toggleTheme);
  on($("promptMinutes"), "input", lazyFn("prompt", "refreshPrompt"));
  on($("btnCopyPrompt"), "click", lazyFn("prompt", "copyPrompt"));
  on($("btnLoadJson"), "click", async () => {
    const outcome = await callLazy("library", "importSermonText", $("jsonInput").value, $("jsonResult"));
    // A clean import goes straight to the presentation; warnings or a failed save stay on screen to be read.
    if (outcome && outcome.warnings.length === 0 && !outcome.saveFailed) location.hash = "#/";
  });
  on($("libTabs"), "click", (e) => {
    const tab = e.target.closest("[data-tab]");
    if (tab) callLazy("library", "setLibraryTab", tab.dataset.tab);
  });
  on($("libTabs"), "keydown", lazyFn("library", "onTabKey"));
  on($("btnLibSave"), "click", () => callLazy("library", "saveToLibrary", $("libraryStatus")));
  on($("btnLibExport"), "click", () => callLazy("library", "exportWorking", $("libraryStatus")));
  on($("btnLibOpen"), "click", () => (desktop ? callLazy("desktop", "desktopOpenFile") : $("fileInput").click()));
  on($("btnLoadExample"), "click", lazyFn("library", "loadExample"));
  on($("fileInput"), "change", (e) => {
    const [file] = e.target.files;
    if (file) callLazy("library", "importFile", file, $("libraryImportResult")).finally(() => (e.target.value = ""));
  });
  on($("libraryList"), "click", (e) => {
    const button = e.target.closest("button[data-action]");
    if (desktop) return callLazy("desktop", "desktopLibraryClick", button);
    const entry = button && libraryGet(S.storage, button.closest("li").dataset.id);
    if (entry) hooks.libraryActions[button.dataset.action](entry);
  });
  on($("btnDriveSave"), "click", () => load("library").then(() => hooks.driveRunners.save()));
  on($("btnDriveList"), "click", () => load("library").then(() => hooks.driveRunners.list()));
  on($("btnDriveDisconnect"), "click", lazyFn("library", "disconnectDrive"));
  on($("driveList"), "click", (e) => {
    const button = e.target.closest("button[data-drive-action]");
    const file = button && S.driveFiles.get(button.closest("li").dataset.driveId);
    if (!file) return;
    if (button.dataset.driveAction === "trash") callLazy("library", "runDrive", "list", () => callLazy("library", "trashOnDrive", file));
    else callLazy("library", "runDrive", "list", () => callLazy("library", "openFromDrive", file));
  });
  on($("newSermonForm"), "submit", lazyFn("newview", "createSermon"));
}

/** Drive is offered when it has a client id (the web) or the desktop shell says so; the rest of its UI loads with the library. */
const driveOffered = () => (desktop ? desktop.drive.enabled === true : DRIVE.clientId !== "");
/** Google's sign-in reply lands in the address as #access_token=… or #error=… (never as a "#/" route). */
const looksLikeOAuthReply = () => !desktop && driveOffered() && !location.hash.startsWith("#/") && /[#&](?:access_token|error)=/.test(location.hash);

/** Web only: after 1.5 s, unless it was dismissed for good, the chunk of the "desktop app" note is loaded and shows it. */
function offerDownloadHint() {
  try {
    if (S.storage.getItem(DOWNLOAD_HINT_KEY) === "hidden") return;
  } catch (e) {
    return;
  }
  setTimeout(() => callLazy("hint", "initDownloadHint"), 1500);
}

async function main() {
  translateStatic(body);
  refreshLanguageButtons();
  initStorage();
  if (desktop) await callLazy("desktop", "prepareDesktop");
  S.example = freshExample();
  // The example of the other language only reserves its id (it has the same slides, which is all a swap needs).
  S.otherExample = { ...S.example, id: getLocale() === "en" ? EXAMPLE_ID : EXAMPLE_ID_EN };
  S.working = loadWorking();
  S.working.sermon = applyReadingOverride(S.storage, S.working.sermon);
  syncReadingOverride(S.storage, S.working.sermon);
  S.session = loadSessionOf(S.working.sermon);
  S.settings = readSettings(S.storage);
  S.history = createHistory({ sermon: S.working.sermon, selected: 0 }, EDITOR_HISTORY.limit);
  restorePinnedPanel();
  for (const id of ["storageUnavailable", "editorStorageUnavailable"]) {
    $(id).textContent = MSG.storageUnavailable;
    $(id).hidden = S.storageAvailable;
  }
  bindPresenter();
  bindViews();
  applyLook();
  $("tabDrive").hidden = !driveOffered();
  $("btnEditorDrive").hidden = !driveOffered();
  const oauth = looksLikeOAuthReply() ? await callLazy("library", "consumeOAuthReply") : null;
  on(window, "hashchange", async () => {
    // Google's reply usually reloads the page; when it lands as a hash change instead, handle it here.
    const reply = looksLikeOAuthReply() ? await callLazy("library", "consumeOAuthReply") : null;
    route();
    if (reply) callLazy("library", "resumeDrive", reply);
  });
  route();
  if (oauth) callLazy("library", "resumeDrive", oauth);
  setInterval(tick, 250);
  registerServiceWorker();
  if (desktop) callLazy("desktop", "startDesktop");
  else offerDownloadHint();
}

/** Installable app (N-1.7): the service worker keeps the hosted copy working offline. A copy opened from disk skips it. */
function registerServiceWorker() {
  if (desktop || !("serviceWorker" in navigator) || location.protocol === "file:") return;
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

await main();
