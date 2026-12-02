// Lighthouse app UI: features/editor/toast.
import { t } from "../../core/locale.js";
import { $, el, on } from "../../dom.js";
import { hooks } from "../../lazy.js";
import { applyHistory } from "./slide-ops.js";
import { focusSelectedThumb } from "./thumbs.js";

/* 14.3 Toast with Desfazer */

let toastTimer = null;

function armToast() {
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 6000);
}

export function showToast(text) {
  const root = $("edToast");
  root.replaceChildren(el("div", { class: "ed-toast-box" }, el("span", { class: "ed-toast-text" }, text), el("button", { type: "button", class: "ed-toast-undo" }, t("common.undo"))));
  root.dataset.state = "shown";
  armToast();
}

export function hideToast() {
  clearTimeout(toastTimer);
  const root = $("edToast");
  if (!root.firstChild) return;
  const hadFocus = root.contains(document.activeElement);
  root.replaceChildren();
  delete root.dataset.state;
  if (hadFocus) focusSelectedThumb();
}

export function bindToast() {
  const root = $("edToast");
  on(root, "click", (e) => {
    if (e.target.closest(".ed-toast-undo")) applyHistory(-1);
  });
  const pause = () => clearTimeout(toastTimer);
  const resume = (e) => {
    if (root.firstChild && !root.contains(e.relatedTarget)) armToast();
  };
  on(root, "mouseover", pause);
  on(root, "mouseout", resume);
  on(root, "focusin", pause);
  on(root, "focusout", resume);
}

// Other chunks reach these through the hooks registry (lazy.js).
Object.assign(hooks, { armToast, hideToast });

