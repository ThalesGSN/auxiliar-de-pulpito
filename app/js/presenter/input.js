// Lighthouse app UI: presenter/input.
import { inPresenter } from "../dom.js";
import { hooks } from "../lazy.js";
import { S, slides } from "../state.js";
import { hideContext } from "./context.js";
import { go, setPanel, startSession, togglePanel, togglePause, togglePin } from "./actions.js";

/* ---------- 7. Presenter: keyboard and touch ---------- */

const NEXT_KEYS = ["ArrowRight", "PageDown", " ", "Enter"];
const PREVIOUS_KEYS = ["ArrowLeft", "PageUp", "Backspace"];

export function handleKey(e) {
  if (hooks.libraryOpen?.()) return; // the side panel has its own keys (Esc, Tab)
  const target = e.target instanceof Element ? e.target : null;
  const typing = target && target.closest("input, textarea, select, [contenteditable]");
  const activation = e.key === "Enter" || e.key === " ";
  // Enter follows a focused link, and Enter or Space press a focused button inside the slide or the cover's action bar
  const native = target && ((e.key === "Enter" && target.closest("a[href]")) || (activation && target.closest("#stage button, #homeBar")));
  if (!inPresenter() || typing || native || e.ctrlKey || e.metaKey || e.altKey) return;
  const key = e.key;
  if (NEXT_KEYS.includes(key)) {
    e.preventDefault();
    if (S.session.i === 0) startSession();
    else go(S.session.i + 1);
  } else if (PREVIOUS_KEYS.includes(key)) {
    e.preventDefault();
    go(S.session.i - 1);
  } else if (key === "Home") go(0);
  else if (key === "End") go(slides().length - 1);
  else if (key === "d" || key === "D") togglePanel();
  else if (key === "t" || key === "T") togglePause();
  else if (key === "f" || key === "F") togglePin();
  else if (key === "Escape" && !hideContext()) setPanel(false);
}

let touchStart = null;

export function handleTouchStart(e) {
  touchStart = null;
  if (!inPresenter() || hooks.libraryOpen?.() || e.target.closest(".panel, .item-pop, #homeBar, #libraryPanel, textarea, input, select")) return;
  const touch = e.touches[0];
  touchStart = { x: touch.clientX, y: touch.clientY, at: Date.now() };
}

export function handleTouchEnd(e) {
  if (!touchStart) return;
  const start = touchStart;
  touchStart = null;
  const touch = e.changedTouches[0];
  const dx = touch.clientX - start.x;
  const dy = touch.clientY - start.y;
  if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.3 || Date.now() - start.at > 700) return;
  if (start.x > innerWidth - 30 && dx < 0) return setPanel(true);
  if (S.session.i === 0) return;
  go(dx < 0 ? S.session.i + 1 : S.session.i - 1);
}
