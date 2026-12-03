// Lighthouse app UI: presenter/context. An item's context popover and its link to a note.
import { pointContext, pointNote, pointText } from "../core/helpers.js";
import { t } from "../core/locale.js";
import { $, body, el, inlineElement, on, renderInline } from "../dom.js";

const HIDE_DELAY = 200; // time for the pointer to travel from the item into the popover
const GAP = 8;

let popover = null;
let open = null; // { wrapper, trigger, clicked }
let hideTimer = 0;

export function hideContext() {
  clearTimeout(hideTimer);
  if (!open) return false;
  open.trigger.removeAttribute("aria-describedby");
  open = null;
  popover.hidden = true;
  return true;
}

const keepContext = () => clearTimeout(hideTimer);
function hideSoon() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(hideContext, HIDE_DELAY);
}

function createPopover() {
  popover = el("div", { class: "item-pop", id: "itemPopover", role: "tooltip", hidden: true });
  on(popover, "pointerenter", keepContext);
  on(popover, "pointerleave", (e) => e.pointerType === "mouse" && hideSoon());
  // A tap or click anywhere else closes it.
  on(document, "pointerdown", (e) => {
    if (open && !popover.contains(e.target) && !open.wrapper.contains(e.target)) hideContext();
  });
  body.appendChild(popover);
}

/** Below the item, else above it; always inside the viewport (and left of a pinned panel). */
function place(anchor) {
  const rect = anchor.getBoundingClientRect();
  const right = $("stage").getBoundingClientRect().right;
  popover.style.maxWidth = `${Math.min(640, right - 2 * GAP)}px`;
  popover.style.left = "0px";
  popover.style.top = "0px";
  const width = popover.offsetWidth;
  const height = popover.offsetHeight;
  let top = rect.bottom + GAP;
  if (top + height > innerHeight - GAP) top = rect.top - GAP - height;
  popover.style.left = `${Math.max(GAP, Math.min(rect.left, right - width - GAP))}px`;
  popover.style.top = `${Math.max(GAP, Math.min(top, innerHeight - height - GAP))}px`;
}

function show(wrapper, trigger, context, clicked = false) {
  if (!popover) createPopover();
  keepContext();
  if (open?.wrapper === wrapper) {
    open.clicked ||= clicked;
    return;
  }
  hideContext();
  popover.replaceChildren();
  renderInline(popover, context);
  popover.hidden = false;
  popover.scrollTop = 0;
  open = { wrapper, trigger, clicked };
  trigger.setAttribute("aria-describedby", popover.id);
  place(wrapper);
}

function bindContext(wrapper, trigger, mark, context) {
  on(wrapper, "pointerenter", (e) => e.pointerType === "mouse" && show(wrapper, trigger, context));
  on(wrapper, "pointerleave", (e) => e.pointerType === "mouse" && hideSoon());
  // keyboard focus only: a tap or click that happens to focus a button is not a request for the context
  on(wrapper, "focusin", (e) => e.target.matches(":focus-visible") && show(wrapper, trigger, context));
  on(wrapper, "focusout", (e) => {
    if (!wrapper.contains(e.relatedTarget) && !popover?.contains(e.relatedTarget)) hideContext();
  });
  on(mark, "click", () => {
    if (open?.wrapper === wrapper && open.clicked) hideContext();
    else show(wrapper, trigger, context, true);
  });
}

/** A mouse press must not leave the button focused: Space and Enter would then press it instead of moving on. */
const keepFocusOut = (button) => on(button, "mousedown", (e) => e.preventDefault());

/** One `li` of an item slide. An item without context or link is exactly a plain `li`. */
export function itemNode(point, follow) {
  const text = pointText(point);
  const context = pointContext(point);
  const note = pointNote(point);
  if (!context && !note) return inlineElement("li", null, text);
  const wrapper = el("span", { class: "item-body" });
  let link = null;
  if (note) {
    link = inlineElement("button", { type: "button", class: "item-link", "data-link": note }, text);
    keepFocusOut(link);
    on(link, "click", () => {
      hideContext();
      follow(note);
    });
    wrapper.appendChild(link);
  } else renderInline(wrapper, text);
  if (context) {
    // with a link, the link is the one tab stop; without it, the marker is
    const mark = el("button", { type: "button", class: "item-mark", "aria-label": t("present.item.showContext"), tabindex: link ? "-1" : null }, "i");
    keepFocusOut(mark);
    wrapper.append(" ", mark);
    bindContext(wrapper, link || mark, mark, context);
  }
  return el("li", null, wrapper);
}
