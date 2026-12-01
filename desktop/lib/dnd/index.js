// @ts-check
"use strict";
// Do Not Disturb per operating system. Only GNOME can be automated safely; elsewhere the renderer shows a tip.
const nodeFs = require("node:fs");
const crypto = require("node:crypto");
const path = require("node:path");
const { createLinuxDnd } = require("./linux");
const { createDarwinDnd } = require("./darwin");
const { createWin32Dnd } = require("./win32");

/**
 * @param {{ platform: string, env: Record<string, string | undefined>, exec: (file: string, args: string[]) => Promise<{ stdout: string, stderr?: string }>,
 *   marker: { read(): Promise<any>, write(data: object): Promise<void>, clear(): Promise<void> }, log?: (...args: unknown[]) => void }} options
 */
function createDnd({ platform, env, exec, marker, log }) {
  if (platform === "linux") return createLinuxDnd({ env, exec, marker, log });
  if (platform === "darwin") return createDarwinDnd();
  return createWin32Dnd();
}

/**
 * A marker kept in a JSON file (userData/dnd-state.json).
 * @param {string} file
 */
function createFileMarker(file) {
  return {
    async read() {
      try {
        const data = JSON.parse(await nodeFs.promises.readFile(file, "utf8"));
        return data !== null && typeof data === "object" ? data : null;
      } catch {
        return null;
      }
    },
    /** @param {object} data */
    async write(data) {
      await nodeFs.promises.mkdir(path.dirname(file), { recursive: true });
      const temp = `${file}.${crypto.randomBytes(6).toString("hex")}.tmp`;
      await nodeFs.promises.writeFile(temp, JSON.stringify(data), "utf8");
      await nodeFs.promises.rename(temp, file);
    },
    async clear() {
      await nodeFs.promises.rm(file, { force: true });
    },
  };
}

module.exports = { createDnd, createFileMarker };
