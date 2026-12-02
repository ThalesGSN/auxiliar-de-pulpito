// Lighthouse app UI: features/prompt-view.
import { aiLink, buildPrompt } from "../core/prompt.js";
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
  return copied;
}

/** Copy the prompt (the fallback for chatbots that ignore ?q=), then open the chatbot with it prefilled. The user sends it. */
async function openInAi(providerId) {
  const link = aiLink(providerId, $("promptText").value);
  if (!link) return;
  // Open first, inside the click's user gesture, so popup blockers allow it.
  window.open(link.url, "_blank", "noopener,noreferrer");
  const copied = await copyPrompt();
  if (copied) $("promptCopyStatus").textContent = link.prefilled ? MSG.openedPrefilled : MSG.openedCopied;
}

// Other chunks reach these through the hooks registry (lazy.js).
Object.assign(hooks, { copyPrompt, openInAi, refreshPrompt });

