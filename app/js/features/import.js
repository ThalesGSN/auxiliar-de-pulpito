// Lighthouse app UI: features/import.
import { LIMITS } from "../core/constants.js";
import { resolveIdCollision } from "../core/ids.js";
import { t } from "../core/locale.js";
import { isExampleSermon, readSermonText, serializeSermon } from "../core/serialize.js";
import { readLibrary } from "../core/storage.js";
import { appendNodes, el, inPresenter, on } from "../dom.js";
import { hooks } from "../lazy.js";
import { MSG, desktop } from "../messages.js";
import { S, activate, freshExample } from "../state.js";
import { closeLibrary } from "./library.js";

/* ---------- 8. Import: result component and pipeline ---------- */

const ISSUE_LIST_CAP = 50;

function issueList(kind, issues) {
  const items = issues.slice(0, ISSUE_LIST_CAP).map((issue) => el("li", null, issue.message));
  if (issues.length > ISSUE_LIST_CAP) items.push(el("li", null, MSG.moreIssues(issues.length - ISSUE_LIST_CAP, kind)));
  return el("ul", { class: `import-issues ${kind}` }, items);
}

/** outcome: { state: "error", errors } | { state: "success", sermon, warnings, saveFailed } | { state: "cancelled" } */
export function showImportResult(container, outcome) {
  container.dataset.state = outcome.state;
  container.replaceChildren();
  if (outcome.state === "cancelled") {
    appendNodes(container, [el("p", { class: "import-summary" }, MSG.importCancelled)]);
  } else if (outcome.state === "error") {
    appendNodes(container, [el("p", { class: "import-summary" }, MSG.importFailed), issueList("errors", outcome.errors)]);
  } else {
    const present = el("button", { class: "import-go primary", type: "button" }, t("new.goToPresentation"));
    on(present, "click", () => {
      if (inPresenter()) closeLibrary();
      else location.hash = "#/";
    });
    appendNodes(container, [
      el("p", { class: "import-summary" }, MSG.importLoaded(outcome.sermon.title, outcome.sermon.slides.length - 1)),
      outcome.saveFailed && el("p", { class: "import-save-failed" }, MSG.workingSaveFailed),
      outcome.warnings.length > 0 && [el("p", { class: "import-warnings-title" }, t("import.warnings")), issueList("warnings", outcome.warnings)],
      present,
    ]);
  }
}

/** Reads sermon text (pasted or from a file), resolves id collisions, activates it and reports in `container`. */
export async function importSermonText(text, container, folderSermons = []) {
  const read = readSermonText(text);
  if (!read.ok) return showImportResult(container, { state: "error", errors: read.errors });
  const known = new Set([S.working.sermon.id, ...folderSermons.map((sermon) => sermon.id)]);
  // The example is only an id until it is needed; a sermon that claims its id is compared with the real one (a copy of the example is not a clash).
  const example = read.sermon.id === S.example.id ? await freshExample() : S.example;
  const holders = [example, S.otherExample, S.working.sermon, ...folderSermons, ...(desktop ? S.desktopEntries.flatMap((entry) => (entry.id && !known.has(entry.id) ? [{ id: entry.id }] : [])) : readLibrary(S.storage).map((entry) => entry.sermon))];
  const { sermon, warning } = resolveIdCollision(read.sermon, holders);
  const written = activate(sermon, warning !== null);
  if (!written) return showImportResult(container, { state: "cancelled" });
  if (desktop && !isExampleSermon(sermon)) {
    // an imported sermon becomes a file in the sermons folder at once
    desktop.library.save({ text: serializeSermon(sermon), title: sermon.title.trim() || sermon.id }).then(hooks.desktopRefreshList).catch(() => {});
  }
  const warnings = warning ? [...read.warnings, warning] : read.warnings;
  const outcome = { state: "success", sermon, warnings, saveFailed: !written.ok };
  showImportResult(container, outcome);
  return outcome;
}

export const importFailure = (container, code, message) =>
  showImportResult(container, { state: "error", errors: [{ level: "error", code, path: "", slide: null, message }] });

async function importFile(file, container) {
  const failure = (code, message) => importFailure(container, code, message);
  if (file.size > LIMITS.maxFileBytes) return failure("file-too-large", MSG.fileTooLarge);
  let text;
  try {
    text = await file.text();
  } catch (e) {
    return failure("file-read", MSG.fileRead);
  }
  await importSermonText(text, container);
}

// Other chunks reach these through the hooks registry (lazy.js).
Object.assign(hooks, { importFailure, importFile, importSermonText, showImportResult });

