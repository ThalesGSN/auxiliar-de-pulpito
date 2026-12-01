// @ts-check
"use strict";
// Native dialog options, built here (in the main process) so the page can only name a file, never write a dialog's text.

/**
 * @param {string} name file name with or without ".srm"
 * @param {{ pt: boolean }} options
 * @returns {import("electron").MessageBoxOptions}
 */
function removeConfirmOptions(name, { pt }) {
  const shown = String(name).replace(/\.srm$/i, "");
  return {
    type: "warning",
    buttons: pt ? ["Mover para a lixeira", "Cancelar"] : ["Move to Trash", "Cancel"],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
    message: pt ? `Mover “${shown}” para a lixeira?` : `Move “${shown}” to the trash?`,
  };
}

module.exports = { removeConfirmOptions };
