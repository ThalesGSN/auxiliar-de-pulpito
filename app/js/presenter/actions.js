// Lighthouse app UI: presenter/actions.
import { resolveTimers, sessionGo, sessionReset, sessionStart, sessionTogglePause } from "../core/timers.js";
import { $, body } from "../dom.js";
import { S, currentSlide, deckLength, onEndSlide, saveSession, slides } from "../state.js";
import { enterFullscreen, keepAwake, tick } from "./clock.js";
import { highlightedNote, render } from "./render.js";

/* ---------- 6. Presenter: actions ---------- */

export function startSession() {
  if (slides().length <= 1) return;
  S.session = sessionStart(S.session, Date.now(), deckLength());
  afterStart();
}

function afterStart() {
  saveSession();
  enterFullscreen();
  keepAwake();
  render();
}

export function go(n) {
  const target = Math.max(0, Math.min(deckLength() - 1, n));
  if (target === S.session.i) return;
  S.followed = null;
  const wasStarted = S.session.started;
  S.session = sessionGo(S.session, target, deckLength(), Date.now());
  if (wasStarted) {
    saveSession();
    render();
  } else {
    afterStart();
  }
}

export function togglePause() {
  if (!S.session.started || !resolveTimers(S.working.sermon).enabled) return;
  S.session = sessionTogglePause(S.session, Date.now());
  saveSession();
  tick();
}

export function resetSession() {
  S.session = sessionReset(S.session);
  saveSession();
  render();
}

/** The panel class and the inert attribute go together: a closed panel is out of the tab order. */
export function setPanelOpen(open) {
  if (!open) S.followed = null;
  body.classList.toggle("panel-open", open);
  $("panel").inert = !open;
}

export function setPanel(open) {
  if (open && onEndSlide()) return; // the last slide has no details
  setPanelOpen(open);
  $("btnDet").classList.toggle("on", open);
  render();
}

/** From an item to its note: open the panel, scroll to the note, highlight and focus it. */
export function followNote(id) {
  S.followed = { slide: currentSlide(), id };
  setPanel(true);
  highlightedNote()?.focus({ preventScroll: true });
}

export const togglePanel = () => setPanel(!body.classList.contains("panel-open"));

export function togglePin() {
  if (onEndSlide()) return;
  S.session.pinned = !S.session.pinned;
  saveSession();
  if (S.session.pinned) setPanelOpen(true);
  render();
}

/** A pinned panel is restored when a started session is opened on a wide screen. */
export function restorePinnedPanel() {
  const open = S.session.pinned && S.session.started && innerWidth >= 1100;
  setPanelOpen(open);
  $("btnDet").classList.toggle("on", open);
}
