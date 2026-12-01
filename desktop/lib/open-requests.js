// @ts-check
"use strict";
// .srm files the operating system hands to the app (a double-click, argv, a second instance, macOS open-file). The page
// never sees a path: they are validated and read here, with a hard size limit, and only their text is sent on.
const nodeFs = require("node:fs");
const path = require("node:path");
const { MAX_FILE_BYTES } = require("./paths");

/** @param {string} code @param {string} message */
const codedError = (code, message) => Object.assign(new Error(message), { code });

/**
 * @param {unknown} argv
 * @param {{ cwd?: string }} [options]
 * @returns {string[]} absolute paths of existing .srm files of at most 1 MiB, in order, without duplicates
 */
function extractFileArgs(argv, { cwd = process.cwd() } = {}) {
  if (!Array.isArray(argv)) return [];
  /** @type {string[]} */
  const found = [];
  for (const arg of argv.slice(1)) {
    if (typeof arg !== "string" || arg === "" || arg.startsWith("-") || !arg.toLowerCase().endsWith(".srm")) continue;
    const file = path.resolve(cwd, arg);
    if (found.includes(file)) continue;
    try {
      const stat = nodeFs.statSync(file);
      if (stat.isFile() && stat.size <= MAX_FILE_BYTES) found.push(file);
    } catch {
      // missing or unreadable: ignored
    }
  }
  return found;
}

/**
 * Reads a text file, never more than `maxBytes` (+1 to know it was too big), whatever `stat` said.
 * @param {string} file
 * @param {{ maxBytes?: number, fs?: typeof nodeFs }} [options]
 */
async function readTextLimited(file, { maxBytes = MAX_FILE_BYTES, fs = nodeFs } = {}) {
  const stat = await fs.promises.stat(file);
  if (!stat.isFile()) throw codedError("E_NOT_A_FILE", "Not a regular file.");
  const handle = await fs.promises.open(file, "r");
  try {
    const buffer = Buffer.alloc(maxBytes + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length, null);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    if (length > maxBytes) throw codedError("E_TOO_LARGE", "The file is larger than the size limit.");
    return buffer.subarray(0, length).toString("utf8");
  } finally {
    await handle.close();
  }
}

module.exports = { extractFileArgs, readTextLimited };
