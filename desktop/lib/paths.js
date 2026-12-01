// @ts-check
"use strict";
// Pure path and URL rules shared by the main process and its tests. No Electron here.
const fs = require("node:fs");
const path = require("node:path");

const FOLDER_NAME = "Lighthouse Sermons";
const MAX_FILE_BYTES = 1048576; // 1 MiB, the same as the web's LIMITS.maxFileBytes
const APP_ORIGIN = "app://lighthouse";
const RELEASES_URL = "https://github.com/ThalesGSN/lighthouse-app/releases/latest";
const EXTENSION = ".srm";

const FORBIDDEN_CHARS = /[<>:"/\\|?*\u0000-\u001F\u007F]/g;
const RESERVED_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** @param {string} text */
function trimEdges(text) {
  return text.replace(/^\.+/, "").replace(/[. ]+$/, "");
}

/**
 * A file base name (no extension) for a sermon title. Removes what Windows, macOS or Linux refuse, keeps accents and emoji.
 * @param {unknown} title
 * @param {{ fallback?: string, maxLength?: number }} [options]
 * @returns {string}
 */
function sanitizeFilename(title, { fallback = "Sermão", maxLength = 120 } = {}) {
  let name = typeof title === "string" ? title.normalize("NFC") : "";
  name = name.replace(FORBIDDEN_CHARS, "");
  name = name.replace(/\s+/g, " ").trim();
  name = trimEdges(name);
  if (name.length > maxLength) {
    name = name.slice(0, maxLength);
    const last = name.charCodeAt(name.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) name = name.slice(0, -1); // never leave half an emoji
    name = name.replace(/[. ]+$/, "");
  }
  if (RESERVED_NAME.test(name.split(".")[0].trimEnd())) name += "_";
  return name === "" ? fallback : name;
}

/** @param {string} code @param {string} message */
function pathError(code, message) {
  return Object.assign(new Error(message), { code });
}

/** @param {string} child @param {string} parent */
function isInside(child, parent) {
  const relative = path.relative(parent, child);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

/** @param {string} dir */
function realOrResolved(dir) {
  try {
    return fs.realpathSync(dir);
  } catch {
    return path.resolve(dir);
  }
}

/**
 * The absolute path of the sermon file `name` inside `root`; throws E_LIBRARY_PATH for anything that is not a plain,
 * sanitized `.srm` base name, or whose real path would leave the folder (symlinks).
 * @param {string} root
 * @param {unknown} name
 * @returns {string}
 */
function resolveLibraryFile(root, name) {
  const refuse = (why) => pathError("E_LIBRARY_PATH", `Invalid sermon file name: ${why}`);
  if (typeof name !== "string" || name.length < 1 || name.length > 255) throw refuse("length");
  if (name.includes("\u0000")) throw refuse("null byte");
  if (/[/\\]/.test(name) || path.isAbsolute(name) || name === "." || name === ".." || name.startsWith(".")) throw refuse("separators");
  if (!name.toLowerCase().endsWith(EXTENSION)) throw refuse("extension");
  const base = name.slice(0, -EXTENSION.length);
  if (base === "" || sanitizeFilename(base, { maxLength: 200 }) !== base) throw refuse("characters");
  const realRoot = realOrResolved(root);
  const file = path.join(realRoot, name);
  let present = true;
  try {
    fs.lstatSync(file);
  } catch {
    present = false;
  }
  if (present) {
    let real;
    try {
      real = fs.realpathSync(file);
    } catch {
      throw refuse("dangling link");
    }
    if (!isInside(real, realRoot)) throw refuse("outside the folder");
  }
  return file;
}

/**
 * The file under `appDir` that an `app://lighthouse/...` URL asks for, or null (the handler answers 404).
 * @param {string} appDir
 * @param {string} requestUrl
 * @returns {string | null}
 */
function resolveAppAsset(appDir, requestUrl) {
  let url;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "app:" || url.hostname !== "lighthouse") return null;
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  if (pathname === "/" || pathname === "") pathname = "/index.html";
  if (pathname.includes("\u0000") || pathname.includes("\\")) return null;
  if (pathname.split("/").some((segment) => segment === "..")) return null;
  try {
    const realApp = fs.realpathSync(appDir);
    const file = fs.realpathSync(path.join(realApp, pathname));
    if (!fs.statSync(file).isFile() || !isInside(file, realApp)) return null;
    return file;
  } catch {
    return null;
  }
}

/**
 * True for the pages of this app (the origin every IPC call must come from).
 * @param {unknown} url
 */
function isTrustedSender(url) {
  if (typeof url !== "string") return false;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return parsed.protocol === "app:" && parsed.hostname === "lighthouse" && parsed.username === "" && parsed.password === "" && parsed.port === "";
}

const RELEASES_PATH = "/ThalesGSN/lighthouse-app/releases";

/**
 * The only addresses the app hands to the operating system: this repo's releases and Google's sign-in page.
 * @param {unknown} url
 */
function isAllowedExternalUrl(url) {
  if (typeof url !== "string") return false;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" || parsed.username !== "" || parsed.password !== "" || parsed.port !== "") return false;
  if (parsed.hostname === "accounts.google.com") return true;
  return parsed.hostname === "github.com" && (parsed.pathname === RELEASES_PATH || parsed.pathname.startsWith(RELEASES_PATH + "/"));
}

/**
 * @param {{ isPackaged: boolean, env: Record<string, string | undefined>, documentsDir: string }} options
 */
function libraryRoot({ isPackaged, env, documentsDir }) {
  const override = !isPackaged && env && typeof env.LIGHTHOUSE_DOCUMENTS_DIR === "string" && env.LIGHTHOUSE_DOCUMENTS_DIR !== "";
  return path.join(override ? /** @type {string} */ (env.LIGHTHOUSE_DOCUMENTS_DIR) : documentsDir, FOLDER_NAME);
}

/**
 * @param {{ isPackaged: boolean, env: Record<string, string | undefined>, defaultDir: string }} options
 */
function userDataDir({ isPackaged, env, defaultDir }) {
  return !isPackaged && env && typeof env.LIGHTHOUSE_USER_DATA === "string" && env.LIGHTHOUSE_USER_DATA !== "" ? env.LIGHTHOUSE_USER_DATA : defaultDir;
}

module.exports = {
  FOLDER_NAME,
  MAX_FILE_BYTES,
  APP_ORIGIN,
  RELEASES_URL,
  sanitizeFilename,
  resolveLibraryFile,
  resolveAppAsset,
  isTrustedSender,
  isAllowedExternalUrl,
  libraryRoot,
  userDataDir,
};
