"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");

const C = loadCore();
const t0 = 1_000_000;

const DEFAULT = { i: 0, started: false, acc: 0, runSince: null, mark: null, sAcc: {}, pinned: false };
const clone = (x) => JSON.parse(JSON.stringify(x));

test("[R-5.1][R-8.3] createSession returns the documented initial state, fresh every time", () => {
  assert.deepEqual(C.createSession(), DEFAULT);
  const a = C.createSession();
  a.sAcc["1"] = 5;
  assert.deepEqual(C.createSession().sAcc, {}, "no shared state between calls");
});

test("[R-8.1][R-5.1] sessionStart from the cover: started, slide 1, running, sAcc[0] = 0", () => {
  const s = C.sessionStart(C.createSession(), t0, 5);
  assert.deepEqual(s, { i: 1, started: true, acc: 0, runSince: t0, mark: t0, sAcc: { "0": 0 }, pinned: false });
});

test("[R-5.3] sessionGo accumulates the time spent on the slide we leave", () => {
  const s1 = C.sessionStart(C.createSession(), t0, 5);
  const s2 = C.sessionGo(s1, 2, 5, t0 + 30000);
  assert.equal(s2.i, 2);
  assert.deepEqual(s2.sAcc, { "0": 0, "1": 30000 });
  assert.equal(s2.mark, t0 + 30000);
  assert.equal(s2.runSince, t0);
  assert.equal(s2.acc, 0);
});

test("[R-5.4] sessionTogglePause: pausing freezes the totals; resuming restarts the run", () => {
  const s2 = C.sessionGo(C.sessionStart(C.createSession(), t0, 5), 2, 5, t0 + 30000);
  const paused = C.sessionTogglePause(s2, t0 + 40000);
  assert.equal(paused.runSince, null);
  assert.equal(paused.acc, 40000);
  assert.equal(paused.sAcc["2"], 10000);
  assert.equal(C.sessionElapsed(paused, t0 + 99999), 40000, "frozen while paused");
  assert.equal(C.sessionSlideElapsed(paused, t0 + 99999), 10000, "the slide time is frozen too");
  const resumed = C.sessionTogglePause(paused, t0 + 50000);
  assert.equal(resumed.runSince, t0 + 50000);
  assert.equal(resumed.mark, t0 + 50000);
  assert.equal(resumed.acc, 40000);
  assert.equal(C.sessionElapsed(resumed, t0 + 52000), 42000);
});

test("[R-5.1][R-5.3] sessionElapsed and sessionSlideElapsed while running", () => {
  const s2 = C.sessionGo(C.sessionStart(C.createSession(), t0, 5), 2, 5, t0 + 30000);
  assert.equal(C.sessionElapsed(s2, t0 + 35000), 35000);
  assert.equal(C.sessionSlideElapsed(s2, t0 + 35000), 5000);
  const back = C.sessionGo(s2, 1, 5, t0 + 35000);
  assert.equal(C.sessionSlideElapsed(back, t0 + 35000), 30000, "going back resumes the slide where it was left");
  assert.equal(C.sessionSlideElapsed(C.createSession(), t0), 0);
});

test("[R-6.4][N-9.8] a single-slide sermon cannot start; going forward before starting is a start", () => {
  assert.deepEqual(C.sessionStart(C.createSession(), t0, 1), C.createSession());
  assert.deepEqual(C.sessionStart(C.createSession(), t0, 0), C.createSession());
  assert.deepEqual(C.sessionGo(C.createSession(), 3, 5, t0), C.sessionStart(C.createSession(), t0, 5));
});

test("[R-6.2] sessionGo clamps the target; the same slide does nothing", () => {
  const s = C.sessionStart(C.createSession(), t0, 5);
  assert.equal(C.sessionGo(s, 99, 5, t0 + 1000).i, 4);
  assert.equal(C.sessionGo(s, -7, 5, t0 + 1000).i, 0);
  assert.deepEqual(C.sessionGo(s, 1, 5, t0 + 1000), s);
});

test("[R-4.1.3][R-6.4] Continuar: start on a started session at the cover moves to slide 1 and resumes a paused timer", () => {
  const running = C.sessionGo(C.sessionStart(C.createSession(), t0, 5), 2, 5, t0 + 30000);
  const home = C.sessionGo(running, 0, 5, t0 + 60000);
  assert.equal(home.i, 0);
  assert.equal(home.sAcc["2"], 30000);
  const again = C.sessionStart(home, t0 + 70000, 5);
  assert.equal(again.i, 1);
  assert.equal(again.sAcc["0"], 10000, "time spent on the cover is flushed while running");
  assert.equal(again.started, true);
  assert.equal(again.acc, 0, "acc is not reset");

  const paused = C.sessionTogglePause(C.sessionGo(running, 0, 5, t0 + 60000), t0 + 61000);
  assert.equal(paused.runSince, null);
  const resumed = C.sessionStart(paused, t0 + 80000, 5);
  assert.equal(resumed.i, 1);
  assert.equal(resumed.runSince, t0 + 80000);
  assert.equal(resumed.mark, t0 + 80000);
  assert.equal(resumed.acc, paused.acc);
});

test("[R-4.1.4][R-8.5] sessionReset clears progress and keeps the pinned preference", () => {
  const s = { ...C.sessionGo(C.sessionStart(C.createSession(), t0, 5), 3, 5, t0 + 5000), pinned: true };
  assert.deepEqual(C.sessionReset(s), { i: 0, started: false, acc: 0, runSince: null, mark: null, sAcc: {}, pinned: true });
  assert.equal(C.sessionReset(C.createSession()).pinned, false);
});

test("[R-8.3][R-8.4] normalizeSession keeps valid fields, clamps i and repairs everything else", () => {
  const valid = { i: 3, started: true, acc: 1234, runSince: t0, mark: t0 + 1, sAcc: { "0": 5, "2": 10 }, pinned: true };
  assert.deepEqual(C.normalizeSession(valid, 5), valid);
  assert.equal(C.normalizeSession({ i: 99 }, 5).i, 4);
  assert.equal(C.normalizeSession({ i: -3 }, 5).i, 0);
  assert.equal(C.normalizeSession({ i: 3 }, 1).i, 0);
  assert.equal(C.normalizeSession({ i: 3 }, 0).i, 0);
  assert.equal(C.normalizeSession({ i: 2.5 }, 5).i, 0, "non-integer falls back to the default");
  assert.equal(C.normalizeSession({ started: "yes", pinned: 1 }, 5).started, false);
  assert.equal(C.normalizeSession({ started: "yes", pinned: 1 }, 5).pinned, false);
  assert.equal(C.normalizeSession({ acc: -5 }, 5).acc, 0);
  assert.equal(C.normalizeSession({ acc: "7" }, 5).acc, 0);
  assert.equal(C.normalizeSession({ runSince: "x", mark: {} }, 5).runSince, null);
  assert.equal(C.normalizeSession({ runSince: "x", mark: {} }, 5).mark, null);
  assert.equal(C.normalizeSession({ runSince: 123, mark: null }, 5).runSince, 123);
  assert.deepEqual(C.normalizeSession({ sAcc: { "0": 5, x: 3, "1": -1, "2": "a", "03": 4 } }, 5).sAcc, { "0": 5, "03": 4 });
  assert.deepEqual(C.normalizeSession({ unknown: 1 }, 5), DEFAULT, "other keys are dropped");
});

test("[R-8.4][N-13.1] normalizeSession: a non-object gives the defaults; sAcc is a fresh plain object", () => {
  for (const raw of [null, undefined, 5, "x", true]) assert.deepEqual(C.normalizeSession(raw, 5), DEFAULT, String(raw));
  const polluted = JSON.parse('{"sAcc":{"__proto__":5,"1":2}}');
  const s = C.normalizeSession(polluted, 5);
  assert.deepEqual(s.sAcc, { "1": 2 });
  assert.equal(Object.getPrototypeOf(s.sAcc), Object.prototype);
  assert.notEqual(s.sAcc, polluted.sAcc);
});

test("[R-5.1][N-9.6] session functions never mutate their inputs", () => {
  const running = C.sessionGo(C.sessionStart(C.createSession(), t0, 5), 2, 5, t0 + 30000);
  const snapshot = clone(running);
  C.sessionGo(running, 3, 5, t0 + 40000);
  C.sessionTogglePause(running, t0 + 40000);
  C.sessionStart(running, t0 + 40000, 5);
  C.sessionReset(running);
  C.sessionElapsed(running, t0 + 40000);
  C.sessionSlideElapsed(running, t0 + 40000);
  C.normalizeSession(running, 3);
  assert.deepEqual(running, snapshot);
  const fresh = C.createSession();
  const frozenCopy = clone(fresh);
  C.sessionStart(fresh, t0, 5);
  assert.deepEqual(fresh, frozenCopy);
});

test("[R-5.4] sessionTogglePause does nothing before the session has started", () => {
  assert.deepEqual(C.sessionTogglePause(C.createSession(), t0), C.createSession());
});

test("presentationLength adds the closing slide only when the sermon has slides after the cover", () => {
  assert.equal(C.presentationLength({ slides: [{ type: "cover" }] }), 1);
  assert.equal(C.presentationLength({ slides: [{ type: "cover" }, { type: "item" }, { type: "item" }] }), 4);
  assert.equal(C.normalizeSession({ i: 3 }, 4).i, 3, "the closing slide survives a reload");
});

test("fitSession keeps the closing slide, and an index past it (slides were deleted) lands on the last slide", () => {
  const three = { slides: [{ type: "cover" }, { type: "item" }, { type: "item" }] };
  assert.equal(C.fitSession({ i: 3 }, three).i, 3);
  assert.equal(C.fitSession({ i: 9 }, three).i, 2);
  assert.equal(C.fitSession({ i: 9 }, { slides: [{ type: "cover" }] }).i, 0);
});
