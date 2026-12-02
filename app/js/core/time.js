// Lighthouse app core: time. Pure logic (no DOM). Split from the former single-file core.
import { DEFAULT_TIMERS, LIMITS, isWarnPercent } from "./constants.js";
import { clamp, isObject, round2 } from "./helpers.js";
import { getLocale, t } from "./locale.js";

/* ---------- 10. Time and formatting ---------- */

export const pad2 = (n) => String(n).padStart(2, "0");

export function formatClock(ms) {
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const clock = pad2(Math.floor(total / 60) % 60) + ":" + pad2(total % 60);
  return hours ? hours + ":" + clock : clock;
}

/** A decimal number as the current language writes it: "2,5" in Portuguese, "2.5" in English. */
export const formatDecimal = (n) => (getLocale() === "en" ? String(n) : String(n).replace(".", ","));
export const formatMinutes = (min) => (min < 1 ? Math.round(min * 60) + " s" : formatDecimal(min) + " min");
export const estimatedMinutes = (sermon) => round2(sermon.slides.reduce((sum, slide) => sum + (slide.minutes || 0), 0));

export function slideLabelLine(slide) {
  return [slide.label, slide.minutes ? formatMinutes(slide.minutes) : ""].filter(Boolean).join(" · ");
}

export function coverLabelLine(sermon) {
  const estimate = t("Tempo estimado: ") + formatMinutes(estimatedMinutes(sermon));
  return sermon.passage === "" ? estimate : sermon.passage + " · " + estimate;
}

/** A toggle from the options: the timer's own key, else the generic one (`warn` / `late`), else on. */
export function colourToggle(options, own, generic) {
  if (typeof options[own] === "boolean") return options[own];
  return typeof options[generic] === "boolean" ? options[generic] : true;
}

/**
 * One timer's clock and colours. A countdown shows the time left (rounded up, "+" overrun after the plan) and is hidden
 * without a plan. A count-up shows the elapsed time, always visible, and has colours only with a plan. Both use the
 * same thresholds on elapsed time: warn in the last `warnPercent` of the plan, all at once ("abrupt") or fading in with
 * the elapsed share of the plan ("gradual"), and late past the plan (`over`). Warn off: no warn, intensity 0. Late off:
 * `over` stays false (the countdown keeps its "+" text) and a timer with warn on stays at the warn colour.
 */
export function colourState(planMs, elapsedMs, { up, withOpts, options, warnOn, lateOn }) {
  const extra = (intensity) => (withOpts ? { intensity, mode: up ? "up" : "down" } : {});
  const hasPlan = planMs > 0;
  if (!hasPlan) {
    return up
      ? { visible: true, text: formatClock(elapsedMs), warn: false, over: false, ...extra(0) }
      : { visible: false, text: "", warn: false, over: false, ...extra(0) };
  }
  const left = planMs - elapsedMs;
  const late = left < 0;
  const text = up ? formatClock(elapsedMs) : late ? "+" + formatClock(-left) : formatClock(left + 999);
  const gradual = options.colorMode === "gradual";
  const percent = isWarnPercent(options.warnPercent) ? options.warnPercent : DEFAULT_TIMERS.warnPercent;
  const share = late ? 1 : clamp(elapsedMs / planMs, 0, 1);
  const rawWarn = !late && (gradual ? share > 0 : left <= (planMs * percent) / 100);
  const warn = warnOn && (late ? !lateOn : rawWarn);
  const intensity = !warnOn ? 0 : gradual ? share : warn ? 1 : 0;
  return { visible: true, text, warn, over: late && lateOn, ...extra(intensity) };
}

/**
 * The item timer: a countdown (default) or a count-up with `itemMode: "up"`. Without `opts` the result keeps its
 * original shape; with `opts` it also carries `intensity` (0..1, how much of the warn colour to show) and `mode`.
 * `itemWarn` / `itemLate` (else `warn` / `late`, else true) turn the colours on or off.
 */
export function itemTimerState(planMs, elapsedMs, opts) {
  const options = isObject(opts) ? opts : {};
  return colourState(planMs, elapsedMs, {
    up: options.itemMode === "up", withOpts: opts !== undefined && opts !== null, options,
    warnOn: colourToggle(options, "itemWarn", "warn"), lateOn: colourToggle(options, "itemLate", "late"),
  });
}

/** The total timer: counts up (the elapsed clock) or down; `mode` says which. Without a plan it counts up with no colours. */
export function totalTimerState(planMs, elapsedMs, opts) {
  const options = isObject(opts) ? opts : {};
  return colourState(planMs, elapsedMs, {
    up: options.totalMode !== "down" || !(planMs > 0), withOpts: true, options,
    warnOn: colourToggle(options, "totalWarn", "warn"), lateOn: colourToggle(options, "totalLate", "late"),
  });
}

/** The editor minutes field: "2,5" is 2.5; empty, invalid or not positive means no minutes. */
export function parseMinutesInput(text) {
  const clean = String(text).trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(clean)) return null;
  const minutes = round2(Math.min(Number(clean), LIMITS.maxMinutes));
  return minutes > 0 ? minutes : null;
}

/** The prompt's total duration: whole minutes from 1 to 240, or null. */
export function parseDurationInput(text) {
  const clean = String(text).trim();
  const minutes = /^\d+$/.test(clean) ? Number(clean) : 0;
  return minutes >= 1 && minutes <= 240 ? minutes : null;
}

/** DD/MM/YYYY HH:MM in Portuguese; YYYY-MM-DD HH:MM in English (the same in every English-speaking country). */
export function formatDateTimeBR(date) {
  const day = getLocale() === "en"
    ? [date.getFullYear(), pad2(date.getMonth() + 1), pad2(date.getDate())].join("-")
    : [pad2(date.getDate()), pad2(date.getMonth() + 1), date.getFullYear()].join("/");
  return `${day} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}
