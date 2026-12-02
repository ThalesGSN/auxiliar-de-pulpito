// Lighthouse app UI: features/prompt-view.
import { aiLink, buildPrompt } from "../core/prompt.js";
import { parseDurationInput } from "../core/time.js";
import { $ } from "../dom.js";
import { hooks } from "../lazy.js";
import { MSG } from "../messages.js";

/* ---------- 10. View: Gerar slides com IA ---------- */

/** The prompt block exists twice (the page and the new-sermon dialog); `ids` names the elements of the one in use. */
export const PAGE_IDS = { minutes: "promptMinutes", hint: "promptMinutesHint", text: "promptText", status: "promptCopyStatus" };

export function fillPrompt(ids) {
  const raw = $(ids.minutes).value.trim();
  const total = parseDurationInput(raw);
  $(ids.hint).textContent = raw === "" ? MSG.durationEmpty : total === null ? MSG.durationInvalid : MSG.duration(total);
  $(ids.text).value = buildPrompt({ totalMinutes: total });
}

const refreshPrompt = () => fillPrompt(PAGE_IDS);

/** Clipboard API first; then select the text and try the legacy copy command; else leave it selected. */
export async function copyPromptOf(ids) {
  const field = $(ids.text);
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
  $(ids.status).textContent = copied ? MSG.copied : MSG.copyFailed;
  return copied;
}

/** Copy the prompt (the fallback for chatbots that ignore ?q=), then open the chatbot with it prefilled. The user sends it. */
export async function openInAiOf(providerId, ids) {
  const link = aiLink(providerId, $(ids.text).value);
  if (!link) return;
  // Open first, inside the click's user gesture, so popup blockers allow it.
  window.open(link.url, "_blank", "noopener,noreferrer");
  const copied = await copyPromptOf(ids);
  if (copied) $(ids.status).textContent = link.prefilled ? MSG.openedPrefilled : MSG.openedCopied;
}

const copyPrompt = () => copyPromptOf(PAGE_IDS);
const openInAi = (providerId) => openInAiOf(providerId, PAGE_IDS);

// Other chunks reach these through the hooks registry (lazy.js).
Object.assign(hooks, { copyPrompt, copyPromptOf, fillPrompt, openInAi, openInAiOf, refreshPrompt });

