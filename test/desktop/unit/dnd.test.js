"use strict";
const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { lazy } = require("./helpers/lazy");
const { mkTmp, cleanupTmp } = require("./helpers/tmp");

const D = lazy("desktop/lib/dnd/index.js");

afterEach(cleanupTmp);

const SCHEMA = "org.gnome.desktop.notifications";
const GNOME = { XDG_CURRENT_DESKTOP: "ubuntu:GNOME" };

/**
 * A fake gsettings: keeps show-banners in memory and logs every call in `log`
 * (shared with the marker, so the order of marker writes and sets can be checked).
 */
function fakeGsettings({ banners = true, missing = false, log = [] } = {}) {
  const state = { banners };
  const exec = async (file, args) => {
    log.push(["exec", file, ...args]);
    if (missing) throw Object.assign(new Error("spawn gsettings ENOENT"), { code: "ENOENT" });
    assert.equal(file, "gsettings");
    assert.equal(args[1], SCHEMA);
    assert.equal(args[2], "show-banners");
    if (args[0] === "get") return { stdout: `${state.banners}\n`, stderr: "" };
    if (args[0] === "set") {
      state.banners = args[3] === "true";
      return { stdout: "", stderr: "" };
    }
    throw new Error("unexpected gsettings call");
  };
  return { exec, state, log };
}

function memoryMarker(log = []) {
  let data = null;
  return {
    log,
    peek: () => data,
    read: async () => data,
    write: async (d) => {
      log.push(["marker.write", d]);
      data = d;
    },
    clear: async () => {
      log.push(["marker.clear"]);
      data = null;
    },
  };
}

const sets = (log) => log.filter((c) => c[0] === "exec" && c[2] === "set").map((c) => c[5]);

test("macOS and Windows are tip mode: not supported, no command is ever run", async () => {
  for (const platform of ["darwin", "win32"]) {
    const g = fakeGsettings();
    const marker = memoryMarker();
    const dnd = D.createDnd({ platform, env: GNOME, exec: g.exec, marker, log: () => {} });
    assert.equal(await dnd.supported(), false, platform);
    assert.deepEqual(await dnd.enable(), { ok: false, supported: false });
    await dnd.restore();
    assert.deepEqual(g.log, [], `${platform}: no exec`);
    assert.equal(marker.peek(), null);
  }
});

test("Linux without GNOME (KDE, none) is not supported", async () => {
  for (const env of [{ XDG_CURRENT_DESKTOP: "KDE" }, {}, { XDG_CURRENT_DESKTOP: "" }]) {
    const g = fakeGsettings();
    const dnd = D.createDnd({ platform: "linux", env, exec: g.exec, marker: memoryMarker(), log: () => {} });
    assert.equal(await dnd.supported(), false, JSON.stringify(env));
    assert.deepEqual(await dnd.enable(), { ok: false, supported: false });
    assert.equal(g.state.banners, true);
  }
});

test("GNOME without gsettings is not supported", async () => {
  const g = fakeGsettings({ missing: true });
  const marker = memoryMarker();
  const dnd = D.createDnd({ platform: "linux", env: GNOME, exec: g.exec, marker, log: () => {} });
  assert.equal(await dnd.supported(), false);
  assert.deepEqual(await dnd.enable(), { ok: false, supported: false });
  assert.equal(marker.peek(), null);
});

test("GNOME detection is case-insensitive over the colon list", async () => {
  for (const value of ["GNOME", "gnome", "ubuntu:GNOME", "GNOME-Classic:GNOME", "Unity:gnome"]) {
    const g = fakeGsettings();
    const dnd = D.createDnd({ platform: "linux", env: { XDG_CURRENT_DESKTOP: value }, exec: g.exec, marker: memoryMarker(), log: () => {} });
    assert.equal(await dnd.supported(), true, value);
  }
});

test("enable on GNOME: the marker is written BEFORE banners are turned off", async () => {
  const log = [];
  const g = fakeGsettings({ banners: true, log });
  const marker = memoryMarker(log);
  const dnd = D.createDnd({ platform: "linux", env: GNOME, exec: g.exec, marker, log: () => {} });
  assert.deepEqual(await dnd.enable(), { ok: true, changed: true });
  assert.equal(g.state.banners, false);
  assert.deepEqual(marker.peek(), { showBanners: true });
  const markerAt = log.findIndex((c) => c[0] === "marker.write");
  const setAt = log.findIndex((c) => c[0] === "exec" && c[2] === "set");
  assert.ok(markerAt >= 0 && setAt >= 0 && markerAt < setAt, JSON.stringify(log));
  assert.deepEqual(sets(log), ["false"]);
});

test("enable when banners are already off changes nothing and writes no marker", async () => {
  const log = [];
  const g = fakeGsettings({ banners: false, log });
  const marker = memoryMarker(log);
  const dnd = D.createDnd({ platform: "linux", env: GNOME, exec: g.exec, marker, log: () => {} });
  assert.deepEqual(await dnd.enable(), { ok: true, changed: false });
  assert.deepEqual(sets(log), []);
  assert.equal(marker.peek(), null);
  await dnd.restore();
  assert.equal(g.state.banners, false, "the user's own setting stays off");
  assert.deepEqual(sets(log), []);
});

test("restore turns banners back on and clears the marker", async () => {
  const log = [];
  const g = fakeGsettings({ banners: true, log });
  const marker = memoryMarker(log);
  const dnd = D.createDnd({ platform: "linux", env: GNOME, exec: g.exec, marker, log: () => {} });
  await dnd.enable();
  await dnd.restore();
  assert.equal(g.state.banners, true);
  assert.equal(marker.peek(), null);
  assert.deepEqual(sets(log), ["false", "true"]);
});

test("restore does not clobber a change the user made meanwhile", async () => {
  const log = [];
  const g = fakeGsettings({ banners: true, log });
  const marker = memoryMarker(log);
  const dnd = D.createDnd({ platform: "linux", env: GNOME, exec: g.exec, marker, log: () => {} });
  await dnd.enable();
  g.state.banners = true; // the user turned banners on by hand during the sermon
  await dnd.restore();
  assert.deepEqual(sets(log), ["false"], "no second set");
  assert.equal(marker.peek(), null, "the marker is cleared anyway");
});

test("crash recovery: a marker left by a crashed run is restored at the next start", async () => {
  const ud = mkTmp();
  const file = path.join(ud, "dnd-state.json");
  const g = fakeGsettings({ banners: true });
  const first = D.createDnd({ platform: "linux", env: GNOME, exec: g.exec, marker: D.createFileMarker(file), log: () => {} });
  await first.enable();
  assert.equal(g.state.banners, false);
  assert.ok(fs.existsSync(file), "the marker file is on disk");
  // the process dies here: no restore()
  const second = D.createDnd({ platform: "linux", env: GNOME, exec: g.exec, marker: D.createFileMarker(file), log: () => {} });
  await second.recover();
  assert.equal(g.state.banners, true);
  assert.equal(fs.existsSync(file), false);
});

test("recover without a marker does nothing", async () => {
  const ud = mkTmp();
  const g = fakeGsettings({ banners: false });
  const dnd = D.createDnd({ platform: "linux", env: GNOME, exec: g.exec, marker: D.createFileMarker(path.join(ud, "dnd-state.json")), log: () => {} });
  await dnd.recover();
  assert.deepEqual(sets(g.log), []);
  assert.equal(g.state.banners, false);
});

test("recover swallows a gsettings failure", async () => {
  const marker = memoryMarker();
  await marker.write({ showBanners: true });
  const logs = [];
  const dnd = D.createDnd({ platform: "linux", env: GNOME, exec: fakeGsettings({ missing: true }).exec, marker, log: (...a) => logs.push(a) });
  await dnd.recover();
  assert.ok(logs.length >= 1);
});

test("createFileMarker: read null when missing or corrupt, write/read JSON, clear twice is fine", async () => {
  const ud = mkTmp();
  const file = path.join(ud, "dnd-state.json");
  const marker = D.createFileMarker(file);
  assert.equal(await marker.read(), null);
  await marker.write({ showBanners: true });
  assert.deepEqual(await marker.read(), { showBanners: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { showBanners: true });
  fs.writeFileSync(file, "{ nope");
  assert.equal(await marker.read(), null);
  await marker.clear();
  await marker.clear();
  assert.equal(fs.existsSync(file), false);
});
