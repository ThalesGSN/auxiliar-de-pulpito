"use strict";
const { test, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { lazy } = require("./helpers/lazy");

const U = lazy("desktop/lib/updates.js");

afterEach(() => mock.timers.reset());

const SIX_HOURS = 6 * 60 * 60 * 1000;

function fakeUpdater({ check = async () => ({}) } = {}) {
  const u = new EventEmitter();
  u.autoDownload = true;
  u.checks = 0;
  u.downloads = 0;
  u.installs = 0;
  u.checkForUpdates = () => {
    u.checks += 1;
    return check();
  };
  u.downloadUpdate = async () => {
    u.downloads += 1;
    return [];
  };
  u.quitAndInstall = () => {
    u.installs += 1;
  };
  return u;
}

function make({ platform = "win32", env = {}, signed = false, updater = fakeUpdater() } = {}) {
  const notices = [];
  const logs = [];
  const opened = [];
  const manager = U.createUpdateManager({
    updater,
    platform,
    env,
    signed,
    notify: (n) => notices.push(n),
    log: (...args) => logs.push(args),
    openExternal: (url) => opened.push(url),
  });
  return { manager, updater, notices, logs, opened };
}

const flushMicrotasks = () => new Promise((r) => setImmediate(r));

test("autoDownload is turned off", () => {
  const { updater } = make();
  assert.equal(updater.autoDownload, false);
});

test("install mode per platform: win32, AppImage and signed macOS install; deb and unsigned macOS link", () => {
  assert.equal(make({ platform: "win32" }).manager.mode, "install");
  assert.equal(make({ platform: "linux", env: { APPIMAGE: "/home/a/Lighthouse.AppImage" } }).manager.mode, "install");
  assert.equal(make({ platform: "linux", env: {} }).manager.mode, "link");
  assert.equal(make({ platform: "darwin", signed: false }).manager.mode, "link");
  assert.equal(make({ platform: "darwin", signed: true }).manager.mode, "install");
});

test("start checks after 10 s and then every 6 h; stop cancels", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  const { manager, updater } = make();
  manager.start();
  mock.timers.tick(9_999);
  assert.equal(updater.checks, 0);
  mock.timers.tick(1);
  assert.equal(updater.checks, 1);
  mock.timers.tick(SIX_HOURS);
  assert.equal(updater.checks, 2);
  mock.timers.tick(SIX_HOURS);
  assert.equal(updater.checks, 3);
  manager.stop();
  mock.timers.tick(SIX_HOURS * 3);
  assert.equal(updater.checks, 3);
});

test("offline / check failures are logged and never notified", async () => {
  const offline = fakeUpdater({ check: async () => Promise.reject(Object.assign(new Error("net::ERR_INTERNET_DISCONNECTED"), { code: "ENOTFOUND" })) });
  const { manager, notices, logs } = make({ updater: offline });
  await manager.check();
  assert.equal(offline.checks, 1);
  assert.deepEqual(notices, []);
  assert.ok(logs.length >= 1, "logged");

  const throwing = fakeUpdater({
    check: () => {
      throw new Error("sync failure");
    },
  });
  const second = make({ updater: throwing });
  await second.manager.check();
  assert.deepEqual(second.notices, []);
  assert.ok(second.logs.length >= 1);
});

test("the updater's error event is logged only", () => {
  const { updater, notices, logs } = make();
  updater.emit("error", new Error("bad yml"));
  assert.deepEqual(notices, []);
  assert.ok(logs.length >= 1);
});

test("update-available notifies with the version and the mode", () => {
  const win = make({ platform: "win32" });
  win.updater.emit("update-available", { version: "2.1.0" });
  assert.deepEqual(win.notices, [{ kind: "available", version: "2.1.0", mode: "install" }]);
  const mac = make({ platform: "darwin", signed: false });
  mac.updater.emit("update-available", { version: "2.1.0" });
  assert.deepEqual(mac.notices, [{ kind: "available", version: "2.1.0", mode: "link" }]);
});

test("progress and downloaded notices", () => {
  const { updater, notices } = make();
  updater.emit("download-progress", { percent: 42.5, transferred: 1, total: 2 });
  updater.emit("update-downloaded", { version: "2.1.0" });
  assert.deepEqual(notices, [
    { kind: "progress", percent: 42.5 },
    { kind: "downloaded", version: "2.1.0" },
  ]);
});

test("while quiet (presenting), notices are queued and delivered in order when the presentation ends; progress is dropped", () => {
  const { manager, updater, notices } = make();
  manager.setQuiet(true);
  updater.emit("update-available", { version: "2.1.0" });
  updater.emit("download-progress", { percent: 10 });
  updater.emit("update-downloaded", { version: "2.1.0" });
  assert.deepEqual(notices, []);
  manager.setQuiet(false);
  assert.deepEqual(notices, [
    { kind: "available", version: "2.1.0", mode: "install" },
    { kind: "downloaded", version: "2.1.0" },
  ]);
  manager.setQuiet(true);
  manager.setQuiet(false);
  assert.equal(notices.length, 2, "the queue was emptied");
});

test("download: install mode downloads; link mode refuses without calling the updater", async () => {
  const win = make({ platform: "win32" });
  assert.deepEqual(await win.manager.download(), { ok: true });
  assert.equal(win.updater.downloads, 1);

  const deb = make({ platform: "linux", env: {} });
  assert.deepEqual(await deb.manager.download(), { ok: false, error: "link-mode" });
  assert.equal(deb.updater.downloads, 0);
});

test("download failure is logged and reported", async () => {
  const updater = fakeUpdater();
  updater.downloadUpdate = async () => {
    throw new Error("socket hang up");
  };
  const { manager, logs, notices } = make({ updater });
  assert.deepEqual(await manager.download(), { ok: false, error: "download-failed" });
  assert.ok(logs.length >= 1);
  assert.deepEqual(notices, []);
});

test("install: only in install mode and after the update was downloaded", async () => {
  const win = make({ platform: "win32" });
  assert.deepEqual(await win.manager.install(), { ok: false, error: "not-downloaded" });
  assert.equal(win.updater.installs, 0);
  win.updater.emit("update-downloaded", { version: "2.1.0" });
  assert.deepEqual(await win.manager.install(), { ok: true });
  assert.equal(win.updater.installs, 1);

  const mac = make({ platform: "darwin", signed: false });
  mac.updater.emit("update-downloaded", { version: "2.1.0" });
  assert.deepEqual(await mac.manager.install(), { ok: false, error: "link-mode" });
  assert.equal(mac.updater.installs, 0);
});

test("openReleasePage opens the latest release page", async () => {
  const { manager, opened } = make({ platform: "darwin" });
  await manager.openReleasePage();
  await flushMicrotasks();
  assert.deepEqual(opened, ["https://github.com/ThalesGSN/lighthouse-app/releases/latest"]);
});
