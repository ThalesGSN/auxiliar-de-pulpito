// Lighthouse app UI: features/prompt-view.
import { buildPrompt } from "../core/prompt.js";
import { parseDurationInput } from "../core/time.js";
import { $ } from "../dom.js";
import { hooks } from "../lazy.js";
import { MSG } from "../messages.js";

/* ---------- 10. View: Gerar slides com IA ---------- */

function refreshPrompt() {
  const raw = $("promptMinutes").value.trim();
  const total = parseDurationInput(raw);
  $("promptMinutesHint").textContent = raw === "" ? MSG.durationEmpty : total === null ? MSG.durationInvalid : MSG.duration(total);
  $("promptText").value = buildPrompt({ totalMinutes: total });
}

/** Clipboard API first; then select the text and try the legacy copy command; else leave it selected. */
async function copyPrompt() {
  const field = $("promptText");
  let copied = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(field.value);
      copied = true;
    }
  } catch (e) {
    // rejected: fall back below
  }
  if (!copied) {
    field.focus();
    field.select();
    field.setSelectionRange(0, field.value.length);
    try {
      copied = document.execCommand("copy");
    } catch (e) {
      copied = false;
    }
  }
  $("promptCopyStatus").textContent = copied ? MSG.copied : MSG.copyFailed;
}

// Other chunks reach these through the hooks registry (lazy.js).
Object.assign(hooks, { copyPrompt, refreshPrompt });

