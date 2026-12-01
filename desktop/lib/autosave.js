// @ts-check
"use strict";
// Debounced writer, one timer per key. The latest payload of a key wins; flush() writes what is pending at once.

/**
 * @template P
 * @param {{ write: (key: string, payload: P) => unknown, delayMs?: number, onError?: (error: unknown, key: string) => void }} options
 */
function createAutosaver({ write, delayMs = 800, onError }) {
  /** @type {Map<string, { timer: any, payload: P }>} */
  const scheduled = new Map();
  /** @type {Set<Promise<void>>} */
  const inFlight = new Set();

  /** @param {string} key @param {P} payload */
  function start(key, payload) {
    const run = new Promise((resolve) => resolve(write(key, payload)))
      .then(
        () => {},
        (error) => {
          try {
            if (onError) onError(error, key);
          } catch {
            // a failing error handler must not break the saver
          }
        }
      )
      .then(() => {
        inFlight.delete(run);
      });
    inFlight.add(run);
    return run;
  }

  /** @param {string} key @param {P} payload */
  function schedule(key, payload) {
    const previous = scheduled.get(key);
    if (previous) clearTimeout(previous.timer);
    const timer = setTimeout(() => {
      const item = scheduled.get(key);
      scheduled.delete(key);
      if (item) start(key, item.payload);
    }, delayMs);
    if (timer && typeof timer.unref === "function") timer.unref();
    scheduled.set(key, { timer, payload });
  }

  async function flush() {
    for (const [key, item] of [...scheduled]) {
      clearTimeout(item.timer);
      scheduled.delete(key);
      start(key, item.payload);
    }
    while (inFlight.size > 0) await Promise.allSettled([...inFlight]);
  }

  const pending = () => scheduled.size;

  return { schedule, flush, pending };
}

module.exports = { createAutosaver };
