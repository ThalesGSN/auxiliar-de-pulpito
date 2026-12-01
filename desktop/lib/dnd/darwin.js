// @ts-check
"use strict";
// macOS has had no public API for Focus since Monterey: the renderer shows a tip instead ("tip mode").

function createDarwinDnd() {
  return {
    supported: async () => false,
    enable: async () => ({ ok: false, supported: false }),
    restore: async () => {},
    recover: async () => {},
  };
}

module.exports = { createDarwinDnd };
