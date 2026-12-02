// Lighthouse app UI: features/editor/drag.
import { $, on } from "../../dom.js";
import { S, slides } from "../../state.js";
import { focusField } from "./fields.js";
import { reducedMotion, thumbList, wide } from "./index.js";
import { closeMenu } from "./menu.js";
import { addSlideAfter, deleteAt, moveSlideTo, openThumbMenu } from "./slide-ops.js";
import { selectSlide } from "./thumbs.js";

/* 14.14 Dragging thumbnails (pointer events: mouse, touch and pen) */

const DRAG = { mouse: 4, hold: 300, slop: 8, edge: 40, step: 12 };
let swallowClick = false;

const railAxis = () => (wide() ? "y" : "x");

function startPending(e) {
  S.lastPointer = e.pointerType;
  swallowClick = false;
  const li = e.target.closest("li.ed-thumb");
  if (!li || S.drag || e.target.closest("button") || (e.pointerType === "mouse" && e.button !== 0)) return;
  swallowClick = false;
  const from = Number(li.dataset.index);
  if (from === 0) return;
  const rail = $("edRail");
  S.drag = {
    phase: "pending", li, from, to: from, id: e.pointerId, type: e.pointerType, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY,
    scroll0: railAxis() === "y" ? rail.scrollTop : rail.scrollLeft, timer: null, frame: 0,
  };
  if (e.pointerType !== "mouse") S.drag.timer = setTimeout(activateDrag, DRAG.hold);
}

function activateDrag() {
  if (!S.drag || S.drag.phase !== "pending") return;
  closeMenu();
  S.drag.phase = "active";
  clearTimeout(S.drag.timer);
  swallowClick = true;
  try {
    S.drag.li.setPointerCapture(S.drag.id);
  } catch (e) {
    // the pointer is already gone: the next pointer event ends the drag
  }
  S.drag.li.classList.add("ed-dragging");
  $("edRail").dataset.dragging = "true";
  const indicator = $("edDropIndicator");
  indicator.style.transition = "none"; // it appears where it belongs, then glides between positions
  indicator.hidden = false;
  updateDrag();
  indicator.getBoundingClientRect();
  indicator.style.transition = "";
  S.drag.frame = requestAnimationFrame(autoScroll);
}

/** The position the dragged slide would take: 1 + the other slides whose middle is before the pointer. */
function dropTarget() {
  const axis = railAxis();
  const point = axis === "y" ? S.drag.y : S.drag.x;
  const others = [...thumbList().children].filter((li) => li !== S.drag.li && li.dataset.index !== "0");
  const before = others.filter((li) => {
    const r = li.getBoundingClientRect();
    return (axis === "y" ? r.top + r.height / 2 : r.left + r.width / 2) < point;
  });
  return { to: 1 + before.length, others };
}

function updateDrag() {
  const axis = railAxis();
  const rail = $("edRail");
  const scrolled = (axis === "y" ? rail.scrollTop : rail.scrollLeft) - S.drag.scroll0;
  const delta = (axis === "y" ? S.drag.y - S.drag.y0 : S.drag.x - S.drag.x0) + scrolled;
  S.drag.li.style.transform = axis === "y" ? `translateY(${delta}px)` : `translateX(${delta}px)`;
  const { to, others } = dropTarget();
  S.drag.to = to;
  const indicator = $("edDropIndicator");
  indicator.dataset.position = String(to);
  indicator.dataset.axis = axis;
  const box = rail.getBoundingClientRect();
  const following = others[to - 1];
  const edge = following || others[others.length - 1];
  if (!edge) return;
  const r = edge.getBoundingClientRect();
  if (axis === "y") indicator.style.top = `${(following ? r.top - 4 : r.bottom + 4) - box.top + rail.scrollTop - 1}px`;
  else indicator.style.left = `${(following ? r.left - 4 : r.right + 4) - box.left + rail.scrollLeft - 1}px`;
}

function autoScroll() {
  if (!S.drag || S.drag.phase !== "active") return;
  const axis = railAxis();
  const rail = $("edRail");
  const box = rail.getBoundingClientRect();
  const point = axis === "y" ? S.drag.y : S.drag.x;
  const [start, end] = axis === "y" ? [box.top, box.bottom] : [box.left, box.right];
  // Within 40 px of either end of the rail (a little beyond it counts too); the deeper into the band, the faster, up to 12 px a frame.
  const depth = (into) => Math.min(1, into / (DRAG.edge / 2));
  let step = 0;
  if (point >= start - DRAG.edge && point < start + DRAG.edge) step = -Math.ceil(DRAG.step * depth(start + DRAG.edge - point));
  else if (point > end - DRAG.edge && point <= end + DRAG.edge) step = Math.ceil(DRAG.step * depth(point - (end - DRAG.edge)));
  if (step !== 0) {
    if (axis === "y") rail.scrollTop += step;
    else rail.scrollLeft += step;
    updateDrag();
  }
  S.drag.frame = requestAnimationFrame(autoScroll);
}

export function endDrag(commit) {
  const d = S.drag;
  if (!d) return;
  S.drag = null;
  clearTimeout(d.timer);
  cancelAnimationFrame(d.frame);
  if (d.phase !== "active") return;
  try {
    d.li.releasePointerCapture(d.id);
  } catch (e) {
    // already released
  }
  $("edRail").removeAttribute("data-dragging");
  $("edDropIndicator").hidden = true;
  if (commit && d.to !== d.from) {
    moveSlideTo(d.from, d.to);
    return;
  }
  d.li.classList.remove("ed-dragging");
  if (reducedMotion()) {
    d.li.style.transform = "";
  } else {
    d.li.style.transition = "transform .18s var(--ease)";
    d.li.style.transform = "";
    on(d.li, "transitionend", () => {
      d.li.style.transition = "";
    }, { once: true });
  }
}

export function bindDrag() {
  const list = thumbList();
  on(list, "pointerdown", startPending);
  on(document, "pointerdown", () => {
    if (!S.drag) swallowClick = false; // a click is only swallowed right after a drag; a stale flag must not eat a later one
  }, true);
  on(document, "pointermove", (e) => {
    if (!S.drag || e.pointerId !== S.drag.id) return;
    S.drag.x = e.clientX;
    S.drag.y = e.clientY;
    if (S.drag.phase === "pending") {
      const moved = Math.hypot(e.clientX - S.drag.x0, e.clientY - S.drag.y0);
      if (S.drag.type === "mouse" ? moved >= DRAG.mouse : moved >= DRAG.slop) {
        if (S.drag.type === "mouse") activateDrag();
        else endDrag(false);
      }
    } else if (S.drag.phase === "active") {
      updateDrag();
    }
  });
  on(document, "pointerup", (e) => {
    if (S.drag && e.pointerId === S.drag.id) endDrag(true);
  });
  on(document, "pointercancel", (e) => {
    if (S.drag && e.pointerId === S.drag.id) endDrag(false);
  });
  on(document, "lostpointercapture", (e) => {
    if (S.drag && S.drag.phase === "active" && e.pointerId === S.drag.id) endDrag(false);
  });
  on($("edRail"), "touchmove", (e) => {
    if (S.drag && S.drag.phase === "active") e.preventDefault();
  }, { passive: false });
}

/* 14.15 Clicks and keys on the rail, the slide bar and the whole view */

export function onRailClick(e) {
  const insert = e.target.closest(".ed-insert");
  if (insert) return addSlideAfter(Number(insert.dataset.after));
  if (swallowClick) {
    swallowClick = false;
    return;
  }
  const menu = e.target.closest(".ed-thumb-menu");
  const li = e.target.closest("li.ed-thumb");
  if (!li) return;
  if (menu) {
    if (S.menuState && S.menuState.anchor === menu) return closeMenu({ focus: true });
    return openThumbMenu(menu, li);
  }
  const k = Number(li.dataset.index);
  if (k !== S.selected) selectSlide(k);
  li.focus({ preventScroll: true });
}

export function onThumbKey(e, li) {
  const k = Number(li.dataset.index);
  const last = slides().length - 1;
  const alt = e.altKey && !e.ctrlKey && !e.metaKey;
  const go = (to) => {
    e.preventDefault();
    selectSlide(Math.max(0, Math.min(to, last)), { focus: true });
  };
  if (alt && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    return moveSlideTo(k, k + (e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 1));
  }
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === "ArrowUp" || e.key === "ArrowLeft") go(k - 1);
  else if (e.key === "ArrowDown" || e.key === "ArrowRight") go(k + 1);
  else if (e.key === "Home") go(0);
  else if (e.key === "End") go(last);
  else if (e.key === "Enter" || e.key === "F2") {
    e.preventDefault();
    if (k !== S.selected) selectSlide(k);
    const first = $("edCoverTitle") || $("edSlideTitle") || $("edReadingRef");
    focusField(first, "end");
  } else if (e.key === "Delete" || e.key === "Backspace") {
    e.preventDefault();
    deleteAt(k);
  } else if ((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu") {
    e.preventDefault();
    openThumbMenu(li, li);
  }
}
