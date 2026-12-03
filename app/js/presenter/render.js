// Lighthouse app UI: presenter/render.
import { LIMITS } from "../core/constants.js";
import { pointContext, pointNote } from "../core/helpers.js";
import { t } from "../core/locale.js";
import { parseVerses } from "../core/markup.js";
import { isExampleSermon } from "../core/serialize.js";
import { writeReadingOverride } from "../core/storage.js";
import { coverLabelLine, slideLabelLine } from "../core/time.js";
import { fitSession } from "../core/timers.js";
import { $, appendNodes, body, el, inlineElement, on } from "../dom.js";
import { hooks } from "../lazy.js";
import { MSG, desktop } from "../messages.js";
import { END_SLIDE, S, currentSlide, saveWorking, slides } from "../state.js";
import { followNote, go, resetSession, setPanelOpen, startSession } from "./actions.js";
import { tick } from "./clock.js";
import { hideContext, itemNode } from "./context.js";

/* ---------- 5. Presenter: rendering ---------- */

const COVER_LINKS = [
  ["linkEdit", t("common.edit"), "#/editar"],
];

function keyboardHint() {
  const key = (name) => el("kbd", null, name);
  return el(
    "div", { class: "dica" },
    key("→"), " ", key(t("present.key.space")), t("present.hint.next"), key("←"), t("present.hint.back"), key("D"), t("present.hint.details"),
    key("T"), t("present.hint.timer"), key("F"), t("present.hint.pin"), el("br"),
    t("present.hint.touch")
  );
}

function coverSlide() {
  const sermon = S.working.sermon;
  const hasSlides = slides().length > 1;
  const start = el("button", { class: "start", id: "btnStart", disabled: !hasSlides }, S.session.started ? t("common.continue") : t("present.start"));
  on(start, "click", startSession);
  const reset = el("button", { id: "btnReset" }, t("present.startOver"));
  on(reset, "click", resetSession);
  const cover = el(
    "section", { class: "slide capa" },
    isExampleSermon(sermon) && el("p", { class: "exemplo", id: "exampleBadge" }, t("common.exampleSermon")),
    el("div", { class: "rotulo" }, coverLabelLine(sermon)),
    el("h1", { class: "titulo" }, sermon.title),
    start,
    !hasSlides && el("p", { class: "vazio", id: "noSlidesMsg" }, MSG.noSlides),
    S.session.started && el("div", { class: "aux" }, reset),
    el("nav", { class: "aux nav", id: "coverNav", "aria-label": t("present.moreOptions") }, COVER_LINKS.map(([id, text, href]) => el("a", { id, href }, text))),
    keyboardHint()
  );
  if (desktop) hooks.attachDndTip?.(cover);
  return cover;
}

function readingSlide(slide) {
  const { reference, version, verses } = S.working.sermon.reading;
  const hasText = verses.length > 0;
  const pasteLabel = version ? t("present.paste.titleVersion", { version }) : t("present.paste.title");
  if (hasText) {
    /* com o texto já colado, nada além dele: trocar o texto fica no editor */
    return el(
      "section", { class: "slide leitura" },
      el("div", { class: "head" }, el("div", { class: "rotulo" }, slideLabelLine(slide)), el("h1", { class: "titulo" }, reference, el("span", { class: "versao" }, version))),
      verseText(verses)
    );
  }
  const openPaste = el("button", { id: "btnEdit" }, pasteLabel);
  const paste = el("textarea", { id: "txtIn", placeholder: t("present.pasteTextHere") });
  const save = el("button", { class: "ok", id: "btnOk" }, t("common.save"));
  const cancel = el("button", { id: "btnCancel" }, t("common.cancel"));
  const error = el("p", { class: "erro", id: "pasteError", role: "alert", hidden: true });
  const form = el("div", { class: "colar", id: "colar" }, paste, error, el("div", { class: "acoes" }, save, cancel));
  on(openPaste, "click", () => {
    showPasteError(error, "");
    form.classList.add("on");
    paste.focus();
  });
  on(cancel, "click", () => {
    showPasteError(error, "");
    form.classList.remove("on");
  });
  on(save, "click", () => savePastedVerses(paste.value, error));
  const missing = el(
    "div", { class: "vazio" },
    version ? t("present.paste.missingVersion", { version }) : t("present.paste.missing"), el("br"), openPaste
  );
  return el(
    "section", { class: "slide leitura" },
    el("div", { class: "head" }, el("div", { class: "rotulo" }, slideLabelLine(slide)), el("h1", { class: "titulo" }, reference, el("span", { class: "versao" }, version))),
    missing,
    form
  );
}

/** Each verse number (sup) is glued to its text; verses are separated by a single space. */
function verseText(verses) {
  const text = el("div", { class: "texto", id: "texto" });
  verses.forEach((verse, k) => appendNodes(text, [el("sup", null, String(verse.n)), k < verses.length - 1 ? verse.text + " " : verse.text]));
  return text;
}

function itemSlide(slide) {
  const line = slideLabelLine(slide);
  return el(
    "section", { class: "slide" },
    line && el("div", { class: "rotulo" }, line),
    inlineElement("h1", { class: "titulo" }, slide.title),
    slide.points.length > 0 && el("ul", { class: "topicos" }, slide.points.map((point) => itemNode(point, followNote)))
  );
}

function blockNodes(block) {
  const nodes = [el("h3", null, block.label)];
  if (block.items) nodes.push(el("ol", null, block.items.map((item) => inlineElement("li", null, item))));
  if (block.text) nodes.push(inlineElement("p", null, block.text));
  if (block.paragraphs) nodes.push(block.paragraphs.map((paragraph) => inlineElement("p", null, paragraph)));
  return nodes;
}

/** The last slide: only the total timer stays on top, and a link goes back to the cover. */
function endSlide() {
  const title = S.working.sermon.title;
  const back = el("a", { class: "voltar-capa", id: "linkCover", href: "#/", title: t("present.backToCover") }, "← " + (title || t("present.backToCover")));
  on(back, "click", (e) => {
    e.preventDefault();
    go(0);
  });
  return el("section", { class: "slide fim", id: "endSlide" }, el("h1", { class: "titulo" }, t("present.end")), back);
}

function slideNode(slide) {
  if (slide === END_SLIDE) return endSlide();
  return slide.type === "cover" ? coverSlide() : slide.type === "reading" ? readingSlide(slide) : itemSlide(slide);
}

function renderPanel(slide) {
  $("panelTitle").textContent = slide.type === "cover" ? S.working.sermon.title : slide.title || "";
  const details = slide.details || [];
  const placeholder = el("p", { class: "nada" }, t(slide.type === "reading" ? "present.details.reading" : "present.details.empty"));
  const panelBody = $("panelBody");
  panelBody.replaceChildren();
  appendNodes(panelBody, details.length > 0 ? details.map(noteNodes) : [placeholder]);
  panelBody.scrollTop = 0;
  const followed = highlightedNote();
  if (followed) panelBody.scrollTop = followed.getBoundingClientRect().top - panelBody.getBoundingClientRect().top - 8;
}

/** A note that items can link to is wrapped, so it can be found, scrolled to and highlighted. */
function noteNodes(block) {
  if (!block.id) return blockNodes(block);
  const followed = S.followed?.slide === currentSlide() && S.followed.id === block.id;
  return el("div", { class: followed ? "note-block note-followed" : "note-block", "data-note": block.id, tabindex: "-1" }, blockNodes(block));
}

export const highlightedNote = () => $("panelBody").querySelector(".note-followed");

export function render() {
  S.session = fitSession(S.session, S.working.sermon);
  const slide = currentSlide();
  const end = slide === END_SLIDE;
  const total = slides().length - 1;
  if (end) setPanelOpen(false);
  body.classList.toggle("on-capa", slide.type === "cover");
  body.classList.toggle("on-leitura", slide.type === "reading");
  body.classList.toggle("on-fim", end);
  body.classList.toggle("pinned", S.session.pinned && innerWidth >= 1100 && body.classList.contains("panel-open"));
  $("btnDet").classList.toggle("on", body.classList.contains("panel-open"));
  const stage = $("stage");
  hideContext();
  // items with context or a link must sit above the side tap zones
  body.classList.toggle("on-extra", slide.type === "item" && slide.points.some((point) => pointContext(point) || pointNote(point)));
  stage.replaceChildren();
  appendNodes(stage, [slideNode(slide)]);
  if (!end) renderPanel(slide);
  $("count").textContent = S.session.i > 0 && !end ? `${S.session.i} / ${total}` : "";
  $("bar").style.width = (total > 0 ? (Math.min(S.session.i, total) / total) * 100 : 0) + "%";
  tick();
  hooks.syncPresenting?.();
}

function showPasteError(error, message) {
  error.textContent = message;
  error.hidden = message === "";
}

/** The reading text pasted on the slide: kept under its own key and in the working copy (not "unsaved"). */
function savePastedVerses(text, error) {
  const verses = parseVerses(text);
  if (verses.length === 0) return;
  if (verses.length > LIMITS.maxVerseNumber || verses.some((verse) => verse.text.length > LIMITS.len.verseText)) {
    showPasteError(error, MSG.readingTooLong);
    return;
  }
  S.working.sermon.reading.verses = verses;
  saveWorking();
  writeReadingOverride(S.storage, S.working.sermon.id, verses);
  render();
}
