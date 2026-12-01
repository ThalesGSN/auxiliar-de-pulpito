// @ts-check
"use strict";
// The sermon folder: list, read, create, write (atomic), rename, trash and watch. All file I/O goes through the
// injected `fs.promises`, so tests can make any step fail; names are validated by paths.resolveLibraryFile.
const nodeFs = require("node:fs");
const crypto = require("node:crypto");
const path = require("node:path");
const { MAX_FILE_BYTES, resolveLibraryFile, sanitizeFilename } = require("./paths");

const EXTENSION = ".srm";
const WATCH_DEBOUNCE_MS = 300;
const WATCH_RETRY_MS = 1000;
// Windows: antivirus, the search indexer or an editor can hold a file for a moment. 25 + 50 + ... + 800 ms is about 1.5 s.
const WINDOWS_RETRY_WAITS = [25, 50, 100, 200, 400, 800];
const WINDOWS_RETRY_CODES = ["EPERM", "EBUSY", "EACCES"];

/**
 * @typedef {{ file: string, name: string, savedAt: string, size: number, invalid: boolean, id?: string, title?: string, passage?: string }} LibraryEntry
 */

/** @param {string} code @param {string} message */
function codedError(code, message) {
  return Object.assign(new Error(message), { code });
}

/** @param {unknown} error @returns {string | undefined} */
const codeOf = (error) => (error && typeof error === "object" && "code" in error ? String(/** @type {any} */ (error).code) : undefined);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * @param {{ root: string, fs?: typeof nodeFs, trash: (absolutePath: string) => Promise<unknown>, fallbackName?: string, maxBytes?: number, platform?: string }} options
 */
function createLibraryStore({ root, fs = nodeFs, trash, fallbackName = "Sermão", maxBytes = MAX_FILE_BYTES, platform = process.platform }) {
  const io = fs.promises;

  /** A name that may be used (validated); it need not exist yet. @param {string} file */
  const resolve = (file) => resolveLibraryFile(root, file, { platform });
  /** The exact name of a file that exists in the folder. @param {string} file */
  const resolveExisting = (file) => resolveLibraryFile(root, file, { platform, mustExist: true });

  async function ensureFolder() {
    try {
      await io.mkdir(root, { recursive: true });
    } catch {
      return { status: "missing", path: root };
    }
    try {
      const probe = path.join(root, `.probe.${crypto.randomBytes(6).toString("hex")}.tmp`);
      const handle = await io.open(probe, "wx");
      await handle.close();
      await io.unlink(probe).catch(() => {});
    } catch {
      return { status: "unwritable", path: root };
    }
    return { status: "ok", path: root };
  }

  /** @param {string} text */
  function describe(text) {
    try {
      const data = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
      if (data === null || typeof data !== "object" || Array.isArray(data)) return { invalid: true };
      /** @type {{ invalid: boolean, id?: string, title?: string, passage?: string }} */
      const out = { invalid: false };
      for (const key of /** @type {const} */ (["id", "title", "passage"])) if (typeof data[key] === "string") out[key] = data[key];
      return out;
    } catch {
      return { invalid: true };
    }
  }

  /** @returns {Promise<LibraryEntry[]>} */
  async function list() {
    let names;
    try {
      names = await io.readdir(root);
    } catch {
      return [];
    }
    /** @type {Array<LibraryEntry & { mtimeMs: number }>} */
    const entries = [];
    for (const name of names) {
      if (!name.toLowerCase().endsWith(EXTENSION)) continue;
      let absolute;
      try {
        absolute = resolve(name);
      } catch {
        continue;
      }
      try {
        const stat = await io.stat(absolute);
        if (!stat.isFile() || stat.size > maxBytes) continue;
        const text = await io.readFile(absolute, "utf8");
        entries.push({
          file: name,
          name: name.slice(0, -EXTENSION.length),
          savedAt: stat.mtime.toISOString(),
          size: stat.size,
          ...describe(text),
          mtimeMs: stat.mtimeMs,
        });
      } catch {
        // vanished or unreadable while listing: not listed
      }
    }
    entries.sort((a, b) => b.mtimeMs - a.mtimeMs || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
    return entries.map(({ mtimeMs, ...entry }) => entry);
  }

  /** @param {string} file */
  async function read(file) {
    const absolute = resolveExisting(file);
    const stat = await io.stat(absolute);
    if (stat.size > maxBytes) throw codedError("E_TOO_LARGE", "The file is larger than the size limit.");
    return io.readFile(absolute, "utf8");
  }

  /** @param {string} from @param {string} to */
  async function renameRetrying(from, to) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await io.rename(from, to);
      } catch (error) {
        const retryable = platform === "win32" && WINDOWS_RETRY_CODES.includes(codeOf(error) || "") && attempt < WINDOWS_RETRY_WAITS.length;
        if (!retryable) throw error;
        await sleep(WINDOWS_RETRY_WAITS[attempt]);
      }
    }
  }

  /**
   * Writes `text` to a fresh, short-named temp file in the folder (written and fsynced); the caller moves it into place.
   * @param {string} text
   * @returns {Promise<string>} the temp file
   */
  async function writeTemp(text) {
    const temp = path.join(root, `.lh-${crypto.randomBytes(6).toString("hex")}.tmp`);
    let handle;
    try {
      handle = await io.open(temp, "wx");
      await handle.writeFile(text, "utf8");
      await handle.sync();
      await handle.close();
      handle = null;
    } catch (error) {
      if (handle) await handle.close().catch(() => {});
      await io.unlink(temp).catch(() => {});
      throw error;
    }
    return temp;
  }

  /** @param {string} file @param {string} text */
  async function atomicWrite(file, text) {
    const target = resolve(file);
    await io.mkdir(root, { recursive: true });
    const temp = await writeTemp(text);
    try {
      await renameRetrying(temp, target);
    } catch (error) {
      await io.unlink(temp).catch(() => {});
      throw error;
    }
  }

  /** @param {string} text */
  function checkSize(text) {
    if (Buffer.byteLength(text, "utf8") > maxBytes) throw codedError("E_TOO_LARGE", "The sermon is larger than the size limit.");
  }

  /** @param {string} base @param {number} n */
  const candidate = (base, n) => (n === 1 ? base : `${base} (${n})`) + EXTENSION;

  /**
   * Moves `temp` (a file in the folder) to the first free name for `base`, never replacing a file.
   * `link` fails when the name is taken; where hard links are unsupported, a check followed by a rename is the fallback.
   * @param {string} temp @param {string} base
   */
  async function placeWithoutOverwrite(temp, base) {
    for (let n = 1; ; n++) {
      const file = candidate(base, n);
      const target = resolve(file);
      try {
        await io.link(temp, target);
        await io.unlink(temp).catch(() => {});
        return file;
      } catch (error) {
        if (codeOf(error) === "EEXIST") continue;
        if (!["EPERM", "ENOSYS", "ENOTSUP", "EOPNOTSUPP", "EXDEV", "EMLINK"].includes(codeOf(error) || "")) throw error;
      }
      const taken = await io.lstat(target).then(() => true, () => false);
      if (taken) continue;
      await renameRetrying(temp, target);
      return file;
    }
  }

  /** @param {{ title: string, text: string }} input */
  async function create({ title, text }) {
    checkSize(text);
    await io.mkdir(root, { recursive: true });
    const base = sanitizeFilename(title, { fallback: fallbackName });
    const temp = await writeTemp(text);
    try {
      return { file: await placeWithoutOverwrite(temp, base) };
    } catch (error) {
      await io.unlink(temp).catch(() => {});
      throw error;
    }
  }

  /** @param {string} file @param {string} text */
  async function write(file, text) {
    resolve(file);
    checkSize(text);
    await atomicWrite(file, text);
    return { file };
  }

  /** @param {string} file @param {string} newName */
  async function rename(file, newName) {
    const from = resolveExisting(file);
    const display = typeof newName === "string" ? newName.trim() : "";
    if (display === "") throw codedError("E_EMPTY_NAME", "The name is empty.");
    const base = sanitizeFilename(display, { fallback: fallbackName });
    if (candidate(base, 1) === file) return { file };
    for (let n = 1; ; n++) {
      const next = candidate(base, n);
      if (next === file) return { file };
      const target = resolve(next);
      try {
        await io.link(from, target);
        await io.unlink(from);
        return { file: next };
      } catch (error) {
        const code = codeOf(error);
        if (code === "EEXIST") {
          // the same file under another capitalization (case-insensitive disks): a plain rename is safe
          const [a, b] = await Promise.all([io.stat(from), io.stat(target)]).catch(() => []);
          if (a && b && a.ino === b.ino && a.dev === b.dev && a.ino !== 0) {
            await renameRetrying(from, target);
            return { file: next };
          }
          continue;
        }
        if (!["EPERM", "ENOSYS", "ENOTSUP", "EOPNOTSUPP", "EXDEV", "EMLINK"].includes(code || "")) throw error;
      }
      if (await io.lstat(target).then(() => true, () => false)) continue;
      await renameRetrying(from, target);
      return { file: next };
    }
  }

  /** @param {string} file */
  async function remove(file) {
    await trash(resolveExisting(file));
    return { ok: true };
  }

  /** @param {() => void} onChange */
  function watch(onChange) {
    /** @type {any} */
    let timer = null;
    /** @type {any} */
    let retry = null;
    let closed = false;
    /** @type {any} */
    let watcher = null;
    const changed = () => {
      if (closed) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        if (!closed) onChange();
      }, WATCH_DEBOUNCE_MS);
    };
    const listener = (_event, filename) => {
      const name = filename == null ? "" : String(filename);
      if (name.endsWith(".tmp") || name.startsWith(".")) return;
      changed();
    };
    // The folder was deleted or replaced (or the disk went away): the watcher is dead, so try again until it works.
    const lost = () => {
      if (closed) return;
      if (watcher) {
        try {
          watcher.close();
        } catch {
          // already closed
        }
        watcher = null;
      }
      if (retry) clearTimeout(retry);
      retry = setTimeout(() => {
        retry = null;
        if (start()) changed(); // what is in the folder may have changed meanwhile
      }, WATCH_RETRY_MS);
      if (retry && typeof retry.unref === "function") retry.unref();
    };
    function start() {
      if (closed) return false;
      try {
        watcher = fs.watch(root, listener);
        if (watcher && typeof watcher.on === "function") watcher.on("error", lost);
        return true;
      } catch {
        watcher = null;
        lost();
        return false;
      }
    }
    start();
    return {
      close() {
        closed = true;
        if (timer) clearTimeout(timer);
        if (retry) clearTimeout(retry);
        timer = null;
        retry = null;
        if (watcher) {
          try {
            watcher.close();
          } catch {
            // already closed
          }
          watcher = null;
        }
      },
    };
  }

  return { ensureFolder, list, read, create, write, rename, remove, watch };
}

module.exports = { createLibraryStore };
