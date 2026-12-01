// @ts-check
"use strict";
// Update policy around electron-updater (injected): quiet checks, a banner instead of dialogs, nothing while presenting,
// and a link to the release page where the build cannot install itself (unsigned macOS, .deb).
const { RELEASES_URL } = require("./paths");

const FIRST_CHECK_MS = 10000;
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * @typedef {{ kind: "available", version: string, mode: string } | { kind: "progress", percent: number } | { kind: "downloaded", version: string }} UpdateNotice
 */

/**
 * @param {{ updater: any, platform: string, env: Record<string, string | undefined>, signed?: boolean, notify: (notice: UpdateNotice) => void,
 *   log?: (...args: unknown[]) => void, openExternal: (url: string) => unknown, releaseUrl?: string }} options
 */
function createUpdateManager({ updater, platform, env, signed = false, notify, log = () => {}, openExternal, releaseUrl = RELEASES_URL }) {
  const mode = platform === "win32" || (platform === "linux" && Boolean(env && env.APPIMAGE)) || (platform === "darwin" && signed === true) ? "install" : "link";
  updater.autoDownload = false;

  let quiet = false;
  let downloaded = false;
  /** @type {UpdateNotice[]} */
  let queue = [];
  /** @type {any} */
  let firstTimer = null;
  /** @type {any} */
  let interval = null;

  /** @param {UpdateNotice} notice */
  function emit(notice) {
    if (!quiet) return notify(notice);
    if (notice.kind !== "progress") queue.push(notice);
  }

  updater.on("error", (/** @type {unknown} */ error) => log("updater error", error));
  updater.on("update-available", (/** @type {{ version: string }} */ info) => emit({ kind: "available", version: info.version, mode }));
  updater.on("download-progress", (/** @type {{ percent: number }} */ progress) => emit({ kind: "progress", percent: progress.percent }));
  updater.on("update-downloaded", (/** @type {{ version: string }} */ info) => {
    downloaded = true;
    emit({ kind: "downloaded", version: info.version });
  });

  async function check() {
    try {
      await updater.checkForUpdates();
    } catch (error) {
      log("update check failed", error);
    }
  }

  function start() {
    stop();
    firstTimer = setTimeout(() => {
      firstTimer = null;
      check();
      interval = setInterval(check, CHECK_EVERY_MS);
      if (interval && typeof interval.unref === "function") interval.unref();
    }, FIRST_CHECK_MS);
    if (firstTimer && typeof firstTimer.unref === "function") firstTimer.unref();
  }

  function stop() {
    if (firstTimer) clearTimeout(firstTimer);
    if (interval) clearInterval(interval);
    firstTimer = null;
    interval = null;
  }

  /** @param {boolean} value */
  function setQuiet(value) {
    quiet = Boolean(value);
    if (quiet) return;
    const pending = queue;
    queue = [];
    for (const notice of pending) notify(notice);
  }

  async function download() {
    if (mode !== "install") return { ok: false, error: "link-mode" };
    try {
      await updater.downloadUpdate();
      return { ok: true };
    } catch (error) {
      log("update download failed", error);
      return { ok: false, error: "download-failed" };
    }
  }

  async function install() {
    if (mode !== "install") return { ok: false, error: "link-mode" };
    if (!downloaded) return { ok: false, error: "not-downloaded" };
    updater.quitAndInstall();
    return { ok: true };
  }

  async function openReleasePage() {
    await openExternal(releaseUrl);
  }

  return { mode, start, stop, check, setQuiet, download, install, openReleasePage };
}

module.exports = { createUpdateManager };
