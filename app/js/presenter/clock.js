// Lighthouse app UI: presenter/clock.
import { resolveAppearance } from "../core/appearance.js";
import { t } from "../core/locale.js";
import { estimatedMinutes, itemTimerState, totalTimerState } from "../core/time.js";
import { resolveTimers, sessionElapsed, sessionSlideElapsed, timerVisibility } from "../core/timers.js";
import { $ } from "../dom.js";
import { S, currentSlide } from "../state.js";

/* ---------- 4. Presenter: clock, wake lock, full screen ---------- */

let wakeLock = null; // kept so the browser does not release the lock

export async function keepAwake() {
  try {
    if ("wakeLock" in navigator) wakeLock = await navigator.wakeLock.request("screen");
  } catch (e) {
    // not supported or denied: the presentation works without it
  }
}

export function enterFullscreen() {
  const root = document.documentElement;
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  if (!request || document.fullscreenElement) return;
  try {
    const result = request.call(root);
    if (result && result.catch) result.catch(() => {});
  } catch (e) {
    // blocked: the presentation works without it
  }
}

export function tick() {
  const now = Date.now();
  const paused = S.session.started && !S.session.runSince;
  const options = resolveTimers(S.working.sermon);
  const shown = timerVisibility(options);
  $("count").hidden = resolveAppearance(S.working.sermon).hideCounter;
  const gradual = options.colorMode === "gradual";
  const timer = $("timer");
  timer.hidden = !shown.total;
  const total = totalTimerState(estimatedMinutes(S.working.sermon) * 60000, sessionElapsed(S.session, now), options);
  timer.textContent = total.text;
  timer.dataset.mode = total.mode;
  const title = total.mode === "down" ? t("Tempo restante · pausar / retomar (T)") : t("Tempo total · pausar / retomar (T)");
  if (timer.title !== title) timer.title = title;
  timer.classList.toggle("paused", paused);
  paintTimer(timer, total, gradual);
  const itemPlanMs = (currentSlide().minutes || 0) * 60000;
  const state = itemTimerState(itemPlanMs, sessionSlideElapsed(S.session, now), options);
  const box = $("slideTimerBox");
  box.hidden = !shown.item;
  // with the general timer hidden, the item timer is the on-screen pause control (touch screens have no T key)
  const pausable = !shown.total;
  box.classList.toggle("pausable", pausable);
  const boxTitle = (state.mode === "up" ? t("Tempo neste item") : t("Tempo restante neste item")) + (pausable ? t(" · pausar / retomar (T)") : "");
  if (box.title !== boxTitle) box.title = boxTitle;
  box.style.visibility = state.visible ? "" : "hidden";
  if (state.visible) $("slideTimer").textContent = state.text;
  box.classList.toggle("paused", paused);
  box.dataset.mode = state.mode || "down";
  paintTimer(box, state, gradual && itemPlanMs > 0); // without a plan the item timer has no colours, so no gradual styling either
}

/** The share of yellow from which the gradual timers switch to the dark warning ink (the best contrast crossover). */
const GRADUAL_INK_SWITCH = 0.55;

/** The warning colours of a timer: classes `warn` / `over` (abrupt), or `gradual` with the share of colour in --warn-mix. */
function paintTimer(node, state, gradual) {
  node.classList.toggle("over", state.over);
  node.classList.toggle("warn", state.warn && !gradual);
  node.classList.toggle("gradual", gradual);
  node.classList.toggle("ink-dark", gradual && !state.over && state.intensity >= GRADUAL_INK_SWITCH);
  if (gradual) node.style.setProperty("--warn-mix", String(Math.round(state.intensity * 1000) / 1000));
  else node.style.removeProperty("--warn-mix");
}
