// @ts-check
"use strict";
// Leaves the presentation state clean (display awake lock released, notifications restored) on a crash or a signal.

/**
 * @param {{ process: NodeJS.EventEmitter, presentation: { exit(): Promise<unknown> }, app: { exit(code?: number): void, quit(): void }, log?: (...args: unknown[]) => void }} options
 */
function installCrashHandlers({ process, presentation, app, log = () => {} }) {
  const restore = async () => {
    try {
      await presentation.exit();
    } catch (error) {
      log("presentation exit failed", error);
    }
  };
  process.on("uncaughtException", async (error) => {
    log("uncaught exception", error);
    await restore();
    app.exit(1);
  });
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, async () => {
      await restore();
      app.quit();
    });
  }
}

module.exports = { installCrashHandlers };
