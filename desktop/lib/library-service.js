// @ts-check
"use strict";
// What main's library IPC handlers call: the store plus a debounced autosaver, with every job for one sermon id run one
// after the other (so a save, an autosave and a rename never race) and the id -> file map of this session.
const { createAutosaver } = require("./autosave");

/** @param {string} code @param {string} message */
const codedError = (code, message) => Object.assign(new Error(message), { code });

/** The id of a sermon text (what ties a file to the sermon being edited), or null. @param {string} text */
function sermonId(text) {
  try {
    const data = JSON.parse(text);
    return data && typeof data === "object" && typeof data.id === "string" && data.id !== "" && data.id.length <= 200 ? data.id : null;
  } catch {
    return null;
  }
}

/**
 * @param {{ store: ReturnType<typeof import("./library-store").createLibraryStore>, delayMs?: number,
 *   onAutosaved?: (info: { id: string, file: string, rev: number }) => void, onAutosaveError?: (error: unknown) => void }} options
 */
function createLibraryService({ store, delayMs = 800, onAutosaved = () => {}, onAutosaveError = () => {} }) {
  /** @type {Map<string, string>} sermon id -> file */
  const idToFile = new Map();
  /** @type {Map<string, Promise<unknown>>} */
  const queues = new Map();
  let quitting = false;

  /** @template T @param {string} key @param {() => Promise<T>} job @returns {Promise<T>} */
  function serialized(key, job) {
    const run = (queues.get(key) || Promise.resolve()).then(job);
    const tail = run.catch(() => {});
    queues.set(key, tail);
    tail.then(() => {
      if (queues.get(key) === tail) queues.delete(key);
    });
    return run;
  }

  /** @param {string} id */
  async function findFileById(id) {
    const entry = (await store.list()).find((item) => item.id === id);
    return entry ? entry.file : undefined;
  }

  /** Writes into the sermon's own file (this session's, else the folder's by id), or creates one named after the title. */
  async function persist(/** @type {string} */ id, /** @type {{ text: string, title: string, file?: string }} */ { text, title, file }) {
    const known = file || idToFile.get(id) || (await findFileById(id));
    const written = known ? await store.write(known, text) : await store.create({ title, text });
    idToFile.set(id, written.file);
    return written.file;
  }

  const autosaver = createAutosaver({
    delayMs,
    write: (/** @type {string} */ id, /** @type {any} */ payload) =>
      serialized(id, async () => {
        const file = await persist(id, payload);
        onAutosaved({ id, file, rev: payload.rev });
      }),
    onError: (error) => onAutosaveError(error),
  });

  /** @param {{ text: string, title: string, file?: string }} input */
  function save(input) {
    const id = sermonId(input.text);
    if (!id) return Promise.reject(codedError("E_INVALID_SERMON", "The text is not a sermon."));
    return serialized(id, async () => ({ id, file: await persist(id, input) }));
  }

  /** @param {{ text: string, title: string, rev?: number }} input */
  function autosave(input) {
    const id = sermonId(input.text);
    if (!id) throw codedError("E_INVALID_SERMON", "The text is not a sermon.");
    autosaver.schedule(id, { text: input.text, title: input.title, rev: input.rev || 0 });
    if (quitting) autosaver.flush();
  }

  /** @param {string} file */
  async function read(file) {
    const text = await store.read(file);
    const id = sermonId(text);
    if (id) idToFile.set(id, file);
    return text;
  }

  /** The queue of whatever sermon lives in `file` (or the file itself, for one the session has not met). @param {string} file */
  const queueKey = (file) => [...idToFile].find(([, known]) => known === file)?.[0] ?? `file:${file}`;

  /** @param {string} file @param {string} newName */
  async function rename(file, newName) {
    await autosaver.flush(); // edits made before the rename go to the old file first, so nothing is left behind
    return serialized(queueKey(file), async () => {
      const renamed = await store.rename(file, newName);
      for (const [id, known] of idToFile) if (known === file) idToFile.set(id, renamed.file);
      return renamed;
    });
  }

  /** @param {string} file */
  async function remove(file) {
    await autosaver.flush(); // a pending autosave must not bring the file back
    return serialized(queueKey(file), async () => {
      const result = await store.remove(file);
      for (const [id, known] of idToFile) if (known === file) idToFile.delete(id);
      return result;
    });
  }

  async function flush() {
    await autosaver.flush();
    while (queues.size > 0) await Promise.allSettled([...queues.values()]);
  }

  /** @param {boolean} value */
  function setQuitting(value) {
    quitting = Boolean(value);
    if (quitting) autosaver.flush();
  }

  return { save, autosave, read, rename, remove, flush, setQuitting };
}

module.exports = { createLibraryService, sermonId };
