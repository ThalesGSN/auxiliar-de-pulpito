"use strict";
// Timer options (timer-spec.md, changed by timer-spec-v2.md): the optional per-sermon `timers` field,
// its validation, the canonical file form, the colour / percentage logic of the two timers,
// the item count-up, and the slide counter option `appearance.hideCounter`.
const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");
const { fixtureText, fixtureJson, exampleText } = require("./helpers/fixtures");
const { assertCanonicalSermon } = require("./helpers/canonical");
const { createFakeStorage } = require("./helpers/fake-storage");

const C = loadCore();

afterEach(() => {
  if (typeof C.setLocale === "function") C.setLocale("pt");
});

const DEFAULTS = { enabled: true, showTotal: true, showItem: true, totalMode: "up", itemMode: "down", warnPercent: 20, colorMode: "abrupt" };
const TIMER_KEYS = ["enabled", "showTotal", "showItem", "totalMode", "itemMode", "warnPercent", "colorMode"];
const TIMER_CODES = [
  "invalid-timers", "invalid-timers-enabled", "invalid-timers-show-total", "invalid-timers-show-item",
  "invalid-timers-total-mode", "invalid-timers-item-mode", "invalid-timers-warn-percent", "invalid-timers-color-mode",
];
/** Every value differs from the default. */
const CUSTOM = { enabled: false, showTotal: false, showItem: false, totalMode: "down", itemMode: "up", warnPercent: 30, colorMode: "gradual" };
/** The fixture's timers (test/fixtures/timer-options.json). */
const FIXTURE_TIMERS = { enabled: true, showTotal: false, showItem: true, totalMode: "down", itemMode: "up", warnPercent: 30, colorMode: "gradual" };

const base = (over = {}) => ({
  schemaVersion: 1,
  id: "cronometro",
  title: "Com cronômetro",
  passage: "Sl 1",
  reading: { reference: "Sl 1", version: "BLT", verses: [] },
  slides: [{ type: "cover" }, { type: "item", label: "", title: "Um", minutes: 10, points: [] }],
  ...over,
});
const withTimers = (timers, over = {}) => base({ timers, ...over });
const withLook = (appearance) => base({ appearance });
const codes = (issues) => issues.map((i) => i.code).sort();
const issue = (r, code) => r.warnings.find((w) => w.code === code);
const close = (actual, expected, msg) => assert.ok(Math.abs(actual - expected) < 1e-9, `${msg}: ${actual} ≈ ${expected}`);

function isDeepFrozen(value) {
  if (value === null || typeof value !== "object") return true;
  if (!Object.isFrozen(value)) return false;
  return Object.values(value).every(isDeepFrozen);
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

test("[T-1][v2] DEFAULT_TIMERS has the seven v2 keys in order; TIMER_LIMITS is unchanged; DEFAULT_TIMERS is deep-frozen", () => {
  assert.deepEqual(C.DEFAULT_TIMERS, DEFAULTS);
  assert.deepEqual(Object.keys(C.DEFAULT_TIMERS ?? {}), TIMER_KEYS, "key order enabled, showTotal, showItem, totalMode, itemMode, warnPercent, colorMode");
  assert.ok(!("show" in (C.DEFAULT_TIMERS ?? {})), "the v1 show key is gone");
  assert.ok(isDeepFrozen(C.DEFAULT_TIMERS), "DEFAULT_TIMERS is deep-frozen");
  assert.deepEqual(C.TIMER_LIMITS, { warnPercentMin: 5, warnPercentMax: 50 });
});

// ---------------------------------------------------------------------------
// resolveTimers
// ---------------------------------------------------------------------------

test("[T-1] resolveTimers: missing, null or non-object input gives the defaults and never throws", () => {
  assert.equal(typeof C.resolveTimers, "function");
  for (const sermon of [undefined, null, {}, base(), "x", 5, { timers: null }, { timers: "x" }, { timers: [] }, { timers: 7 }]) {
    assert.deepEqual(C.resolveTimers(sermon), DEFAULTS, String(JSON.stringify(sermon)));
  }
});

test("[T-1][v2] resolveTimers: a partial object is completed with the defaults; all seven keys are returned", () => {
  assert.deepEqual(C.resolveTimers(withTimers({ enabled: false })), { ...DEFAULTS, enabled: false });
  assert.deepEqual(C.resolveTimers(withTimers({ showTotal: false })), { ...DEFAULTS, showTotal: false });
  assert.deepEqual(C.resolveTimers(withTimers({ showItem: false })), { ...DEFAULTS, showItem: false });
  assert.deepEqual(C.resolveTimers(withTimers({ itemMode: "up" })), { ...DEFAULTS, itemMode: "up" });
  assert.deepEqual(C.resolveTimers(withTimers({ totalMode: "down", warnPercent: 35 })), { ...DEFAULTS, totalMode: "down", warnPercent: 35 });
  assert.deepEqual(C.resolveTimers(withTimers({ colorMode: "gradual" })), { ...DEFAULTS, colorMode: "gradual" });
  assert.deepEqual(C.resolveTimers(withTimers(CUSTOM)), CUSTOM);
  assert.deepEqual(Object.keys(C.resolveTimers(withTimers({ itemMode: "up" }))), TIMER_KEYS);
  assert.equal(C.resolveTimers(withTimers({ warnPercent: 5 })).warnPercent, 5, "5 is inclusive");
  assert.equal(C.resolveTimers(withTimers({ warnPercent: 50 })).warnPercent, 50, "50 is inclusive");
});

test("[T-1][v2] resolveTimers: the v1 show key is ignored", () => {
  for (const show of ["both", "total", "item", "none"]) {
    assert.deepEqual(C.resolveTimers(withTimers({ show })), DEFAULTS, show);
    assert.ok(!("show" in C.resolveTimers(withTimers({ show }))));
  }
});

test("[T-1][v2] resolveTimers: each invalid value falls back to its default, the valid ones are kept", () => {
  const rows = [
    [{ warnPercent: 0 }, "warnPercent"], [{ warnPercent: 4 }, "warnPercent"], [{ warnPercent: 51 }, "warnPercent"],
    [{ warnPercent: 12.5 }, "warnPercent"], [{ warnPercent: "20" }, "warnPercent"], [{ warnPercent: NaN }, "warnPercent"],
    [{ warnPercent: null }, "warnPercent"], [{ warnPercent: -10 }, "warnPercent"],
    [{ enabled: "false" }, "enabled"], [{ enabled: 0 }, "enabled"], [{ enabled: "yes" }, "enabled"],
    [{ showTotal: 1 }, "showTotal"], [{ showTotal: "true" }, "showTotal"],
    [{ showItem: 0 }, "showItem"], [{ showItem: "no" }, "showItem"],
    [{ totalMode: "sideways" }, "totalMode"], [{ totalMode: "DOWN" }, "totalMode"],
    [{ itemMode: "UP" }, "itemMode"], [{ itemMode: "sideways" }, "itemMode"], [{ itemMode: 1 }, "itemMode"],
    [{ colorMode: 3 }, "colorMode"], [{ colorMode: "fade" }, "colorMode"],
  ];
  for (const [bad, key] of rows) {
    const timers = { ...CUSTOM, ...bad };
    const expected = { ...CUSTOM, [key]: DEFAULTS[key] };
    assert.deepEqual(C.resolveTimers(withTimers(timers)), expected, JSON.stringify(bad));
  }
});

test("[T-1] resolveTimers does not mutate its input and returns a fresh object", () => {
  const s = withTimers({ showTotal: false });
  const snapshot = JSON.stringify(s);
  const r = C.resolveTimers(s);
  r.showTotal = true;
  r.enabled = false;
  assert.equal(JSON.stringify(s), snapshot);
  const d = C.resolveTimers(null);
  d.enabled = false;
  assert.deepEqual(C.resolveTimers(null), DEFAULTS, "the defaults are not shared mutable state");
});

// ---------------------------------------------------------------------------
// changeTimers
// ---------------------------------------------------------------------------

test("[T-1][v2] changeTimers applies a patch: all seven keys, canonical order, placed before slides; the input is not mutated", () => {
  assert.equal(typeof C.changeTimers, "function");
  const plain = base();
  const a = C.changeTimers(plain, { showTotal: false });
  assert.notEqual(a, plain);
  assert.ok(!("timers" in plain), "input not mutated");
  assert.deepEqual(a.timers, { ...DEFAULTS, showTotal: false });
  assert.deepEqual(Object.keys(a.timers), TIMER_KEYS);
  assert.deepEqual(Object.keys(a), ["schemaVersion", "id", "title", "passage", "reading", "timers", "slides"]);

  const b = C.changeTimers(a, { itemMode: "up", totalMode: "down", warnPercent: 35, colorMode: "gradual", enabled: false, showItem: false });
  assert.deepEqual(b.timers, { enabled: false, showTotal: false, showItem: false, totalMode: "down", itemMode: "up", warnPercent: 35, colorMode: "gradual" });
  assert.deepEqual(Object.keys(b.timers), TIMER_KEYS);
  assert.deepEqual(a.timers, { ...DEFAULTS, showTotal: false }, "the previous copy is not mutated");

  const look = base({ appearance: { accent: "#5cc08a" } });
  const c = C.changeTimers(look, { warnPercent: 10 });
  assert.deepEqual(Object.keys(c), ["schemaVersion", "id", "title", "passage", "reading", "appearance", "timers", "slides"]);
  assert.deepEqual(c.appearance, { accent: "#5cc08a" });
  assertCanonicalSermon(C.validateSermon(c).sermon, "changeTimers result");
});

test("[T-1][v2] changeTimers ignores invalid values and unknown keys, show included", () => {
  const start = C.changeTimers(base(), { showItem: false, warnPercent: 30 });
  const bad = [
    { warnPercent: 0 }, { warnPercent: 4 }, { warnPercent: 51 }, { warnPercent: 12.5 }, { warnPercent: "20" }, { warnPercent: null },
    { enabled: "no" }, { enabled: 0 }, { showTotal: 1 }, { showItem: "true" }, { itemMode: "sideways" }, { itemMode: "UP" },
    { totalMode: "sideways" }, { colorMode: 3 }, { colorMode: "fade" }, { other: 1 }, { show: "none" },
  ];
  for (const patch of bad) {
    const r = C.changeTimers(start, patch);
    assert.deepEqual(r.timers, { ...DEFAULTS, showItem: false, warnPercent: 30 }, JSON.stringify(patch));
    assert.ok(!("other" in r.timers));
    assert.ok(!("show" in r.timers));
  }
  const mixed = C.changeTimers(start, { enabled: false, warnPercent: 99 });
  assert.deepEqual(mixed.timers, { ...DEFAULTS, enabled: false, showItem: false, warnPercent: 30 }, "the valid key of a mixed patch applies");
  assert.ok(!("timers" in C.changeTimers(base(), { warnPercent: 99 })), "nothing valid on a default sermon: no field");
  assert.ok(!("timers" in C.changeTimers(base(), { show: "none" })), "show is not a key any more");
  assert.equal(C.changeTimers(start, { warnPercent: 5 }).timers.warnPercent, 5);
  assert.equal(C.changeTimers(start, { warnPercent: 50 }).timers.warnPercent, 50);
});

test("[T-1][v2] changeTimers: back to every default removes the key; null resets", () => {
  const a = C.changeTimers(base(), { enabled: false, colorMode: "gradual" });
  const b = C.changeTimers(a, { enabled: true });
  assert.deepEqual(b.timers, { ...DEFAULTS, colorMode: "gradual" });
  const c = C.changeTimers(b, { colorMode: "abrupt" });
  assert.ok(!("timers" in c), "all defaults: the field is removed");
  assert.ok(!("timers" in C.changeTimers(base(), { ...DEFAULTS })), "setting the defaults explicitly adds nothing");
  const up = C.changeTimers(base(), { itemMode: "up" });
  assert.ok(!("timers" in C.changeTimers(up, { itemMode: "down" })), "itemMode down is the default");

  const reset = C.changeTimers(C.changeTimers(base(), CUSTOM), null);
  assert.ok(!("timers" in reset), "null resets");
  assert.deepEqual(Object.keys(reset), ["schemaVersion", "id", "title", "passage", "reading", "slides"]);
  assert.deepEqual(C.resolveTimers(reset), DEFAULTS);
});

// ---------------------------------------------------------------------------
// timerVisibility
// ---------------------------------------------------------------------------

test("[T-3][v2] timerVisibility takes the resolved timers: total = enabled && showTotal, item = enabled && showItem", () => {
  assert.equal(typeof C.timerVisibility, "function");
  const v = (over) => C.timerVisibility({ ...DEFAULTS, ...over });
  assert.deepEqual(v({}), { total: true, item: true });
  assert.deepEqual(v({ showTotal: false }), { total: false, item: true });
  assert.deepEqual(v({ showItem: false }), { total: true, item: false });
  assert.deepEqual(v({ showTotal: false, showItem: false }), { total: false, item: false });
  for (const showTotal of [true, false]) {
    for (const showItem of [true, false]) {
      assert.deepEqual(v({ enabled: false, showTotal, showItem }), { total: false, item: false }, `enabled false hides both (${showTotal}/${showItem})`);
    }
  }
  assert.deepEqual(C.timerVisibility(C.resolveTimers(withTimers({ enabled: false }))), { total: false, item: false });
  assert.deepEqual(C.timerVisibility(C.resolveTimers(withTimers({ showItem: false }))), { total: true, item: false });
  assert.deepEqual(C.timerVisibility(C.resolveTimers(base())), { total: true, item: true });
});

// ---------------------------------------------------------------------------
// itemTimerState with options
// ---------------------------------------------------------------------------

test("[T-2][v2] itemTimerState without opts keeps exactly { visible, text, warn, over }", () => {
  const r = C.itemTimerState(60000, 48000);
  assert.deepEqual(r, { visible: true, text: "00:12", warn: true, over: false });
  assert.deepEqual(Object.keys(r).sort(), ["over", "text", "visible", "warn"]);
  assert.deepEqual(Object.keys(C.itemTimerState(0, 5000)).sort(), ["over", "text", "visible", "warn"]);
  assert.deepEqual(Object.keys(C.itemTimerState(60000, 90000)).sort(), ["over", "text", "visible", "warn"]);
  assert.deepEqual(C.itemTimerState(0, 5000), { visible: false, text: "", warn: false, over: false });
});

test("[T-2] abrupt mode with opts: the warn threshold follows warnPercent; intensity is 1 when warn, else 0", () => {
  const at = (plan, elapsed, warnPercent) => C.itemTimerState(plan, elapsed, { warnPercent, colorMode: "abrupt" });
  // 30% of 100 s = 30 s left
  assert.equal(at(100000, 69999, 30).warn, false);
  assert.equal(at(100000, 69999, 30).intensity, 0);
  assert.equal(at(100000, 70000, 30).warn, true);
  assert.equal(at(100000, 70000, 30).intensity, 1);
  assert.equal(at(100000, 70000, 30).text, "00:30");
  // the 5% edge: 3 s left of 60 s
  assert.equal(at(60000, 56999, 5).warn, false);
  assert.equal(at(60000, 57000, 5).warn, true);
  // the 50% edge: 30 s left of 60 s
  assert.equal(at(60000, 29999, 50).warn, false);
  assert.equal(at(60000, 30000, 50).warn, true);
  assert.equal(at(60000, 30000, 50).intensity, 1);
  // over is unchanged by the options
  const over = at(60000, 102000, 30);
  assert.equal(over.over, true);
  assert.equal(over.warn, false);
  assert.equal(over.text, "+00:42");
  assert.equal(over.visible, true);
  // 00:00 left is still warn, not over
  assert.equal(at(60000, 60000, 30).warn, true);
  assert.equal(at(60000, 60000, 30).over, false);
});

test("[T-2][v2] opts default to 20%, abrupt and countdown; the same text and flags as the 2-argument call, plus intensity and mode down", () => {
  for (const elapsed of [0, 1000, 47999, 48000, 60000, 60001, 102000]) {
    const legacy = C.itemTimerState(60000, elapsed);
    const withOpts = C.itemTimerState(60000, elapsed, {});
    const { intensity, mode, ...rest } = withOpts;
    assert.deepEqual(rest, legacy, `elapsed ${elapsed}`);
    assert.equal(typeof intensity, "number", `intensity is present when opts is passed (elapsed ${elapsed})`);
    assert.equal(mode, "down", `mode down is added when opts is passed (elapsed ${elapsed})`);
    const explicit = C.itemTimerState(60000, elapsed, { warnPercent: 20, colorMode: "abrupt", itemMode: "down" });
    assert.deepEqual(explicit, withOpts, `explicit defaults equal {} (elapsed ${elapsed})`);
  }
  assert.equal(C.itemTimerState(120000, 95999, {}).warn, false);
  assert.equal(C.itemTimerState(120000, 96000, {}).warn, true);
});

test("[T-2] gradual mode: intensity = elapsed / plan for a 10-minute plan; warnPercent is ignored", () => {
  const plan = 600000;
  const rows = [
    [0, 0, false, "10:00"],
    [120000, 0.2, true, "08:00"],
    [300000, 0.5, true, "05:00"],
    [480000, 0.8, true, "02:00"],
    [600000, 1, true, "00:00"],
  ];
  for (const warnPercent of [5, 20, 50, undefined]) {
    for (const [elapsed, intensity, warn, text] of rows) {
      const r = C.itemTimerState(plan, elapsed, { warnPercent, colorMode: "gradual" });
      close(r.intensity, intensity, `elapsed ${elapsed}, warnPercent ${warnPercent}`);
      assert.equal(r.warn, warn, `warn at ${elapsed}`);
      assert.equal(r.over, false, `not over at ${elapsed}`);
      assert.equal(r.text, text, `text at ${elapsed}`);
      assert.equal(r.visible, true);
    }
  }
  const over = C.itemTimerState(plan, 600001, { warnPercent: 20, colorMode: "gradual" });
  assert.deepEqual(over, { visible: true, text: "+00:00", warn: false, over: true, intensity: 1, mode: "down" });
  const way = C.itemTimerState(plan, 660000, { colorMode: "gradual" });
  assert.equal(way.over, true);
  assert.equal(way.intensity, 1);
  assert.equal(way.text, "+01:00");
});

test("[T-2] no plan hides the countdown item timer, also with opts", () => {
  for (const colorMode of ["abrupt", "gradual"]) {
    const r = C.itemTimerState(0, 5000, { warnPercent: 20, colorMode });
    assert.equal(r.visible, false);
    assert.equal(r.text, "");
    assert.equal(r.warn, false);
    assert.equal(r.over, false);
    assert.equal(r.intensity, 0);
  }
});

test("[T-2][v2] itemMode up: the elapsed clock, mode up, never warn, over or intensity", () => {
  const up = (plan, elapsed, extra = {}) => C.itemTimerState(plan, elapsed, { itemMode: "up", ...extra });
  assert.deepEqual(up(60000, 0), { visible: true, text: "00:00", warn: false, over: false, intensity: 0, mode: "up" });
  assert.deepEqual(up(60000, 65000), { visible: true, text: "01:05", warn: false, over: false, intensity: 0, mode: "up" });
  // the countdown would be yellow here (12 s left of 60 s), and red past the plan: count-up has no colours
  assert.deepEqual(up(60000, 48000), { visible: true, text: "00:48", warn: false, over: false, intensity: 0, mode: "up" });
  assert.deepEqual(up(60000, 102000), { visible: true, text: "01:42", warn: false, over: false, intensity: 0, mode: "up" });
  assert.deepEqual(up(600000, 3_600_000), { visible: true, text: "1:00:00", warn: false, over: false, intensity: 0, mode: "up" });
  for (const colorMode of ["abrupt", "gradual"]) {
    for (const warnPercent of [5, 50]) {
      for (const elapsed of [0, 30000, 59999, 60000, 90000]) {
        const r = up(60000, elapsed, { colorMode, warnPercent });
        assert.equal(r.warn, false, `${colorMode} ${warnPercent}% at ${elapsed}`);
        assert.equal(r.over, false, `${colorMode} ${warnPercent}% at ${elapsed}`);
        assert.equal(r.intensity, 0, `${colorMode} ${warnPercent}% at ${elapsed}`);
        assert.equal(r.mode, "up");
      }
    }
  }
});

test("[T-2][v2] itemMode up needs no plan: visible with the elapsed clock on a slide without minutes", () => {
  for (const plan of [0, -5, NaN, undefined, null]) {
    assert.deepEqual(
      C.itemTimerState(plan, 5000, { itemMode: "up" }),
      { visible: true, text: "00:05", warn: false, over: false, intensity: 0, mode: "up" },
      `plan ${plan}`,
    );
  }
  assert.deepEqual(C.itemTimerState(0, 0, { itemMode: "up", colorMode: "gradual" }), { visible: true, text: "00:00", warn: false, over: false, intensity: 0, mode: "up" });
});

test("[T-2][v2] an invalid itemMode in opts behaves as countdown", () => {
  for (const itemMode of [undefined, "down", "sideways", 1]) {
    const r = C.itemTimerState(60000, 48000, { itemMode });
    assert.equal(r.mode, "down", String(itemMode));
    assert.equal(r.text, "00:12");
    assert.equal(r.warn, true);
  }
});

// ---------------------------------------------------------------------------
// totalTimerState
// ---------------------------------------------------------------------------

test("[T-2] totalTimerState counting up: elapsed clock, never warn or over", () => {
  assert.equal(typeof C.totalTimerState, "function");
  const up = { totalMode: "up", warnPercent: 20, colorMode: "abrupt" };
  assert.deepEqual(C.totalTimerState(600000, 65000, up), { visible: true, text: "01:05", warn: false, over: false, intensity: 0, mode: "up" });
  assert.deepEqual(C.totalTimerState(600000, 3_600_000, up), { visible: true, text: "1:00:00", warn: false, over: false, intensity: 0, mode: "up" });
  assert.deepEqual(C.totalTimerState(600000, 590000, { ...up, colorMode: "gradual" }), { visible: true, text: "09:50", warn: false, over: false, intensity: 0, mode: "up" });
});

test("[T-2] totalTimerState counting down: same rules and text as the item timer, mode down", () => {
  const down = { totalMode: "down", warnPercent: 20, colorMode: "abrupt" };
  assert.deepEqual(C.totalTimerState(600000, 65000, down), { visible: true, text: "08:55", warn: false, over: false, intensity: 0, mode: "down" });
  assert.deepEqual(C.totalTimerState(600000, 480000, down), { visible: true, text: "02:00", warn: true, over: false, intensity: 1, mode: "down" });
  assert.deepEqual(C.totalTimerState(600000, 610000, down), { visible: true, text: "+00:10", warn: false, over: true, intensity: 0, mode: "down" });
  assert.equal(C.totalTimerState(600000, 299999, { ...down, warnPercent: 50 }).warn, false);
  assert.equal(C.totalTimerState(600000, 300000, { ...down, warnPercent: 50 }).warn, true);
  const g = C.totalTimerState(600000, 300000, { totalMode: "down", warnPercent: 5, colorMode: "gradual" });
  close(g.intensity, 0.5, "gradual total");
  assert.equal(g.warn, true);
  assert.equal(g.mode, "down");
  assert.equal(g.text, "05:00");
  for (const elapsed of [0, 65000, 480000, 600000, 610000]) {
    const item = C.itemTimerState(600000, elapsed, { warnPercent: 20, colorMode: "abrupt" });
    assert.deepEqual(C.totalTimerState(600000, elapsed, down), { ...item, visible: true, mode: "down" }, `elapsed ${elapsed}`);
  }
});

test("[T-2][v2] totalTimerState follows totalMode only: a full resolved timers object with itemMode up still counts the total down", () => {
  const opts = { ...DEFAULTS, totalMode: "down", itemMode: "up" };
  assert.deepEqual(C.totalTimerState(600000, 480000, opts), { visible: true, text: "02:00", warn: true, over: false, intensity: 1, mode: "down" });
  const upTotal = { ...DEFAULTS, totalMode: "up", itemMode: "down" };
  assert.equal(C.totalTimerState(600000, 65000, upTotal).mode, "up");
});

test("[T-2] totalTimerState: a plan of 0 (no minutes in the sermon) falls back to counting up", () => {
  const down = { totalMode: "down", warnPercent: 20, colorMode: "gradual" };
  assert.deepEqual(C.totalTimerState(0, 65000, down), { visible: true, text: "01:05", warn: false, over: false, intensity: 0, mode: "up" });
  assert.deepEqual(C.totalTimerState(-5, 0, down), { visible: true, text: "00:00", warn: false, over: false, intensity: 0, mode: "up" });
});

test("[T-2] the total plan is estimatedMinutes × 60000 (timer-sermon.json: 122.5 min)", () => {
  const s = C.readSermonText(fixtureText("timer-sermon.json")).sermon;
  const plan = C.estimatedMinutes(s) * 60000;
  assert.equal(plan, 7_350_000);
  assert.equal(C.totalTimerState(plan, 0, { totalMode: "down", warnPercent: 20, colorMode: "abrupt" }).text, "2:02:30");
});

// ---------------------------------------------------------------------------
// Import / validation
// ---------------------------------------------------------------------------

test("[T-1][v2] a valid timers object validates with no warning; the canonical form keeps all seven keys in order before slides", () => {
  const scrambled = { colorMode: "gradual", warnPercent: 30, itemMode: "up", showItem: false, enabled: false, totalMode: "down", showTotal: false };
  const input = { slides: base().slides, timers: scrambled, reading: base().reading, title: "T", id: "x", passage: "", schemaVersion: 1 };
  const r = C.validateSermon(input);
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings, [], "timers is a known root key");
  assert.deepEqual(Object.keys(r.sermon), ["schemaVersion", "id", "title", "passage", "reading", "timers", "slides"]);
  assert.deepEqual(Object.keys(r.sermon.timers), TIMER_KEYS);
  assert.deepEqual(r.sermon.timers, CUSTOM);
  assertCanonicalSermon(r.sermon, "with timers");

  const partial = C.validateSermon(withTimers({ itemMode: "up" }));
  assert.deepEqual(partial.warnings, []);
  assert.deepEqual(partial.sermon.timers, { ...DEFAULTS, itemMode: "up" }, "a partial object is completed to all seven keys");
  assert.deepEqual(Object.keys(partial.sermon.timers), TIMER_KEYS);
});

test("[T-1][v2] absent timers or timers equal to the defaults: no warning and no timers key", () => {
  for (const sermon of [base(), withTimers({ ...DEFAULTS }), withTimers({}), withTimers({ enabled: true, warnPercent: 20, itemMode: "down" })]) {
    const r = C.validateSermon(sermon);
    assert.equal(r.ok, true);
    assert.deepEqual(r.warnings, [], JSON.stringify(sermon.timers));
    assert.ok(!("timers" in r.sermon), `no timers key for ${JSON.stringify(sermon.timers)}`);
  }
});

test("[T-1] a non-object timers gives invalid-timers and is ignored; ok stays true", () => {
  for (const timers of ["x", 5, true, [], ["both"]]) {
    const r = C.validateSermon(withTimers(timers));
    assert.equal(r.ok, true, JSON.stringify(timers));
    assert.deepEqual(r.errors, []);
    assert.deepEqual(codes(r.warnings), ["invalid-timers"], JSON.stringify(timers));
    const w = issue(r, "invalid-timers");
    assert.equal(w.level, "warning");
    assert.equal(w.path, "timers");
    assert.equal(w.slide, null);
    assert.equal(typeof w.message, "string");
    assert.ok(w.message.length > 0);
    assert.ok(!("timers" in r.sermon));
    assert.deepEqual(C.resolveTimers(r.sermon), DEFAULTS);
  }
});

test("[T-1][v2] each bad value gives its own warning code and falls back to the default, the others are kept", () => {
  const rows = [
    [{ enabled: "yes" }, "invalid-timers-enabled", "enabled"],
    [{ enabled: 0 }, "invalid-timers-enabled", "enabled"],
    [{ enabled: "false" }, "invalid-timers-enabled", "enabled"],
    [{ showTotal: 1 }, "invalid-timers-show-total", "showTotal"],
    [{ showTotal: "true" }, "invalid-timers-show-total", "showTotal"],
    [{ showItem: "no" }, "invalid-timers-show-item", "showItem"],
    [{ showItem: 0 }, "invalid-timers-show-item", "showItem"],
    [{ totalMode: "sideways" }, "invalid-timers-total-mode", "totalMode"],
    [{ itemMode: "UP" }, "invalid-timers-item-mode", "itemMode"],
    [{ itemMode: "sideways" }, "invalid-timers-item-mode", "itemMode"],
    [{ itemMode: 2 }, "invalid-timers-item-mode", "itemMode"],
    [{ warnPercent: 0 }, "invalid-timers-warn-percent", "warnPercent"],
    [{ warnPercent: 51 }, "invalid-timers-warn-percent", "warnPercent"],
    [{ warnPercent: 4 }, "invalid-timers-warn-percent", "warnPercent"],
    [{ warnPercent: 12.5 }, "invalid-timers-warn-percent", "warnPercent"],
    [{ warnPercent: "20" }, "invalid-timers-warn-percent", "warnPercent"],
    [{ colorMode: 3 }, "invalid-timers-color-mode", "colorMode"],
    [{ colorMode: "fade" }, "invalid-timers-color-mode", "colorMode"],
  ];
  for (const [bad, code, key] of rows) {
    const r = C.validateSermon(withTimers({ ...CUSTOM, ...bad }));
    assert.equal(r.ok, true, JSON.stringify(bad));
    assert.deepEqual(codes(r.warnings), [code], JSON.stringify(bad));
    const w = issue(r, code);
    assert.equal(w.level, "warning");
    assert.equal(w.slide, null);
    assert.match(w.path, /^timers/, `path of ${code}`);
    assert.ok(w.message.length > 0);
    assert.deepEqual(r.sermon.timers, { ...CUSTOM, [key]: DEFAULTS[key] }, JSON.stringify(bad));
    assert.deepEqual(Object.keys(r.sermon.timers), TIMER_KEYS);
  }
});

test("[T-1][v2] the v1 key show is now an unknown key: warned with unknown-field and dropped", () => {
  for (const show of ["both", "none", "foo"]) {
    const r = C.validateSermon(withTimers({ show }));
    assert.equal(r.ok, true);
    assert.deepEqual(codes(r.warnings), ["unknown-field"], show);
    assert.equal(issue(r, "unknown-field").path, "timers.show");
    assert.equal(issue(r, "unknown-field").message, 'Campo "timers.show": desconhecido; foi ignorado.');
    assert.ok(!("timers" in r.sermon), "nothing else: no timers key");
  }
  const kept = C.validateSermon(withTimers({ show: "item", showTotal: false }));
  assert.deepEqual(codes(kept.warnings), ["unknown-field"]);
  assert.deepEqual(kept.sermon.timers, { ...DEFAULTS, showTotal: false });
});

test("[T-1][v2] the invalid fixture: seven bad values plus two unknown keys (show, blink); everything falls back, no timers key is kept", () => {
  const r = C.readSermonText(fixtureText("timer-options-invalid.json"));
  assert.equal(r.ok, true);
  assert.deepEqual(codes(r.warnings), [
    "invalid-timers-color-mode", "invalid-timers-enabled", "invalid-timers-item-mode", "invalid-timers-show-item",
    "invalid-timers-show-total", "invalid-timers-total-mode", "invalid-timers-warn-percent", "unknown-field", "unknown-field",
  ]);
  const unknown = r.warnings.filter((w) => w.code === "unknown-field").map((w) => w.path).sort();
  assert.deepEqual(unknown, ["timers.blink", "timers.show"]);
  assert.equal(r.warnings.find((w) => w.path === "timers.blink").message, 'Campo "timers.blink": desconhecido; foi ignorado.');
  assert.ok(!("timers" in r.sermon), "nothing differs from the defaults after validation");
  assert.deepEqual(C.resolveTimers(r.sermon), DEFAULTS);
  assert.ok(!C.serializeSermon(r.sermon).includes('"timers"'));
});

test("[T-1] an unknown key inside a valid timers object is warned and dropped; the rest is kept", () => {
  const r = C.validateSermon(withTimers({ showItem: false, flash: "yes" }));
  assert.equal(r.ok, true);
  assert.deepEqual(codes(r.warnings), ["unknown-field"]);
  assert.equal(issue(r, "unknown-field").path, "timers.flash");
  assert.deepEqual(r.sermon.timers, { ...DEFAULTS, showItem: false });
});

test("[T-1][v2] the timer warnings are translated: English messages differ from the Portuguese ones", () => {
  const bad = withTimers({ enabled: "x", showTotal: "x", showItem: "x", totalMode: "sideways", itemMode: "sideways", warnPercent: 51, colorMode: 3 });
  const pt = C.validateSermon(bad).warnings;
  const ptNot = C.validateSermon(withTimers("x")).warnings;
  assert.equal(typeof C.setLocale, "function");
  C.setLocale("en");
  const en = C.validateSermon(bad).warnings;
  const enNot = C.validateSermon(withTimers("x")).warnings;
  C.setLocale("pt");
  const all = (list) => Object.fromEntries(list.map((w) => [w.code, w.message]));
  const ptMap = { ...all(pt), ...all(ptNot) };
  const enMap = { ...all(en), ...all(enNot) };
  for (const code of TIMER_CODES) {
    assert.ok(ptMap[code], `pt message for ${code}`);
    assert.ok(enMap[code], `en message for ${code}`);
    assert.notEqual(enMap[code], ptMap[code], `${code} is translated`);
    assert.doesNotMatch(enMap[code], /foi ignorado|inválid|deve ser/i, `${code} English text has no Portuguese`);
  }
  const distinct = new Set(TIMER_CODES.map((c) => ptMap[c]));
  assert.equal(distinct.size, TIMER_CODES.length, "each code has its own Portuguese message");
});

// ---------------------------------------------------------------------------
// File round trip
// ---------------------------------------------------------------------------

test("[T-1][v2] the fixture with timers and hideCounter: serializeSermon gives the exact file bytes; the round trip is identical", () => {
  const text = fixtureText("timer-options.json");
  const r = C.readSermonText(text);
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.sermon.timers, FIXTURE_TIMERS);
  assert.deepEqual(r.sermon.appearance, { accent: "#5cc08a", hideCounter: true });
  assertCanonicalSermon(r.sermon, "timer-options.json");
  const out = C.serializeSermon(r.sermon);
  assert.equal(out, text, "byte-identical");
  const back = C.readSermonText(out);
  assert.deepEqual(back.warnings, []);
  assert.deepEqual(back.sermon, r.sermon);
  assert.deepEqual(C.resolveTimers(back.sermon), C.resolveTimers(r.sermon));
  const at = (k) => out.indexOf(`\n  "${k}": `);
  assert.ok(at("appearance") > 0 && at("appearance") < at("timers") && at("timers") < at("slides"), "appearance, timers, slides");
  assert.ok(out.includes(
    '  "timers": {\n    "enabled": true,\n    "showTotal": false,\n    "showItem": true,\n    "totalMode": "down",\n' +
    '    "itemMode": "up",\n    "warnPercent": 30,\n    "colorMode": "gradual"\n  },\n',
  ));
  assert.ok(out.includes('  "appearance": {\n    "accent": "#5cc08a",\n    "hideCounter": true\n  },\n'));
});

test("[T-1][v2] serializeSermon → readSermonText keeps timers changed through changeTimers", () => {
  const s = C.changeTimers(base(), { showTotal: false, totalMode: "down", itemMode: "up", warnPercent: 45 });
  const text = C.serializeSermon(s);
  const back = C.readSermonText(text);
  assert.equal(back.ok, true);
  assert.deepEqual(back.warnings, []);
  assert.deepEqual(back.sermon.timers, { ...DEFAULTS, showTotal: false, totalMode: "down", itemMode: "up", warnPercent: 45 });
  assert.equal(C.serializeSermon(back.sermon), text);
});

test("[T-1][v2] serializeSermon writes timers only when they differ from the defaults, filtered and in canonical order", () => {
  const parsed = (s) => JSON.parse(C.serializeSermon(s));
  assert.ok(!("timers" in parsed(withTimers({ ...DEFAULTS }))), "all defaults: omitted");
  assert.ok(!("timers" in parsed(withTimers({ enabled: "no", warnPercent: 99 }))), "only invalid values: omitted");
  assert.ok(!("timers" in parsed(withTimers({ show: "none" }))), "only the v1 show key: omitted");
  assert.ok(!("timers" in parsed(withTimers("x"))));
  const partial = parsed(withTimers({ colorMode: "gradual", itemMode: "bad", show: "none" }));
  assert.deepEqual(partial.timers, { ...DEFAULTS, colorMode: "gradual" });
  assert.deepEqual(Object.keys(partial.timers), TIMER_KEYS);
  assert.deepEqual(Object.keys(partial), ["schemaVersion", "id", "title", "passage", "reading", "timers", "slides"]);
});

test("[T-1][v2] an old file without timers or hideCounter loads with the defaults and re-serializes byte-identical", () => {
  for (const [name, text] of [["timer-sermon.json", fixtureText("timer-sermon.json")], ["appearance.json", fixtureText("appearance.json")], ["example", exampleText()]]) {
    const r = C.readSermonText(text);
    assert.equal(r.ok, true, name);
    assert.ok(!("timers" in r.sermon), name);
    assert.deepEqual(C.resolveTimers(r.sermon), DEFAULTS, name);
    assert.equal(C.resolveAppearance(r.sermon).hideCounter, false, `${name}: the counter shows`);
    const out = C.serializeSermon(r.sermon);
    assert.equal(out, text, `${name} byte-identical`);
    assert.ok(!out.includes('"timers"'), name);
    assert.ok(!out.includes('"hideCounter"'), name);
  }
});

test("[T-1] sermonsEqual tells sermons apart by timers; forkSermon keeps them; createEmptySermon has none", () => {
  const plain = base();
  const t = C.changeTimers(plain, { enabled: false });
  assert.equal(C.sermonsEqual(plain, t), false);
  assert.equal(C.sermonsEqual(plain, withTimers({ ...DEFAULTS })), true, "explicit defaults equal no field");
  const fork = C.forkSermon(t, ["cronometro"]);
  assert.deepEqual(fork.timers, t.timers);
  assert.ok(!("timers" in C.createEmptySermon("Novo", [])));
});

test("[T-1][v2] the working copy and the library keep the timers", () => {
  const storage = createFakeStorage();
  const s = C.validateSermon(fixtureJson("timer-options.json")).sermon;
  assert.deepEqual(C.writeWorkingCopy(storage, { sermon: s, dirty: true }), { ok: true });
  assert.deepEqual(C.readWorkingCopy(storage).sermon.timers, FIXTURE_TIMERS);
  assert.deepEqual(C.readWorkingCopy(storage).sermon.appearance, { accent: "#5cc08a", hideCounter: true });
  const saved = C.librarySave(storage, s, 1_700_000_000_000);
  assert.equal(saved.ok, true);
  assert.deepEqual(C.libraryGet(storage, s.id).sermon.timers, s.timers);

  // A stored working copy with a bad value still loads, with that key at its default.
  storage.setItem("pulpito-app:current", JSON.stringify({ version: 1, dirty: false, sermon: withTimers({ showTotal: false, warnPercent: 0 }) }));
  assert.deepEqual(C.readWorkingCopy(storage).sermon.timers, { ...DEFAULTS, showTotal: false });
});

// ---------------------------------------------------------------------------
// appearance.hideCounter (the slide counter option)
// ---------------------------------------------------------------------------

test("[v2-counter] resolveAppearance returns hideCounter: false by default and true when stored", () => {
  for (const sermon of [undefined, null, base(), withLook({ accent: "#5cc08a" }), withLook(null), withLook("x")]) {
    const r = C.resolveAppearance(sermon);
    assert.equal(r.hideCounter, false, String(JSON.stringify(sermon)));
  }
  assert.equal(C.resolveAppearance(withLook({ hideCounter: true })).hideCounter, true);
  assert.equal(C.resolveAppearance(withLook({ hideCounter: false })).hideCounter, false);
  for (const bad of ["true", 1, 0, "yes", {}]) {
    assert.equal(C.resolveAppearance(withLook({ hideCounter: bad })).hideCounter, false, `a non-boolean ${JSON.stringify(bad)} is ignored`);
  }
  const both = C.resolveAppearance(withLook({ accent: "#5cc08a", font: "georgia", hideCounter: true }));
  assert.deepEqual(both, { accent: "#5cc08a", font: "georgia", hideCounter: true });
});

test("[v2-counter] changeAppearance: hideCounter true is stored after accent and font; false or null deletes it", () => {
  const plain = base();
  const a = C.changeAppearance(plain, { hideCounter: true });
  assert.deepEqual(a.appearance, { hideCounter: true });
  assert.ok(!("appearance" in plain), "input not mutated");

  const b = C.changeAppearance(C.changeAppearance(a, { font: "georgia" }), { accent: "#5CC08A" });
  assert.deepEqual(b.appearance, { accent: "#5cc08a", font: "georgia", hideCounter: true });
  assert.deepEqual(Object.keys(b.appearance), ["accent", "font", "hideCounter"], "canonical order");
  assertCanonicalSermon(C.validateSermon(b).sermon, "hideCounter");

  assert.ok(!("appearance" in C.changeAppearance(a, { hideCounter: false })), "false deletes it (and the empty appearance)");
  assert.ok(!("appearance" in C.changeAppearance(a, { hideCounter: null })), "null deletes it");
  assert.deepEqual(C.changeAppearance(b, { hideCounter: false }).appearance, { accent: "#5cc08a", font: "georgia" });
  assert.ok(!("appearance" in C.changeAppearance(plain, { hideCounter: false })), "false on a plain sermon adds nothing");
  for (const bad of ["yes", 1, 0, "true"]) {
    assert.deepEqual(C.changeAppearance(a, { hideCounter: bad }).appearance, { hideCounter: true }, `invalid ${JSON.stringify(bad)} is ignored`);
    assert.ok(!("appearance" in C.changeAppearance(plain, { hideCounter: bad })), `invalid ${JSON.stringify(bad)} on a plain sermon`);
  }
});

test("[v2-counter] validation: true is kept; false is accepted and not written; a non-boolean warns invalid-hide-counter and is ignored", () => {
  const scrambled = C.validateSermon(withLook({ hideCounter: true, font: "georgia", accent: "#5cc08a" }));
  assert.deepEqual(scrambled.warnings, []);
  assert.deepEqual(Object.keys(scrambled.sermon.appearance), ["accent", "font", "hideCounter"]);
  assert.deepEqual(scrambled.sermon.appearance, { accent: "#5cc08a", font: "georgia", hideCounter: true });

  const off = C.validateSermon(withLook({ hideCounter: false }));
  assert.deepEqual(off.warnings, [], "false is a valid boolean");
  assert.ok(!("appearance" in off.sermon), "false is not written");
  const offWithAccent = C.validateSermon(withLook({ accent: "#5cc08a", hideCounter: false }));
  assert.deepEqual(offWithAccent.sermon.appearance, { accent: "#5cc08a" });

  for (const bad of ["true", 1, 0, "sim", [], {}]) {
    const r = C.validateSermon(withLook({ accent: "#5cc08a", hideCounter: bad }));
    assert.equal(r.ok, true, JSON.stringify(bad));
    assert.deepEqual(codes(r.warnings), ["invalid-hide-counter"], JSON.stringify(bad));
    const w = issue(r, "invalid-hide-counter");
    assert.equal(w.level, "warning");
    assert.equal(w.path, "appearance.hideCounter");
    assert.equal(w.slide, null);
    assert.ok(w.message.length > 0);
    assert.deepEqual(r.sermon.appearance, { accent: "#5cc08a" }, "the value is ignored, the rest kept");
  }
  const only = C.validateSermon(withLook({ hideCounter: "yes" }));
  assert.ok(!("appearance" in only.sermon));
});

test("[v2-counter] invalid-hide-counter is translated", () => {
  const ptIssue = issue(C.validateSermon(withLook({ hideCounter: "x" })), "invalid-hide-counter");
  assert.ok(ptIssue, "invalid-hide-counter is reported");
  const pt = ptIssue.message;
  C.setLocale("en");
  const en = issue(C.validateSermon(withLook({ hideCounter: "x" })), "invalid-hide-counter")?.message;
  C.setLocale("pt");
  assert.notEqual(en, pt);
  assert.doesNotMatch(en, /foi ignorado|inválid|deve ser/i);
});

test("[v2-counter] serializeSermon writes hideCounter only when true; sermonsEqual tells it apart", () => {
  const on = C.changeAppearance(base(), { hideCounter: true });
  const text = C.serializeSermon(on);
  assert.ok(text.includes('  "appearance": {\n    "hideCounter": true\n  },\n'));
  assert.equal(C.serializeSermon(C.readSermonText(text).sermon), text);
  assert.ok(!C.serializeSermon(withLook({ hideCounter: false })).includes("hideCounter"));
  assert.ok(!C.serializeSermon(withLook({ hideCounter: "x" })).includes("hideCounter"), "filtered");
  assert.equal(C.sermonsEqual(base(), on), false);
  assert.equal(C.sermonsEqual(base(), withLook({ hideCounter: false })), true, "false equals absent");
  assert.deepEqual(C.forkSermon(on, ["cronometro"]).appearance, { hideCounter: true });
});
