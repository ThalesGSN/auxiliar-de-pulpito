// Lazy loading of the app's feature chunks, and the hooks registry that lets chunks reach each other.
//
// A chunk is a group of modules that load together, the first time something needs them. Nothing outside a chunk imports
// from it. Code that must call into a chunk goes through here instead:
//   - `hooks.name?.()`           calls a function only if its chunk is already loaded (refreshing a panel nobody opened is a no-op);
//   - `callLazy(chunk, name, …)` loads the chunk first, then calls (returns a promise);
//   - `lazyFn(chunk, name)`      the same, as a function to hand to an event listener.
// Every chunk module registers what the others may call at its end: `Object.assign(hooks, { … })`.

export const hooks = {};

/** chunk -> its modules (paths relative to this file). Keep in step with sw.js (the offline list) and the file map in app/CLAUDE.md. */
export const CHUNKS = {
  library: ["./features/library.js", "./features/import.js", "./features/save.js", "./features/drive.js"],
  desktop: ["./features/desktop.js"],
  editor: [
    "./features/editor/index.js", "./features/editor/toast.js", "./features/editor/menu.js", "./features/editor/fields.js",
    "./features/editor/canvas.js", "./features/editor/thumbs.js", "./features/editor/notes.js", "./features/editor/slide-ops.js",
    "./features/editor/drag.js", "./features/editor/design.js", "./features/editor/item.js",
  ],
  prompt: ["./features/prompt-view.js"],
  newview: ["./features/new-view.js"],
  hint: ["./features/download-hint.js"],
};

const loading = new Map();

/** Loads a chunk once; a failed load (offline, not cached yet) is forgotten so the next try starts again. */
export function load(chunk) {
  if (!loading.has(chunk)) {
    const promise = Promise.all(CHUNKS[chunk].map((path) => import(path))).then(() => undefined);
    promise.catch(() => loading.delete(chunk));
    loading.set(chunk, promise);
  }
  return loading.get(chunk);
}

export async function callLazy(chunk, name, ...args) {
  await load(chunk);
  return hooks[name](...args);
}

export const lazyFn = (chunk, name) => (...args) => callLazy(chunk, name, ...args);
