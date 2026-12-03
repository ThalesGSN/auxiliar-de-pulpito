// Lighthouse app UI: features/editor/canvas.
import { LIMITS } from "../../core/constants.js";
import { stepMinutes as coreStepMinutes } from "../../core/editor-ops.js";
import { pointText } from "../../core/helpers.js";
import { t } from "../../core/locale.js";
import { isExampleSermon } from "../../core/serialize.js";
import { coverLabelLine, estimatedMinutes, formatMinutes, parseMinutesInput, slideLabelLine } from "../../core/time.js";
import { $, el, inlineElement, on } from "../../dom.js";
import { S, slides } from "../../state.js";
import { barPreviewNode } from "./design.js";
import { appendVerses, field } from "./fields.js";
import { LAYOUT_NAMES, edSlide, edit, formatTime, labelTimeText, quietly } from "./index.js";
import { closeContextEditor, itemButton } from "./item.js";
import { renderNotes } from "./notes.js";

/* 14.6 What a slide looks like (static, for thumbnails) and the editable canvas */

/** The slide as the presenter draws it, without ids, h1 or any control. */
export function staticSlide(slide) {
  const sermon = S.working.sermon;
  if (slide.type === "cover") {
    return el(
      "section", { class: "slide capa" },
      isExampleSermon(sermon) && el("p", { class: "exemplo" }, t("common.exampleSermon")),
      el("div", { class: "rotulo" }, coverLabelLine(sermon)),
      el("div", { class: "titulo" }, sermon.title)
    );
  }
  if (slide.type === "reading") {
    const { reference, version, verses } = sermon.reading;
    const text = el("div", { class: "texto" });
    appendVerses(text, verses);
    return el(
      "section", { class: "slide leitura" },
      el("div", { class: "head" }, el("div", { class: "rotulo" }, slideLabelLine(slide)), el("div", { class: "titulo" }, reference, el("span", { class: "versao" }, version))),
      verses.length > 0 && text
    );
  }
  const line = slideLabelLine(slide);
  return el(
    "section", { class: "slide" },
    line && el("div", { class: "rotulo" }, line),
    inlineElement("div", { class: "titulo" }, slide.title),
    slide.points.length > 0 && el("ul", { class: "topicos" }, slide.points.map((point) => inlineElement("li", null, pointText(point))))
  );
}

/** One row of the item list: the editable text and the button for its context and note. */
export function pointNode(j) {
  const points = edSlide().points;
  const ghost = points.length === 0;
  const node = field("point", { k: S.selected, j: ghost ? -1 : j }, { className: ghost ? "ed-point ed-ghost" : "ed-point", ghost });
  return el("li", { class: "ed-point-row" }, node, itemButton(ghost ? 0 : j));
}

export function renderPoints() {
  const list = $("edPoints");
  if (!list) return;
  const points = edSlide().points;
  closeContextEditor();
  quietly(() => {
    list.replaceChildren(...(points.length === 0 ? [pointNode(0)] : points.map((point, j) => pointNode(j))));
  });
  refreshPointsControls();
}

export function refreshPointsControls() {
  const add = $("edAddPoint");
  if (add) add.disabled = edSlide().points.length >= LIMITS.maxPoints;
}

function labelLine(slide) {
  return el(
    "div", { class: "rotulo" },
    field("label", { k: S.selected }, { tag: "span", id: "edLabel" }),
    el("span", { class: "ed-label-time" }, labelTimeText(slide))
  );
}

/** The slide on the canvas: the same markup as the presenter, with every text editable in place. */
function canvasSlide(slide) {
  const sermon = S.working.sermon;
  if (slide.type === "cover") {
    const estimate = (sermon.passage === "" ? "" : " · ") + t("time.estimated") + formatMinutes(estimatedMinutes(sermon));
    return el(
      "section", { class: "slide capa" },
      isExampleSermon(sermon) && el("p", { class: "exemplo" }, t("common.exampleSermon")),
      barPreviewNode(),
      el("div", { class: "rotulo" }, field("passage", { k: 0 }, { tag: "span", id: "edPassage" }), el("span", { class: "ed-cover-estimate" }, estimate)),
      field("title", { k: 0 }, { id: "edCoverTitle", className: "titulo" })
    );
  }
  if (slide.type === "reading") {
    return el(
      "section", { class: "slide leitura" },
      el(
        "div", { class: "head" }, labelLine(slide),
        el(
          "div", { class: "titulo" },
          field("reference", { k: S.selected }, { tag: "span", id: "edReadingRef" }),
          field("version", { k: S.selected }, { tag: "span", id: "edReadingVersion", className: "versao" })
        )
      ),
      field("verses", { k: S.selected }, { id: "edVerses", className: "texto" })
    );
  }
  const add = el("button", { type: "button", id: "edAddPoint", "aria-label": t("edit.reminder.add") }, "+");
  const list = el("ul", { class: "topicos", id: "edPoints" });
  const section = el("section", { class: "slide" }, labelLine(slide), field("slideTitle", { k: S.selected }, { id: "edSlideTitle", className: "titulo" }), list, add);
  list.append(...(slide.points.length === 0 ? [pointNode(0)] : slide.points.map((point, j) => pointNode(j))));
  return section;
}

export function renderCanvas() {
  const slide = edSlide();
  const canvas = $("edCanvas");
  closeContextEditor();
  quietly(() => {
    canvas.replaceChildren(el("div", { class: "ed-stage" }, el("div", { class: "ed-frame" }, canvasSlide(slide))));
  });
  canvas.dataset.index = String(S.selected);
  canvas.dataset.type = slide.type;
  refreshPointsControls();
  fitCanvas();
}

/** The canvas frame is 1280 x 800 and scaled to the width of its column (narrow screens show the phone layout unscaled). */
export function fitCanvas() {
  const stage = document.querySelector("#edCanvas .ed-stage");
  if (!stage || stage.clientWidth === 0) return;
  $("edCanvas").style.setProperty("--ed-scale", String(stage.clientWidth / 1280));
}

/* 14.7 Slide bar and time */

export function refreshSlideBar() {
  const slide = edSlide();
  const cover = slide.type === "cover";
  $("edSlideName").textContent = cover ? t("common.cover") : t("edit.slideCounter", { k: S.selected, n: slides().length - 1 });
  const layout = $("edLayout");
  layout.hidden = cover;
  if (!cover) layout.textContent = `Layout: ${LAYOUT_NAMES[slide.type]}`;
  for (const id of ["edDuplicate", "edDelete"]) $(id).hidden = cover;
  $("edDuplicate").disabled = slides().length >= LIMITS.maxSlides;
  document.querySelector("#edSlideBar .ed-time").hidden = cover;
  refreshMinutes(true);
}

/** The stepper state, and (unless it is being typed in) the minutes field. */
export function refreshMinutes(force = false) {
  const slide = edSlide();
  if (!slide || slide.type === "cover") return;
  const input = $("edMinutes");
  if (force || document.activeElement !== input) input.value = slide.minutes ? formatTime(slide.minutes) : "";
  $("edMinutesDec").disabled = !slide.minutes;
  $("edMinutesInc").disabled = (slide.minutes || 0) >= LIMITS.maxMinutes;
}

function setMinutes(minutes, key) {
  const k = S.selected;
  edit((sermon) => {
    if (minutes === null) delete sermon.slides[k].minutes;
    else sermon.slides[k].minutes = minutes;
  }, { key: key ? `slide:${k}:minutes` : null });
}

function stepMinutes(direction) {
  const minutes = coreStepMinutes(edSlide().minutes, direction);
  setMinutes(minutes, false);
  const input = $("edMinutes");
  input.value = minutes === null ? "" : formatTime(minutes);
}

/** Typing "2,5" or "2.5": the text "2," counts as 2 while the next digit is on its way. */
function typedMinutes(text) {
  return parseMinutesInput(/^\s*\d+[.,]\s*$/.test(text) ? text.replace(/[.,]\s*$/, "") : text);
}

export function bindTime() {
  const input = $("edMinutes");
  on($("edMinutesDec"), "click", () => stepMinutes(-1));
  on($("edMinutesInc"), "click", () => stepMinutes(1));
  on(input, "beforeinput", (e) => {
    if (e.inputType === "insertText" && e.data && !/^[\d.,]+$/.test(e.data)) e.preventDefault();
  });
  on(input, "input", () => setMinutes(typedMinutes(input.value), true));
  on(input, "keydown", (e) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      stepMinutes(e.key === "ArrowUp" ? 1 : -1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      refreshMinutes(true);
    }
  });
  on(input, "blur", () => refreshMinutes(true));
}

export function renderSlideArea() {
  refreshSlideBar();
  renderCanvas();
  renderNotes();
}
