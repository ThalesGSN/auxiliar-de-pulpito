// @ts-check
"use strict";
// before-quit: the page may hold an edit that is still inside its own debounce, so it is asked to send it first
// (at most `timeoutMs`), and only then are the pending writes flushed.

/**
 * @param {{ requestRendererFlush: () => Promise<unknown> | unknown, service: { setQuitting(value: boolean): void, flush(): Promise<unknown> }, timeoutMs?: number }} options
 */
function createQuitFlusher({ requestRendererFlush, service, timeoutMs = 1000 }) {
  /** @type {Promise<void> | null} */
  let running = null;

  async function work() {
    service.setQuitting(true);
    /** @type {any} */
    let timer = null;
    try {
      const asked = new Promise((resolve) => resolve(requestRendererFlush())).catch(() => {});
      const gaveUp = new Promise((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      });
      await Promise.race([asked, gaveUp]);
    } catch {
      // the page is gone: nothing more to wait for
    } finally {
      if (timer) clearTimeout(timer);
    }
    await service.flush();
  }

  return {
    run() {
      if (!running) running = work();
      return running;
    },
  };
}

module.exports = { createQuitFlusher };
