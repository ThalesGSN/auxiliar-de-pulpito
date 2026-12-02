// Lighthouse app UI: features/save.
import { exportFilename, isExampleSermon, serializeSermon } from "../core/serialize.js";
import { librarySave } from "../core/storage.js";
import { body, el } from "../dom.js";
import { hooks } from "../lazy.js";
import { MSG, desktop } from "../messages.js";
import { S, saveWorking, showStatus } from "../state.js";
import { renderLibrary } from "./library.js";

/* ---------- 9. Saving: library and files ---------- */

function saveToLibrary(status) {
  if (desktop) return hooks.desktopSaveToLibrary?.(status);
  if (isExampleSermon(S.working.sermon)) {
    status.textContent = MSG.exampleNotSaved;
    return;
  }
  if (!librarySave(S.storage, S.working.sermon, Date.now()).ok) {
    status.textContent = MSG.librarySaveFailed;
    return;
  }
  S.working.dirty = false;
  showStatus(status, MSG.saved, saveWorking());
  renderLibrary();
}

function exportWorking(status) {
  if (desktop) return hooks.desktopExport?.(status);
  const filename = exportFilename(S.working.sermon);
  const url = URL.createObjectURL(new Blob([serializeSermon(S.working.sermon)], { type: "application/octet-stream" }));
  const link = el("a", { href: url, download: filename });
  body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  S.working.dirty = false;
  showStatus(status, MSG.exported(filename), saveWorking());
  renderLibrary();
}

// Other chunks reach these through the hooks registry (lazy.js).
Object.assign(hooks, { exportWorking, saveToLibrary });

