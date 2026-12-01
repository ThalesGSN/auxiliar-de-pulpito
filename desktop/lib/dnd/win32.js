// @ts-check
"use strict";
// Windows has no public API for Focus Assist (only undocumented ones): the renderer shows a tip instead ("tip mode").

function createWin32Dnd() {
  return {
    supported: async () => false,
    enable: async () => ({ ok: false, supported: false }),
    restore: async () => {},
    recover: async () => {},
  };
}

module.exports = { createWin32Dnd };
