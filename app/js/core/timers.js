// Lighthouse app core: timers. Pure logic (no DOM). Split from the former single-file core.
import { DEFAULT_TIMERS, TIMER_CHECKS } from "./constants.js";
import { clamp, clone, hasOwn, isObject } from "./helpers.js";

/* ---------- 4b. Timer options ---------- */

export const timersAreDefault = (timers) => Object.keys(DEFAULT_TIMERS).every((key) => timers[key] === DEFAULT_TIMERS[key]);

/** The sermon's timer options with every key set; missing or invalid values fall back to the defaults. Never throws. */
export function resolveTimers(sermon) {
  const own = isObject(sermon) && isObject(sermon.timers) ? sermon.timers : {};
  const out = {};
  for (const key of Object.keys(DEFAULT_TIMERS)) out[key] = hasOwn(own, key) && TIMER_CHECKS[key](own[key]) ? own[key] : DEFAULT_TIMERS[key];
  return out;
}

/** A copy of the sermon with the valid keys of the patch applied (null resets). Back to every default removes the field. */
export function changeTimers(sermon, patch) {
  const copy = clone(sermon);
  const next = resolveTimers(copy);
  if (isObject(patch)) {
    for (const key of Object.keys(DEFAULT_TIMERS)) {
      if (hasOwn(patch, key) && TIMER_CHECKS[key](patch[key])) next[key] = patch[key];
    }
  } else if (patch === null) {
    Object.assign(next, DEFAULT_TIMERS);
  }
  // Rebuilt so that `timers` sits between `appearance` and `slides`.
  const { timers: ignored, slides, ...rest } = copy;
  return timersAreDefault(next) ? { ...rest, slides } : { ...rest, timers: next, slides };
}

/** Which of the two presenter timers are on, from the resolved timers: the master switch and each "show" option. */
export function timerVisibility(timers) {
  const own = isObject(timers) ? timers : DEFAULT_TIMERS;
  return { total: own.enabled === true && own.showTotal === true, item: own.enabled === true && own.showItem === true };
}

/* ---------- 11. Session: slide index and timers (pure; `now` is epoch ms) ---------- */

export const createSession = () => ({ i: 0, started: false, acc: 0, runSince: null, mark: null, sAcc: {}, pinned: false });

export const copySession = (st) => ({
  i: st.i, started: st.started, acc: st.acc, runSince: st.runSince, mark: st.mark, sAcc: Object.assign({}, st.sAcc), pinned: st.pinned,
});

export const isCount = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0;

export function normalizeSession(raw, slideCount) {
  const session = createSession();
  if (!isObject(raw)) return session;
  if (Number.isInteger(raw.i)) session.i = clamp(raw.i, 0, Math.max(0, slideCount - 1));
  if (typeof raw.started === "boolean") session.started = raw.started;
  if (typeof raw.pinned === "boolean") session.pinned = raw.pinned;
  if (isCount(raw.acc)) session.acc = raw.acc;
  for (const key of ["runSince", "mark"]) {
    if (typeof raw[key] === "number" && Number.isFinite(raw[key])) session[key] = raw[key];
  }
  if (isObject(raw.sAcc)) {
    for (const key of Object.keys(raw.sAcc)) {
      if (/^\d+$/.test(key) && isCount(raw.sAcc[key])) session.sAcc[key] = raw.sAcc[key];
    }
  }
  return session;
}

/** Adds the time since the last flush to the current slide (only while running). */
export function flushSlideTime(st, now) {
  if (!st.runSince) return;
  st.sAcc[st.i] = (st.sAcc[st.i] || 0) + now - (st.mark || now);
  st.mark = now;
}

export function sessionStart(st, now, slideCount) {
  const session = copySession(st);
  if (slideCount <= 1) return session;
  if (!session.started) {
    Object.assign(session, { started: true, acc: 0, sAcc: {}, runSince: now, mark: now });
  } else if (!session.runSince) {
    Object.assign(session, { runSince: now, mark: now });
  }
  if (session.i === 0) {
    flushSlideTime(session, now);
    session.i = 1;
  }
  return session;
}

export function sessionGo(st, n, slideCount, now) {
  const target = clamp(n, 0, Math.max(0, slideCount - 1));
  if (target === st.i) return copySession(st);
  if (target > 0 && !st.started) return sessionStart(st, now, slideCount);
  const session = copySession(st);
  flushSlideTime(session, now);
  session.i = target;
  return session;
}

export function sessionTogglePause(st, now) {
  const session = copySession(st);
  if (!session.started) return session;
  if (session.runSince) {
    flushSlideTime(session, now);
    session.acc += now - session.runSince;
    session.runSince = null;
  } else {
    Object.assign(session, { runSince: now, mark: now });
  }
  return session;
}

export const sessionReset = (st) => ({ ...createSession(), pinned: st.pinned === true });
export const sessionElapsed = (st, now) => st.acc + (st.runSince ? now - st.runSince : 0);
export const sessionSlideElapsed = (st, now) => (st.sAcc[st.i] || 0) + (st.runSince ? now - (st.mark || now) : 0);

/** The presenter's slide count: the sermon's slides plus the closing "Fim" slide, which only exists after other slides. */
export const presentationLength = (sermon) => (sermon.slides.length > 1 ? sermon.slides.length + 1 : sermon.slides.length);

/** The session fitted to the sermon's presentation; an index past the closing slide (slides were deleted) lands on the last slide. */
export function fitSession(raw, sermon) {
  const n = sermon.slides.length;
  const past = isObject(raw) && Number.isInteger(raw.i) && raw.i > n;
  return normalizeSession(past ? { ...raw, i: n - 1 } : raw, presentationLength(sermon));
}
