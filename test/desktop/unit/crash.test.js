"use strict";
// desktop/lib/crash.js: installCrashHandlers.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { lazy } = require("./helpers/lazy");

const CR = lazy("desktop/lib/crash.js");
const settle = async (n = 10) => {
  for (let k = 0; k < n; k++) await new Promise((r) => setImmediate(r));
};

function make({ exitFails = false } = {}) {
  const proc = new EventEmitter();
  const calls = [];
  const presentation = {
    exit: async () => {
      calls.push("presentation.exit");
      if (exitFails) throw new Error("dnd broke");
    },
  };
  const app = { exit: (code) => calls.push(["app.exit", code]), quit: () => calls.push("app.quit") };
  const logs = [];
  CR.installCrashHandlers({ process: proc, presentation, app, log: (...a) => logs.push(a) });
  return { proc, calls, logs };
}

test("uncaughtException: logs, exits the presentation, then exits the app with code 1", async () => {
  const { proc, calls, logs } = make();
  proc.emit("uncaughtException", new Error("boom"));
  await settle();
  assert.ok(logs.length >= 1);
  assert.deepEqual(calls, ["presentation.exit", ["app.exit", 1]]);
});

test("uncaughtException: the app exits even when restoring the presentation fails", async () => {
  const { proc, calls } = make({ exitFails: true });
  proc.emit("uncaughtException", new Error("boom"));
  await settle();
  assert.deepEqual(calls, ["presentation.exit", ["app.exit", 1]]);
});

test("SIGINT and SIGTERM: exit the presentation, then quit normally", async () => {
  for (const signal of ["SIGINT", "SIGTERM"]) {
    const { proc, calls } = make();
    proc.emit(signal);
    await settle();
    assert.deepEqual(calls, ["presentation.exit", "app.quit"], signal);
  }
});
