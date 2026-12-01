// @ts-check
"use strict";
// Desktop settings. Google Drive needs Google's "Desktop app" OAuth client (id + secret). Google documents that an installed
// app cannot keep that secret confidential, but it still stays out of git: the release workflow writes it into
// desktop/drive-client.json (git-ignored, packaged with the app) from the repository secrets DRIVE_DESKTOP_CLIENT_ID and
// DRIVE_DESKTOP_CLIENT_SECRET, via scripts/write-drive-config.js. Without that file, Drive stays hidden on desktop.
// In an unpackaged run, LIGHTHOUSE_DRIVE_CLIENT_ID / LIGHTHOUSE_DRIVE_CLIENT_SECRET override it.
const fs = require("node:fs");
const path = require("node:path");

const BUILD_FILE = path.join(__dirname, "drive-client.json");
const MAX_LEN = 256;
const CLIENT_ID = /^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$/;

/** @param {unknown} id @param {unknown} secret */
function validClient(id, secret) {
  return typeof id === "string" && typeof secret === "string" && id.length <= MAX_LEN && secret.length > 0 &&
    secret.length <= MAX_LEN && CLIENT_ID.test(id) && !/\s/.test(secret);
}

/**
 * @param {unknown} text
 * @returns {{ clientId: string, clientSecret: string } | null}
 */
function parseBuildConfig(text) {
  if (typeof text !== "string" || text === "") return null;
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  return validClient(raw.clientId, raw.clientSecret) ? { clientId: raw.clientId, clientSecret: raw.clientSecret } : null;
}

/**
 * @param {{ clientId?: unknown, clientSecret?: unknown }} client
 * @returns {string | null} the file contents, or null when the client is incomplete or invalid
 */
function formatBuildConfig({ clientId, clientSecret }) {
  return validClient(clientId, clientSecret) ? JSON.stringify({ clientId, clientSecret }) + "\n" : null;
}

/** @returns {string | null} */
function readDefaultBuildFile() {
  try {
    return fs.readFileSync(BUILD_FILE, "utf8");
  } catch {
    return null;
  }
}

/**
 * @param {{ env: Record<string, string | undefined>, isPackaged: boolean, readBuildFile?: () => string | null }} options
 * @returns {{ driveClientId: string, driveClientSecret: string }}
 */
function getConfig({ env, isPackaged, readBuildFile = readDefaultBuildFile }) {
  let built = null;
  try {
    built = parseBuildConfig(readBuildFile());
  } catch {
    built = null;
  }
  const config = { driveClientId: built ? built.clientId : "", driveClientSecret: built ? built.clientSecret : "" };
  if (!isPackaged && env) {
    if (env.LIGHTHOUSE_DRIVE_CLIENT_ID) config.driveClientId = env.LIGHTHOUSE_DRIVE_CLIENT_ID;
    if (env.LIGHTHOUSE_DRIVE_CLIENT_SECRET) config.driveClientSecret = env.LIGHTHOUSE_DRIVE_CLIENT_SECRET;
  }
  return config;
}

module.exports = { getConfig, parseBuildConfig, formatBuildConfig, BUILD_FILE };
