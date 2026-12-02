// Lighthouse app UI: presenter/render.
import { LIMITS } from "../core/constants.js";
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
import { go, resetSession, setPanelOpen, startSession } from "./actions.js";
import { tick } from "./clock.js";

/* ---------- 5. Presenter: rendering ---------- */

const COVER_LINKS = [
  ["linkEdit", t("Editar"), "#/editar"],
];

function keyboardHint() {
  const key = (name) => el("kbd", null, name);
  return el(
    "div", { class: "dica" },
    key("→"), " ", key(t("espaço")), t(" avançar · "), key("←"), t(" voltar · "), key("D"), t(" detalhes · "),
    key("T"), t(" pausar cronômetro · "), key("F"), t(" fixar painel"), el("br"),
    t(" No toque: deslize para os lados ou toque nas bordas da tela.")
  );
}

function coverSlide() {
  const sermon = S.working.sermon;
  const hasSlides = slides().length > 1;
  const start = el("button", { class: "start", id: "btnStart", disabled: !hasSlides }, S.session.started ? t("Continuar") : t("Start"));
  on(start, "click", startSession);
  const reset = el("button", { id: "btnReset" }, t("Reiniciar do zero"));
  on(reset, "click", resetSession);
  const cover = el(
    "section", { class: "slide capa" },
    isExampleSermon(sermon) && el("p", { class: "exemplo", id: "exampleBadge" }, t("Sermão de exemplo")),
    el("div", { class: "rotulo" }, coverLabelLine(sermon)),
    el("h1", { class: "titulo" }, sermon.title),
    start,
    !hasSlides && el("p", { class: "vazio", id: "noSlidesMsg" }, MSG.noSlides),
    S.session.started && el("div", { class: "aux" }, reset),
    el("nav", { class: "aux nav", id: "coverNav", "aria-label": t("Mais opções") }, COVER_LINKS.map(([id, text, href]) => el("a", { id, href }, text))),
    keyboardHint()
  );
  if (desktop) hooks.attachDndTip?.(cover);
  return cover;
}

function readingSlide(slide) {
  const { reference, version, verses } = S.working.sermon.reading;
  const hasText = verses.length > 0;
  const pasteLabel = version ? t("Colar texto {version}", { version }) : t("Colar texto");
  if (hasText) {
    /* com o texto já colado, nada além dele: trocar o texto fica no editor */
    return el(
      "section", { class: "slide leitura" },
      el("div", { class: "head" }, el("div", { class: "rotulo" }, slideLabelLine(slide)), el("h1", { class: "titulo" }, reference, el("span", { class: "versao" }, version))),
      verseText(verses)
    );
  }
  const openPaste = el("button", { id: "btnEdit" }, pasteLabel);
  const paste = el("textarea", { id: "txtIn", placeholder: t("Cole aqui o texto com os números dos versículos (ex.: 1 Meus irmãos... 2 Porque, se...)") });
  const save = el("button", { class: "ok", id: "btnOk" }, t("Salvar"));
  const cancel = el("button", { id: "btnCancel" }, t("Cancelar"));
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
    version ? t("O texto da {version} ainda não foi inserido.", { version }) : t("O texto ainda não foi inserido."), el("br"), openPaste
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
    slide.points.length > 0 && el("ul", { class: "topicos" }, slide.points.map((point) => inlineElement("li", null, point)))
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
  const back = el("a", { class: "voltar-capa", id: "linkCover", href: "#/", title: t("Voltar à capa") }, "← " + (title || t("Voltar à capa")));
  on(back, "click", (e) => {
    e.preventDefault();
    go(0);
  });
  return el("section", { class: "slide fim", id: "endSlide" }, el("h1", { class: "titulo" }, t("Fim")), back);
}

function slideNode(slide) {
  if (slide === END_SLIDE) return endSlide();
  return slide.type === "cover" ? coverSlide() : slide.type === "reading" ? readingSlide(slide) : itemSlide(slide);
}

function renderPanel(slide) {
  $("panelTitle").textContent = slide.type === "cover" ? S.working.sermon.title : slide.title || "";
  const details = slide.details || [];
  const placeholder = el("p", { class: "nada" }, t(slide.type === "reading" ? "Ler o texto em voz alta." : "Sem detalhes para este item."));
  const panelBody = $("panelBody");
  panelBody.replaceChildren();
  appendNodes(panelBody, details.length > 0 ? details.map(blockNodes) : [placeholder]);
  panelBody.scrollTop = 0;
}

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
