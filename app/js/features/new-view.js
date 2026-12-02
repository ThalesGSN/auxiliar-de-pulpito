// Lighthouse app UI: features/new-view.
import { createEmptySermon } from "../core/ids.js";
import { $, on } from "../dom.js";
import { callLazy, hooks } from "../lazy.js";
import { activate, takenIds } from "../state.js";

/* ---------- 12. Novo sermão: an empty sermon in the editor, behind a window that cannot be dismissed ---------- */

const IDS = { minutes: "npMinutes", hint: "npMinutesHint", text: "npText", status: "npCopyStatus" };
let bound = false;

function showStep(step) {
  $("ndChoose").hidden = step !== "choose";
  $("ndAiStep").hidden = step !== "ai";
  if (step === "ai") callLazy("prompt", "fillPrompt", IDS);
  $(step === "ai" ? "ndAiTitle" : "newDialogTitle").focus({ preventScroll: true });
}

function finish() {
  const dialog = $("newDialog");
  if (dialog.open) dialog.close();
  hooks.refreshEditor?.();
  const title = $("edTitle");
  if (title && title.value === "") title.focus({ preventScroll: true });
}

async function loadJson() {
  const outcome = await callLazy("library", "importSermonText", $("npJson").value, $("npResult"));
  if (!outcome || outcome.state === "error" || outcome.state === "cancelled") return;
  // the import box also offers "Ir para a apresentação"; here the user stays in the editor
  $("npResult").querySelector(".import-go")?.remove();
  if (outcome.warnings.length === 0 && !outcome.saveFailed) finish();
  else $("npContinue").hidden = false; // warnings are read first, then the user moves on
}

function bind() {
  bound = true;
  const dialog = $("newDialog");
  // Not dismissable: Escape is swallowed, and the dialog has no close button and no backdrop click.
  on(dialog, "cancel", (e) => e.preventDefault());
  on($("ndBlank"), "click", finish);
  on($("ndAi"), "click", () => showStep("ai"));
  on($("ndBack"), "click", () => showStep("choose"));
  on($("npMinutes"), "input", () => callLazy("prompt", "fillPrompt", IDS));
  on($("npCopy"), "click", () => callLazy("prompt", "copyPromptOf", IDS));
  for (const button of document.querySelectorAll("#npAi [data-ai]")) on(button, "click", () => callLazy("prompt", "openInAiOf", button.dataset.ai, IDS));
  on($("npLoad"), "click", loadJson);
  on($("npContinue"), "click", finish);
  // leaving the editor by any route (the browser's back button, a link) closes the window
  on(window, "hashchange", () => {
    if (dialog.open && location.hash !== "#/editar" && location.hash !== "#/novo") dialog.close();
  });
}

function resetDialog() {
  $("npMinutes").value = "";
  $("npJson").value = "";
  $("npResult").replaceChildren();
  $("npResult").dataset.state = "";
  $("npCopyStatus").textContent = "";
  $("npContinue").hidden = true;
}

/** Route "#/novo": makes an empty sermon current (asking first about unsaved edits), shows the editor and asks how to start. */
function startNewSermon() {
  if (!bound) bind();
  if (!activate(createEmptySermon("", takenIds()), true)) {
    location.replace("#/");
    return;
  }
  resetDialog();
  location.replace("#/editar");
  const dialog = $("newDialog");
  if (!dialog.open) dialog.showModal();
  showStep("choose");
}

// Other chunks reach these through the hooks registry (lazy.js).
Object.assign(hooks, { startNewSermon });
