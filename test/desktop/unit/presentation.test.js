"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { lazy } = require("./helpers/lazy");

const PC = lazy("desktop/lib/presentation.js");

/** A fake powerSaveBlocker with Electron's API. */
function fakeBlocker() {
  let next = 1;
  const started = new Set();
  const calls = [];
  return {
    calls,
    started,
    start(type) {
      calls.push(["start", type]);
      const id = next++;
      started.add(id);
      return id;
    },
    stop(id) {
      calls.push(["stop", id]);
      started.delete(id);
    },
    isStarted: (id) => started.has(id),
  };
}

function fakeDnd({ enableFails = false, restoreFails = false } = {}) {
  const calls = [];
  return {
    calls,
    supported: async () => true,
    enable: async () => {
      calls.push("enable");
      if (enableFails) throw new Error("gsettings missing");
      return { ok: true, changed: true };
    },
    restore: async () => {
      calls.push("restore");
      if (restoreFails) throw new Error("gsettings missing");
    },
    recover: async () => {
      calls.push("recover");
    },
  };
}

function make(opts) {
  const powerSaveBlocker = fakeBlocker();
  const dnd = fakeDnd(opts);
  const quietCalls = [];
  const logs = [];
  const controller = PC.createPresentationController({
    powerSaveBlocker,
    dnd,
    quiet: { set: (v) => quietCalls.push(v) },
    log: (...a) => logs.push(a),
  });
  return { controller, powerSaveBlocker, dnd, quietCalls, logs };
}

test("enter starts a prevent-display-sleep blocker, quiets updates and enables DND", async () => {
  const { controller, powerSaveBlocker, dnd, quietCalls } = make();
  assert.equal(controller.isActive(), false);
  await controller.enter();
  assert.equal(controller.isActive(), true);
  assert.deepEqual(powerSaveBlocker.calls, [["start", "prevent-display-sleep"]]);
  assert.equal(powerSaveBlocker.started.size, 1);
  assert.deepEqual(quietCalls, [true]);
  assert.deepEqual(dnd.calls, ["enable"]);
});

test("enter is idempotent", async () => {
  const { controller, powerSaveBlocker, dnd, quietCalls } = make();
  await controller.enter();
  await controller.enter();
  await controller.set(true);
  assert.equal(powerSaveBlocker.calls.length, 1);
  assert.deepEqual(dnd.calls, ["enable"]);
  assert.deepEqual(quietCalls, [true]);
});

test("exit stops the blocker, restores DND and releases the queued notices; idempotent", async () => {
  const { controller, powerSaveBlocker, dnd, quietCalls } = make();
  await controller.enter();
  await controller.exit();
  assert.equal(controller.isActive(), false);
  assert.equal(powerSaveBlocker.started.size, 0);
  assert.deepEqual(powerSaveBlocker.calls, [["start", "prevent-display-sleep"], ["stop", 1]]);
  assert.deepEqual(dnd.calls, ["enable", "restore"]);
  assert.deepEqual(quietCalls, [true, false]);
  await controller.exit();
  await controller.set(false);
  assert.deepEqual(dnd.calls, ["enable", "restore"]);
  assert.equal(powerSaveBlocker.calls.length, 2);
});

test("exit without enter does nothing", async () => {
  const { controller, powerSaveBlocker, dnd, quietCalls } = make();
  await controller.exit();
  assert.deepEqual(powerSaveBlocker.calls, []);
  assert.deepEqual(dnd.calls, []);
  assert.deepEqual(quietCalls, []);
});

test("set(true)/set(false) can cycle; each presentation gets its own blocker", async () => {
  const { controller, powerSaveBlocker } = make();
  await controller.set(true);
  await controller.set(false);
  await controller.set(true);
  assert.equal(controller.isActive(), true);
  assert.equal(powerSaveBlocker.started.size, 1);
  assert.deepEqual(powerSaveBlocker.calls.map((c) => c[0]), ["start", "stop", "start"]);
  await controller.set(false);
  assert.equal(powerSaveBlocker.started.size, 0);
});

test("quitting mid-presentation (exit on before-quit) leaves no blocker and restores DND", async () => {
  const { controller, powerSaveBlocker, dnd } = make();
  await controller.enter();
  // what main does on before-quit / window closed / render-process-gone / signals
  await controller.exit();
  assert.equal(powerSaveBlocker.started.size, 0);
  assert.equal(dnd.calls.at(-1), "restore");
});

test("a failing DND never blocks the blocker: enter and exit still resolve and log", async () => {
  const { controller, powerSaveBlocker, logs } = make({ enableFails: true, restoreFails: true });
  await controller.enter();
  assert.equal(controller.isActive(), true);
  assert.equal(powerSaveBlocker.started.size, 1);
  await controller.exit();
  assert.equal(controller.isActive(), false);
  assert.equal(powerSaveBlocker.started.size, 0);
  assert.ok(logs.length >= 2, "both failures are logged");
});

test("recover delegates to the DND crash marker recovery", async () => {
  const { controller, dnd, powerSaveBlocker } = make();
  await controller.recover();
  assert.deepEqual(dnd.calls, ["recover"]);
  assert.deepEqual(powerSaveBlocker.calls, []);
  assert.equal(controller.isActive(), false);
});
