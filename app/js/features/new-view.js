// Lighthouse app UI: features/new-view.
import { createEmptySermon } from "../core/ids.js";
import { serializeSermon } from "../core/serialize.js";
import { $ } from "../dom.js";
import { hooks } from "../lazy.js";
import { MSG, desktop } from "../messages.js";
import { S, activate, takenIds } from "../state.js";

/* ---------- 12. View: Novo sermão ---------- */

async function createSermon(e) {
  e.preventDefault();
  const title = $("newTitle").value.trim();
  if (title === "") {
    $("newTitleError").textContent = MSG.titleRequired;
    $("newTitle").focus();
    return;
  }
  const sermon = createEmptySermon(title, takenIds());
  if (desktop) {
    // on the desktop every sermon is a file from the start: it is written to the sermons folder before the editor opens
    if (S.working.dirty && !window.confirm(MSG.unsaved(S.working.sermon.title))) return;
    let result = null;
    try {
      result = await desktop.library.save({ text: serializeSermon(sermon), title: sermon.title.trim() || sermon.id });
    } catch (error) {
      result = null;
    }
    if (!result || !result.ok) {
      $("newTitleError").textContent = MSG.folderSaveFailed;
      return;
    }
    S.working.dirty = false; // the confirm above already covered the unsaved edits
    await hooks.desktopRefreshList?.();
  }
  if (!activate(sermon, true)) return;
  resetNewForm();
  location.hash = "#/editar";
}

function resetNewForm() {
  $("newTitle").value = "";
  $("newTitleError").textContent = "";
}

// Other chunks reach these through the hooks registry (lazy.js).
Object.assign(hooks, { createSermon, resetNewForm });

