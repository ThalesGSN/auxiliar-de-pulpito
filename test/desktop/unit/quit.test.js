"use strict";
// desktop/lib/quit.js: createQuitFlusher, run on before-quit.
const { test, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const { lazy } = require("./helpers/lazy");

const Q = lazy("desktop/lib/quit.js");

afterEach(() => mock.timers.reset());
const settle = async (n = 10) => {
  for (let k = 0; k < n; k++) await new Promise((r) => setImmediate(r));
};

function fakeService(log) {
  return {
    setQuitting: (v) => log.push(["quitting", v]),
    flush: async () => {
      log.push(["flush"]);
    },
  };
}

test("run: marks the service as quitting, asks the renderer to flush, waits for it, then flushes the service", async () => {
  const log = [];
  let ack;
  const flusher = Q.createQuitFlusher({
    requestRendererFlush: () => {
      log.push(["renderer"]);
      return new Promise((r) => (ack = r));
    },
    service: fakeService(log),
  });
  let done = false;
  const running = flusher.run().then(() => (done = true));
  await settle();
  assert.deepEqual(log, [["quitting", true], ["renderer"]]);
  assert.equal(done, false);
  ack();
  await running;
  assert.deepEqual(log, [["quitting", true], ["renderer"], ["flush"]]);
});

test("run: a renderer that never answers is given up on after timeoutMs (default 1000)", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const log = [];
  const flusher = Q.createQuitFlusher({ requestRendererFlush: () => new Promise(() => {}), service: fakeService(log) });
  let done = false;
  const running = flusher.run().then(() => (done = true));
  await settle();
  mock.timers.tick(999);
  await settle();
  assert.equal(done, false);
  mock.timers.tick(1);
  await settle();
  await running;
  assert.deepEqual(log.at(-1), ["flush"]);
});

test("run: a renderer flush that fails or throws still ends with the service flush", async () => {
  for (const requestRendererFlush of [() => Promise.reject(new Error("gone")), () => {
    throw new Error("destroyed");
  }]) {
    const log = [];
    await Q.createQuitFlusher({ requestRendererFlush, service: fakeService(log), timeoutMs: 50 }).run();
    assert.deepEqual(log.at(-1), ["flush"]);
  }
});

test("run is idempotent: a second call returns the same promise and asks the renderer once", async () => {
  let asked = 0;
  const flusher = Q.createQuitFlusher({ requestRendererFlush: async () => void asked++, service: fakeService([]) });
  const a = flusher.run();
  const b = flusher.run();
  assert.equal(a, b);
  await a;
  assert.equal(asked, 1);
});
