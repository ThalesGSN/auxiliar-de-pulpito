"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

/** A fresh temp dir per call; all of them are removed by cleanupTmp() (call it in afterEach). */
const made = [];
function mkTmp(prefix = "lh-desktop-") {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  made.push(dir);
  return dir;
}

function cleanupTmp() {
  while (made.length) {
    const dir = made.pop();
    try {
      fs.chmodSync(dir, 0o755);
    } catch {}
    for (const child of safeReaddir(dir)) {
      try {
        fs.chmodSync(path.join(dir, child), 0o755);
      } catch {}
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function safeReaddir(dir) {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
}

/** True where chmod-based "unwritable" checks are meaningful. */
const canTestPermissions = process.platform !== "win32" && !(process.getuid && process.getuid() === 0);

/** A minimal valid sermon object and its text. */
function sermonText({ id = "estudo-a", title = "Estudo A", passage = "Sl 1" } = {}) {
  return JSON.stringify(
    {
      schemaVersion: 1,
      id,
      title,
      passage,
      reading: { reference: passage, version: "TST", verses: [] },
      slides: [{ type: "cover" }, { type: "item", label: "", title: "Um", points: [] }],
    },
    null,
    2
  );
}

/** Sets a file's mtime (seconds since epoch). */
function touch(file, seconds) {
  fs.utimesSync(file, seconds, seconds);
}

module.exports = { mkTmp, cleanupTmp, canTestPermissions, sermonText, touch };
