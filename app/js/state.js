// Lighthouse app UI: state.
// The app's shared mutable state: one object, so every module sees (and can change) the same values.
export const S = {
  storage: null,
  storageAvailable: true,
  example: null, // the built-in example in the current language, never mutated
  otherExample: null, // the example in the other language: its id stays reserved
  working: null, // { sermon, dirty }: the sermon being presented and edited
  session: null, // slide index and timers of the working sermon
  settings: null, // { theme, accent, font }
  driveStatusOverride: null, // the editor passes its own status line while it runs a Drive save
  driveFiles: new Map(), // id -> { id, name, modifiedTime, size } of the listed files
  desktopEntries: [], // the folder listing: { file, name, savedAt, size, invalid, id?, title?, passage? }
  customAccent: false, // "Personalizada" was chosen in this session: keep it checked even when the color equals a preset
  selected: 0, // index of the slide on the canvas (UI state, not stored)
  history: null, // undo/redo (core.createHistory), in memory only
  notesOpen: null, // null until the first render decides by screen width
  quiet: 0, // > 0 while the app itself rebuilds elements (their focus events are ignored)
  followed: null, // { slide, id }: the note an item link led to, highlighted in the panel
  menuState: null, // { anchor, returnTo, onPick }
  drag: null, // { phase: "pending" | "active", li, from, to, id, type, x0, y0, x, y, scroll0, timer, frame }
  lastPointer: "mouse",
};
import { applyLook } from "./appearance.js";
import { STORAGE_KEYS } from "./core/constants.js";
import { EDITOR_HISTORY, createHistory } from "./core/history.js";
import { applyReadingOverride, createMemoryStorage, libraryIds, readSession, readWorkingCopy, removeSermonData, syncReadingOverride, writeSession, writeWorkingCopy } from "./core/storage.js";
import { fitSession, presentationLength } from "./core/timers.js";
import { validateSermon } from "./core/validate.js";
import { $, inPresenter } from "./dom.js";
import { hooks } from "./lazy.js";
import { MSG, desktop } from "./messages.js";
import { restorePinnedPanel } from "./presenter/actions.js";
import { loadExample } from "./i18n.js";
import { render } from "./presenter/render.js";

/** The built-in example, in the current language (assets/examples/<lang>.json, fetched the first time it is needed). */
export const freshExample = async () => validateSermon(await loadExample()).sermon;
export const slides = () => S.working.sermon.slides;
/** The closing slide of every presentation: not part of the sermon, so it is never edited or saved. */
export const END_SLIDE = Object.freeze({ type: "end" });
export const deckLength = () => presentationLength(S.working.sermon);
export const currentSlide = () => {
  const i = Math.min(S.session.i, deckLength() - 1);
  return i >= slides().length ? END_SLIDE : slides()[i];
};
export const onEndSlide = () => currentSlide() === END_SLIDE;

export function initStorage() {
  try {
    localStorage.getItem(STORAGE_KEYS.current);
    S.storage = localStorage;
  } catch (e) {
    S.storage = createMemoryStorage();
    S.storageAvailable = false;
  }
}

/**
 * The stored working copy, else the example. A damaged stored copy is left alone for recovery.
 * The example of the other language is swapped for this language's: an example is never edited in place, so nothing
 * is lost. Both examples have the same slides, so the presentation moves over and stays where it was.
 */
export async function loadWorking() {
  const stored = readWorkingCopy(S.storage);
  if (stored && stored.sermon.id === S.otherExample.id) {
    const swapped = { sermon: await freshExample(), dirty: false };
    const place = fitSession(readSession(S.storage, S.otherExample.id, Infinity), swapped.sermon); // both examples have the same slides
    writeSession(S.storage, swapped.sermon.id, place);
    removeSermonData(S.storage, S.otherExample.id);
    writeWorkingCopy(S.storage, swapped);
    return swapped;
  }
  if (stored) return stored;
  const absent = S.storage.getItem(STORAGE_KEYS.current) === null;
  const fresh = { sermon: await freshExample(), dirty: false };
  if (absent) writeWorkingCopy(S.storage, fresh);
  return fresh;
}

export function loadSessionOf(sermon) {
  return fitSession(readSession(S.storage, sermon.id, Infinity), sermon); // unclamped, then fitted
}

export const saveSession = () => writeSession(S.storage, S.working.sermon.id, S.session);

/** Writes the working copy and returns the WriteResult. A failure stays in the editor status until the next success. */
export function saveWorking() {
  const result = writeWorkingCopy(S.storage, S.working);
  const status = $("editorStatus");
  if (!result.ok) status.textContent = MSG.workingSaveFailed;
  else if (status.textContent.includes(MSG.workingSaveFailed)) status.textContent = "";
  if (desktop) hooks.queueAutosave?.();
  return result;
}

/** Shows `message` in a status element, followed by the working-copy warning when `write` failed. */
export function showStatus(status, message, write) {
  status.textContent = write.ok ? message : `${message} ${MSG.workingSaveFailed}`.trim();
}

/**
 * Makes `sermon` the working copy (after confirming if there are unsaved edits).
 * `fresh` marks an id just produced by uniqueId: whatever an older sermon left under it is removed.
 * Returns false when cancelled, else the WriteResult of storing the new working copy.
 */
export function activate(sermon, fresh = false) {
  if (S.working.dirty && !window.confirm(MSG.unsaved(S.working.sermon.title))) return false;
  if (fresh) removeSermonData(S.storage, sermon.id);
  const loaded = applyReadingOverride(S.storage, sermon);
  S.working = { sermon: loaded, dirty: false };
  const written = saveWorking();
  syncReadingOverride(S.storage, loaded);
  S.session = loadSessionOf(loaded);
  restorePinnedPanel();
  hooks.renderLibrary?.();
  S.selected = 0;
  S.customAccent = false;
  S.history = createHistory({ sermon: loaded, selected: 0 }, EDITOR_HISTORY.limit);
  hooks.hideToast?.();
  applyLook();
  if (inPresenter()) render(); // the side panel lives on the presenter: the cover behind it shows the new copy at once
  return written;
}

export const takenIds = () => [S.example.id, S.otherExample.id, S.working.sermon.id, ...(desktop ? S.desktopEntries.flatMap((entry) => (entry.id ? [entry.id] : [])) : libraryIds(S.storage))];

/* ---------- 9b. Saving and opening on Google Drive ----------
   Opt-in: nothing reaches Google until a Drive button is clicked. Sign-in is the OAuth token flow by
   full-page redirect (no third-party script). The token lives in sessionStorage only. driveFetch is
   the one place in the app that talks to the network, and only to DRIVE.apiBase. */

export const DRIVE_KEYS = { token: "pulpito-app:drive-token", pending: "pulpito-app:drive-pending", folder: "pulpito-app:drive-folder" };
export const DRIVE_ACTIONS = ["save", "list"];
export const LIBRARY_ROUTE = "#/biblioteca";
export const DOWNLOAD_HINT_KEY = "pulpito-app:download-hint";
