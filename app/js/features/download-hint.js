// Lighthouse app UI: features/download-hint.
import { $, on } from "../dom.js";
import { hooks } from "../lazy.js";
import { DOWNLOAD_HINT_KEY, S } from "../state.js";

/** Web only: a small, non-modal note that the desktop app exists (main.js loads this chunk 1.5 s after start, unless the note was dismissed for good). "Close for now" lasts until the next visit; "Don't show again" is remembered. */
function initDownloadHint() {
  const dialog = $("downloadHint");
  on($("btnDownloadHintOnce"), "click", () => dialog.close());
  on($("btnDownloadHintForever"), "click", () => {
    try {
      S.storage.setItem(DOWNLOAD_HINT_KEY, "hidden");
    } catch (e) {
      /* kept only for this visit */
    }
    dialog.close();
  });
  if (!dialog.open) dialog.show();
}

// Other chunks reach these through the hooks registry (lazy.js).
Object.assign(hooks, { initDownloadHint });

