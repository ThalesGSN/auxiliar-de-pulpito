// @ts-check
"use strict";
// While a sermon is being presented: keep the display awake, hold back update notices, silence notifications where possible.
// Everything is injected. enter()/exit() are idempotent and run one at a time.

/**
 * @param {{ powerSaveBlocker: { start(type: string): number, stop(id: number): void, isStarted(id: number): boolean },
 *   dnd: { enable(): Promise<unknown>, restore(): Promise<unknown>, recover(): Promise<unknown> },
 *   quiet: { set(quiet: boolean): void }, log?: (...args: unknown[]) => void }} options
 */
function createPresentationController({ powerSaveBlocker, dnd, quiet, log = () => {} }) {
  let active = false;
  /** @type {number | null} */
  let blockerId = null;
  /** @type {Promise<unknown>} */
  let chain = Promise.resolve();

  /** @template T @param {() => Promise<T>} job @returns {Promise<T>} */
  function serial(job) {
    const run = chain.then(job);
    chain = run.catch(() => {});
    return run;
  }

  async function doEnter() {
    if (active) return;
    active = true;
    try {
      blockerId = powerSaveBlocker.start("prevent-display-sleep");
    } catch (error) {
      log("power save blocker failed", error);
    }
    quiet.set(true);
    try {
      await dnd.enable();
    } catch (error) {
      log("do not disturb: enable failed", error);
    }
  }

  async function doExit() {
    if (!active) return;
    active = false;
    try {
      if (blockerId !== null && powerSaveBlocker.isStarted(blockerId)) powerSaveBlocker.stop(blockerId);
    } catch (error) {
      log("power save blocker stop failed", error);
    }
    blockerId = null;
    quiet.set(false);
    try {
      await dnd.restore();
    } catch (error) {
      log("do not disturb: restore failed", error);
    }
  }

  const enter = () => serial(doEnter);
  const exit = () => serial(doExit);
  /** @param {boolean} on */
  const set = (on) => (on ? enter() : exit());
  const isActive = () => active;
  const recover = async () => {
    try {
      await dnd.recover();
    } catch (error) {
      log("do not disturb: recover failed", error);
    }
  };

  return { enter, exit, set, isActive, recover };
}

module.exports = { createPresentationController };
