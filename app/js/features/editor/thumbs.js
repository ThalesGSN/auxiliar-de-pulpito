// Lighthouse app UI: features/editor/thumbs.
import { LIMITS } from "../../core/constants.js";
import { t } from "../../core/locale.js";
import { formatMinutes } from "../../core/time.js";
import { $, el } from "../../dom.js";
import { S, slides } from "../../state.js";
import { renderSlideArea, staticSlide } from "./canvas.js";
import { quietly, thumbEl, thumbList, wide } from "./index.js";
import { closeMenu } from "./menu.js";

/* 14.8 Thumbnails */

function thumbCaption(slide) {
  return slide.type === "cover" ? t("common.cover") : slide.title || t("edit.thumb.untitled");
}

function thumbLabel(slide, k) {
  if (slide.type === "cover") return t("edit.thumb.cover", { title: S.working.sermon.title });
  return `Slide ${k}: ${slide.title || t("edit.thumb.untitled")}` + (slide.minutes ? `, ${formatMinutes(slide.minutes)}` : "");
}

/** Fills (or refreshes) a thumbnail with the slide at index k. */
function fillThumb(li, slide, k) {
  li.dataset.type = slide.type;
  li.setAttribute("aria-label", thumbLabel(slide, k));
  li.querySelector(".ed-thumb-view").replaceChildren(el("div", { class: "ed-frame" }, staticSlide(slide)));
  li.querySelector(".ed-thumb-title").textContent = thumbCaption(slide);
  li.querySelector(".ed-thumb-time").textContent = slide.type !== "cover" && slide.minutes ? formatMinutes(slide.minutes) : "";
}

export function buildThumb(slide, k) {
  const li = el(
    "li", { class: "ed-thumb", role: "option", "data-index": k, tabindex: "-1", "aria-selected": "false" },
    el("span", { class: "ed-thumb-num", "aria-hidden": "true" }),
    el("div", { class: "ed-thumb-view", "aria-hidden": "true", inert: true }),
    el("span", { class: "ed-thumb-caption" }, el("span", { class: "ed-thumb-title" }), el("span", { class: "ed-thumb-time" })),
    slide.type !== "cover" && el("button", { type: "button", class: "ed-thumb-menu", tabindex: "-1", "aria-haspopup": "menu" }, "⋯"),
    el("button", { type: "button", class: "ed-insert", tabindex: "-1" }, "+")
  );
  fillThumb(li, slide, k);
  return li;
}

/** Re-numbers every thumbnail (index, number, names) and marks the selected one; cheap enough to run after any structural change. */
export function renumberThumbs() {
  [...thumbList().children].forEach((li, k) => {
    const slide = slides()[k];
    li.dataset.index = String(k);
    li.querySelector(".ed-thumb-num").textContent = k === 0 ? "" : String(k);
    li.setAttribute("aria-label", thumbLabel(slide, k));
    const menu = li.querySelector(".ed-thumb-menu");
    if (menu) menu.setAttribute("aria-label", t("edit.thumb.options", { k }));
    const insert = li.querySelector(".ed-insert");
    insert.dataset.after = String(k);
    insert.setAttribute("aria-label", k === 0 ? t("edit.thumb.addAfterCover") : t("edit.thumb.addAfter", { k }));
    const on = k === S.selected;
    li.setAttribute("aria-selected", String(on));
    li.classList.toggle("ed-selected", on);
    li.tabIndex = on ? 0 : -1;
  });
  $("edEmpty").hidden = slides().length > 1;
  $("btnAddSlide").disabled = slides().length >= LIMITS.maxSlides;
}

export function renderThumbs() {
  const rail = $("edRail");
  const { scrollTop, scrollLeft } = rail;
  quietly(() => thumbList().replaceChildren(...slides().map(buildThumb)));
  renumberThumbs();
  rail.scrollTop = scrollTop;
  rail.scrollLeft = scrollLeft;
  thumbList().setAttribute("aria-orientation", wide() ? "vertical" : "horizontal");
}

export function refreshThumb(k) {
  const li = thumbEl(k);
  if (li && slides()[k]) fillThumb(li, slides()[k], k);
}

export function focusSelectedThumb(focus = true) {
  const li = thumbEl(S.selected);
  if (li && focus) li.focus({ preventScroll: true });
  if (li) li.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** Selects the slide at index k: thumbnails, slide bar, canvas and notes. */
export function selectSlide(k, { focus = false } = {}) {
  S.selected = Math.max(0, Math.min(k, slides().length - 1));
  closeMenu();
  renumberThumbs();
  renderSlideArea();
  if (focus) focusSelectedThumb();
}
