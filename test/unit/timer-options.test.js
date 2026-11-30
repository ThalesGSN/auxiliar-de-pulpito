"use strict";
// Timer options (timer-spec.md): the optional per-sermon `timers` field, its validation,
// the canonical file form, and the colour / percentage logic of the two timers.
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

const DEFAULTS = { show: "both", totalMode: "up", warnPercent: 20, colorMode: "abrupt" };
const TIMER_KEYS = ["show", "totalMode", "warnPercent", "colorMode"];
const TIMER_CODES = ["invalid-timers", "invalid-timers-show", "invalid-timers-total-mode", "invalid-timers-warn-percent", "invalid-timers-color-mode"];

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

test("[T-1] DEFAULT_TIMERS and TIMER_LIMITS are the contract values; DEFAULT_TIMERS is deep-frozen", () => {
  assert.deepEqual(C.DEFAULT_TIMERS, DEFAULTS);
  assert.deepEqual(Object.keys(C.DEFAULT_TIMERS ?? {}), TIMER_KEYS, "key order show, totalMode, warnPercent, colorMode");
  assert.ok(isDeepFrozen(C.DEFAULT_TIMERS), "DEFAULT_TIMERS is deep-frozen");
  assert.deepEqual(C.TIMER_LIMITS, { warnPercentMin: 5, warnPercentMax: 50 });
});

// ---------------------------------------------------------------------------
// resolveTimers
// ---------------------------------------------------------------------------

test("[T-1] resolveTimers: missing, null or non-object input gives the defaults and never throws", () => {
  assert.equal(typeof C.resolveTimers, "function");
  for (const sermon of [undefined, null, {}, base(), "x", 5, { timers: null }, { timers: "x" }, { timers: [] }, { timers: 7 }]) {
    assert.deepEqual(C.resolveTimers(sermon), DEFAULTS, JSON.stringify(sermon));
  }
});

test("[T-1] resolveTimers: a partial object is completed with the defaults; all four keys are returned", () => {
  assert.deepEqual(C.resolveTimers(withTimers({ show: "item" })), { ...DEFAULTS, show: "item" });
  assert.deepEqual(C.resolveTimers(withTimers({ totalMode: "down", warnPercent: 35 })), { ...DEFAULTS, totalMode: "down", warnPercent: 35 });
  assert.deepEqual(C.resolveTimers(withTimers({ colorMode: "gradual" })), { ...DEFAULTS, colorMode: "gradual" });
  const full = { show: "none", totalMode: "down", warnPercent: 50, colorMode: "gradual" };
  assert.deepEqual(C.resolveTimers(withTimers(full)), full);
  for (const show of ["both", "total", "item", "none"]) assert.equal(C.resolveTimers(withTimers({ show })).show, show);
  assert.equal(C.resolveTimers(withTimers({ warnPercent: 5 })).warnPercent, 5, "5 is inclusive");
  assert.equal(C.resolveTimers(withTimers({ warnPercent: 50 })).warnPercent, 50, "50 is inclusive");
});

test("[T-1] resolveTimers: each invalid value falls back to its default, the valid ones are kept", () => {
  const rows = [
    [{ warnPercent: 0 }, "warnPercent"], [{ warnPercent: 4 }, "warnPercent"], [{ warnPercent: 51 }, "warnPercent"],
    [{ warnPercent: 12.5 }, "warnPercent"], [{ warnPercent: "20" }, "warnPercent"], [{ warnPercent: NaN }, "warnPercent"],
    [{ warnPercent: null }, "warnPercent"], [{ warnPercent: -10 }, "warnPercent"],
    [{ show: "foo" }, "show"], [{ show: "Both" }, "show"], [{ show: 1 }, "show"],
    [{ totalMode: "sideways" }, "totalMode"], [{ totalMode: "DOWN" }, "totalMode"],
    [{ colorMode: 3 }, "colorMode"], [{ colorMode: "fade" }, "colorMode"],
  ];
  for (const [bad, key] of rows) {
    const timers = { show: "item", totalMode: "down", warnPercent: 30, colorMode: "gradual", ...bad };
    const expected = { show: "item", totalMode: "down", warnPercent: 30, colorMode: "gradual", [key]: DEFAULTS[key] };
    assert.deepEqual(C.resolveTimers(withTimers(timers)), expected, JSON.stringify(bad));
  }
});

test("[T-1] resolveTimers does not mutate its input and returns a fresh object", () => {
  const s = withTimers({ show: "total" });
  const snapshot = JSON.stringify(s);
  const r = C.resolveTimers(s);
  r.show = "none";
  assert.equal(JSON.stringify(s), snapshot);
  const d = C.resolveTimers(null);
  d.show = "none";
  assert.deepEqual(C.resolveTimers(null), DEFAULTS, "the defaults are not shared mutable state");
});

// ---------------------------------------------------------------------------
// changeTimers
// ---------------------------------------------------------------------------

test("[T-1] changeTimers applies a patch: all four keys, canonical order, placed before slides; the input is not mutated", () => {
  assert.equal(typeof C.changeTimers, "function");
  const plain = base();
  const a = C.changeTimers(plain, { show: "total" });
  assert.notEqual(a, plain);
  assert.ok(!("timers" in plain), "input not mutated");
  assert.deepEqual(a.timers, { ...DEFAULTS, show: "total" });
  assert.deepEqual(Object.keys(a.timers), TIMER_KEYS);
  assert.deepEqual(Object.keys(a), ["schemaVersion", "id", "title", "passage", "reading", "timers", "slides"]);

  const b = C.changeTimers(a, { totalMode: "down", warnPercent: 35, colorMode: "gradual" });
  assert.deepEqual(b.timers, { show: "total", totalMode: "down", warnPercent: 35, colorMode: "gradual" });
  assert.deepEqual(Object.keys(b.timers), TIMER_KEYS);
  assert.deepEqual(a.timers, { ...DEFAULTS, show: "total" }, "the previous copy is not mutated");

  const look = base({ appearance: { accent: "#5cc08a" } });
  const c = C.changeTimers(look, { warnPercent: 10 });
  assert.deepEqual(Object.keys(c), ["schemaVersion", "id", "title", "passage", "reading", "appearance", "timers", "slides"]);
  assert.deepEqual(c.appearance, { accent: "#5cc08a" });
  assertCanonicalSermon(C.validateSermon(c).sermon, "changeTimers result");
});

test("[T-1] changeTimers ignores invalid values (warnPercent must be an integer from 5 to 50)", () => {
  const start = C.changeTimers(base(), { show: "item", warnPercent: 30 });
  const bad = [
    { warnPercent: 0 }, { warnPercent: 4 }, { warnPercent: 51 }, { warnPercent: 12.5 }, { warnPercent: "20" }, { warnPercent: null },
    { show: "foo" }, { totalMode: "sideways" }, { colorMode: 3 }, { colorMode: "fade" }, { other: 1 },
  ];
  for (const patch of bad) {
    const r = C.changeTimers(start, patch);
    assert.deepEqual(r.timers, { ...DEFAULTS, show: "item", warnPercent: 30 }, JSON.stringify(patch));
    assert.ok(!("other" in r.timers));
  }
  const mixed = C.changeTimers(start, { show: "none", warnPercent: 99 });
  assert.deepEqual(mixed.timers, { ...DEFAULTS, show: "none", warnPercent: 30 }, "the valid key of a mixed patch applies");
  assert.ok(!("timers" in C.changeTimers(base(), { warnPercent: 99 })), "nothing valid on a default sermon: no field");
  assert.equal(C.changeTimers(start, { warnPercent: 5 }).timers.warnPercent, 5);
  assert.equal(C.changeTimers(start, { warnPercent: 50 }).timers.warnPercent, 50);
});

test("[T-1] changeTimers: back to every default removes the key; null resets", () => {
  const a = C.changeTimers(base(), { show: "total", colorMode: "gradual" });
  const b = C.changeTimers(a, { show: "both" });
  assert.deepEqual(b.timers, { ...DEFAULTS, colorMode: "gradual" });
  const c = C.changeTimers(b, { colorMode: "abrupt" });
  assert.ok(!("timers" in c), "all defaults: the field is removed");
  assert.ok(!("timers" in C.changeTimers(base(), { ...DEFAULTS })), "setting the defaults explicitly adds nothing");

  const reset = C.changeTimers(C.changeTimers(base(), { show: "none", totalMode: "down", warnPercent: 40, colorMode: "gradual" }), null);
  assert.ok(!("timers" in reset), "null resets");
  assert.deepEqual(Object.keys(reset), ["schemaVersion", "id", "title", "passage", "reading", "slides"]);
  assert.deepEqual(C.resolveTimers(reset), DEFAULTS);
});

// ---------------------------------------------------------------------------
// timerVisibility
// ---------------------------------------------------------------------------

test("[T-3] timerVisibility maps show to the two timers; unknown shows both", () => {
  assert.equal(typeof C.timerVisibility, "function");
  assert.deepEqual(C.timerVisibility("both"), { total: true, item: true });
  assert.deepEqual(C.timerVisibility("total"), { total: true, item: false });
  assert.deepEqual(C.timerVisibility("item"), { total: false, item: true });
  assert.deepEqual(C.timerVisibility("none"), { total: false, item: false });
  for (const v of ["foo", undefined, null, 3, ""]) assert.deepEqual(C.timerVisibility(v), { total: true, item: true }, String(v));
});

// ---------------------------------------------------------------------------
// itemTimerState with options
// ---------------------------------------------------------------------------

test("[T-2] itemTimerState without opts keeps exactly { visible, text, warn, over }", () => {
  const r = C.itemTimerState(60000, 48000);
  assert.deepEqual(r, { visible: true, text: "00:12", warn: true, over: false });
  assert.deepEqual(Object.keys(r).sort(), ["over", "text", "visible", "warn"]);
  assert.deepEqual(Object.keys(C.itemTimerState(0, 5000)).sort(), ["over", "text", "visible", "warn"]);
  assert.deepEqual(Object.keys(C.itemTimerState(60000, 90000)).sort(), ["over", "text", "visible", "warn"]);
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

test("[T-2] opts default to 20% and abrupt; the same text and flags as the 2-argument call", () => {
  for (const elapsed of [0, 1000, 47999, 48000, 60000, 60001, 102000]) {
    const legacy = C.itemTimerState(60000, elapsed);
    const withOpts = C.itemTimerState(60000, elapsed, {});
    const { intensity, ...rest } = withOpts;
    assert.deepEqual(rest, legacy, `elapsed ${elapsed}`);
    assert.equal(typeof intensity, "number", `intensity is present when opts is passed (elapsed ${elapsed})`);
    const explicit = C.itemTimerState(60000, elapsed, { warnPercent: 20, colorMode: "abrupt" });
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
  assert.deepEqual(over, { visible: true, text: "+00:00", warn: false, over: true, intensity: 1 });
  const way = C.itemTimerState(plan, 660000, { colorMode: "gradual" });
  assert.equal(way.over, true);
  assert.equal(way.intensity, 1);
  assert.equal(way.text, "+01:00");
});

test("[T-2] no plan hides the item timer, also with opts", () => {
  for (const colorMode of ["abrupt", "gradual"]) {
    const r = C.itemTimerState(0, 5000, { warnPercent: 20, colorMode });
    assert.equal(r.visible, false);
    assert.equal(r.text, "");
    assert.equal(r.warn, false);
    assert.equal(r.over, false);
    assert.equal(r.intensity, 0);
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

test("[T-1] a valid timers object validates with no warning; the canonical form keeps all four keys in order before slides", () => {
  const input = { slides: base().slides, timers: { colorMode: "gradual", warnPercent: 30, show: "item", totalMode: "down" }, reading: base().reading, title: "T", id: "x", passage: "", schemaVersion: 1 };
  const r = C.validateSermon(input);
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings, [], "timers is a known root key");
  assert.deepEqual(Object.keys(r.sermon), ["schemaVersion", "id", "title", "passage", "reading", "timers", "slides"]);
  assert.deepEqual(Object.keys(r.sermon.timers), TIMER_KEYS);
  assert.deepEqual(r.sermon.timers, { show: "item", totalMode: "down", warnPercent: 30, colorMode: "gradual" });
  assertCanonicalSermon(r.sermon, "with timers");

  const partial = C.validateSermon(withTimers({ show: "none" }));
  assert.deepEqual(partial.warnings, []);
  assert.deepEqual(partial.sermon.timers, { ...DEFAULTS, show: "none" }, "a partial object is completed to all four keys");
});

test("[T-1] absent timers or timers equal to the defaults: no warning and no timers key", () => {
  for (const sermon of [base(), withTimers({ ...DEFAULTS }), withTimers({}), withTimers({ show: "both", warnPercent: 20 })]) {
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

test("[T-1] each bad value gives its own warning code and falls back to the default, the others are kept", () => {
  const good = { show: "item", totalMode: "down", warnPercent: 30, colorMode: "gradual" };
  const rows = [
    [{ warnPercent: 0 }, "invalid-timers-warn-percent", "warnPercent"],
    [{ warnPercent: 51 }, "invalid-timers-warn-percent", "warnPercent"],
    [{ warnPercent: 4 }, "invalid-timers-warn-percent", "warnPercent"],
    [{ warnPercent: 12.5 }, "invalid-timers-warn-percent", "warnPercent"],
    [{ warnPercent: "20" }, "invalid-timers-warn-percent", "warnPercent"],
    [{ show: "foo" }, "invalid-timers-show", "show"],
    [{ show: 2 }, "invalid-timers-show", "show"],
    [{ totalMode: "sideways" }, "invalid-timers-total-mode", "totalMode"],
    [{ colorMode: 3 }, "invalid-timers-color-mode", "colorMode"],
    [{ colorMode: "fade" }, "invalid-timers-color-mode", "colorMode"],
  ];
  for (const [bad, code, key] of rows) {
    const r = C.validateSermon(withTimers({ ...good, ...bad }));
    assert.equal(r.ok, true, JSON.stringify(bad));
    assert.deepEqual(codes(r.warnings), [code], JSON.stringify(bad));
    const w = issue(r, code);
    assert.equal(w.level, "warning");
    assert.equal(w.slide, null);
    assert.match(w.path, /^timers/, `path of ${code}`);
    assert.ok(w.message.length > 0);
    assert.deepEqual(r.sermon.timers, { ...good, [key]: DEFAULTS[key] }, JSON.stringify(bad));
    assert.deepEqual(Object.keys(r.sermon.timers), TIMER_KEYS);
  }
});

test("[T-1] the invalid fixture: four bad values plus an unknown key; everything falls back, no timers key is kept", () => {
  const r = C.readSermonText(fixtureText("timer-options-invalid.json"));
  assert.equal(r.ok, true);
  assert.deepEqual(codes(r.warnings), [
    "invalid-timers-color-mode", "invalid-timers-show", "invalid-timers-total-mode", "invalid-timers-warn-percent", "unknown-field",
  ]);
  const unknown = issue(r, "unknown-field");
  assert.equal(unknown.path, "timers.blink");
  assert.equal(unknown.message, 'Campo "timers.blink": desconhecido; foi ignorado.');
  assert.ok(!("timers" in r.sermon), "nothing differs from the defaults after validation");
  assert.deepEqual(C.resolveTimers(r.sermon), DEFAULTS);
  assert.ok(!C.serializeSermon(r.sermon).includes('"timers"'));
});

test("[T-1] an unknown key inside a valid timers object is warned and dropped; the rest is kept", () => {
  const r = C.validateSermon(withTimers({ show: "total", flash: "yes" }));
  assert.equal(r.ok, true);
  assert.deepEqual(codes(r.warnings), ["unknown-field"]);
  assert.equal(issue(r, "unknown-field").path, "timers.flash");
  assert.deepEqual(r.sermon.timers, { ...DEFAULTS, show: "total" });
});

test("[T-1] the timer warnings are translated: English messages differ from the Portuguese ones", () => {
  const bad = withTimers({ show: "foo", totalMode: "sideways", warnPercent: 51, colorMode: 3 });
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
});

// ---------------------------------------------------------------------------
// File round trip
// ---------------------------------------------------------------------------

test("[T-1] the fixture with timers: serializeSermon gives the exact file bytes; the round trip is identical", () => {
  const text = fixtureText("timer-options.json");
  const r = C.readSermonText(text);
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.sermon.timers, { show: "item", totalMode: "down", warnPercent: 30, colorMode: "gradual" });
  assertCanonicalSermon(r.sermon, "timer-options.json");
  const out = C.serializeSermon(r.sermon);
  assert.equal(out, text, "byte-identical");
  const back = C.readSermonText(out);
  assert.deepEqual(back.warnings, []);
  assert.deepEqual(back.sermon, r.sermon);
  assert.deepEqual(C.resolveTimers(back.sermon), C.resolveTimers(r.sermon));
  const at = (k) => out.indexOf(`\n  "${k}": `);
  assert.ok(at("appearance") > 0 && at("appearance") < at("timers") && at("timers") < at("slides"), "appearance, timers, slides");
  assert.ok(out.includes('  "timers": {\n    "show": "item",\n    "totalMode": "down",\n    "warnPercent": 30,\n    "colorMode": "gradual"\n  },\n'));
});

test("[T-1] serializeSermon → readSermonText keeps timers changed through changeTimers", () => {
  const s = C.changeTimers(base(), { show: "total", totalMode: "down", warnPercent: 45 });
  const text = C.serializeSermon(s);
  const back = C.readSermonText(text);
  assert.equal(back.ok, true);
  assert.deepEqual(back.warnings, []);
  assert.deepEqual(back.sermon.timers, { show: "total", totalMode: "down", warnPercent: 45, colorMode: "abrupt" });
  assert.equal(C.serializeSermon(back.sermon), text);
});

test("[T-1] serializeSermon writes timers only when they differ from the defaults, filtered and in canonical order", () => {
  const parsed = (s) => JSON.parse(C.serializeSermon(s));
  assert.ok(!("timers" in parsed(withTimers({ ...DEFAULTS }))), "all defaults: omitted");
  assert.ok(!("timers" in parsed(withTimers({ show: "foo", warnPercent: 99 }))), "only invalid values: omitted");
  assert.ok(!("timers" in parsed(withTimers("x"))));
  const partial = parsed(withTimers({ colorMode: "gradual", show: "bad" }));
  assert.deepEqual(partial.timers, { ...DEFAULTS, colorMode: "gradual" });
  assert.deepEqual(Object.keys(partial.timers), TIMER_KEYS);
  assert.deepEqual(Object.keys(partial), ["schemaVersion", "id", "title", "passage", "reading", "timers", "slides"]);
});

test("[T-1] an old file without timers loads with the defaults and re-serializes byte-identical, with no timers key", () => {
  for (const [name, text] of [["timer-sermon.json", fixtureText("timer-sermon.json")], ["appearance.json", fixtureText("appearance.json")], ["example", exampleText()]]) {
    const r = C.readSermonText(text);
    assert.equal(r.ok, true, name);
    assert.ok(!("timers" in r.sermon), name);
    assert.deepEqual(C.resolveTimers(r.sermon), DEFAULTS, name);
    const out = C.serializeSermon(r.sermon);
    assert.equal(out, text, `${name} byte-identical`);
    assert.ok(!out.includes('"timers"'), name);
  }
});

test("[T-1] sermonsEqual tells sermons apart by timers; forkSermon keeps them; createEmptySermon has none", () => {
  const plain = base();
  const t = C.changeTimers(plain, { show: "none" });
  assert.equal(C.sermonsEqual(plain, t), false);
  assert.equal(C.sermonsEqual(plain, withTimers({ ...DEFAULTS })), true, "explicit defaults equal no field");
  const fork = C.forkSermon(t, ["cronometro"]);
  assert.deepEqual(fork.timers, t.timers);
  assert.ok(!("timers" in C.createEmptySermon("Novo", [])));
});

test("[T-1] the working copy and the library keep the timers", () => {
  const storage = createFakeStorage();
  const s = C.validateSermon(fixtureJson("timer-options.json")).sermon;
  assert.deepEqual(C.writeWorkingCopy(storage, { sermon: s, dirty: true }), { ok: true });
  assert.deepEqual(C.readWorkingCopy(storage).sermon.timers, { show: "item", totalMode: "down", warnPercent: 30, colorMode: "gradual" });
  const saved = C.librarySave(storage, s, 1_700_000_000_000);
  assert.equal(saved.ok, true);
  assert.deepEqual(C.libraryGet(storage, s.id).sermon.timers, s.timers);

  // A stored working copy with a bad value still loads, with that key at its default.
  storage.setItem("pulpito-app:current", JSON.stringify({ version: 1, dirty: false, sermon: withTimers({ show: "total", warnPercent: 0 }) }));
  assert.deepEqual(C.readWorkingCopy(storage).sermon.timers, { ...DEFAULTS, show: "total" });
});
