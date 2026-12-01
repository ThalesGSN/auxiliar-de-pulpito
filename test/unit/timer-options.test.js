"use strict";
// Timer options (timer-spec.md, changed by timer-spec-v2.md and timer-spec-v3.md): the optional per-sermon `timers`
// field, its validation, the canonical file form, the colour / percentage logic of the two timers (count-up included
// since v3), the per-timer warn / late toggles, the item count-up, and the slide counter option `appearance.hideCounter`.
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

const DEFAULTS = {
  enabled: true, showTotal: true, showItem: true, totalMode: "up", itemMode: "down",
  totalWarn: true, totalLate: true, itemWarn: true, itemLate: true, warnPercent: 20, colorMode: "abrupt",
};
const TIMER_KEYS = ["enabled", "showTotal", "showItem", "totalMode", "itemMode", "totalWarn", "totalLate", "itemWarn", "itemLate", "warnPercent", "colorMode"];
/** The v2 shape (released on main): seven keys. */
const V2_KEYS = ["enabled", "showTotal", "showItem", "totalMode", "itemMode", "warnPercent", "colorMode"];
const COLOUR_KEYS = ["totalWarn", "totalLate", "itemWarn", "itemLate"];
const TIMER_CODES = [
  "invalid-timers", "invalid-timers-enabled", "invalid-timers-show-total", "invalid-timers-show-item",
  "invalid-timers-total-mode", "invalid-timers-item-mode", "invalid-timers-warn-percent", "invalid-timers-color-mode",
  "invalid-timers-total-warn", "invalid-timers-total-late", "invalid-timers-item-warn", "invalid-timers-item-late",
];
/** Every value differs from the default. */
const CUSTOM = {
  enabled: false, showTotal: false, showItem: false, totalMode: "down", itemMode: "up",
  totalWarn: false, totalLate: false, itemWarn: false, itemLate: false, warnPercent: 30, colorMode: "gradual",
};
/** The fixture's timers (test/fixtures/timer-options.json). */
const FIXTURE_TIMERS = {
  enabled: true, showTotal: false, showItem: true, totalMode: "down", itemMode: "up",
  totalWarn: false, totalLate: true, itemWarn: true, itemLate: false, warnPercent: 30, colorMode: "gradual",
};
/** The v2 fixture's timers (test/fixtures/timer-options-v2.json: seven keys), completed with the four new ones. */
const V2_FIXTURE_TIMERS = { ...DEFAULTS, totalMode: "down", itemMode: "up", warnPercent: 30 };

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

test("[T-1][v3] DEFAULT_TIMERS has the eleven v3 keys in order, the four colour toggles true; TIMER_LIMITS is unchanged; DEFAULT_TIMERS is deep-frozen", () => {
  assert.deepEqual(C.DEFAULT_TIMERS, DEFAULTS);
  assert.deepEqual(Object.keys(C.DEFAULT_TIMERS ?? {}), TIMER_KEYS, "key order enabled, showTotal, showItem, totalMode, itemMode, totalWarn, totalLate, itemWarn, itemLate, warnPercent, colorMode");
  for (const k of COLOUR_KEYS) assert.equal(C.DEFAULT_TIMERS?.[k], true, `${k} defaults to true`);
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

test("[T-1][v3] resolveTimers: a partial object is completed with the defaults; all eleven keys are returned", () => {
  assert.deepEqual(C.resolveTimers(withTimers({ enabled: false })), { ...DEFAULTS, enabled: false });
  assert.deepEqual(C.resolveTimers(withTimers({ showTotal: false })), { ...DEFAULTS, showTotal: false });
  assert.deepEqual(C.resolveTimers(withTimers({ showItem: false })), { ...DEFAULTS, showItem: false });
  assert.deepEqual(C.resolveTimers(withTimers({ itemMode: "up" })), { ...DEFAULTS, itemMode: "up" });
  assert.deepEqual(C.resolveTimers(withTimers({ totalMode: "down", warnPercent: 35 })), { ...DEFAULTS, totalMode: "down", warnPercent: 35 });
  assert.deepEqual(C.resolveTimers(withTimers({ colorMode: "gradual" })), { ...DEFAULTS, colorMode: "gradual" });
  for (const k of COLOUR_KEYS) {
    assert.deepEqual(C.resolveTimers(withTimers({ [k]: false })), { ...DEFAULTS, [k]: false }, `${k} false`);
    assert.deepEqual(C.resolveTimers(withTimers({ [k]: true })), DEFAULTS, `${k} true`);
  }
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
    [{ totalWarn: "false" }, "totalWarn"], [{ totalWarn: 0 }, "totalWarn"], [{ totalWarn: null }, "totalWarn"],
    [{ totalLate: "no" }, "totalLate"], [{ totalLate: 1 }, "totalLate"],
    [{ itemWarn: "sim" }, "itemWarn"], [{ itemWarn: [] }, "itemWarn"],
    [{ itemLate: "true" }, "itemLate"], [{ itemLate: {} }, "itemLate"],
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

test("[T-1][v3] changeTimers applies a patch: all eleven keys, canonical order, placed before slides; the input is not mutated", () => {
  assert.equal(typeof C.changeTimers, "function");
  const plain = base();
  const a = C.changeTimers(plain, { showTotal: false });
  assert.notEqual(a, plain);
  assert.ok(!("timers" in plain), "input not mutated");
  assert.deepEqual(a.timers, { ...DEFAULTS, showTotal: false });
  assert.deepEqual(Object.keys(a.timers), TIMER_KEYS);
  assert.deepEqual(Object.keys(a), ["schemaVersion", "id", "title", "passage", "reading", "timers", "slides"]);

  const b = C.changeTimers(a, { itemMode: "up", totalMode: "down", warnPercent: 35, colorMode: "gradual", enabled: false, showItem: false });
  assert.deepEqual(b.timers, { ...DEFAULTS, enabled: false, showTotal: false, showItem: false, totalMode: "down", itemMode: "up", warnPercent: 35, colorMode: "gradual" });
  assert.deepEqual(Object.keys(b.timers), TIMER_KEYS);
  assert.deepEqual(a.timers, { ...DEFAULTS, showTotal: false }, "the previous copy is not mutated");

  const look = base({ appearance: { accent: "#5cc08a" } });
  const c = C.changeTimers(look, { warnPercent: 10 });
  assert.deepEqual(Object.keys(c), ["schemaVersion", "id", "title", "passage", "reading", "appearance", "timers", "slides"]);
  assert.deepEqual(c.appearance, { accent: "#5cc08a" });
  assertCanonicalSermon(C.validateSermon(c).sermon, "changeTimers result");
});

test("[v3-toggles] changeTimers sets each colour toggle; the result holds all eleven keys; back to true removes the field", () => {
  for (const k of COLOUR_KEYS) {
    const off = C.changeTimers(base(), { [k]: false });
    assert.deepEqual(off.timers, { ...DEFAULTS, [k]: false }, k);
    assert.deepEqual(Object.keys(off.timers), TIMER_KEYS, `${k}: canonical order`);
    assertCanonicalSermon(C.validateSermon(off).sermon, `${k} off`);
    assert.ok(!("timers" in C.changeTimers(off, { [k]: true })), `${k} back to true: every default, no field`);
  }
  const all = C.changeTimers(base(), { totalWarn: false, totalLate: false, itemWarn: false, itemLate: false });
  assert.deepEqual(all.timers, { ...DEFAULTS, totalWarn: false, totalLate: false, itemWarn: false, itemLate: false });
  const kept = C.changeTimers(all, { warnPercent: 40 });
  assert.deepEqual(kept.timers, { ...DEFAULTS, totalWarn: false, totalLate: false, itemWarn: false, itemLate: false, warnPercent: 40 }, "another patch keeps the toggles");
  assert.ok(!("timers" in C.changeTimers(all, null)), "null resets the toggles too");
});

test("[T-1][v2] changeTimers ignores invalid values and unknown keys, show included", () => {
  const start = C.changeTimers(base(), { showItem: false, warnPercent: 30 });
  const bad = [
    { warnPercent: 0 }, { warnPercent: 4 }, { warnPercent: 51 }, { warnPercent: 12.5 }, { warnPercent: "20" }, { warnPercent: null },
    { enabled: "no" }, { enabled: 0 }, { showTotal: 1 }, { showItem: "true" }, { itemMode: "sideways" }, { itemMode: "UP" },
    { totalMode: "sideways" }, { colorMode: 3 }, { colorMode: "fade" }, { other: 1 }, { show: "none" },
    { totalWarn: "no" }, { totalWarn: 0 }, { totalLate: "false" }, { itemWarn: 1 }, { itemWarn: null }, { itemLate: "true" },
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

test("[v3-up] item count-up with a plan, the spec example: 1-minute plan, 20% → not warn at 47.9 s, warn from 48 s, late past 60 s with the plain elapsed text", () => {
  const up = (elapsed) => C.itemTimerState(60000, elapsed, { itemMode: "up", warnPercent: 20, colorMode: "abrupt" });
  const st = (text, warn, over, intensity) => ({ visible: true, text, warn, over, intensity, mode: "up" });
  assert.deepEqual(up(0), st("00:00", false, false, 0));
  assert.deepEqual(up(30000), st("00:30", false, false, 0));
  assert.deepEqual(up(47900), st("00:47", false, false, 0), "47.9 s: not yet");
  assert.deepEqual(up(48000), st("00:48", true, false, 1), "48 s: warn");
  assert.deepEqual(up(59999), st("00:59", true, false, 1));
  assert.deepEqual(up(60000), st("01:00", true, false, 1), "exactly the plan is not late");
  assert.deepEqual(up(60001), st("01:00", false, true, 0), "60.001 s: late, the text is the elapsed time with no +");
  assert.deepEqual(up(102000), st("01:42", false, true, 0));
  assert.doesNotMatch(up(102000).text, /\+/);
  assert.deepEqual(C.itemTimerState(600000, 3_600_000, { itemMode: "up" }), st("1:00:00", false, true, 0), "default opts: 20%, abrupt");
  // the default percentage applies when only the mode is given
  assert.equal(C.itemTimerState(60000, 47999, { itemMode: "up" }).warn, false);
  assert.equal(C.itemTimerState(60000, 48000, { itemMode: "up" }).warn, true);
});

test("[v3-up] item count-up follows warnPercent: warn once elapsed >= plan × (1 - warnPercent/100)", () => {
  const up = (plan, elapsed, warnPercent) => C.itemTimerState(plan, elapsed, { itemMode: "up", warnPercent, colorMode: "abrupt" });
  assert.equal(up(60000, 29999, 50).warn, false);
  assert.equal(up(60000, 30000, 50).warn, true);
  assert.equal(up(60000, 30000, 50).intensity, 1);
  assert.equal(up(120000, 89999, 25).warn, false);
  assert.equal(up(120000, 90000, 25).warn, true);
  assert.equal(up(120000, 90000, 25).text, "01:30");
  assert.equal(up(120000, 120001, 25).over, true);
  assert.equal(up(120000, 120001, 25).warn, false);
});

test("[v3-up] item count-up, gradual: intensity = elapsed / plan, warn = intensity > 0 (as the gradual countdown), warnPercent ignored; late past the plan with intensity 1", () => {
  const plan = 600000;
  const rows = [[0, 0, "00:00"], [120000, 0.2, "02:00"], [300000, 0.5, "05:00"], [480000, 0.8, "08:00"], [600000, 1, "10:00"]];
  for (const warnPercent of [5, 20, 50, undefined]) {
    for (const [elapsed, intensity, text] of rows) {
      const r = C.itemTimerState(plan, elapsed, { itemMode: "up", warnPercent, colorMode: "gradual" });
      close(r.intensity, intensity, `elapsed ${elapsed}, warnPercent ${warnPercent}`);
      assert.equal(r.warn, intensity > 0, `warn = !over && intensity > 0, like the gradual countdown (elapsed ${elapsed})`);
      assert.equal(r.over, false, `not late at ${elapsed}`);
      assert.equal(r.text, text);
      assert.equal(r.mode, "up");
      assert.equal(r.visible, true);
    }
  }
  assert.deepEqual(C.itemTimerState(plan, 600001, { itemMode: "up", colorMode: "gradual" }), { visible: true, text: "10:00", warn: false, over: true, intensity: 1, mode: "up" });
  assert.deepEqual(C.itemTimerState(plan, 660000, { itemMode: "up", colorMode: "gradual" }), { visible: true, text: "11:00", warn: false, over: true, intensity: 1, mode: "up" });
});

test("[v3-up] item count-up without a plan: visible, no colours at all, whatever the elapsed time and the mode", () => {
  for (const plan of [0, -5, NaN, undefined, null]) {
    for (const colorMode of ["abrupt", "gradual"]) {
      for (const elapsed of [0, 48000, 60001, 3_600_000]) {
        const r = C.itemTimerState(plan, elapsed, { itemMode: "up", colorMode, warnPercent: 50 });
        assert.equal(r.visible, true, `plan ${plan}`);
        assert.equal(r.text, C.formatClock(elapsed));
        assert.equal(r.warn, false, `plan ${plan} ${colorMode} ${elapsed}`);
        assert.equal(r.over, false, `plan ${plan} ${colorMode} ${elapsed}`);
        assert.equal(r.intensity, 0, `plan ${plan} ${colorMode} ${elapsed}`);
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

test("[v3-up] totalTimerState counting up with a plan (the estimate): the same thresholds as the item count-up", () => {
  assert.equal(typeof C.totalTimerState, "function");
  const up = { totalMode: "up", warnPercent: 20, colorMode: "abrupt" };
  const st = (text, warn, over, intensity) => ({ visible: true, text, warn, over, intensity, mode: "up" });
  assert.deepEqual(C.totalTimerState(600000, 65000, up), st("01:05", false, false, 0));
  assert.deepEqual(C.totalTimerState(600000, 479999, up), st("07:59", false, false, 0));
  assert.deepEqual(C.totalTimerState(600000, 480000, up), st("08:00", true, false, 1), "80% of the estimate: warn");
  assert.deepEqual(C.totalTimerState(600000, 600000, up), st("10:00", true, false, 1));
  assert.deepEqual(C.totalTimerState(600000, 600001, up), st("10:00", false, true, 0), "past the estimate: late, no +");
  assert.deepEqual(C.totalTimerState(600000, 3_600_000, up), st("1:00:00", false, true, 0));
  const g = C.totalTimerState(600000, 590000, { ...up, colorMode: "gradual" });
  close(g.intensity, 590 / 600, "gradual count-up total");
  assert.equal(g.warn, true, "the gradual rule: warn while intensity > 0 and not late");
  assert.equal(g.over, false);
  assert.equal(g.text, "09:50");
  assert.equal(g.mode, "up");
  for (const elapsed of [0, 65000, 480000, 600000, 600001, 900000]) {
    for (const colorMode of ["abrupt", "gradual"]) {
      const item = C.itemTimerState(600000, elapsed, { itemMode: "up", warnPercent: 20, colorMode });
      assert.deepEqual(C.totalTimerState(600000, elapsed, { ...up, colorMode }), item, `the total count-up equals the item count-up (${colorMode}, ${elapsed})`);
    }
  }
});

test("[v3-up] totalTimerState counting up without a plan behaves as before: the elapsed clock, no colours", () => {
  for (const plan of [0, -5]) {
    for (const colorMode of ["abrupt", "gradual"]) {
      for (const totalMode of ["up", "down"]) {
        assert.deepEqual(
          C.totalTimerState(plan, 3_600_000, { totalMode, warnPercent: 20, colorMode }),
          { visible: true, text: "1:00:00", warn: false, over: false, intensity: 0, mode: "up" },
          `plan ${plan}, ${totalMode}, ${colorMode}`,
        );
      }
    }
  }
});

test("[v3-up] the general count-up uses the estimated total as its plan (timer-sermon.json: 122.5 min)", () => {
  const s = C.readSermonText(fixtureText("timer-sermon.json")).sermon;
  const plan = C.estimatedMinutes(s) * 60000;
  const opts = C.resolveTimers(s);
  assert.equal(opts.totalMode, "up", "the default general timer counts up");
  assert.equal(C.totalTimerState(plan, 5_879_999, opts).warn, false);
  const warn = C.totalTimerState(plan, 5_880_000, opts); // 80% of 7 350 000
  assert.equal(warn.warn, true);
  assert.equal(warn.text, "1:38:00");
  const late = C.totalTimerState(plan, 7_350_001, opts);
  assert.equal(late.over, true);
  assert.equal(late.text, "2:02:30");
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
// Per-timer warn / late toggles (timer-spec-v3.md §3)
//
// Choices made where the spec leaves room (documented here and asserted below):
// - warn off: warn false and intensity 0 at every point, also once late (the late colour is the `over` flag alone).
// - late off: over false; a late countdown keeps its "+mm:ss" text.
// - gradual mode is symmetric for countdown and count-up: warn = !over && intensity > 0 (with warn on), the v1 rule.
// - warn on + late off, past the plan: abrupt keeps warn true / intensity 1; gradual keeps warn true / intensity 1,
//   for countdown and count-up alike.
// - itemTimerState reads itemWarn / itemLate and totalTimerState reads totalWarn / totalLate when given; otherwise the
//   generic warn / late; otherwise true. The specific key wins over the generic one when both are given, and each
//   function ignores the other timer's keys, so a resolveTimers result can be passed straight in.
// ---------------------------------------------------------------------------

/** [warn, over, intensity] at 30 s, 50 s, 60 s and 90 s of a 1-minute plan with 20%. */
const POINTS = [30000, 50000, 60000, 90000];
const TEXTS = { down: ["00:30", "00:10", "00:00", "+00:30"], up: ["00:30", "00:50", "01:00", "01:30"] };
const F = [false, false, 0];
const MATRIX = {
  down: {
    abrupt: {
      "warn+late": [F, [true, false, 1], [true, false, 1], [false, true, 0]],
      "late only": [F, F, F, [false, true, 0]],
      "warn only": [F, [true, false, 1], [true, false, 1], [true, false, 1]],
      none: [F, F, F, F],
    },
    gradual: {
      "warn+late": [[true, false, 0.5], [true, false, 5 / 6], [true, false, 1], [false, true, 1]],
      "late only": [F, F, F, [false, true, 0]],
      "warn only": [[true, false, 0.5], [true, false, 5 / 6], [true, false, 1], [true, false, 1]],
      none: [F, F, F, F],
    },
  },
  up: {
    abrupt: {
      "warn+late": [F, [true, false, 1], [true, false, 1], [false, true, 0]],
      "late only": [F, F, F, [false, true, 0]],
      "warn only": [F, [true, false, 1], [true, false, 1], [true, false, 1]],
      none: [F, F, F, F],
    },
    gradual: {
      "warn+late": [[true, false, 0.5], [true, false, 5 / 6], [true, false, 1], [false, true, 1]],
      "late only": [F, F, F, [false, true, 0]],
      "warn only": [[true, false, 0.5], [true, false, 5 / 6], [true, false, 1], [true, false, 1]],
      none: [F, F, F, F],
    },
  },
};
const COMBOS = { "warn+late": [true, true], "late only": [false, true], "warn only": [true, false], none: [false, false] };

/** Calls one timer's state function with the toggles passed in each accepted way. */
const CALLERS = {
  item: (mode, colorMode, warn, late) => [
    ["itemWarn/itemLate", (elapsed) => C.itemTimerState(60000, elapsed, { itemMode: mode, warnPercent: 20, colorMode, itemWarn: warn, itemLate: late })],
    ["warn/late", (elapsed) => C.itemTimerState(60000, elapsed, { itemMode: mode, warnPercent: 20, colorMode, warn, late })],
    ["resolveTimers", (elapsed) => C.itemTimerState(60000, elapsed, C.resolveTimers(withTimers({ itemMode: mode, colorMode, itemWarn: warn, itemLate: late })))],
  ],
  total: (mode, colorMode, warn, late) => [
    ["totalWarn/totalLate", (elapsed) => C.totalTimerState(60000, elapsed, { totalMode: mode, warnPercent: 20, colorMode, totalWarn: warn, totalLate: late })],
    ["warn/late", (elapsed) => C.totalTimerState(60000, elapsed, { totalMode: mode, warnPercent: 20, colorMode, warn, late })],
    ["resolveTimers", (elapsed) => C.totalTimerState(60000, elapsed, C.resolveTimers(withTimers({ totalMode: mode, colorMode, totalWarn: warn, totalLate: late })))],
  ],
};

for (const timer of ["item", "total"]) {
  for (const mode of ["down", "up"]) {
    for (const colorMode of ["abrupt", "gradual"]) {
      test(`[v3-toggles] ${timer} timer, ${mode === "up" ? "count-up" : "countdown"}, ${colorMode}: every warn / late on-off combination`, () => {
        for (const [combo, [warn, late]] of Object.entries(COMBOS)) {
          for (const [how, call] of CALLERS[timer](mode, colorMode, warn, late)) {
            POINTS.forEach((elapsed, k) => {
              const [w, o, intensity] = MATRIX[mode][colorMode][combo][k];
              const r = call(elapsed);
              const where = `${combo} via ${how} at ${elapsed / 1000} s`;
              assert.equal(r.visible, true, where);
              assert.equal(r.mode, mode, where);
              assert.equal(r.text, TEXTS[mode][k], `${where}: the text does not depend on the toggles`);
              assert.equal(r.warn, w, `${where}: warn`);
              assert.equal(r.over, o, `${where}: over (late)`);
              close(r.intensity, intensity, `${where}: intensity`);
            });
          }
        }
      });
    }
  }
}

test("[v3-toggles] the toggles default to true: omitted or undefined toggles give the v2 colours", () => {
  for (const elapsed of POINTS) {
    for (const colorMode of ["abrupt", "gradual"]) {
      const plain = C.itemTimerState(60000, elapsed, { warnPercent: 20, colorMode });
      assert.deepEqual(C.itemTimerState(60000, elapsed, { warnPercent: 20, colorMode, itemWarn: undefined, itemLate: undefined, warn: undefined, late: undefined }), plain);
      assert.deepEqual(C.itemTimerState(60000, elapsed, { warnPercent: 20, colorMode, itemWarn: true, itemLate: true }), plain);
      const total = C.totalTimerState(60000, elapsed, { totalMode: "down", warnPercent: 20, colorMode });
      assert.deepEqual(C.totalTimerState(60000, elapsed, { totalMode: "down", warnPercent: 20, colorMode, totalWarn: true, totalLate: true, warn: true, late: true }), total);
    }
  }
});

test("[v3-toggles] each state function reads only its own timer's toggles: a resolveTimers result passes straight in", () => {
  const opts = C.resolveTimers(withTimers({ totalMode: "down", itemWarn: false, totalLate: false }));
  // item: warn off, late on
  assert.equal(C.itemTimerState(60000, 50000, opts).warn, false, "itemWarn off");
  assert.equal(C.itemTimerState(60000, 90000, opts).over, true, "totalLate does not touch the item");
  // total: warn on, late off
  assert.equal(C.totalTimerState(60000, 50000, opts).warn, true, "itemWarn does not touch the total");
  assert.equal(C.totalTimerState(60000, 90000, opts).over, false, "totalLate off");
  assert.equal(C.totalTimerState(60000, 90000, opts).text, "+00:30");
  assert.equal(C.totalTimerState(60000, 90000, opts).warn, true, "warn on, late off: stays yellow past the plan");

  assert.equal(C.itemTimerState(60000, 50000, { totalWarn: false }).warn, true, "the item ignores totalWarn");
  assert.equal(C.itemTimerState(60000, 90000, { totalLate: false }).over, true, "the item ignores totalLate");
  assert.equal(C.totalTimerState(60000, 50000, { totalMode: "down", itemWarn: false }).warn, true, "the total ignores itemWarn");
  assert.equal(C.totalTimerState(60000, 90000, { totalMode: "down", itemLate: false }).over, true, "the total ignores itemLate");
});

test("[v3-toggles] the timer's own key wins over the generic warn / late", () => {
  assert.equal(C.itemTimerState(60000, 50000, { warn: false, itemWarn: true }).warn, true);
  assert.equal(C.itemTimerState(60000, 50000, { warn: true, itemWarn: false }).warn, false);
  assert.equal(C.itemTimerState(60000, 90000, { late: false, itemLate: true }).over, true);
  assert.equal(C.itemTimerState(60000, 90000, { late: true, itemLate: false }).over, false);
  assert.equal(C.totalTimerState(60000, 50000, { totalMode: "down", warn: false, totalWarn: true }).warn, true);
  assert.equal(C.totalTimerState(60000, 90000, { totalMode: "down", late: true, totalLate: false }).over, false);
});

test("[v3-toggles] the toggles never change visibility: a countdown without a plan stays hidden, a count-up without a plan has no colours", () => {
  for (const [warn, late] of Object.values(COMBOS)) {
    assert.deepEqual(C.itemTimerState(0, 5000, { itemWarn: warn, itemLate: late }), { visible: false, text: "", warn: false, over: false, intensity: 0, mode: "down" });
    assert.deepEqual(C.itemTimerState(0, 90000, { itemMode: "up", itemWarn: warn, itemLate: late }), { visible: true, text: "01:30", warn: false, over: false, intensity: 0, mode: "up" });
    assert.deepEqual(C.totalTimerState(0, 90000, { totalMode: "down", totalWarn: warn, totalLate: late }), { visible: true, text: "01:30", warn: false, over: false, intensity: 0, mode: "up" });
  }
});

// ---------------------------------------------------------------------------
// Import / validation
// ---------------------------------------------------------------------------

test("[T-1][v3] a valid timers object validates with no warning; the canonical form keeps all eleven keys in order before slides", () => {
  const scrambled = {
    itemLate: false, colorMode: "gradual", warnPercent: 30, totalLate: false, itemMode: "up", showItem: false,
    itemWarn: false, enabled: false, totalMode: "down", totalWarn: false, showTotal: false,
  };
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
  assert.deepEqual(partial.sermon.timers, { ...DEFAULTS, itemMode: "up" }, "a partial object is completed to all eleven keys");
  assert.deepEqual(Object.keys(partial.sermon.timers), TIMER_KEYS);
});

test("[T-1][v2] absent timers or timers equal to the defaults: no warning and no timers key", () => {
  const v2Defaults = Object.fromEntries(V2_KEYS.map((k) => [k, DEFAULTS[k]]));
  for (const sermon of [base(), withTimers({ ...DEFAULTS }), withTimers(v2Defaults), withTimers({}), withTimers({ enabled: true, warnPercent: 20, itemMode: "down" }), withTimers({ itemWarn: true, totalLate: true })]) {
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

test("[T-1][v3] each bad value gives its own warning code and falls back to the default, the others are kept", () => {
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
    [{ totalWarn: "no" }, "invalid-timers-total-warn", "totalWarn"],
    [{ totalWarn: 0 }, "invalid-timers-total-warn", "totalWarn"],
    [{ totalLate: "false" }, "invalid-timers-total-late", "totalLate"],
    [{ totalLate: 1 }, "invalid-timers-total-late", "totalLate"],
    [{ itemWarn: "sim" }, "invalid-timers-item-warn", "itemWarn"],
    [{ itemWarn: [] }, "invalid-timers-item-warn", "itemWarn"],
    [{ itemLate: "true" }, "invalid-timers-item-late", "itemLate"],
    [{ itemLate: {} }, "invalid-timers-item-late", "itemLate"],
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

test("[T-1][v3] the invalid fixture: eleven bad values plus two unknown keys (show, blink); everything falls back, no timers key is kept", () => {
  const r = C.readSermonText(fixtureText("timer-options-invalid.json"));
  assert.equal(r.ok, true);
  assert.deepEqual(codes(r.warnings), [
    "invalid-timers-color-mode", "invalid-timers-enabled", "invalid-timers-item-late", "invalid-timers-item-mode",
    "invalid-timers-item-warn", "invalid-timers-show-item", "invalid-timers-show-total", "invalid-timers-total-late",
    "invalid-timers-total-mode", "invalid-timers-total-warn", "invalid-timers-warn-percent", "unknown-field", "unknown-field",
  ]);
  assert.equal(r.warnings.length, 13);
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

test("[T-1][v3] the timer warnings are translated: English messages differ from the Portuguese ones", () => {
  const bad = withTimers({
    enabled: "x", showTotal: "x", showItem: "x", totalMode: "sideways", itemMode: "sideways",
    totalWarn: "x", totalLate: "x", itemWarn: "x", itemLate: "x", warnPercent: 51, colorMode: 3,
  });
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

test("[T-1][v3] the fixture with timers (eleven keys, some colours off) and hideCounter: serializeSermon gives the exact file bytes; the round trip is identical", () => {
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
    '    "itemMode": "up",\n    "totalWarn": false,\n    "totalLate": true,\n    "itemWarn": true,\n    "itemLate": false,\n' +
    '    "warnPercent": 30,\n    "colorMode": "gradual"\n  },\n',
  ));
  assert.ok(out.includes('  "appearance": {\n    "accent": "#5cc08a",\n    "hideCounter": true\n  },\n'));
});

test("[v3-compat] a v2 file (seven timers keys, some non-default) loads without warnings, gets the four toggles as true, and re-serializes with all eleven keys", () => {
  const text = fixtureText("timer-options-v2.json");
  const raw = JSON.parse(text);
  assert.deepEqual(Object.keys(raw.timers), V2_KEYS, "the fixture really is v2-shaped");
  const r = C.readSermonText(text);
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings, [], "no warning for the missing toggles");
  assert.deepEqual(r.sermon.timers, V2_FIXTURE_TIMERS);
  assert.deepEqual(Object.keys(r.sermon.timers), TIMER_KEYS);
  assert.deepEqual(C.resolveTimers(r.sermon), V2_FIXTURE_TIMERS);
  for (const k of COLOUR_KEYS) assert.equal(C.resolveTimers(raw)[k], true, `${k} defaults to true on the raw v2 object`);
  assertCanonicalSermon(r.sermon, "timer-options-v2.json");

  const out = C.serializeSermon(r.sermon);
  const expected = text.replace(
    '    "itemMode": "up",\n',
    '    "itemMode": "up",\n    "totalWarn": true,\n    "totalLate": true,\n    "itemWarn": true,\n    "itemLate": true,\n',
  );
  assert.notEqual(expected, text);
  assert.equal(out, expected, "the same file with the four toggles inserted after itemMode");
  assert.deepEqual(Object.keys(JSON.parse(out).timers), TIMER_KEYS);
  const back = C.readSermonText(out);
  assert.deepEqual(back.warnings, []);
  assert.equal(C.serializeSermon(back.sermon), out, "stable from then on");
});

test("[v3-compat] a v2 file whose seven timers values are all the defaults re-serializes with no timers", () => {
  const v2Defaults = Object.fromEntries(V2_KEYS.map((k) => [k, DEFAULTS[k]]));
  const text = JSON.stringify(withTimers(v2Defaults), null, 2) + "\n";
  const r = C.readSermonText(text);
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings, []);
  assert.ok(!("timers" in r.sermon));
  assert.deepEqual(C.resolveTimers(r.sermon), DEFAULTS);
  assert.ok(!C.serializeSermon(r.sermon).includes('"timers"'));
});

test("[v3-compat] a v2 working copy in storage loads with the four toggles true", () => {
  const storage = createFakeStorage();
  const raw = fixtureJson("timer-options-v2.json");
  storage.setItem("pulpito-app:current", JSON.stringify({ version: 1, dirty: false, sermon: raw }));
  assert.deepEqual(C.readWorkingCopy(storage).sermon.timers, V2_FIXTURE_TIMERS);
});

test("[T-1][v3] serializeSermon → readSermonText keeps timers changed through changeTimers", () => {
  const s = C.changeTimers(base(), { showTotal: false, totalMode: "down", itemMode: "up", warnPercent: 45, itemLate: false });
  const text = C.serializeSermon(s);
  const back = C.readSermonText(text);
  assert.equal(back.ok, true);
  assert.deepEqual(back.warnings, []);
  assert.deepEqual(back.sermon.timers, { ...DEFAULTS, showTotal: false, totalMode: "down", itemMode: "up", warnPercent: 45, itemLate: false });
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
