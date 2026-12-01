// @ts-check
"use strict";
// Small preferences file (userData/prefs.json): a JSON object, read fresh, written atomically.
const nodeFs = require("node:fs");
const crypto = require("node:crypto");
const path = require("node:path");

/** @param {{ file: string, fs?: typeof nodeFs }} options */
function createPrefs({ file, fs = nodeFs }) {
  const io = fs.promises;
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve();

  /** @returns {Promise<Record<string, unknown>>} */
  async function load() {
    try {
      const data = JSON.parse(await io.readFile(file, "utf8"));
      return data !== null && typeof data === "object" && !Array.isArray(data) ? data : {};
    } catch {
      return {};
    }
  }

  /** @param {string} key */
  async function get(key) {
    await queue.catch(() => {});
    return (await load())[key];
  }

  /** @param {string} key @param {unknown} value */
  function set(key, value) {
    const run = queue.catch(() => {}).then(async () => {
      const data = await load();
      data[key] = value;
      await io.mkdir(path.dirname(file), { recursive: true });
      const temp = `${file}.${crypto.randomBytes(6).toString("hex")}.tmp`;
      try {
        await io.writeFile(temp, JSON.stringify(data, null, 2), "utf8");
        await io.rename(temp, file);
      } catch (error) {
        await io.unlink(temp).catch(() => {});
        throw error;
      }
    });
    queue = run;
    return run;
  }

  return { get, set };
}

module.exports = { createPrefs };
