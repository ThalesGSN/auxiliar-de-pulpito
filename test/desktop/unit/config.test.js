"use strict";
// desktop/config.js: getConfig({ env, isPackaged }).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { lazy } = require("./helpers/lazy");

const C = lazy("desktop/config.js");

const ENV = { LIGHTHOUSE_DRIVE_CLIENT_ID: "env-id.apps.googleusercontent.com", LIGHTHOUSE_DRIVE_CLIENT_SECRET: "env-secret" };

test("getConfig: the environment overrides the Drive client only when not packaged", () => {
  const builtIn = C.getConfig({ env: {}, isPackaged: true });
  assert.equal(typeof builtIn.driveClientId, "string");
  assert.equal(typeof builtIn.driveClientSecret, "string");
  assert.deepEqual(C.getConfig({ env: ENV, isPackaged: true }), builtIn, "a packaged app ignores the environment");
  assert.deepEqual(C.getConfig({ env: ENV, isPackaged: false }), { ...builtIn, driveClientId: ENV.LIGHTHOUSE_DRIVE_CLIENT_ID, driveClientSecret: ENV.LIGHTHOUSE_DRIVE_CLIENT_SECRET });
  assert.deepEqual(C.getConfig({ env: {}, isPackaged: false }), builtIn);
  assert.deepEqual(C.getConfig({ env: { LIGHTHOUSE_DRIVE_CLIENT_ID: "" }, isPackaged: false }), builtIn);
});

test("requiring the config does not read process.env at load time", () => {
  const before = process.env.LIGHTHOUSE_DRIVE_CLIENT_ID;
  process.env.LIGHTHOUSE_DRIVE_CLIENT_ID = "late";
  try {
    assert.equal(C.getConfig({ env: process.env, isPackaged: false }).driveClientId, "late");
    assert.notEqual(C.getConfig({ env: process.env, isPackaged: true }).driveClientId, "late");
  } finally {
    if (before === undefined) delete process.env.LIGHTHOUSE_DRIVE_CLIENT_ID;
    else process.env.LIGHTHOUSE_DRIVE_CLIENT_ID = before;
  }
});
