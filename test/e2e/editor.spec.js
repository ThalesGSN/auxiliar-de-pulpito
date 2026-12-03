const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const { openApp, go, workingCopy, countDialogs, readKey, trackErrors, failWrites, restoreWrites, KEYS, writeStorage, libMenu, clickMore, reload } = require("./helpers/app");
const { EXPECTED } = require("./helpers/fixtures");
const { sermon, cover, item, reading, richSermon, numberedSermon, emptySlidesSermon, sessionState, emptyReadingExample, EMPTY_READING_KEY } = require("./helpers/sermons");
const { colorInfo, heights } = require("./helpers/snippets");
const { contrast, toRgbString } = require("./helpers/style");
const E = require("./helpers/editor");

const {
  MSG, FORK_ID, openEditor, thumbs, thumb, selectedThumb, thumbTitles, canvas, point, points, ghostPoint, note, notes,
  toast, toastText, toastUndo, menu, menuItem, live, selectSlide, storedTitles, storedSermon, storedSlide, caret,
  caretOffset, retype, typeAtEnd, paste, drop, center, mouseDragThumb, touchSession, openThumbMenu, openDesign, cssVar,
} = E;

// PLAN-editor 5.2: the WYSIWYG editor. Ids, strings and structure follow PLAN-editor 1–2.

const body = (page) => page.locator("body");
const present = async (page) => {
  await page.locator("#btnEditorPresent").click();
  await expect(body(page)).toHaveAttribute("data-view", "presenter");
};
const back = async (page) => {
  await go(page, "#/editar");
  await expect(body(page)).toHaveAttribute("data-view", "editor");
};
const textContent = (locator) => locator.evaluate((el) => el.textContent);
const notForked = async (page) => {
  const wc = await workingCopy(page);
  return wc === null || wc.sermon.id === "sermao-exemplo";
};
const UNDO = "ControlOrMeta+z";
const REDO = "ControlOrMeta+Shift+z";
const PRESENTER_IDS = ["stage", "exampleBadge", "btnStart", "texto", "btnEdit", "txtIn", "colar", "btnOk", "btnCancel", "pasteError", "panelTitle", "panelBody"];

/** A sermon with every kind of editable: label, points, the three note formats, and a reading slide. */
function fullSermon() {
  return sermon({
    id: "completo",
    title: "Sermão completo",
    passage: "Sl 1",
    verses: [{ n: 1, text: "Primeiro." }, { n: 2, text: "Segundo." }],
    slides: [
      cover(),
      item("Item um", {
        label: "Parte",
        minutes: 2,
        points: ["p1", "p2"],
        details: [
          { label: "Lista", items: ["a", "b"] },
          { label: "Texto", text: "um texto" },
          { label: "Parágrafos", paragraphs: ["ab", "cd"] },
        ],
      }),
      reading({ label: "Leitura", title: "Título da leitura", minutes: 1 }),
      item("Item dois", { minutes: 3 }),
    ],
  });
}

// ---------------------------------------------------------------------------
// Structure and look
// ---------------------------------------------------------------------------

test("[E-1.1][E-8.1][N-9.1] desktop: heading focused, top bar, total time, undo/redo disabled, notices, rail left of the canvas, notes below", async ({ page }) => {
  await openEditor(page);
  const heading = page.locator("#editorHeading");
  await expect(heading).toBeFocused();
  await expect(heading).toHaveText("Editar sermão");
  await expect(heading).toHaveClass(/sr-only/);
  await expect(heading).toHaveAttribute("tabindex", "-1");

  const view = page.locator("#view-editor");
  await expect(view).toHaveAttribute("aria-labelledby", "editorHeading");
  expect((await view.getAttribute("class")).split(/\s+/).sort()).toEqual(["view", "view-editor"]);
  await expect(view.locator("a").first()).toHaveClass(/voltar/);
  expect(await textContent(view.locator("a.voltar"))).toBe("← Voltar à apresentação");
  await expect(view.locator("a.voltar")).toHaveAttribute("href", "#/");

  const order = await page.locator("header.ed-top").evaluate((top) => {
    const want = ["a.voltar", "#editorHeading", "#edTitle", "#edTotal", "#btnUndo", "#btnRedo", "#btnDesign", "#edDesign", "#btnTimers", "#edTimers", "#btnEditorPresent", "#btnEditorSaveMenu"];
    const all = [...top.querySelectorAll("*")];
    return want.map((sel) => all.indexOf(top.querySelector(sel)));
  });
  expect(order.every((i) => i >= 0), "every top-bar control is inside header.ed-top").toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);

  const title = page.locator("#edTitle");
  await expect(title).toHaveValue("Sem área VIP na casa do Rei");
  await expect(title).toHaveAttribute("type", "text");
  await expect(title).toHaveAttribute("aria-label", "Título do sermão");
  await expect(title).toHaveAttribute("maxlength", "300");
  await expect(title).toHaveAttribute("autocomplete", "off");
  await expect(title).toHaveAttribute("placeholder", "Sermão sem título");
  await expect(page.locator("#edTotal")).toHaveText("Tempo total: 20 min");

  const undo = page.locator("#btnUndo");
  const redo = page.locator("#btnRedo");
  await expect(undo).toHaveText("↶");
  await expect(redo).toHaveText("↷");
  await expect(undo).toHaveAttribute("aria-label", "Desfazer");
  await expect(redo).toHaveAttribute("aria-label", "Refazer");
  await expect(undo).toHaveAttribute("title", /^Desfazer \((Ctrl\+Z|⌘Z)\)$/);
  await expect(redo).toHaveAttribute("title", /^Refazer \((Ctrl\+Shift\+Z|⇧⌘Z)\)$/);
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();
  await expect(page.locator("#btnDesign")).toHaveText("Design");
  await expect(page.locator("#btnEditorPresent")).toHaveText("Apresentar");
  await expect(page.locator("#btnEditorPresent")).toHaveClass(/primary/);
  await expect(page.locator("#btnEditorSaveMenu")).toHaveText("Salvar");
  await page.locator("#btnEditorSaveMenu").click();
  await expect(page.locator("#edSaveDialog #btnEditorExport")).toHaveText("Salvar arquivo");
  await expect(page.locator("#edSaveDialog #btnEditorSave")).toHaveText("Salvar na biblioteca");
  await page.keyboard.press("Escape");
  await expect(page.locator("#edSaveDialog")).toBeHidden();

  await expect(page.locator("div.ed-notices #editorExampleNotice")).toHaveText(MSG.exampleNotice);
  await expect(page.locator("div.ed-notices #editorStatus")).toHaveAttribute("role", "status");
  await expect(page.locator("div.ed-notices #editorStorageUnavailable")).toHaveAttribute("role", "alert");
  await expect(page.locator("main.ed-main footer.ed-foot #editorStorageNotice")).toHaveText(MSG.storageNotice);
  await expect(page.locator("#editorLive")).toHaveAttribute("aria-live", "polite");
  await expect(page.locator("#editorLive")).toHaveClass(/sr-only/);

  const rail = await page.locator("nav#edRail").boundingBox();
  const cv = await canvas(page).boundingBox();
  const notesBox = await page.locator("#edNotes").boundingBox();
  expect(rail.x + rail.width, "the rail is left of the canvas").toBeLessThanOrEqual(cv.x + 1);
  expect(notesBox.y, "the notes are below the canvas").toBeGreaterThanOrEqual(cv.y + cv.height - 1);
  await expect(page.locator("nav#edRail")).toHaveAttribute("aria-label", "Slides");
  await expect(thumbs(page)).toHaveCount(11);
  await expect(selectedThumb(page)).toHaveCount(1);
  await expect(thumb(page, 0)).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#edThumbs")).toHaveAttribute("role", "listbox");
  await expect(page.locator("#edThumbs")).toHaveAttribute("aria-orientation", "vertical");
  await expect(page.locator("#btnAddSlide")).toHaveText("+ Novo slide");
  await expect(page.locator("#btnAddSlide")).toHaveAttribute("aria-label", "Adicionar slide");
  await expect(page.locator("#edEmpty")).toBeHidden();

  const viewScrolls = await view.evaluate((el) => el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== "hidden");
  expect(viewScrolls, "#view-editor does not scroll as a whole on desktop").toBe(false);
});

test("[E-1.3] the editor is not a form: no textarea, select, label or fieldset outside the #edDesign and #edTimers dialogs; the only inputs are #edTitle and #edMinutes", async ({ page }) => {
  await openEditor(page);
  await selectSlide(page, 2);
  const found = await page.locator("#view-editor").evaluate((view) => {
    const outside = (el) => !el.closest("#edDesign, #edTimers");
    const formish = [...view.querySelectorAll("textarea, select, label, fieldset")].filter(outside).map((e) => e.tagName + "#" + e.id);
    const inputs = [...view.querySelectorAll("input:not([type=radio])")].filter(outside).map((e) => e.id).sort();
    return { formish, inputs };
  });
  expect(found.formish).toEqual([]);
  expect(found.inputs).toEqual(["edMinutes", "edTitle"]);
});

test("[E-5.1] thumbnails: index, type, number, caption, accessible name, a real slide render and the ⋯ menu button", async ({ page }) => {
  await openEditor(page);
  const t = thumbs(page);
  await expect(t).toHaveCount(11);
  expect(await t.evaluateAll((els) => els.map((e) => e.dataset.index))).toEqual(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
  expect(await t.evaluateAll((els) => els.map((e) => e.dataset.type))).toEqual(["cover", "item", "item", "reading", "item", "item", "item", "item", "item", "item", "item"]);
  expect(await t.evaluateAll((els) => els.map((e) => e.getAttribute("role")))).toEqual(Array(11).fill("option"));
  expect(await page.locator("#edThumbs .ed-thumb-num").evaluateAll((els) => els.map((e) => e.textContent))).toEqual(["", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
  expect(await page.locator("#edThumbs .ed-thumb-num").evaluateAll((els) => els.every((e) => e.getAttribute("aria-hidden") === "true"))).toBe(true);
  expect(await page.locator("#edThumbs .ed-thumb-view").evaluateAll((els) => els.every((e) => e.getAttribute("aria-hidden") === "true"))).toBe(true);
  const titles = await thumbTitles(page);
  expect(titles.slice(0, 4)).toEqual(["Capa", "Oração inicial", "A régua do coração", "Tiago 2.1-13"]);
  expect(titles[10]).toBe("Oração final");
  expect((await page.locator("#edThumbs .ed-thumb-time").evaluateAll((els) => els.map((e) => e.textContent))).slice(0, 4)).toEqual(["", "2 min", "3,5 min", "2 min"]);

  await expect(thumb(page, 0)).toHaveAttribute("aria-label", "Capa: Sem área VIP na casa do Rei");
  await expect(thumb(page, 1)).toHaveAttribute("aria-label", "Slide 1: Oração inicial, 2 min");
  await expect(thumb(page, 2)).toHaveAttribute("aria-label", "Slide 2: A régua do coração, 3,5 min");
  await expect(page.getByRole("option", { name: /^Slide 2:/ })).toHaveCount(1);

  await expect(thumb(page, 0).locator(".ed-thumb-view section.slide.capa .titulo")).toHaveText("Sem área VIP na casa do Rei");
  await expect(thumb(page, 2).locator(".ed-thumb-view section.slide .titulo")).toHaveText("A régua do coração");
  await expect(thumb(page, 2).locator(".ed-thumb-view .topicos li")).toHaveCount(3);
  await expect(thumb(page, 3).locator(".ed-thumb-view section.slide.leitura .titulo")).toContainText("Tiago 2.1-13");
  expect(await thumb(page, 2).locator(".ed-thumb-view").evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");

  await expect(thumb(page, 0).locator("button.ed-thumb-menu")).toHaveCount(0);
  for (const k of [1, 5, 10]) {
    const b = thumb(page, k).locator("button.ed-thumb-menu");
    await expect(b).toHaveText("⋯");
    await expect(b).toHaveAttribute("aria-label", `Opções do slide ${k}`);
    await expect(b).toHaveAttribute("aria-haspopup", "menu");
    await expect(b).toHaveAttribute("tabindex", "-1");
  }
  expect(await t.evaluateAll((els) => els.map((e) => e.getAttribute("tabindex")))).toEqual(["0", ...Array(10).fill("-1")]);
});

test("[E-1.1][E-2.7] the canvas per slide type: cover, item and reading, with no h1 and no presenter ids", async ({ page }) => {
  await openEditor(page);
  await expect(canvas(page)).toHaveAttribute("role", "group");
  await expect(canvas(page)).toHaveAttribute("aria-label", "Slide em edição");
  await expect(canvas(page)).toHaveAttribute("data-index", "0");
  await expect(canvas(page)).toHaveAttribute("data-type", "cover");
  await expect(page.locator("#edCanvas .ed-stage .ed-frame section.slide.capa")).toHaveCount(1);
  await expect(page.locator("#edCanvas p.exemplo")).toHaveText("Sermão de exemplo");
  expect(await page.locator("#edCanvas p.exemplo").getAttribute("id")).toBeNull();
  expect(await textContent(page.locator("#edCanvas .rotulo"))).toBe("Tiago 2.1-13 · Tempo estimado: 20 min");
  expect(await textContent(page.locator("#edPassage"))).toBe("Tiago 2.1-13");
  expect(await textContent(page.locator("#edCanvas .ed-cover-estimate"))).toBe(" · Tempo estimado: 20 min");
  await expect(page.locator("#edCanvas div.titulo#edCoverTitle")).toHaveText("Sem área VIP na casa do Rei");
  await expect(page.locator("#edSlideName")).toHaveText("Capa");
  await expect(page.locator("#edLayout")).toBeHidden();
  await expect(page.locator("#edDuplicate")).toBeHidden();
  await expect(page.locator("#edDelete")).toBeHidden();
  await expect(page.locator(".ed-time")).toBeHidden();

  await selectSlide(page, 2);
  await expect(canvas(page)).toHaveAttribute("data-type", "item");
  await expect(page.locator("#edSlideName")).toHaveText("Slide 2 de 10");
  await expect(page.locator("#edLayout")).toHaveText("Layout: Item do sermão");
  await expect(page.locator("#edLayout")).toHaveAttribute("aria-haspopup", "menu");
  expect(await textContent(page.locator("#edCanvas .rotulo"))).toBe("Introdução · 3,5 min");
  expect(await textContent(page.locator("#edLabel"))).toBe("Introdução");
  expect(await textContent(page.locator("#edCanvas .ed-label-time"))).toBe(" · 3,5 min");
  await expect(page.locator("#edCanvas div.titulo#edSlideTitle")).toHaveText("A régua do coração");
  await expect(page.locator("#edCanvas ul.topicos#edPoints li .ed-point")).toHaveCount(3);
  await expect(page.locator("#edAddPoint")).toHaveText("+");
  await expect(page.locator("#edAddPoint")).toHaveAttribute("aria-label", "Adicionar lembrete");
  await expect(page.locator("#edMinutes")).toHaveValue("3,5");
  await expect(page.locator("#edDuplicate")).toHaveText("Duplicar");
  await expect(page.locator("#edDelete")).toHaveText("Excluir");

  await selectSlide(page, 3);
  await expect(canvas(page)).toHaveAttribute("data-type", "reading");
  await expect(page.locator("#edLayout")).toHaveText("Layout: Leitura bíblica");
  expect(await textContent(page.locator("#edCanvas .rotulo"))).toBe("Leitura · 2 min");
  expect(await textContent(page.locator("#edCanvas .titulo #edReadingRef"))).toBe("Tiago 2.1-13");
  await expect(page.locator("#edCanvas .titulo span.versao#edReadingVersion")).toHaveText("BLT");
  await expect(page.locator("#edCanvas div.texto#edVerses sup")).toHaveCount(13);
  await expect(page.locator("#edSlideTitle")).toHaveCount(0);

  for (const sel of ["#edCanvas h1", "#edThumbs h1"]) await expect(page.locator(sel), sel).toHaveCount(0);
  await expect(page.locator("#view-editor h1")).toHaveCount(1);
  const presentIds = await page.locator("#view-editor").evaluate((v, ids) => ids.filter((id) => v.querySelector("#" + id)), PRESENTER_IDS);
  expect(presentIds).toEqual([]);
  await expect(page.locator("#edCanvas :is(.start, .dica, nav, textarea, .editar-txt)")).toHaveCount(0);
});

test("[E-1.1][R-9.1] computed-style parity: the canvas and notes look like the presenter and its panel; the canvas does not animate", async ({ page }) => {
  await openEditor(page);
  const measure = (locator) =>
    locator.first().evaluate((el) => {
      const cs = getComputedStyle(el);
      const fs = parseFloat(cs.fontSize);
      const ratio = (v) => (v === "normal" ? "normal" : (parseFloat(v) / fs).toFixed(2));
      return {
        color: cs.color, fontFamily: cs.fontFamily, fontWeight: cs.fontWeight, letterSpacing: ratio(cs.letterSpacing),
        textTransform: cs.textTransform, lineHeight: ratio(cs.lineHeight),
      };
    });
  const fontSize = (locator) => locator.first().evaluate((el) => getComputedStyle(el).fontSize);

  await selectSlide(page, 2);
  const ed = {
    rotulo: await measure(page.locator("#edCanvas .rotulo")),
    titulo: await measure(page.locator("#edCanvas .titulo")),
    li: await measure(page.locator("#edCanvas .topicos li")),
    h3: await measure(page.locator("#edNotesBody h3.ed-note-label")),
    p: await measure(page.locator("#edNotesBody p")),
  };
  expect(await fontSize(page.locator("#edCanvas .rotulo"))).toBe("20.48px");
  expect(await fontSize(page.locator("#edCanvas .titulo"))).toBe("94.72px");
  expect(await fontSize(page.locator("#edCanvas .topicos li"))).toBe("30.72px");
  expect(await page.locator("#edCanvas .slide").evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  await expect(page.locator("#edCanvas .ed-frame")).toHaveCSS("width", "1280px");
  await expect(page.locator("#edCanvas .ed-frame")).toHaveCSS("height", "800px");

  await selectSlide(page, 3);
  const edTexto = await measure(page.locator("#edCanvas .texto"));
  expect(await fontSize(page.locator("#edCanvas .texto"))).toBe("29.44px");
  expect(await fontSize(page.locator("#edCanvas .leitura .titulo"))).toBe("56.32px");
  await selectSlide(page, 0);
  expect(await fontSize(page.locator("#edCanvas .capa .titulo"))).toBe("89.6px");

  await present(page);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#count")).toHaveText("2 / 10");
  await page.keyboard.press("d");
  await expect(body(page)).toHaveClass(/panel-open/);
  expect(ed.rotulo, ".rotulo").toEqual(await measure(page.locator("#stage .rotulo")));
  expect(ed.titulo, ".titulo").toEqual(await measure(page.locator("#stage .titulo")));
  expect(ed.li, ".topicos li").toEqual(await measure(page.locator("#stage .topicos li")));
  expect(ed.h3, "notes h3").toEqual(await measure(page.locator("#panelBody h3")));
  expect(ed.p, "notes p").toEqual(await measure(page.locator("#panelBody p")));
  await page.keyboard.press("d");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#count")).toHaveText("3 / 10");
  expect(edTexto, ".texto").toEqual(await measure(page.locator("#stage .texto")));
});

// ---------------------------------------------------------------------------
// In-place editing
// ---------------------------------------------------------------------------

test("[E-2.1][E-9.1][N-9.4] editing the slide title, label, a point, the cover title, the passage and #edTitle updates the working copy and the thumbnails live", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  await selectSlide(page, 1);
  await expect(page.locator("#edSlideTitle")).toHaveAttribute("contenteditable", "plaintext-only");
  await expect(page.locator("#edSlideTitle")).toHaveAttribute("role", "textbox");
  await expect(page.locator("#edSlideTitle")).toHaveAttribute("spellcheck", "true");

  await retype(page, page.locator("#edSlideTitle"), "Novo título");
  await expect.poll(async () => (await storedSlide(page, 1)).title).toBe("Novo título");
  await expect(thumb(page, 1).locator(".ed-thumb-title")).toHaveText("Novo título");
  await expect(thumb(page, 1).locator(".ed-thumb-view .titulo")).toHaveText("Novo título");
  await expect(thumb(page, 1)).toHaveAttribute("aria-label", "Slide 1: Novo título");

  await retype(page, page.locator("#edLabel"), "Rótulo novo");
  await expect.poll(async () => (await storedSlide(page, 1)).label).toBe("Rótulo novo");
  await expect(thumb(page, 1).locator(".ed-thumb-view .rotulo")).toContainText("Rótulo novo");

  await retype(page, point(page, 0), "alfa editado");
  await expect.poll(async () => (await storedSlide(page, 1)).points).toEqual(["alfa editado", "beta", "gama"]);
  await expect(thumb(page, 1).locator(".ed-thumb-view .topicos li").first()).toHaveText("alfa editado");

  await selectSlide(page, 0);
  await retype(page, page.locator("#edCoverTitle"), "Capa nova");
  await expect.poll(async () => (await storedSermon(page)).title).toBe("Capa nova");
  await expect(page.locator("#edTitle")).toHaveValue("Capa nova");
  await expect(thumb(page, 0)).toHaveAttribute("aria-label", "Capa: Capa nova");

  await retype(page, page.locator("#edPassage"), "Jo 3");
  await expect.poll(async () => (await storedSermon(page)).passage).toBe("Jo 3");
  expect(await textContent(page.locator("#edCanvas .rotulo"))).toBe("Jo 3 · Tempo estimado: 1 min");

  await page.locator("#edTitle").fill("Título pelo topo");
  await expect.poll(async () => (await storedSermon(page)).title).toBe("Título pelo topo");
  await expect(page.locator("#edCoverTitle")).toHaveText("Título pelo topo");
  expect((await workingCopy(page)).dirty).toBe(true);
});

test("[E-2.2] a focused editable shows the raw markup; a blurred one shows em and strong", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  await selectSlide(page, 1);
  const title = page.locator("#edSlideTitle");
  await retype(page, title, "*itálico* e **negrito**");
  await page.locator("#edTitle").focus();
  await expect(title.locator("em")).toHaveText("itálico");
  await expect(title.locator("strong")).toHaveText("negrito");
  expect(await textContent(title)).toBe("itálico e negrito");

  await title.focus();
  expect(await title.evaluate((el) => el.children.length)).toBe(0);
  expect(await textContent(title)).toBe("*itálico* e **negrito**");

  const p = point(page, 1);
  await retype(page, p, "um *dois*");
  await page.locator("#edTitle").focus();
  await expect(p.locator("em")).toHaveText("dois");
  await p.focus();
  expect(await p.evaluate((el) => el.children.length)).toBe(0);
  expect(await textContent(p)).toBe("um *dois*");
  expect((await storedSlide(page, 1)).points[1]).toBe("um *dois*");
});

test("[E-2.3] placeholders on empty fields, a dashed outline on hover and a solid accent outline on focus", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  await selectSlide(page, 2);
  await page.locator("#btnAddSlide").click();
  const title = page.locator("#edSlideTitle");
  await expect(title).toBeFocused();
  expect(await textContent(title)).toBe("");
  await expect(title).toHaveAttribute("data-placeholder", "Clique para adicionar título");
  expect(await title.evaluate((el) => getComputedStyle(el, "::before").content)).toBe('"Clique para adicionar título"');

  const ghost = ghostPoint(page);
  await expect(ghost).toHaveCount(1);
  await expect(ghost).toHaveAttribute("data-ghost", "true");
  expect(await ghost.getAttribute("data-point")).toBeNull();
  await expect(ghost).toHaveAttribute("data-placeholder", "Clique para adicionar lembrete");
  expect(await ghost.evaluate((el) => getComputedStyle(el, "::before").content)).toBe('"Clique para adicionar lembrete"');
  await expect(page.locator("#edLabel")).toHaveAttribute("data-placeholder", "Clique para adicionar rótulo");

  await page.locator("#edLabel").hover();
  await expect(page.locator("#edLabel")).toHaveCSS("outline-style", "dashed");
  await page.mouse.move(1, 1);
  await ghost.focus();
  await expect(ghost).toHaveCSS("outline-style", "solid");
  await expect(ghost).toHaveCSS("outline-color", toRgbString(await cssVar(page, "--accent")));
  await expect(ghost).toHaveCSS("cursor", "text");
});

test("[E-2.4] Enter and Backspace behave like a slide editor: next point, split, join, delete empty, back to the title", async ({ page }) => {
  await openEditor(page, { sermon: sermon({ id: "teclas", slides: [cover(), item("Título")] }) });
  await selectSlide(page, 1);
  const title = page.locator("#edSlideTitle");
  const pts = async () => (await storedSlide(page, 1)).points;

  await caret(title, "end");
  await page.keyboard.press("Enter");
  await expect(ghostPoint(page)).toBeFocused();
  expect((await storedSlide(page, 1)).title).toBe("Título");

  await page.keyboard.type("primeiro");
  await expect.poll(pts).toEqual(["primeiro"]);
  await page.keyboard.press("Enter");
  await expect.poll(pts).toEqual(["primeiro", ""]);
  await expect(point(page, 1)).toBeFocused();

  await page.keyboard.type("segundo palavra");
  await caret(point(page, 1), 7);
  await page.keyboard.press("Enter");
  await expect.poll(pts).toEqual(["primeiro", "segundo", " palavra"]);
  await expect(point(page, 2)).toBeFocused();
  expect(await caretOffset(point(page, 2))).toBe(0);

  await page.keyboard.press("Backspace");
  await expect.poll(pts).toEqual(["primeiro", "segundo palavra"]);
  await expect(point(page, 1)).toBeFocused();
  expect(await caretOffset(point(page, 1))).toBe(7);

  await caret(point(page, 1), "end");
  await page.keyboard.press("Enter");
  await expect.poll(pts).toEqual(["primeiro", "segundo palavra", ""]);
  await page.keyboard.press("Backspace");
  await expect.poll(pts).toEqual(["primeiro", "segundo palavra"]);
  await expect(point(page, 1)).toBeFocused();
  expect(await caretOffset(point(page, 1))).toBe(15);

  await caret(point(page, 1), 0);
  await page.keyboard.press("Backspace");
  await expect.poll(pts).toEqual(["primeirosegundo palavra"]);
  await expect(point(page, 0)).toBeFocused();
  expect(await caretOffset(point(page, 0))).toBe(8);

  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await expect.poll(pts).toEqual([""]);
  await page.keyboard.press("Backspace");
  await expect.poll(pts).toEqual([]);
  await expect(title).toBeFocused();
  expect(await caretOffset(title)).toBe(6);

  await ghostPoint(page).focus();
  await page.keyboard.press("Enter");
  await expect(ghostPoint(page)).toBeFocused();
  expect(await pts()).toEqual([]);

  await caret(page.locator("#edLabel"), "end");
  await page.keyboard.type("Rótulo");
  await page.keyboard.press("Enter");
  await expect(title).toBeFocused();
  const slide = await storedSlide(page, 1);
  expect(slide.label).toBe("Rótulo");
  expect(slide.title).toBe("Título");
  expect(JSON.stringify(slide).includes("\\n"), "no newline in single-line fields").toBe(false);
});

test("[E-2.4] an empty point is removed when focus leaves it; one with text stays", async ({ page }) => {
  await openEditor(page, { sermon: sermon({ id: "vazio", slides: [cover(), item("T", { points: ["a", "b"] })] }) });
  await selectSlide(page, 1);
  await caret(point(page, 0), "end");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await storedSlide(page, 1)).points).toEqual(["a", "", "b"]);
  await page.locator("#edSlideTitle").focus();
  await expect.poll(async () => (await storedSlide(page, 1)).points).toEqual(["a", "b"]);
  await expect(points(page)).toHaveCount(2);

  await caret(point(page, 0), "end");
  await page.keyboard.press("Enter");
  await page.keyboard.type("x");
  await page.locator("#edSlideTitle").focus();
  await expect.poll(async () => (await storedSlide(page, 1)).points).toEqual(["a", "x", "b"]);
});

test("[E-2.5][N-2.4] every editable carries its maximum length, and typing or pasting stops at it", async ({ page }) => {
  await openEditor(page, { sermon: fullSermon() });
  const max = (sel) => page.locator(sel).first().getAttribute("data-maxlength");
  expect(await max("#edCoverTitle")).toBe("300");
  expect(await max("#edPassage")).toBe("200");
  await selectSlide(page, 1);
  expect(await max("#edLabel")).toBe("200");
  expect(await max("#edSlideTitle")).toBe("300");
  expect(await max(".ed-point")).toBe("500");
  expect(await max("h3.ed-note-label")).toBe("200");
  expect(await max("li.ed-note-entry")).toBe("10000");
  expect(await max("p.ed-note-text")).toBe("10000");
  expect(await max("p.ed-note-entry")).toBe("10000");
  await selectSlide(page, 2);
  expect(await max("#edReadingRef")).toBe("200");
  expect(await max("#edReadingVersion")).toBe("50");
  expect(await max("#edPanelTitle")).toBe("300");
  expect(await page.locator("#edVerses").getAttribute("data-maxlength")).toBeNull();
  await expect(page.locator("#edTitle")).toHaveAttribute("maxlength", "300");

  await retype(page, page.locator("#edReadingVersion"), "");
  await paste(page.locator("#edReadingVersion"), { "text/plain": "v".repeat(60) });
  await expect.poll(async () => (await storedSermon(page)).reading.version).toBe("v".repeat(50));
  expect((await textContent(page.locator("#edReadingVersion"))).length).toBe(50);

  await selectSlide(page, 1);
  await retype(page, page.locator("#edSlideTitle"), "");
  await paste(page.locator("#edSlideTitle"), { "text/plain": "t".repeat(299) });
  await page.keyboard.type("xyz");
  await expect.poll(async () => (await storedSlide(page, 1)).title).toBe("t".repeat(299) + "x");
  expect((await textContent(page.locator("#edSlideTitle"))).length).toBe(300);

  await retype(page, point(page, 0), "");
  await paste(point(page, 0), { "text/plain": "p".repeat(600) });
  await expect.poll(async () => (await storedSlide(page, 1)).points[0]).toBe("p".repeat(500));

  await retype(page, page.locator("#edLabel"), "");
  await paste(page.locator("#edLabel"), { "text/plain": "l".repeat(250) });
  await expect.poll(async () => (await storedSlide(page, 1)).label).toBe("l".repeat(200));

  await reload(page);
  await expect(body(page)).toHaveAttribute("data-view", "editor");
  const s = await storedSlide(page, 1);
  expect(s.title).toHaveLength(300);
  expect(s.points[0]).toHaveLength(500);
  await expect(thumbs(page)).toHaveCount(4);
});

test("[E-2.6][N-13.1] paste and drop insert plain text only: HTML never becomes markup", async ({ page }) => {
  await openEditor(page, { sermon: sermon({ id: "colar", slides: [cover(), item("", { points: [] })] }) });
  await selectSlide(page, 1);
  const title = page.locator("#edSlideTitle");
  await paste(title, { "text/html": '<b>x</b><img src=x onerror="window.__xss=1">', "text/plain": "x" });
  expect(await textContent(title)).toBe("x");
  expect(await title.evaluate((el) => el.children.length)).toBe(0);
  await expect.poll(async () => (await storedSlide(page, 1)).title).toBe("x");

  await paste(title, { "text/html": "<b>y</b>" });
  expect(await textContent(title)).toBe("x");
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  await expect(page.locator("#view-editor img, #view-editor b")).toHaveCount(0);

  await page.locator("#edLabel").focus();
  await paste(page.locator("#edLabel"), { "text/plain": "um\ndois\n  três" });
  await expect.poll(async () => (await storedSlide(page, 1)).label).toBe("um dois três");

  await paste(ghostPoint(page), { "text/plain": "primeiro\nsegundo\nterceiro" });
  await expect.poll(async () => (await storedSlide(page, 1)).points).toEqual(["primeiro", "segundo", "terceiro"]);

  await caret(title, "end");
  await drop(title, { "text/html": "<b>z</b>" });
  expect(await textContent(title)).toBe("x");
  expect(await title.evaluate((el) => el.children.length)).toBe(0);
  expect((await storedSlide(page, 1)).title).toBe("x");
});

test("[E-2.7][N-9.5][N-12.4] the reading slide: reference and version change the presenter; typed verses update the sermon and the override; clearing removes it", async ({ page }) => {
  await openEditor(page, { sermon: emptyReadingExample(), seed: { [EMPTY_READING_KEY]: [{ n: 1, text: "Colado antes." }] } });
  const k = await thumbs(page).evaluateAll((els) => els.findIndex((e) => e.dataset.type === "reading"));
  await selectSlide(page, k);
  await retype(page, page.locator("#edReadingRef"), "Tiago 2.1-5");
  await retype(page, page.locator("#edReadingVersion"), "NVI");
  await expect.poll(async () => (await storedSermon(page)).reading).toMatchObject({ reference: "Tiago 2.1-5", version: "NVI" });

  const verses = page.locator("#edVerses");
  await expect(verses).toHaveAttribute("aria-multiline", "true");
  await expect(verses).toHaveAttribute("data-placeholder", "Clique para digitar ou colar o texto, um versículo por linha, começando pelo número");
  await retype(page, verses, "1 Um.\n2 Dois.");
  await expect.poll(async () => (await storedSermon(page)).reading.verses).toEqual([{ n: 1, text: "Um." }, { n: 2, text: "Dois." }]);
  await expect.poll(() => readKey(page, EMPTY_READING_KEY)).toEqual([{ n: 1, text: "Um." }, { n: 2, text: "Dois." }]);
  await page.locator("#edTitle").focus();
  await expect(verses.locator("sup")).toHaveText(["1", "2"]);

  await present(page);
  for (let i = 0; i < k; i++) await page.keyboard.press("ArrowRight");
  await expect(page.locator("#stage .leitura .titulo")).toContainText("Tiago 2.1-5");
  await expect(page.locator("#stage .leitura .versao")).toHaveText("NVI");
  await expect(page.locator("#texto")).toHaveText("1Um. 2Dois.");

  await back(page);
  await selectSlide(page, k);
  await retype(page, page.locator("#edVerses"), "");
  await expect.poll(async () => (await storedSermon(page)).reading.verses).toEqual([]);
  await expect.poll(() => readKey(page, EMPTY_READING_KEY)).toBeNull();
});

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------

test("[E-3.1] the minutes stepper: half-minute steps, the canvas label, arrow keys, limits", async ({ page }) => {
  await openEditor(page, { sermon: sermon({ id: "tempo", slides: [cover(), item("Sem tempo"), item("Longo", { minutes: 600 })] }) });
  await selectSlide(page, 1);
  const dec = page.locator("#edMinutesDec");
  const inc = page.locator("#edMinutesInc");
  const input = page.locator("#edMinutes");
  await expect(dec).toHaveText("−");
  await expect(inc).toHaveText("+");
  await expect(dec).toHaveAttribute("aria-label", "Menos meio minuto");
  await expect(inc).toHaveAttribute("aria-label", "Mais meio minuto");
  for (const [name, value] of [["type", "text"], ["inputmode", "decimal"], ["autocomplete", "off"], ["size", "4"], ["placeholder", "—"], ["aria-label", "Minutos previstos"]]) {
    await expect(input).toHaveAttribute(name, value);
  }
  await expect(page.locator(".ed-time .ed-time-label")).toHaveText("Tempo");
  await expect(dec).toBeDisabled();
  await expect(input).toHaveValue("");

  await inc.click();
  await expect(input).toHaveValue("0,5");
  await expect(page.locator("#edCanvas .ed-label-time")).toHaveText("30 s");
  await expect(thumb(page, 1).locator(".ed-thumb-time")).toHaveText("30 s");
  await expect.poll(async () => (await storedSlide(page, 1)).minutes).toBe(0.5);
  await inc.click();
  await expect(input).toHaveValue("1");
  await expect.poll(async () => (await storedSlide(page, 1)).minutes).toBe(1);
  await dec.click();
  await dec.click();
  await expect(input).toHaveValue("");
  await expect.poll(async () => "minutes" in (await storedSlide(page, 1))).toBe(false);
  await expect(dec).toBeDisabled();

  await input.focus();
  await page.keyboard.press("ArrowUp");
  await expect.poll(async () => (await storedSlide(page, 1)).minutes).toBe(0.5);
  await page.keyboard.press("ArrowDown");
  await expect.poll(async () => "minutes" in (await storedSlide(page, 1))).toBe(false);

  await selectSlide(page, 2);
  await expect(input).toHaveValue("600");
  await expect(inc).toBeDisabled();
  await expect(dec).toBeEnabled();
});

// Both separators are accepted in both languages; each language shows its own (Portuguese "2,5", English "2.5").
for (const [locale, sep] of [["pt-BR", ","], ["en-US", "."]]) {
  test.describe(`typed minutes (${locale})`, () => {
    test.use({ locale });

    test(`[E-3.1][14.10] typing 2,5 stores 2.5 and the presenter label ends with "· 2${sep}5 min"; 2.5 works; abc removes; blur normalizes (${locale})`, async ({ page }) => {
      await openEditor(page, { sermon: richSermon() });
      await selectSlide(page, 1);
      const input = page.locator("#edMinutes");
      await input.click();
      await input.fill("");
      await input.pressSequentially("2,5");
      await expect.poll(async () => (await storedSlide(page, 1)).minutes).toBe(2.5);
      await page.keyboard.press("Enter");
      await expect(input).toHaveValue(`2${sep}5`);

      await present(page);
      await page.keyboard.press("ArrowRight");
      expect(await textContent(page.locator("#stage .rotulo"))).toBe(`Parte um · 2${sep}5 min`);

      await back(page);
      await selectSlide(page, 1);
      await input.fill("");
      await input.pressSequentially("1.5");
      await expect.poll(async () => (await storedSlide(page, 1)).minutes).toBe(1.5);
      await page.locator("#edTitle").focus();
      await expect(input).toHaveValue(`1${sep}5`);

      await input.fill("");
      await input.pressSequentially("abc");
      await page.locator("#edTitle").focus();
      await expect.poll(async () => "minutes" in (await storedSlide(page, 1))).toBe(false);
      await expect(input).toHaveValue("");
    });
  });
}

test("[E-3.2] #edTotal and the cover estimate update live after a minutes change, an add, a delete and an undo", async ({ page }) => {
  await openEditor(page, { sermon: sermon({ id: "total", passage: "Sl 1", slides: [cover(), item("A", { minutes: 2 }), item("B", { minutes: 3 })] }) });
  const total = page.locator("#edTotal");
  await expect(total).toHaveText("Tempo total: 5 min");
  expect(await textContent(page.locator("#edCanvas .ed-cover-estimate"))).toBe(" · Tempo estimado: 5 min");

  await selectSlide(page, 1);
  await page.locator("#edMinutesInc").click();
  await expect(total).toHaveText("Tempo total: 5,5 min");
  await page.locator("#btnAddSlide").click();
  await expect(thumbs(page)).toHaveCount(4);
  await expect(total).toHaveText("Tempo total: 5,5 min");
  await selectSlide(page, 3);
  await page.locator("#edDelete").click();
  await expect(thumbs(page)).toHaveCount(3);
  await expect(total).toHaveText("Tempo total: 2,5 min");
  await page.keyboard.press(UNDO);
  await expect(total).toHaveText("Tempo total: 5,5 min");
  await selectSlide(page, 0);
  expect(await textContent(page.locator("#edCanvas .ed-cover-estimate"))).toBe(" · Tempo estimado: 5,5 min");
  expect(await textContent(page.locator("#edCanvas .rotulo"))).toBe("Sl 1 · Tempo estimado: 5,5 min");

  await retype(page, page.locator("#edPassage"), "");
  expect(await textContent(page.locator("#edCanvas .ed-cover-estimate"))).toBe("Tempo estimado: 5,5 min");
});

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

test("[E-4.1] notes render like the side panel, and edits reach the presenter's panel", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  await selectSlide(page, 1);
  const toggle = page.locator("#edNotesToggle");
  await expect(page.locator("section#edNotes h2.ed-notes-head #edNotesToggle")).toHaveCount(1);
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(toggle).toHaveAttribute("aria-controls", "edNotesBody");
  await expect(toggle).toContainText("Notas");
  await expect(toggle.locator(".ed-notes-count")).toHaveText("(2)");
  await expect(page.locator("#edNotesBody")).toBeVisible();
  await expect(page.locator("#edPanelTitle")).toHaveText("Primeiro");
  await expect(notes(page)).toHaveCount(2);
  await expect(note(page, 0).locator("h3.ed-note-label")).toHaveText("Notas");
  await expect(note(page, 0).locator("button.ed-note-menu")).toHaveText("Lista ▾");
  await expect(note(page, 0).locator("button.ed-note-menu")).toHaveAttribute("aria-label", "Lista · opções da nota 1");
  await expect(note(page, 0).locator("button.ed-note-menu")).toHaveAttribute("aria-haspopup", "menu");
  await expect(note(page, 0).locator("ol.ed-note-items li.ed-note-entry")).toHaveText(["x1", "x2"]);
  await expect(note(page, 1).locator("h3.ed-note-label")).toHaveText("Texto");
  await expect(note(page, 1).locator("button.ed-note-menu")).toHaveText("Texto ▾");
  await expect(note(page, 1).locator("p.ed-note-text")).toHaveText("Um parágrafo único.");
  await expect(note(page, 1).locator("p.ed-note-text")).toHaveAttribute("aria-multiline", "true");
  await expect(note(page, 0).locator("h3.ed-note-label")).toHaveAttribute("aria-label", "Título da nota 1");
  await expect(note(page, 0).locator("li.ed-note-entry").nth(1)).toHaveAttribute("aria-label", "Item 2 da nota 1");
  await expect(note(page, 1).locator("p.ed-note-text")).toHaveAttribute("aria-label", "Texto da nota 2");
  await expect(page.locator("#edAddNote")).toHaveText("+ Adicionar nota");
  await expect(page.locator("#edAddNote")).toHaveAttribute("aria-label", "Adicionar nota");

  await retype(page, note(page, 0).locator("h3.ed-note-label"), "Notas editadas");
  await retype(page, note(page, 0).locator("li.ed-note-entry").first(), "x1 editado");
  await expect.poll(async () => (await storedSlide(page, 1)).details[0]).toEqual({ label: "Notas editadas", items: ["x1 editado", "x2"] });

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#edNotesBody")).toBeHidden();
  await toggle.click();
  await expect(page.locator("#edNotesBody")).toBeVisible();

  await present(page);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("d");
  await expect(page.locator("#panelBody h3").first()).toHaveText("Notas editadas");
  await expect(page.locator("#panelBody li").first()).toHaveText("x1 editado");
  await expect(page.locator("#panelTitle")).toHaveText("Primeiro");
});

test("[E-4.1] notes: add, change format, Alt+↑ reorder, delete with Undo; an empty note goes without a toast; never a dialog", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  await selectSlide(page, 1);
  const details = async () => (await storedSlide(page, 1)).details;
  const dialogs = await countDialogs(page, async () => {
    await page.locator("#edAddNote").click();
    await expect(notes(page)).toHaveCount(3);
    await expect(note(page, 2).locator("h3.ed-note-label")).toBeFocused();
    await expect.poll(async () => (await details())[2]).toEqual({ label: "", text: "" });
    await expect(page.locator("#edNotesToggle .ed-notes-count")).toHaveText("(3)");

    await note(page, 0).locator("button.ed-note-menu").click();
    await expect(menu(page)).toBeVisible();
    await expect(page.getByRole("menuitemradio", { name: "Lista", exact: true })).toHaveAttribute("aria-checked", "true");
    await expect(menu(page).locator("[data-action]")).toHaveText(["Lista", "Texto", "Parágrafos", "Mover para cima", "Mover para baixo", "Excluir nota"]);
    await expect(menuItem(page, "up")).toBeDisabled();
    await menuItem(page, "kind-text").click();
    await expect.poll(async () => (await details())[0]).toEqual({ label: "Notas", text: "x1\nx2" });
    await expect(note(page, 0).locator("button.ed-note-menu")).toHaveText("Texto ▾");
    await expect(note(page, 0).locator("p.ed-note-text")).toHaveCount(1);
    await note(page, 0).locator("button.ed-note-menu").click();
    await menuItem(page, "kind-paragraphs").click();
    await expect.poll(async () => (await details())[0]).toEqual({ label: "Notas", paragraphs: ["x1\nx2"] });
    await expect(note(page, 0).locator("button.ed-note-menu")).toHaveText("Parágrafos ▾");

    await caret(note(page, 1).locator("h3.ed-note-label"), "end");
    await page.keyboard.press("Alt+ArrowUp");
    await expect.poll(async () => (await details()).map((b) => b.label)).toEqual(["Texto", "Notas", ""]);
    await expect(note(page, 0).locator("h3.ed-note-label")).toBeFocused();

    await note(page, 1).locator("button.ed-note-menu").click();
    await menuItem(page, "delete").click();
    await expect.poll(async () => (await details()).map((b) => b.label)).toEqual(["Texto", ""]);
    await expect(toastText(page)).toHaveText("Nota excluída.");
    await toastUndo(page).click();
    await expect.poll(async () => (await details()).map((b) => b.label)).toEqual(["Texto", "Notas", ""]);
    await expect(toast(page)).not.toHaveAttribute("data-state", "shown");

    await note(page, 2).locator("button.ed-note-menu").click();
    await menuItem(page, "delete").click();
    await expect.poll(async () => (await details()).length).toBe(2);
    await expect(toast(page)).not.toHaveAttribute("data-state", "shown");
  });
  expect(dialogs).toBe(0);
});

test("[E-4.1][E-2.4] notes: Enter splits entries and paragraphs, Backspace joins, an empty note goes with Backspace; empty states; the panel title", async ({ page }) => {
  await openEditor(page, { sermon: fullSermon() });
  await selectSlide(page, 1);
  const details = async () => (await storedSlide(page, 1)).details;
  const listEntry = (e) => note(page, 0).locator(`li.ed-note-entry[data-entry="${e}"]`);
  await caret(listEntry(0), 1);
  await page.keyboard.type("1");
  await expect.poll(async () => (await details())[0].items).toEqual(["a1", "b"]);
  await caret(listEntry(0), 1);
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await details())[0].items).toEqual(["a", "1", "b"]);
  await expect(listEntry(1)).toBeFocused();
  await page.keyboard.press("Backspace");
  await expect.poll(async () => (await details())[0].items).toEqual(["a1", "b"]);
  await expect(listEntry(0)).toBeFocused();

  const para = (e) => note(page, 2).locator(`p.ed-note-entry[data-entry="${e}"]`);
  await expect(para(0)).toHaveAttribute("aria-label", "Parágrafo 1 da nota 3");
  await caret(para(0), 1);
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await details())[2].paragraphs).toEqual(["a", "b", "cd"]);
  await page.keyboard.press("Backspace");
  await expect.poll(async () => (await details())[2].paragraphs).toEqual(["ab", "cd"]);

  const text = note(page, 1).locator("p.ed-note-text");
  await caret(text, "end");
  await page.keyboard.press("Enter");
  await page.keyboard.type("linha");
  await expect.poll(async () => (await details())[1].text).toBe("um texto\nlinha");

  await page.locator("#edAddNote").click();
  await expect(notes(page)).toHaveCount(4);
  await expect(note(page, 3).locator("h3.ed-note-label")).toBeFocused();
  await page.keyboard.press("Backspace");
  await expect(notes(page)).toHaveCount(3);
  await expect.poll(async () => (await details()).length).toBe(3);
  await expect(toast(page)).not.toHaveAttribute("data-state", "shown");

  await expect(page.locator("#edPanelTitle")).not.toHaveAttribute("contenteditable", /^(true|plaintext-only)$/);
  await expect(page.locator("#edPanelTitle")).toHaveText("Item um");

  await selectSlide(page, 3);
  await expect(page.locator("#edNotesEmpty")).toHaveText("Sem detalhes para este item.");
  await expect(page.locator("#edNotesEmpty")).toHaveClass(/nada/);
  await selectSlide(page, 0);
  await expect(page.locator("#edNotesEmpty")).toHaveText("Sem detalhes para este item.");
  await expect(page.locator("#edPanelTitle")).toHaveText("Sermão completo");
  await selectSlide(page, 2);
  await expect(page.locator("#edNotesEmpty")).toHaveText("Ler o texto em voz alta.");
  const panelTitle = page.locator("#edPanelTitle");
  await expect(panelTitle).toHaveAttribute("contenteditable", /^(true|plaintext-only)$/);
  await expect(panelTitle).toHaveAttribute("aria-label", "Título do slide no painel");
  await retype(page, panelTitle, "Painel da leitura");
  await expect.poll(async () => (await storedSlide(page, 2)).title).toBe("Painel da leitura");
  await present(page);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#count")).toHaveText("2 / 3");
  await page.keyboard.press("d");
  await expect(page.locator("#panelTitle")).toHaveText("Painel da leitura");
});

// ---------------------------------------------------------------------------
// Slide management
// ---------------------------------------------------------------------------

test("[E-5.2][N-9.3] add creates a blank slide after the selected one, selects it, focuses its title and announces it", async ({ page }) => {
  await openEditor(page, { sermon: numberedSermon(4) });
  await selectSlide(page, 2);
  await page.locator("#btnAddSlide").click();
  await expect.poll(() => storedTitles(page)).toEqual(["S1", "S2", "", "S3", "S4"]);
  await expect(thumb(page, 3)).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#edSlideTitle")).toBeFocused();
  await expect(live(page)).toHaveText("Slide 3 adicionado.");
  expect(await storedSlide(page, 3)).toEqual({ type: "item", label: "", title: "", points: [] });

  await selectSlide(page, 0);
  await page.locator("#btnAddSlide").click();
  await expect.poll(() => storedTitles(page)).toEqual(["", "S1", "S2", "", "S3", "S4"]);
  await expect(thumb(page, 1)).toHaveAttribute("aria-selected", "true");
  await expect(live(page)).toHaveText("Slide 1 adicionado.");

  await page.keyboard.press("Escape");
  const insert = page.locator('#edRail button.ed-insert[data-after="3"]');
  await expect(insert).toHaveAttribute("aria-label", "Adicionar slide depois do slide 3");
  await expect(page.locator('#edRail button.ed-insert[data-after="0"]')).toHaveAttribute("aria-label", "Adicionar slide depois da capa");
  await expect(insert).toHaveAttribute("tabindex", "-1");
  await thumb(page, 3).hover();
  await insert.dispatchEvent("click"); // it shows on hover of the gap (visual, PLAN-editor 5.6); the click is what matters here
  await expect.poll(() => storedTitles(page)).toEqual(["", "S1", "S2", "", "", "S3", "S4"]);
  await expect(thumb(page, 4)).toHaveAttribute("aria-selected", "true");
});

test("[E-5.3][N-11.4] delete: no dialog, selection moves, toast with Desfazer restores; Ctrl/Cmd+Z too; the cover cannot be deleted", async ({ page }) => {
  const s = numberedSermon(4);
  s.slides[2] = item("S2", { label: "Dois", minutes: 2, points: ["p"], details: [{ label: "n", text: "t" }] });
  await openEditor(page, { sermon: s });
  const dialogs = await countDialogs(page, async () => {
    await selectSlide(page, 2);
    await thumb(page, 2).focus();
    await page.keyboard.press("Delete");
    await expect.poll(() => storedTitles(page)).toEqual(["S1", "S3", "S4"]);
    await expect(thumb(page, 2)).toHaveAttribute("aria-selected", "true");
    await expect(thumb(page, 2)).toBeFocused();
    await expect(thumb(page, 2).locator(".ed-thumb-title")).toHaveText("S3");
    await expect(toastText(page)).toHaveText("Slide excluído.");
    await expect(toastUndo(page)).toHaveText("Desfazer");
    await expect(toast(page)).toHaveAttribute("role", "status");
    await expect(toast(page)).toHaveAttribute("aria-live", "polite");

    await toastUndo(page).click();
    await expect.poll(() => storedTitles(page)).toEqual(["S1", "S2", "S3", "S4"]);
    await expect(thumb(page, 2)).toHaveAttribute("aria-selected", "true");
    await expect(canvas(page)).toHaveAttribute("data-index", "2");
    expect(await storedSlide(page, 2)).toEqual(s.slides[2]);
    await expect(toast(page)).not.toHaveAttribute("data-state", "shown");

    await thumb(page, 2).focus();
    await page.keyboard.press("Backspace");
    await expect.poll(() => storedTitles(page)).toEqual(["S1", "S3", "S4"]);
    await page.keyboard.press(UNDO);
    await expect.poll(() => storedTitles(page)).toEqual(["S1", "S2", "S3", "S4"]);

    await selectSlide(page, 4);
    await page.keyboard.press("Delete");
    await expect.poll(() => storedTitles(page)).toEqual(["S1", "S2", "S3"]);
    await expect(thumb(page, 3)).toHaveAttribute("aria-selected", "true");
    await expect(thumb(page, 3)).toBeFocused();

    await selectSlide(page, 0);
    await page.keyboard.press("Delete");
    await page.keyboard.press("Backspace");
    await expect(thumbs(page)).toHaveCount(4);

    await selectSlide(page, 1);
    await page.locator("#edDelete").click();
    await expect.poll(() => storedTitles(page)).toEqual(["S2", "S3"]);
    await expect(thumb(page, 1)).toBeFocused();
  });
  expect(dialogs).toBe(0);
});

test("[E-5.3] the toast hides after 6 s, stays while hovered, and hides on the next edit; it has no size while empty", async ({ page }) => {
  await openEditor(page, { sermon: numberedSermon(5), clock: true });
  const box = () => toast(page).evaluate((el) => {
    const cs = getComputedStyle(el);
    const px = (...props) => props.reduce((sum, p) => sum + parseFloat(cs.getPropertyValue(p) || "0"), 0);
    return { h: el.getBoundingClientRect().height, box: px("margin-top", "margin-bottom", "padding-top", "padding-bottom", "border-top-width", "border-bottom-width") };
  });
  await expect(toast(page)).toBeAttached();
  await expect(toast(page)).toHaveAttribute("role", "status");
  expect(await box()).toEqual({ h: 0, box: 0 });

  await selectSlide(page, 1);
  await page.locator("#edDelete").click();
  await expect(toastText(page)).toHaveText("Slide excluído.");
  await page.clock.runFor(5900);
  await expect(toast(page)).toHaveAttribute("data-state", "shown");
  await page.clock.runFor(200);
  await expect(toast(page)).not.toHaveAttribute("data-state", "shown");
  expect((await box()).h).toBe(0);

  await page.locator("#edDelete").click();
  await expect(toast(page)).toHaveAttribute("data-state", "shown");
  await page.locator("#edToast .ed-toast-box").hover();
  await page.clock.runFor(8000);
  await expect(toast(page)).toHaveAttribute("data-state", "shown");
  await page.mouse.move(1, 1);
  await page.clock.runFor(5900);
  await expect(toast(page)).toHaveAttribute("data-state", "shown");
  await page.clock.runFor(200);
  await expect(toast(page)).not.toHaveAttribute("data-state", "shown");

  await page.locator("#edDelete").click();
  await expect(toast(page)).toHaveAttribute("data-state", "shown");
  await typeAtEnd(page, page.locator("#edSlideTitle"), "x");
  await expect(toast(page)).not.toHaveAttribute("data-state", "shown");
});

test("[E-5.3] duplicate: Ctrl/Cmd+D, #edDuplicate and the menu make a deep copy right after, selected; the cover cannot be duplicated", async ({ page }) => {
  const s = numberedSermon(3);
  s.slides[2] = item("S2", { label: "Dois", minutes: 2, points: ["p"], details: [{ label: "n", items: ["i"] }] });
  await openEditor(page, { sermon: s });
  await selectSlide(page, 2);
  await page.keyboard.press("ControlOrMeta+d");
  await expect.poll(() => storedTitles(page)).toEqual(["S1", "S2", "S2", "S3"]);
  expect(await storedSlide(page, 3)).toEqual(s.slides[2]);
  await expect(thumb(page, 3)).toHaveAttribute("aria-selected", "true");
  await expect(thumb(page, 3)).toBeFocused();
  await expect(live(page)).toHaveText("Cópia do slide adicionada na posição 3.");

  await retype(page, page.locator("#edSlideTitle"), "Cópia");
  await retype(page, point(page, 0), "q");
  await expect.poll(() => storedTitles(page)).toEqual(["S1", "S2", "Cópia", "S3"]);
  expect(await storedSlide(page, 2)).toEqual(s.slides[2]);

  await selectSlide(page, 1);
  await page.locator("#edDuplicate").click();
  await expect.poll(() => storedTitles(page)).toEqual(["S1", "S1", "S2", "Cópia", "S3"]);
  await expect(thumb(page, 2)).toHaveAttribute("aria-selected", "true");

  await openThumbMenu(page, 5);
  await menuItem(page, "duplicate").click();
  await expect.poll(() => storedTitles(page)).toEqual(["S1", "S1", "S2", "Cópia", "S3", "S3"]);
  await expect(thumb(page, 6)).toHaveAttribute("aria-selected", "true");

  await selectSlide(page, 0);
  await expect(page.locator("#edDuplicate")).toBeHidden();
  await page.keyboard.press("ControlOrMeta+d");
  await expect(thumbs(page)).toHaveCount(7);
});

test("[E-5.3] the thumbnail menu: ⋯, right-click and Shift+F10; items and disabled states; keyboard; Esc returns focus; none on the cover", async ({ page }) => {
  await openEditor(page, { sermon: numberedSermon(3) });
  await openThumbMenu(page, 1);
  await expect(menu(page)).toHaveAttribute("role", "menu");
  await expect(menu(page).locator("[data-action]")).toHaveText(["Duplicar", "Mover para cima", "Mover para baixo", "Item do sermão", "Leitura bíblica", "Excluir slide"]);
  expect(await menu(page).locator("[data-action]").evaluateAll((els) => els.map((e) => e.dataset.action))).toEqual(["duplicate", "up", "down", "layout-item", "layout-reading", "delete"]);
  expect(await menu(page).locator("[data-action]").evaluateAll((els) => els.map((e) => e.getAttribute("role")))).toEqual(["menuitem", "menuitem", "menuitem", "menuitemradio", "menuitemradio", "menuitem"]);
  await expect(menuItem(page, "up")).toBeDisabled();
  await expect(menuItem(page, "up")).toHaveAttribute("aria-disabled", "true");
  await expect(menuItem(page, "down")).toBeEnabled();
  await expect(menuItem(page, "layout-item")).toHaveAttribute("aria-checked", "true");
  await expect(menuItem(page, "duplicate")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();

  await thumb(page, 3).click({ button: "right" });
  await expect(menu(page)).toBeVisible();
  await expect(menuItem(page, "down")).toBeDisabled();
  await expect(menuItem(page, "up")).toBeEnabled();
  await page.locator("#edSlideName").click();
  await expect(menu(page)).toBeHidden();

  await selectSlide(page, 2);
  await thumb(page, 2).focus();
  await page.keyboard.press("Shift+F10");
  await expect(menu(page)).toBeVisible();
  await expect(menuItem(page, "duplicate")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(menuItem(page, "up")).toBeFocused();
  await page.keyboard.press("End");
  await expect(menuItem(page, "delete")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(menuItem(page, "duplicate")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();
  await expect(thumb(page, 2)).toBeFocused();

  await page.keyboard.press("Shift+F10");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(menu(page)).toBeHidden();
  await expect.poll(() => storedTitles(page)).toEqual(["S2", "S1", "S3"]);

  await thumb(page, 0).click({ button: "right" });
  await expect(menu(page)).toBeHidden();
  await thumb(page, 0).focus();
  await page.keyboard.press("Shift+F10");
  await expect(menu(page)).toBeHidden();
});

test("[E-5.3][N-9.2] the layout switch: item with points to reading with no dialog, a toast and an announcement; undo restores the points", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  await selectSlide(page, 1);
  const dialogs = await countDialogs(page, async () => {
    await page.locator("#edLayout").click();
    await expect(menu(page)).toBeVisible();
    await expect(page.getByRole("menuitemradio", { name: "Item do sermão", exact: true })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("menuitemradio", { name: "Leitura bíblica", exact: true })).toHaveAttribute("aria-checked", "false");
    await page.getByRole("menuitemradio", { name: "Leitura bíblica", exact: true }).click();
    await expect.poll(async () => (await storedSlide(page, 1)).type).toBe("reading");
    expect("points" in (await storedSlide(page, 1))).toBe(false);
    await expect(toastText(page)).toHaveText("Os lembretes deste slide foram removidos.");
    await expect(live(page)).toHaveText("Layout alterado para Leitura bíblica.");
    await expect(page.locator("#edLayout")).toHaveText("Layout: Leitura bíblica");
    await expect(canvas(page)).toHaveAttribute("data-type", "reading");
    await expect(thumb(page, 1)).toHaveAttribute("data-type", "reading");

    await page.keyboard.press(UNDO);
    await expect.poll(async () => (await storedSlide(page, 1)).points).toEqual(["alfa", "beta", "gama"]);
    await expect(canvas(page)).toHaveAttribute("data-type", "item");

    await page.locator("#edLayout").click();
    await menuItem(page, "layout-reading").click();
    await expect.poll(async () => (await storedSlide(page, 1)).type).toBe("reading");
    await page.locator("#edLayout").click();
    await menuItem(page, "layout-item").click();
    await expect.poll(async () => (await storedSlide(page, 1)).points).toEqual([]);
    await expect(live(page)).toHaveText("Layout alterado para Item do sermão.");

    await selectSlide(page, 2);
    await page.locator("#edLayout").click();
    await menuItem(page, "layout-reading").click();
    await expect.poll(async () => (await storedSlide(page, 2)).type).toBe("reading");
    await expect(toast(page)).not.toHaveAttribute("data-state", "shown");
  });
  expect(dialogs).toBe(0);
});

test("[E-5.3][N-2.4] limits disable the controls: 200 slides, 20 points, 50 notes", async ({ page }) => {
  const s = emptySlidesSermon(199);
  s.slides[1] = item("Cheio", { points: Array.from({ length: 20 }, (_, k) => `p${k + 1}`), details: Array.from({ length: 50 }, (_, k) => ({ label: `n${k + 1}`, text: "t" })) });
  await openEditor(page, { sermon: s });
  await expect(thumbs(page)).toHaveCount(200);
  await expect(page.locator("#btnAddSlide")).toBeDisabled();
  await selectSlide(page, 1);
  await expect(page.locator("#edDuplicate")).toBeDisabled();
  await page.keyboard.press("ControlOrMeta+d");
  await expect(thumbs(page)).toHaveCount(200);
  await openThumbMenu(page, 1);
  await expect(menuItem(page, "duplicate")).toBeDisabled();
  await page.keyboard.press("Escape");

  await expect(points(page)).toHaveCount(20);
  await expect(page.locator("#edAddPoint")).toBeDisabled();
  await caret(point(page, 19), "end");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(100);
  expect((await storedSlide(page, 1)).points).toHaveLength(20);
  await expect(page.locator("#edAddNote")).toBeDisabled();
  expect((await storedSermon(page)).slides).toHaveLength(200);
});

test("[E-5.1][E-8.1] keyboard selection on thumbnails: arrows, Home/End, roving tabindex; Enter/F2 edit; Esc returns", async ({ page }) => {
  await openEditor(page, { sermon: numberedSermon(3) });
  await thumb(page, 0).focus();
  await page.keyboard.press("ArrowDown");
  await expect(thumb(page, 1)).toBeFocused();
  await expect(thumb(page, 1)).toHaveAttribute("aria-selected", "true");
  await expect(thumb(page, 1)).toHaveAttribute("tabindex", "0");
  expect(await thumbs(page).evaluateAll((els) => els.filter((e) => e.getAttribute("tabindex") === "0").length)).toBe(1);
  await page.keyboard.press("End");
  await expect(thumb(page, 3)).toBeFocused();
  await page.keyboard.press("Home");
  await expect(thumb(page, 0)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(thumb(page, 1)).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(thumb(page, 0)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(thumb(page, 0)).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page.locator("#edCoverTitle")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(thumb(page, 0)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.locator("#edSlideTitle")).toBeFocused();
  expect(await caretOffset(page.locator("#edSlideTitle"))).toBe(2);
  await page.keyboard.press("Escape");
  await expect(thumb(page, 1)).toBeFocused();
  await page.keyboard.press("F2");
  await expect(page.locator("#edSlideTitle")).toBeFocused();
});

test("[N-9.6][N-9.8] deleting slides during a started session keeps the presenter in range; with only the cover left both show the empty state", async ({ page }) => {
  const errors = trackErrors(page);
  await openApp(page, { sermon: emptySlidesSermon(10), seed: { "pulpito:muitos-vazios": sessionState({ i: 9, started: true }) } });
  await expect(page.locator("#count")).toHaveText("9 / 10");
  await back(page);
  await selectSlide(page, 4);
  for (let n = 10; n > 3; n--) {
    await page.locator("#edDelete").click();
    await expect(thumbs(page)).toHaveCount(n);
  }
  await present(page);
  await expect(page.locator("#count")).toHaveText("3 / 3");

  await back(page);
  await selectSlide(page, 1);
  for (let n = 3; n > 0; n--) {
    await page.locator("#edDelete").click();
    await expect(thumbs(page)).toHaveCount(n);
  }
  await expect(page.locator("#edEmpty")).toHaveText("Este sermão ainda não tem slides.");
  await expect(page.locator("#btnAddSlide")).toBeVisible();
  await expect(page.locator("#edNotesEmpty")).toBeVisible();
  await present(page);
  await expect(page.locator("#btnStart")).toBeDisabled();
  await expect(page.locator("#noSlidesMsg")).toBeVisible();
  await expect(page.locator("#count")).toHaveText("");
  errors.assertNone();
});

// ---------------------------------------------------------------------------
// Reorder
// ---------------------------------------------------------------------------

test("[E-6.1][N-9.3] mouse drag: a 3 px move shows nothing; past the middle of slide 4 the indicator says 4; the drop reorders and announces", async ({ page }) => {
  await openEditor(page, { sermon: numberedSermon(5) });
  const start = await center(thumb(page, 2));
  const target = await thumb(page, 4).boundingBox();
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y + 3);
  await expect(page.locator("#edDropIndicator")).toBeHidden();
  expect(await page.locator("#edRail").getAttribute("data-dragging")).not.toBe("true");

  const y = target.y + target.height / 2 + 6;
  for (let k = 1; k <= 10; k++) await page.mouse.move(start.x, start.y + 3 + ((y - start.y - 3) * k) / 10);
  await expect(page.locator("#edRail")).toHaveAttribute("data-dragging", "true");
  await expect(thumb(page, 2)).toHaveClass(/ed-dragging/);
  await expect(page.locator("#edDropIndicator")).toBeVisible();
  await expect(page.locator("#edDropIndicator")).toHaveAttribute("data-position", "4");
  await page.mouse.up();

  await expect.poll(() => storedTitles(page)).toEqual(["S1", "S3", "S4", "S2", "S5"]);
  await expect.poll(() => thumbTitles(page)).toEqual(["Capa", "S1", "S3", "S4", "S2", "S5"]);
  await expect(thumb(page, 4)).toHaveAttribute("aria-selected", "true");
  await expect(thumb(page, 4)).toBeFocused();
  await expect(live(page)).toHaveText("Slide movido para a posição 4.");
  await expect(page.locator("#edDropIndicator")).toBeHidden();
  expect(await page.locator("#edRail").getAttribute("data-dragging")).not.toBe("true");
  expect(await thumbs(page).evaluateAll((els) => els.map((e) => e.dataset.index))).toEqual(["0", "1", "2", "3", "4", "5"]);
});

test("[E-6.1] a press with a tiny move is a click; dropping in place and Esc change nothing; the cover never drags and nothing lands before it", async ({ page }) => {
  await openEditor(page);
  const before = await thumbTitles(page);
  const s2 = await center(thumb(page, 2));
  await page.mouse.move(s2.x, s2.y);
  await page.mouse.down();
  await page.mouse.move(s2.x + 2, s2.y + 1);
  await page.mouse.up();
  await expect(thumb(page, 2)).toHaveAttribute("aria-selected", "true");
  expect(await thumbTitles(page)).toEqual(before);
  expect(await notForked(page)).toBe(true);

  await page.mouse.move(s2.x, s2.y);
  await page.mouse.down();
  await page.mouse.move(s2.x, s2.y + 12, { steps: 4 });
  await page.mouse.move(s2.x, s2.y, { steps: 4 });
  await page.mouse.up();
  expect(await thumbTitles(page)).toEqual(before);
  expect(await notForked(page)).toBe(true);

  const t5 = await thumb(page, 5).boundingBox();
  await mouseDragThumb(page, 2, { x: s2.x, y: t5.y + t5.height / 2 + 6 }, { release: false });
  await expect(page.locator("#edDropIndicator")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#edDropIndicator")).toBeHidden();
  expect(await page.locator("#edRail").getAttribute("data-dragging")).not.toBe("true");
  await page.mouse.up();
  expect(await thumbTitles(page)).toEqual(before);
  expect(await notForked(page)).toBe(true);
  await expect(page.locator("#editorExampleNotice")).toBeVisible();

  const t3 = await thumb(page, 3).boundingBox();
  await mouseDragThumb(page, 0, { x: s2.x, y: t3.y + t3.height }, { release: false });
  await expect(page.locator("#edDropIndicator")).toBeHidden();
  await page.mouse.up();
  expect(await thumbTitles(page)).toEqual(before);

  const t0 = await center(thumb(page, 0));
  const s3 = await center(thumb(page, 3));
  await mouseDragThumb(page, 3, { x: s3.x, y: t0.y - 20 }, { release: false });
  await expect(page.locator("#edDropIndicator")).toHaveAttribute("data-position", "1");
  await page.mouse.up();
  await expect.poll(async () => (await thumbTitles(page)).slice(0, 3)).toEqual(["Capa", before[3], before[1]]);
});

test("[E-6.1] autoscroll: holding near the rail's bottom edge scrolls it; the drop lands past position 10", async ({ page }) => {
  await openEditor(page, { sermon: numberedSermon(30) });
  const rail = page.locator("#edRail");
  const box = await rail.boundingBox();
  expect(await rail.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  expect(await rail.evaluate((el) => el.scrollTop)).toBe(0);
  const s2 = await center(thumb(page, 2));
  await mouseDragThumb(page, 2, { x: s2.x, y: box.y + box.height - 10 }, { release: false });
  await expect.poll(() => rail.evaluate((el) => el.scrollTop), { timeout: 8000 }).toBeGreaterThan(800); // ~135 px per thumbnail: past position 10 needs ~800 px
  await page.mouse.move(s2.x, box.y + box.height - 12);
  await page.mouse.up();
  await expect.poll(async () => (await storedTitles(page)).indexOf("S2") + 1).toBeGreaterThan(10);
});

test("[E-6.2][N-9.3] touch: a long-press drag on the phone strip reorders; a quick swipe scrolls the strip and reorders nothing", { tag: ["@mobile-only"] }, async ({ page }) => {
  await openEditor(page, { sermon: numberedSermon(8) });
  const strip = page.locator("#edRail");
  await expect(page.locator("#edThumbs")).toHaveAttribute("aria-orientation", "horizontal");
  const touch = await touchSession(page);

  const a = await center(thumb(page, 1));
  const t3 = await thumb(page, 3).boundingBox();
  const endX = t3.x + t3.width / 2 + 6;
  await touch.start(a.x, a.y);
  await page.waitForTimeout(450);
  for (let k = 1; k <= 12; k++) await touch.move(a.x + ((endX - a.x) * k) / 12, a.y);
  await expect(page.locator("#edDropIndicator")).toHaveAttribute("data-position", "3");
  await touch.end(endX, a.y);
  await expect.poll(() => storedTitles(page)).toEqual(["S2", "S3", "S1", "S4", "S5", "S6", "S7", "S8"]);
  await expect(menu(page)).toBeHidden();

  const scrollBefore = await strip.evaluate((el) => el.scrollLeft);
  const b = await center(thumb(page, 3));
  await touch.start(b.x, b.y);
  for (let k = 1; k <= 8; k++) await touch.move(b.x - 25 * k, b.y);
  await touch.end(b.x - 200, b.y);
  await expect.poll(() => strip.evaluate((el) => el.scrollLeft)).toBeGreaterThan(scrollBefore);
  expect(await storedTitles(page)).toEqual(["S2", "S3", "S1", "S4", "S5", "S6", "S7", "S8"]);
});

test("[E-6.3][N-14.2] keyboard reorder: Alt+↓ moves and keeps focus, announced; no-ops at the ends; the menu moves too", async ({ page }) => {
  await openEditor(page, { sermon: numberedSermon(4) });
  await selectSlide(page, 2);
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(() => storedTitles(page)).toEqual(["S1", "S3", "S2", "S4"]);
  const focused = page.locator("li.ed-thumb:focus");
  await expect(focused).toHaveAttribute("data-index", "3");
  await expect(focused).toHaveAttribute("aria-selected", "true");
  await expect(focused.locator(".ed-thumb-title")).toHaveText("S2");
  await expect(focused).toHaveAttribute("aria-label", "Slide 3: S2");
  await expect(live(page)).toHaveText("Slide movido para a posição 3.");
  await page.keyboard.press("Alt+ArrowRight");
  await expect.poll(() => storedTitles(page)).toEqual(["S1", "S3", "S4", "S2"]);
  await page.keyboard.press("Alt+ArrowDown");
  await page.waitForTimeout(100);
  expect(await storedTitles(page)).toEqual(["S1", "S3", "S4", "S2"]);

  await selectSlide(page, 1);
  await page.keyboard.press("Alt+ArrowUp");
  await page.waitForTimeout(100);
  expect(await storedTitles(page)).toEqual(["S1", "S3", "S4", "S2"]);
  await expect(thumb(page, 1)).toBeFocused();

  await openThumbMenu(page, 4);
  await menuItem(page, "up").click();
  await expect.poll(() => storedTitles(page)).toEqual(["S1", "S3", "S2", "S4"]);
  await openThumbMenu(page, 1);
  await menuItem(page, "down").click();
  await expect.poll(() => storedTitles(page)).toEqual(["S3", "S1", "S2", "S4"]);
  await expect(thumb(page, 2)).toHaveAttribute("aria-selected", "true");
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("[E-6.4][14.15] with reduced motion, after a keyboard move, nothing in the editor transitions or animates over 0.01 ms", async ({ page }) => {
    await openEditor(page, { sermon: numberedSermon(4) });
    await selectSlide(page, 2);
    await page.keyboard.press("Alt+ArrowDown");
    await expect.poll(() => storedTitles(page)).toEqual(["S1", "S3", "S2", "S4"]);
    const slow = await page.locator("#view-editor").evaluate((view) => {
      const ms = (list) =>
        Math.max(0, ...list.split(",").map((p) => {
          const m = /^\s*([\d.]+(?:e-?\d+)?)(ms|s)\s*$/i.exec(p);
          return m ? parseFloat(m[1]) * (m[2].toLowerCase() === "s" ? 1000 : 1) : 0;
        }));
      const out = [];
      for (const el of [view, ...view.querySelectorAll("*")]) {
        const cs = getComputedStyle(el);
        const t = ms(cs.transitionDuration);
        const a = cs.animationName !== "none" ? ms(cs.animationDuration) : 0;
        if (t > 0.01 || a > 0.01) out.push(`${el.tagName}#${el.id}.${el.className} ${cs.transitionDuration} ${cs.animationDuration}`);
      }
      return out;
    });
    expect(slow).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Undo / redo
// ---------------------------------------------------------------------------

test("[E-7.1] undo and redo: Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y and the buttons; structure and selection come back", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  await selectSlide(page, 1);
  await retype(page, page.locator("#edSlideTitle"), "Mudado");
  await expect.poll(async () => (await storedSlide(page, 1)).title).toBe("Mudado");
  await expect(page.locator("#btnUndo")).toBeEnabled();
  await page.keyboard.press(UNDO);
  await expect.poll(async () => (await storedSlide(page, 1)).title).toBe("Primeiro");
  await expect(page.locator("#edSlideTitle")).toHaveText("Primeiro");
  await expect(live(page)).toHaveText("Alteração desfeita.");
  await expect(page.locator("#btnRedo")).toBeEnabled();
  await page.keyboard.press(REDO);
  await expect.poll(async () => (await storedSlide(page, 1)).title).toBe("Mudado");
  await expect(live(page)).toHaveText("Alteração refeita.");
  await page.keyboard.press(UNDO);
  await expect.poll(async () => (await storedSlide(page, 1)).title).toBe("Primeiro");
  await page.keyboard.press("Control+y");
  await expect.poll(async () => (await storedSlide(page, 1)).title).toBe("Mudado");
  await expect(page.locator("#btnRedo")).toBeDisabled();

  await page.locator("#btnUndo").click();
  await expect.poll(async () => (await storedSlide(page, 1)).title).toBe("Primeiro");
  await page.locator("#btnRedo").click();
  await expect.poll(async () => (await storedSlide(page, 1)).title).toBe("Mudado");

  await selectSlide(page, 2);
  await page.locator("#edDelete").click();
  await expect.poll(() => storedTitles(page)).toEqual(["Mudado"]);
  await expect(thumb(page, 1)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press(UNDO);
  await expect.poll(() => storedTitles(page)).toEqual(["Mudado", "Segundo"]);
  await expect(thumb(page, 2)).toHaveAttribute("aria-selected", "true");
  expect(await storedSlide(page, 2)).toEqual(richSermon().slides[2]);
});

test("[E-7.1] coalescing (fake clock): quick typing is one step; a pause over 800 ms starts another; two fields are two steps", async ({ page }) => {
  await openEditor(page, { sermon: richSermon(), clock: true });
  await selectSlide(page, 1);
  const title = page.locator("#edSlideTitle");
  const stored = async () => (await storedSlide(page, 1)).title;
  await typeAtEnd(page, title, "abc");
  await expect.poll(stored).toBe("Primeiroabc");
  await page.keyboard.press(UNDO);
  await expect.poll(stored).toBe("Primeiro");
  await expect(page.locator("#btnUndo")).toBeDisabled();

  await typeAtEnd(page, title, "ab");
  await page.clock.runFor(1000);
  await typeAtEnd(page, title, "cd");
  await expect.poll(stored).toBe("Primeiroabcd");
  await page.keyboard.press(UNDO);
  await expect.poll(stored).toBe("Primeiroab");
  await page.keyboard.press(UNDO);
  await expect.poll(stored).toBe("Primeiro");

  await typeAtEnd(page, title, "x");
  await typeAtEnd(page, page.locator("#edLabel"), "y");
  await expect.poll(async () => (await storedSlide(page, 1)).label).toBe("Parte umy");
  await page.keyboard.press(UNDO);
  await expect.poll(async () => (await storedSlide(page, 1)).label).toBe("Parte um");
  expect(await stored()).toBe("Primeirox");
  await page.keyboard.press(UNDO);
  await expect.poll(stored).toBe("Primeiro");
});

test("[E-7.2][N-3.4] undo after the fork stays on the fork: original title back, the fork id kept, no example badge", async ({ page }) => {
  await openEditor(page);
  await page.locator("#edTitle").fill("Meu título");
  await expect(page.locator("#editorStatus")).toHaveText(MSG.fork);
  await expect(page.locator("#editorExampleNotice")).toBeHidden();
  await expect.poll(async () => (await storedSermon(page)).id).toBe(FORK_ID);
  await page.keyboard.press(UNDO);
  await expect(page.locator("#edTitle")).toHaveValue("Sem área VIP na casa do Rei");
  await expect.poll(async () => (await storedSermon(page)).title).toBe("Sem área VIP na casa do Rei");
  expect((await storedSermon(page)).id).toBe(FORK_ID);
  await expect(page.locator("#btnUndo")).toBeDisabled();
  await expect(page.locator("#editorExampleNotice")).toBeHidden();
  await expect(page.locator("#edCanvas p.exemplo")).toHaveCount(0);
  await present(page);
  await expect(page.locator("#exampleBadge")).toHaveCount(0);
});

test("[E-7.2] history resets when another sermon becomes the working copy; it survives Apresentar and back", async ({ page }) => {
  const other = sermon({ id: "outro", title: "Outro sermão", slides: [cover(), item("O1")] });
  await openEditor(page, {
    sermon: richSermon(),
    seed: { [KEYS.library]: { version: 1, entries: [{ id: "outro", name: "Outro sermão", savedAt: "2026-02-02T10:00:00.000Z", sermon: other }] } },
  });
  await selectSlide(page, 1);
  await typeAtEnd(page, page.locator("#edSlideTitle"), " editado");
  await expect(page.locator("#btnUndo")).toBeEnabled();
  await present(page);
  await back(page);
  await expect(page.locator("#btnUndo")).toBeEnabled();
  await expect(selectedThumb(page)).toHaveAttribute("data-index", "1");
  await page.locator("#btnUndo").click();
  await expect.poll(async () => (await storedSlide(page, 1)).title).toBe("Primeiro");

  await typeAtEnd(page, page.locator("#edSlideTitle"), "!");
  await go(page, "#/biblioteca");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Abrir Outro sermão", exact: true }).click();
  await expect.poll(async () => (await storedSermon(page)).id).toBe("outro");
  await back(page);
  await expect(page.locator("#btnUndo")).toBeDisabled();
  await expect(page.locator("#btnRedo")).toBeDisabled();
  await expect(thumb(page, 0)).toHaveAttribute("aria-selected", "true");
});

// ---------------------------------------------------------------------------
// Integration
// ---------------------------------------------------------------------------

test("[E-9.1][N-3.2][N-3.4] navigating, selecting and changing the theme never fork the example; the first text edit does, without old session data", async ({ page }) => {
  const stale = sessionState({ i: 5, started: true });
  await openEditor(page, { seed: { [`pulpito:${FORK_ID}`]: stale } });
  for (const k of [1, 3, 2, 0]) await selectSlide(page, k);
  await openDesign(page);
  await page.keyboard.press("Escape");
  await clickMore(page, "#edTheme");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await present(page);
  await expect(page.locator("#exampleBadge")).toBeVisible();
  await back(page);
  expect(await notForked(page)).toBe(true);
  await expect(page.locator("#editorExampleNotice")).toBeVisible();

  await selectSlide(page, 1);
  await typeAtEnd(page, page.locator("#edSlideTitle"), "!");
  await expect(page.locator("#editorStatus")).toHaveText(MSG.fork);
  await expect.poll(async () => (await storedSermon(page)).id).toBe(FORK_ID);
  expect(await readKey(page, `pulpito:${FORK_ID}`)).not.toEqual(stale);
});

test("[E-9.1][N-12.3][14.5] a failed working-copy write shows the warning through add, move, delete and undo; the next good write clears it", async ({ page }) => {
  await openEditor(page, { sermon: numberedSermon(3) });
  await failWrites(page, KEYS.current);
  await selectSlide(page, 1);
  await typeAtEnd(page, page.locator("#edSlideTitle"), "!");
  const status = page.locator("#editorStatus");
  await expect(status).toHaveText(MSG.workingSaveFailed);
  await page.locator("#btnAddSlide").click();
  await expect(thumbs(page)).toHaveCount(5);
  await expect(status).toHaveText(MSG.workingSaveFailed);
  await thumb(page, 2).focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(status).toHaveText(MSG.workingSaveFailed);
  await page.keyboard.press("Delete");
  await expect(thumbs(page)).toHaveCount(4);
  await expect(status).toHaveText(MSG.workingSaveFailed);
  await page.keyboard.press(UNDO);
  await expect(thumbs(page)).toHaveCount(5);
  await expect(status).toHaveText(MSG.workingSaveFailed);

  await restoreWrites(page);
  await selectSlide(page, 2);
  await expect(page.locator("#edSlideTitle")).toHaveText("S1!");
  await typeAtEnd(page, page.locator("#edSlideTitle"), "?");
  await expect(status).not.toHaveText(MSG.workingSaveFailed);
  await expect.poll(() => storedTitles(page)).toEqual(["", "S1!?", "S2", "S3"]);
});

test("[E-9.1][N-9.4][N-12.1] switching modes and reloading lose nothing: title, a point, minutes, a note and the accent", { tag: ["@mobile"] }, async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  await page.locator("#edTitle").fill("Título novo");
  await selectSlide(page, 1);
  await retype(page, point(page, 0), "alfa novo");
  await page.locator("#edMinutesInc").click();
  if ((await page.locator("#edNotesToggle").getAttribute("aria-expanded")) === "false") await page.locator("#edNotesToggle").click();
  await retype(page, note(page, 0).locator("h3.ed-note-label"), "Nota nova");
  await openDesign(page);
  await page.locator("#accentGroup").getByText("Verde", { exact: true }).click();
  await page.locator("#btnDesignClose").click();
  await expect.poll(async () => (await storedSermon(page)).appearance).toEqual({ accent: "#5cc08a" });

  await present(page);
  await expect(page.locator("#stage .capa .titulo")).toHaveText("Título novo");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#stage .topicos li").first()).toHaveText("alfa novo");
  expect(await textContent(page.locator("#stage .rotulo"))).toBe("Parte um · 30 s");
  await page.keyboard.press("d");
  await expect(page.locator("#panelBody h3").first()).toHaveText("Nota nova");
  expect(await cssVar(page, "--accent")).toBe(await page.evaluate(async () => (await import(new URL("js/core/index.js", document.baseURI).href)).core.adjustAccent("#5cc08a", document.documentElement.dataset.theme)));
  await page.keyboard.press("Escape");

  await back(page);
  await expect(selectedThumb(page)).toHaveAttribute("data-index", "1");
  await reload(page);
  await expect(body(page)).toHaveAttribute("data-view", "editor");
  await expect(page.locator("#edTitle")).toHaveValue("Título novo");
  await selectSlide(page, 1);
  await expect(point(page, 0)).toHaveText("alfa novo");
  await expect(page.locator("#edMinutes")).toHaveValue("0,5");
  const s = await storedSermon(page);
  expect(s.slides[1].details[0].label).toBe("Nota nova");
  expect(s.appearance).toEqual({ accent: "#5cc08a" });
  expect(await cssVar(page, "--accent")).toBe(await page.evaluate(async () => (await import(new URL("js/core/index.js", document.baseURI).href)).core.adjustAccent("#5cc08a", document.documentElement.dataset.theme)));
});

test("[E-9.1][N-10.1][A-1] Salvar arquivo round trip with the appearance: canonical text, dirty cleared; reopening the file restores content, accent and font", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  await page.locator("#edTitle").fill("Com aparência");
  await openDesign(page);
  await page.locator("#accentGroup").getByText("Azul", { exact: true }).click();
  await page.locator("#fontGroup").getByText("Georgia (serifada)", { exact: true }).click();
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await storedSermon(page)).appearance).toEqual({ accent: "#6ea8fe", font: "georgia" });

  const [download] = await Promise.all([page.waitForEvent("download"), E.saveVia(page, "#btnEditorExport")]);
  const text = fs.readFileSync(await download.path(), "utf8");
  const parsed = JSON.parse(text);
  expect(Object.keys(parsed)).toEqual(["schemaVersion", "id", "title", "passage", "reading", "appearance", "slides"]);
  expect(parsed.appearance).toEqual({ accent: "#6ea8fe", font: "georgia" });
  expect(text).toBe(await page.evaluate(async (s) => (await import(new URL("js/core/index.js", document.baseURI).href)).core.serializeSermon(s), await storedSermon(page)));
  await expect.poll(async () => (await workingCopy(page)).dirty).toBe(false);

  page.on("dialog", (d) => d.accept());
  await go(page, "#/biblioteca");
  await libMenu(page, "#miLoadExample");
  await expect.poll(async () => (await storedSermon(page).catch(() => ({ id: "sermao-exemplo" }))).id).toBe("sermao-exemplo");
  await expect(page.locator("html")).toHaveAttribute("data-font", "padrao");
  await page.locator("#fileInput").setInputFiles(await download.path());
  await expect.poll(async () => (await storedSermon(page)).title).toBe("Com aparência");
  await expect(page.locator("html")).toHaveAttribute("data-font", "georgia");
  expect(await cssVar(page, "--accent")).toBe(await page.evaluate(async () => (await import(new URL("js/core/index.js", document.baseURI).href)).core.adjustAccent("#6ea8fe", document.documentElement.dataset.theme)));
});

test("[N-9.4][N-3.5] Salvar na biblioteca from the editor saves and clears the unsaved mark; the example is refused", async ({ page }) => {
  await openEditor(page, { sermon: richSermon(), dirty: true });
  await E.saveVia(page, "#btnEditorSave");
  await expect(page.locator("#editorStatus")).toHaveText("Sermão salvo na biblioteca.");
  expect((await workingCopy(page)).dirty).toBe(false);
  expect((await readKey(page, KEYS.library)).entries.map((e) => e.id)).toEqual(["rico"]);

  await page.evaluate(() => localStorage.clear());
  await reload(page);
  await expect(body(page)).toHaveAttribute("data-view", "editor");
  await E.saveVia(page, "#btnEditorSave");
  await expect(page.locator("#editorStatus")).toHaveText("O sermão de exemplo está sempre disponível e não precisa ser salvo. Edite-o para criar a sua cópia.");
  expect(await readKey(page, KEYS.library)).toBeNull();
});

test("[E-8.1][R-6.1] no console or page errors through a full editing session", async ({ page }) => {
  const errors = trackErrors(page);
  await openEditor(page);
  for (const k of [0, 1, 2, 3, 10]) await selectSlide(page, k);
  await selectSlide(page, 2);
  await typeAtEnd(page, page.locator("#edSlideTitle"), " *novo*");
  await paste(point(page, 0), { "text/plain": "colado", "text/html": "<i>colado</i>" });
  await page.locator("#btnAddSlide").click();
  await page.keyboard.type("Slide novo");
  await selectSlide(page, 3);
  await page.keyboard.press("ControlOrMeta+d");
  await selectSlide(page, 4);
  await page.locator("#edDelete").click();
  await toastUndo(page).click();
  const t6 = await thumb(page, 6).boundingBox();
  const s4 = await center(thumb(page, 4));
  await mouseDragThumb(page, 4, { x: s4.x, y: t6.y + t6.height / 2 + 6 });
  await selectSlide(page, 1);
  await page.locator("#edLayout").click();
  await menuItem(page, "layout-reading").click();
  await selectSlide(page, 2);
  await page.locator("#edAddNote").click();
  await page.keyboard.type("Nota");
  await openDesign(page);
  await page.locator("#accentGroup").getByText("Coral", { exact: true }).click();
  await page.locator("#fontGroup").getByText("Charter (serifada)", { exact: true }).click();
  await page.locator("#btnDesignClose").click();
  await page.keyboard.press(UNDO);
  await page.keyboard.press(REDO);
  await present(page);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  errors.assertNone();
});

// ---------------------------------------------------------------------------
// Narrow screens
// ---------------------------------------------------------------------------

test.describe("phone width", () => {
  test.use({ viewport: { width: 393, height: 851 } });

  test("[E-1.2][N-15.6] the strip: horizontal thumbnails above the canvas, scrolling inside itself; full-width canvas; notes collapsed; add and edit work", { tag: ["@mobile"] }, async ({ page }) => {
    await openEditor(page, { sermon: numberedSermon(10) });
    await expect(page.locator("#edThumbs")).toHaveAttribute("aria-orientation", "horizontal");
    const strip = await page.locator("#edRail").boundingBox();
    const cv = await canvas(page).boundingBox();
    expect(strip.y + strip.height, "the strip is above the canvas").toBeLessThanOrEqual(cv.y + 1);
    const xs = await thumbs(page).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().x));
    for (let k = 1; k < xs.length; k++) expect(xs[k], `thumb ${k} is right of thumb ${k - 1}`).toBeGreaterThan(xs[k - 1]);
    expect(await page.locator("#edRail").evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    const fits = await page.locator("#view-editor").evaluate((v) => ({ view: v.scrollWidth <= v.clientWidth, doc: document.documentElement.scrollWidth <= document.documentElement.clientWidth }));
    expect(fits).toEqual({ view: true, doc: true });
    const width = await page.evaluate(() => document.documentElement.clientWidth);
    expect(cv.width).toBeGreaterThanOrEqual(width - 2 * 16 - 2);
    expect(cv.width).toBeLessThanOrEqual(width);
    await expect(page.locator("#edNotesToggle")).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#edNotesBody")).toBeHidden();
    await page.locator("#edNotesToggle").click();
    await expect(page.locator("#edNotesBody")).toBeVisible();
    const hide = await page.locator("#view-editor a.voltar span.ed-narrow-hide").evaluate((el) => {
      const r = el.getBoundingClientRect();
      return !el.checkVisibility() || r.width <= 1 || r.height <= 1;
    });
    expect(hide, "only ← is visible in the back link").toBe(true);
    expect(await textContent(page.locator("#view-editor a.voltar"))).toBe("← Voltar à apresentação");
    const viewWidth = await thumb(page, 1).locator(".ed-thumb-view").evaluate((el) => el.getBoundingClientRect().width);
    expect(Math.abs(viewWidth - 112), `thumbnail render ${viewWidth}px wide`).toBeLessThanOrEqual(1);

    await selectSlide(page, 2);
    await page.locator("#btnAddSlide").click();
    await expect(page.locator("#edSlideTitle")).toBeFocused();
    await page.keyboard.type("No celular");
    await expect.poll(async () => (await storedSlide(page, 3)).title).toBe("No celular");
    expect(parseFloat(await page.locator("#edSlideTitle").evaluate((el) => getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  });
});

for (const theme of ["light", "dark"]) {
  test(`[E-1.2][N-15.6] phone, ${theme}: every visible button and non-radio input in the editor is at least 44 px tall (Design open too)`, { tag: ["@mobile-only"] }, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await openEditor(page, { sermon: richSermon() });
    await selectSlide(page, 1);
    await page.locator("#edNotesToggle").click();
    const check = async (where) => {
      const hs = await page.locator("#view-editor :is(button, input:not([type=radio]))").evaluateAll(heights);
      expect(hs.length, where).toBeGreaterThan(5);
      expect(hs.filter((h) => h.height < 44), where).toEqual([]);
    };
    await check("editor");
    await expect(page.locator("#view-editor button.ed-insert").first()).toBeHidden();
    await expect(thumb(page, 1).locator("button.ed-thumb-menu")).toBeVisible();
    await openDesign(page);
    await check("Design open");
  });
}

// ---------------------------------------------------------------------------
// Themes with a custom accent
// ---------------------------------------------------------------------------

for (const [theme, shown] of [["light", "#000000"], ["dark", "#808080"]]) {
  test.describe(`${theme} theme with a black sermon accent`, () => {
    test.use({ colorScheme: theme });

    test(`[E-2.3][A-2][N-14.4] ${theme}: --accent is ${shown}; the canvas, a thumbnail and the focus ring use it; all editor text meets the contrast rule`, async ({ page }) => {
      const s = richSermon();
      s.appearance = { accent: "#000000" };
      await openEditor(page, { sermon: s });
      expect(await cssVar(page, "--accent")).toBe(shown);
      await selectSlide(page, 1);
      await expect(page.locator("#edCanvas .rotulo")).toHaveCSS("color", toRgbString(shown));
      await expect(thumb(page, 1).locator(".ed-thumb-view .rotulo")).toHaveCSS("color", toRgbString(shown));
      await page.locator("#edSlideTitle").focus();
      await expect(page.locator("#edSlideTitle")).toHaveCSS("outline-color", toRgbString(shown));
      await page.keyboard.press("Escape");

      const check = async (where) => {
        const infos = await page.locator("#view-editor :is(p, h2, h3, a, li, button, span, div.titulo, div.rotulo, div.texto, legend, label)").evaluateAll(colorInfo);
        let n = 0;
        for (const info of infos) {
          if (info.disabled || info.label.includes("ed-thumb-view")) continue;
          const large = info.fontSize >= 24 || (info.fontWeight >= 700 && info.fontSize >= 18.66);
          expect(contrast(info.color, info.background), `${where}: ${info.label} "${info.text}" ${info.color} on ${info.background}`).toBeGreaterThanOrEqual(large ? 3 : 4.5);
          n += 1;
        }
        expect(n, where).toBeGreaterThan(10);
      };
      await check("editor");
      await openDesign(page);
      await check("Design open");
      void EXPECTED;
      void writeStorage;
    });
  });
}
