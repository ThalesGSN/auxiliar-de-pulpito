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

// Build-time injection: the release workflow writes desktop/drive-client.json (git-ignored) from repository secrets;
// the client never lives in git. getConfig takes readBuildFile() → string | null (defaults to reading that file).
const BUILD = { clientId: "build-id.apps.googleusercontent.com", clientSecret: "build-secret" };
const fromBuild = (value) => () => (value === null ? null : typeof value === "string" ? value : JSON.stringify(value));

test("getConfig: a packaged app uses the client written at build time", () => {
  const config = C.getConfig({ env: ENV, isPackaged: true, readBuildFile: fromBuild(BUILD) });
  assert.deepEqual(config, { driveClientId: BUILD.clientId, driveClientSecret: BUILD.clientSecret });
});

test("getConfig: in an unpackaged run the environment overrides the build file", () => {
  assert.deepEqual(C.getConfig({ env: ENV, isPackaged: false, readBuildFile: fromBuild(BUILD) }),
    { driveClientId: ENV.LIGHTHOUSE_DRIVE_CLIENT_ID, driveClientSecret: ENV.LIGHTHOUSE_DRIVE_CLIENT_SECRET });
  assert.deepEqual(C.getConfig({ env: {}, isPackaged: false, readBuildFile: fromBuild(BUILD) }),
    { driveClientId: BUILD.clientId, driveClientSecret: BUILD.clientSecret });
});

test("getConfig: no build file, or a bad one, leaves Drive unconfigured (hidden) and never throws", () => {
  const empty = { driveClientId: "", driveClientSecret: "" };
  for (const value of [null, "", "not json", "[]", "null", { clientId: 1, clientSecret: "x" }, { clientId: "a.apps.googleusercontent.com" },
    { clientId: "no-google-suffix", clientSecret: "s" }, { clientId: "a.apps.googleusercontent.com", clientSecret: "" },
    { clientId: "x".repeat(300) + ".apps.googleusercontent.com", clientSecret: "s" }]) {
    assert.deepEqual(C.getConfig({ env: {}, isPackaged: true, readBuildFile: fromBuild(value) }), empty, JSON.stringify(value));
  }
  assert.deepEqual(C.getConfig({ env: {}, isPackaged: true, readBuildFile: () => { throw new Error("EACCES"); } }), empty);
});

test("formatBuildConfig / parseBuildConfig round-trip, and formatBuildConfig refuses incomplete input", () => {
  const text = C.formatBuildConfig(BUILD);
  assert.equal(typeof text, "string");
  assert.deepEqual(C.parseBuildConfig(text), BUILD);
  assert.equal(C.formatBuildConfig({ clientId: "", clientSecret: "" }), null);
  assert.equal(C.formatBuildConfig({ clientId: BUILD.clientId, clientSecret: "" }), null);
  assert.equal(C.parseBuildConfig("garbage"), null);
});

test("the build file is git-ignored and is shipped in the package", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const root = path.resolve(__dirname, "..", "..", "..");
  const ignore = fs.readFileSync(path.join(root, ".gitignore"), "utf8").split(/\r?\n/).map((l) => l.trim());
  assert.ok(ignore.includes("desktop/drive-client.json"), ".gitignore lists desktop/drive-client.json");
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.ok(pkg.build.files.includes("desktop/**"), "desktop/** (and so the build file) is packaged");
});

test("the release workflow writes the build file from repository secrets before packaging, without echoing them", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const wf = fs.readFileSync(path.resolve(__dirname, "..", "..", "..", ".github", "workflows", "desktop-release.yml"), "utf8");
  assert.match(wf, /secrets\.DRIVE_DESKTOP_CLIENT_ID/);
  assert.match(wf, /secrets\.DRIVE_DESKTOP_CLIENT_SECRET/);
  assert.match(wf, /scripts\/write-drive-config\.js/);
  assert.ok(wf.indexOf("write-drive-config") < wf.indexOf("electron-builder --publish"), "written before electron-builder runs");
  assert.doesNotMatch(wf, /GOCSPX-/, "no literal secret in the workflow");
});
