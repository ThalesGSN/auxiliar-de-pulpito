"use strict";
const { test, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const { lazy } = require("./helpers/lazy");

const A = lazy("desktop/lib/autosave.js");

afterEach(() => mock.timers.reset());

/** A write spy: records (key, payload); each call can be settled by hand when manual is true. */
function writer({ manual = false, fail = () => false } = {}) {
  const calls = [];
  const pending = [];
  const write = (key, payload) => {
    calls.push([key, payload]);
    if (fail(key, payload)) return Promise.reject(Object.assign(new Error("disk full"), { code: "ENOSPC" }));
    if (!manual) return Promise.resolve();
    return new Promise((resolve) => pending.push(resolve));
  };
  return { write, calls, pending };
}

const flushMicrotasks = () => new Promise((r) => setImmediate(r));
/** Advances the fake clock, then lets promise callbacks run (a write may start in a microtask). */
async function tick(ms) {
  mock.timers.tick(ms);
  await flushMicrotasks();
}

test("schedule writes once, 800 ms after the last change, with the latest payload", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const w = writer();
  const saver = A.createAutosaver({ write: w.write });
  saver.schedule("a.srm", "v1");
  await tick(500);
  saver.schedule("a.srm", "v2");
  await tick(799);
  assert.deepEqual(w.calls, [], "the timer restarts on every change");
  await tick(1);
  assert.deepEqual(w.calls, [["a.srm", "v2"]]);
  await tick(5000);
  assert.equal(w.calls.length, 1);
});

test("delayMs is configurable and keys are independent", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const w = writer();
  const saver = A.createAutosaver({ write: w.write, delayMs: 100 });
  saver.schedule("a", 1);
  await tick(60);
  saver.schedule("b", 2);
  assert.equal(saver.pending(), 2);
  await tick(40);
  assert.deepEqual(w.calls, [["a", 1]]);
  assert.equal(saver.pending(), 1);
  await tick(60);
  assert.deepEqual(w.calls, [["a", 1], ["b", 2]]);
  assert.equal(saver.pending(), 0);
});

test("flush writes every pending key at once and resolves after the writes settle", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const w = writer({ manual: true });
  const saver = A.createAutosaver({ write: w.write });
  saver.schedule("a", "A1");
  saver.schedule("b", "B1");
  saver.schedule("a", "A2");
  let done = false;
  const flushed = saver.flush().then(() => (done = true));
  await flushMicrotasks();
  assert.deepEqual(w.calls.sort(), [["a", "A2"], ["b", "B1"]]);
  assert.equal(saver.pending(), 0);
  await flushMicrotasks();
  assert.equal(done, false, "waits for the writes");
  w.pending.forEach((resolve) => resolve());
  await flushed;
  assert.equal(done, true);
  await tick(5000);
  assert.equal(w.calls.length, 2, "the cancelled timers do not write again");
});

test("flush also waits for a write that a timer already started", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const w = writer({ manual: true });
  const saver = A.createAutosaver({ write: w.write });
  saver.schedule("a", "A1");
  await tick(800);
  assert.equal(w.calls.length, 1);
  let done = false;
  const flushed = saver.flush().then(() => (done = true));
  await flushMicrotasks();
  assert.equal(done, false);
  w.pending[0]();
  await flushed;
  assert.equal(w.calls.length, 1, "nothing new to write");
});

test("flush with nothing pending resolves at once", async () => {
  const w = writer();
  const saver = A.createAutosaver({ write: w.write });
  await saver.flush();
  assert.deepEqual(w.calls, []);
});

test("a failing write goes to onError; flush still resolves", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const errors = [];
  const w = writer({ fail: (key) => key === "bad" });
  const saver = A.createAutosaver({ write: w.write, onError: (e, key) => errors.push([e.code, key]) });
  saver.schedule("bad", 1);
  saver.schedule("good", 2);
  await saver.flush();
  assert.deepEqual(errors, [["ENOSPC", "bad"]]);
  assert.equal(w.calls.length, 2);
});
