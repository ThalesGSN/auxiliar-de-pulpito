// Lighthouse app UI: main.
import { applyLook, toggleTheme } from "./appearance.js";
import { EDITOR_HISTORY, createHistory } from "./core/history.js";
import { getLocale } from "./core/locale.js";
import { applyReadingOverride, readSettings, syncReadingOverride } from "./core/storage.js";
import { $, body, inPresenter, on } from "./dom.js";
import { refreshLanguageButtons, switchLanguage, translateStatic } from "./language.js";
import { DRIVE, EXAMPLE_ID, EXAMPLE_ID_EN } from "./core/constants.js";
import { callLazy, hooks, lazyFn } from "./lazy.js";
import { MSG, desktop } from "./messages.js";
import { go, restorePinnedPanel, setPanel, togglePanel, togglePause, togglePin } from "./presenter/actions.js";
import { keepAwake, tick } from "./presenter/clock.js";
import { handleKey, handleTouchEnd, handleTouchStart } from "./presenter/input.js";
import { render } from "./presenter/render.js";
import { route } from "./router.js";
import { DOWNLOAD_HINT_KEY, S, initStorage, loadSessionOf, loadWorking } from "./state.js";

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

/** The "⋯" menus (home bar, editor) hold the language and theme switches: click to open, Esc / outside click to close. */
function bindMoreMenus() {
  const menus = [...document.querySelectorAll("[data-more-menu]")];
  const setOpen = (menu, open) => {
    menu.querySelector(".more-pop").hidden = !open;
    menu.querySelector(".more-btn").setAttribute("aria-expanded", String(open));
  };
  for (const menu of menus) {
    const button = menu.querySelector(".more-btn");
    on(button, "click", () => {
      const open = button.getAttribute("aria-expanded") !== "true";
      for (const other of menus) setOpen(other, false);
      setOpen(menu, open);
    });
    on(menu, "keydown", (e) => {
      if (e.key !== "Escape" || button.getAttribute("aria-expanded") !== "true") return;
      e.stopPropagation();
      setOpen(menu, false);
      button.focus();
    });
  }
  on(document, "click", (e) => {
    for (const menu of menus) if (!menu.contains(e.target)) setOpen(menu, false);
  });
}

function bindViews() {
  on($("btnLibrary"), "click", () => callLazy("library", "openLibrary", { opener: $("btnLibrary") }));
  on($("btnLibraryClose"), "click", () => hooks.closeLibrary?.());
  on($("libraryScrim"), "click", () => hooks.closeLibrary?.());
  for (const button of document.querySelectorAll("[data-lang-switch]")) on(button, "click", switchLanguage);
  for (const id of ["btnTheme", "edTheme"]) on($(id), "click", toggleTheme);
  bindMoreMenus();
  on($("promptMinutes"), "input", lazyFn("prompt", "refreshPrompt"));
  on($("btnCopyPrompt"), "click", lazyFn("prompt", "copyPrompt"));
  for (const button of document.querySelectorAll("#promptOpenAi [data-ai]")) on(button, "click", () => callLazy("prompt", "openInAi", button.dataset.ai));
  on($("btnLoadJson"), "click", async () => {
    const outcome = await callLazy("library", "importSermonText", $("jsonInput").value, $("jsonResult"));
    // A clean import goes straight to the presentation; warnings or a failed save stay on screen to be read.
    if (outcome && outcome.warnings.length === 0 && !outcome.saveFailed) location.hash = "#/";
  });
  on($("fileInput"), "change", (e) => {
    const [file] = e.target.files;
    if (file) callLazy("library", "importFile", file, $("libraryImportResult")).finally(() => (e.target.value = ""));
  });
  on($("libraryList"), "click", (e) => {
    const button = e.target.closest("button[data-action]");
    if (button) callLazy("library", "libraryClick", button);
  });
  on($("btnLibMenu"), "click", () => callLazy("library", "toggleLibMenu"));
  on($("btnLibMenu"), "keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      callLazy("library", "toggleLibMenu", true, { focus: true });
    }
  });
  on($("libMenu"), "click", (e) => {
    const item = e.target.closest("button[role=menuitem]");
    if (item) callLazy("library", "pickLibMenu", item.id);
  });
  on(document, "click", (e) => {
    if (!$("libMenu").hidden && !$("libMenu").contains(e.target) && !$("btnLibMenu").contains(e.target)) hooks.toggleLibMenu?.(false);
  });
  on($("btnLibSaveConfirm"), "click", () => hooks.finishSave?.(true));
  on($("btnLibSaveCancel"), "click", () => hooks.finishSave?.(false));
  on($("libSaveDialog"), "cancel", () => hooks.finishSave?.(false));
  on($("btnLibDeleteConfirm"), "click", () => hooks.finishDelete?.(true));
  on($("btnLibDeleteCancel"), "click", () => hooks.finishDelete?.(false));
  on($("libDeleteDialog"), "cancel", () => hooks.finishDelete?.(false));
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
  // The examples are not loaded here: only their ids are reserved (an example's body is fetched when it is first needed).
  S.example = { id: getLocale() === "en" ? EXAMPLE_ID_EN : EXAMPLE_ID };
  S.otherExample = { id: getLocale() === "en" ? EXAMPLE_ID : EXAMPLE_ID_EN };
  S.working = await loadWorking();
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
