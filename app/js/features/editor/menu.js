// Lighthouse app UI: features/editor/menu.
import { t } from "../../core/locale.js";
import { $, el, on } from "../../dom.js";
import { hooks } from "../../lazy.js";
import { S } from "../../state.js";
import { focusSelectedThumb } from "./thumbs.js";

export const menuOpen = () => S.menuState !== null;

export function openMenu({ anchor, returnTo = anchor, items, onPick }) {
  closeMenu();
  const menu = $("edMenu");
  menu.replaceChildren();
  for (const item of items) {
    menu.appendChild(
      el("button", {
        type: "button", role: item.radio ? "menuitemradio" : "menuitem", "data-action": item.action, tabindex: "-1",
        "aria-checked": item.radio ? String(item.checked === true) : null, disabled: item.disabled === true, "aria-disabled": item.disabled ? "true" : null,
      }, item.label ?? t(item.text))
    );
  }
  menu.hidden = false;
  S.menuState = { anchor, returnTo, onPick };
  if (anchor.setAttribute && anchor.hasAttribute("aria-haspopup")) anchor.setAttribute("aria-expanded", "true");
  placeMenu(menu, anchor);
  const first = menu.querySelector("button:not(:disabled)");
  if (first) first.focus({ preventScroll: true });
}

function placeMenu(menu, anchor) {
  const rect = anchor.getBoundingClientRect();
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  let left = Math.min(rect.left, innerWidth - width - 8);
  let top = rect.bottom + 4;
  if (top + height > innerHeight - 8) top = Math.max(8, rect.top - height - 4);
  menu.style.left = `${Math.max(8, left)}px`;
  menu.style.top = `${top}px`;
}

/** Closes the menu; with `focus` the focus returns to the element that opened it. */
export function closeMenu({ focus = false } = {}) {
  if (!S.menuState) return;
  const { anchor, returnTo } = S.menuState;
  S.menuState = null;
  const menu = $("edMenu");
  menu.hidden = true;
  menu.replaceChildren();
  if (anchor.removeAttribute) anchor.removeAttribute("aria-expanded");
  if (anchor.hasAttribute && anchor.hasAttribute("aria-haspopup")) anchor.setAttribute("aria-expanded", "false");
  if (focus && returnTo && returnTo.isConnected) returnTo.focus({ preventScroll: true });
}

export function menuKey(e) {
  const buttons = [...$("edMenu").querySelectorAll("button:not(:disabled)")];
  const at = buttons.indexOf(document.activeElement);
  const go = (k) => {
    e.preventDefault();
    if (buttons.length) buttons[(k + buttons.length) % buttons.length].focus({ preventScroll: true });
  };
  if (e.key === "ArrowDown") go(at + 1);
  else if (e.key === "ArrowUp") go(at < 0 ? buttons.length - 1 : at - 1);
  else if (e.key === "Home") go(0);
  else if (e.key === "End") go(buttons.length - 1);
  else if (e.key === "Tab") {
    e.preventDefault();
    closeMenu({ focus: true });
  }
}

function pickMenuItem(button) {
  const { onPick, returnTo } = S.menuState;
  closeMenu();
  onPick(button.dataset.action);
  const active = document.activeElement;
  if (!active || active === document.body || !active.isConnected) {
    if (returnTo && returnTo.isConnected) returnTo.focus({ preventScroll: true });
    else focusSelectedThumb();
  }
}

export function bindMenu() {
  const menu = $("edMenu");
  on(menu, "click", (e) => {
    const button = e.target.closest("button[data-action]");
    if (button && !button.disabled && S.menuState) pickMenuItem(button);
  });
  on(document, "pointerdown", (e) => {
    if (!S.menuState || menu.contains(e.target)) return;
    const { anchor } = S.menuState;
    if (!(anchor.tagName === "BUTTON" && anchor.contains(e.target))) closeMenu();
  });
}

// Other chunks reach these through the hooks registry (lazy.js).
Object.assign(hooks, { closeMenu });

