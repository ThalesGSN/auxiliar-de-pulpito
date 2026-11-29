const { test, expect } = require("@playwright/test");
const {
  openApp, go, workingCopy, answerNextDialog, countDialogs, readKey, trackErrors, toSlide,
} = require("./helpers/app");
const { fixtureJson } = require("./helpers/fixtures");
const { sermon, cover, item, richSermon, numberedSermon, emptySlidesSermon, sessionState } = require("./helpers/sermons");

const MSG_FORK = "Uma cópia do exemplo foi criada para você editar. O exemplo original continua disponível em “Sermões salvos”.";
const MSG_EXAMPLE_NOTICE =
  "Este é o sermão de exemplo. Ao alterar qualquer campo, uma cópia sua será criada e o exemplo original continuará disponível.";
const MSG_STORAGE_NOTICE = "Os dados ficam apenas neste navegador. Use “Salvar JSON” para guardar uma cópia segura no seu computador.";
const MSG_WORKING_SAVE_FAILED =
  "Atenção: não foi possível guardar as alterações neste navegador. Use “Salvar JSON” para não perder o trabalho.";
const MSG_TYPE_TO_READING = "Mudar para leitura bíblica remove os lembretes deste slide. Continuar?";

const body = (page) => page.locator("body");
const card = (page, k) => page.locator(`#edSlides > li[data-index="${k}"]`);
const field = (container, name) => container.getByLabel(name, { exact: true });
const slideTitle = (page, k) => field(card(page, k), "Título");
const button = (container, name) => container.getByRole("button", { name, exact: true });
const blocksOf = (page, k) => card(page, k).locator("li.ed-block");
const pointInputs = (page, k) => card(page, k).locator("ul.ed-points input");

async function titles(page) {
  const n = await page.locator("#edSlides > li").count();
  const out = [];
  for (let k = 1; k < n; k++) out.push(await slideTitle(page, k).inputValue());
  return out;
}
const values = (locator) => locator.evaluateAll((els) => els.map((e) => e.value));

const openEditor = (page, options = {}) => openApp(page, { ...options, hash: "#/editar" });
const present = async (page) => {
  await page.locator("#btnEditorPresent").click();
  await expect(body(page)).toHaveAttribute("data-view", "presenter");
};
const slideOf = async (page, k) => (await workingCopy(page)).sermon.slides[k];

// ---------------------------------------------------------------------------
// Structure and fields
// ---------------------------------------------------------------------------

test("[N-9.1][N-3.2][N-9.2] the editor shows the working copy: fields, maxlength limits, the example notice, toolbar and notices", async ({ page }) => {
  await openEditor(page);
  await expect(page.locator("#editorHeading")).toHaveText("Editar sermão");
  await expect(page.locator("#editorExampleNotice")).toBeVisible();
  await expect(page.locator("#editorExampleNotice")).toHaveText(MSG_EXAMPLE_NOTICE);
  await expect(page.locator("#btnEditorPresent")).toHaveText("Apresentar");
  await expect(page.locator("#btnEditorSave")).toHaveText("Salvar na biblioteca");
  await expect(page.locator("#btnEditorExport")).toHaveText("Salvar JSON");
  await expect(page.locator("#editorStatus")).toHaveAttribute("role", "status");
  await expect(page.locator("#editorStorageNotice")).toHaveText(MSG_STORAGE_NOTICE);
  await expect(page.locator("#editorLive")).toHaveAttribute("aria-live", "polite");
  await expect(page.locator("#editorLive")).toHaveClass(/sr-only/);

  const set = page.locator("#edSermon");
  await expect(set.locator("legend")).toHaveText("Sermão");
  for (const [id, label, value, max] of [
    ["edTitle", "Título do sermão", "Sem área VIP na casa do Rei", "300"],
    ["edPassage", "Passagem bíblica", "Tiago 2.1-13", "200"],
    ["edReadingRef", "Referência da leitura", "Tiago 2.1-13", "200"],
    ["edReadingVersion", "Versão da Bíblia", "BLT", "50"],
  ]) {
    const input = page.locator(`#${id}`);
    await expect(set.getByLabel(label, { exact: true })).toHaveAttribute("id", id);
    await expect(input).toHaveValue(value);
    await expect(input).toHaveAttribute("maxlength", max);
  }
  const verses = set.getByLabel("Texto da leitura (um versículo por linha, começando pelo número)");
  await expect(verses).toHaveAttribute("id", "edVerses");
  await expect(verses).toHaveValue(fixtureJson("blt-tiago-2.json").verses.map((v) => `${v.n} ${v.text}`).join("\n"));
  await expect(set.locator("p.hint")).toHaveText("Opcional. Se ficar vazio, o texto pode ser colado no próprio slide de leitura.");
});

test("[N-9.2][N-9.3] the slide list: cover card, slide cards, controls, labels and attributes", async ({ page }) => {
  await openEditor(page);
  await expect(page.locator("#edSlidesHeading")).toHaveText("Slides");
  await expect(page.locator("#edSlides")).toHaveJSProperty("tagName", "OL");
  await expect(page.locator("#edSlides > li")).toHaveCount(11);

  const cv = page.locator("#edSlides > li.ed-slide.ed-cover");
  await expect(cv).toHaveAttribute("data-index", "0");
  await expect(cv.locator("h3")).toHaveText("Capa");
  await expect(cv.locator("p")).toHaveText("Mostra o título, a passagem e o tempo estimado.");
  await expect(cv.locator("button, input, select, textarea, .ed-handle")).toHaveCount(0);

  const c2 = card(page, 2);
  await expect(c2).toHaveClass(/ed-slide/);
  await expect(c2.locator("h3.ed-slide-heading")).toHaveText("Slide 2");
  await expect(c2.locator(".ed-handle")).toHaveAttribute("aria-hidden", "true");
  await expect(c2.locator(".ed-handle")).toHaveText("⠿");
  expect(await c2.locator(".ed-handle").evaluate((el) => getComputedStyle(el).touchAction)).toBe("none");

  const type = field(c2, "Tipo do slide");
  await expect(type).toHaveValue("item");
  await expect(type.locator("option")).toHaveText(["Item do sermão", "Leitura bíblica"]);
  expect(await type.locator("option").evaluateAll((o) => o.map((x) => x.value))).toEqual(["item", "reading"]);

  await expect(field(c2, "Rótulo")).toHaveValue("Introdução");
  await expect(field(c2, "Rótulo")).toHaveAttribute("maxlength", "200");
  await expect(field(c2, "Título")).toHaveValue("A régua do coração");
  await expect(field(c2, "Título")).toHaveAttribute("maxlength", "300");
  const minutes = field(c2, "Minutos previstos");
  await expect(minutes).toHaveValue(/^3[.,]5$/);
  for (const [attr, value] of [["type", "text"], ["inputmode", "decimal"], ["autocomplete", "off"]]) {
    await expect(minutes).toHaveAttribute(attr, value);
  }

  await expect(c2.getByRole("group", { name: "Lembretes (até 3)" })).toHaveCount(1);
  await expect(pointInputs(page, 2)).toHaveCount(3);
  await expect(field(c2, "Lembrete 2")).toHaveValue("*The Man in the High Castle*");
  await expect(field(c2, "Lembrete 2")).toHaveAttribute("maxlength", "500");
  await expect(button(c2, "Mover lembrete 2 para cima")).toBeVisible();
  await expect(button(c2, "Mover lembrete 2 para baixo")).toBeVisible();
  await expect(button(c2, "Remover lembrete 2")).toBeVisible();
  await expect(button(c2, "Adicionar lembrete")).toHaveClass(/ed-add-point/);

  await expect(c2.getByRole("group", { name: "Detalhes (painel lateral)" })).toHaveCount(1);
  const blocks = blocksOf(page, 2);
  await expect(blocks).toHaveCount(3);
  const b1 = blocks.nth(0);
  await expect(field(b1, "Título do bloco")).toHaveValue("Pedir para abrir em");
  await expect(field(b1, "Título do bloco")).toHaveAttribute("maxlength", "200");
  await expect(field(b1, "Formato")).toHaveValue("text");
  await expect(field(b1, "Conteúdo")).toHaveValue("Tiago 2.1-13");
  const kind = field(blocks.nth(1), "Formato");
  await expect(kind).toHaveValue("paragraphs");
  await expect(kind.locator("option")).toHaveText(["Lista (um item por linha)", "Parágrafo", "Parágrafos (separe com uma linha em branco)"]);
  expect(await kind.locator("option").evaluateAll((o) => o.map((x) => x.value))).toEqual(["items", "text", "paragraphs"]);
  await expect(field(blocks.nth(1), "Conteúdo")).toHaveValue(/\n\n/);
  await expect(button(b1, "Mover bloco 1 para cima")).toBeVisible();
  await expect(button(b1, "Mover bloco 1 para baixo")).toBeVisible();
  await expect(button(b1, "Remover bloco 1")).toBeVisible();
  await expect(button(c2, "Adicionar bloco")).toHaveClass(/ed-add-block/);

  await expect(button(c2, "Mover slide 2 para cima")).toHaveClass(/ed-up/);
  await expect(button(c2, "Mover slide 2 para baixo")).toHaveClass(/ed-down/);
  await expect(button(c2, "Remover slide 2")).toHaveClass(/ed-remove/);
  await expect(button(card(page, 1), "Mover slide 1 para cima")).toBeDisabled();
  await expect(button(card(page, 10), "Mover slide 10 para baixo")).toBeDisabled();
  await expect(button(card(page, 10), "Mover slide 10 para cima")).toBeEnabled();
  await expect(page.locator("#btnAddSlide")).toHaveText("Adicionar slide");
});

test("[N-9.2] a reading slide has no reminders fieldset but has details; the example's reading card shows its type", async ({ page }) => {
  await openEditor(page);
  const reading = card(page, 3);
  await expect(field(reading, "Tipo do slide")).toHaveValue("reading");
  await expect(reading.getByRole("group", { name: "Lembretes (até 3)" })).toHaveCount(0);
  await expect(reading.getByRole("group", { name: "Detalhes (painel lateral)" })).toHaveCount(1);
  await expect(reading.locator("li.ed-block")).toHaveCount(1);
  await expect(field(reading.locator("li.ed-block").first(), "Título do bloco")).toHaveValue("Texto bíblico");
  await expect(field(reading.locator("li.ed-block").first(), "Formato")).toHaveValue("text");
  await expect(field(reading, "Título")).toHaveValue("Tiago 2.1-13");
  await expect(field(reading, "Minutos previstos")).toHaveValue("2");
});

test("[N-3.2][N-3.4] opening and leaving the editor without a change does not fork the example", async ({ page }) => {
  await openEditor(page);
  await expect(page.locator("#editorExampleNotice")).toBeVisible();
  await present(page);
  await expect(page.locator("#exampleBadge")).toHaveText("Sermão de exemplo");
  const wc = await workingCopy(page);
  expect(wc.sermon.id).toBe("sermao-exemplo");
  expect(wc.dirty).toBe(false);
});

// ---------------------------------------------------------------------------
// Forking the example (N-3.4)
// ---------------------------------------------------------------------------

test("[N-3.4][N-3.3] the first edit forks the example: status, notice and badge disappear, new id, dirty", async ({ page }) => {
  await openEditor(page);
  await page.locator("#edTitle").fill("Minha versão");
  await expect(page.locator("#editorStatus")).toHaveText(MSG_FORK);
  await expect(page.locator("#editorExampleNotice")).toBeHidden();
  const wc = await workingCopy(page);
  expect(wc.sermon.id).toBe("sem-area-vip-na-casa-do-rei");
  expect(wc.sermon.title).toBe("Minha versão");
  expect(wc.dirty).toBe(true);
  expect(wc.sermon.slides).toHaveLength(11);
  await present(page);
  await expect(page.locator("#exampleBadge")).toHaveCount(0);
  await expect(page.locator("#stage .capa h1.titulo")).toHaveText("Minha versão");
});

test("[N-3.4][N-3.3][N-11.3] after a fork, Carregar sermão de exemplo asks about the unsaved copy and brings back the labeled example", async ({ page }) => {
  await openEditor(page);
  await page.locator("#edTitle").fill("Minha versão");
  await go(page, "#/biblioteca");
  const asked = answerNextDialog(page, "accept");
  await page.locator("#btnLoadExample").click();
  expect((await asked).message).toBe(
    "O sermão atual (“Minha versão”) tem alterações que não foram salvas na biblioteca nem exportadas. Se continuar, elas serão perdidas. Continuar?"
  );
  await expect(body(page)).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#exampleBadge")).toHaveText("Sermão de exemplo");
  await expect(page.locator("#stage .capa h1.titulo")).toHaveText("Sem área VIP na casa do Rei");
  expect((await workingCopy(page)).sermon.id).toBe("sermao-exemplo");
});

test("[N-3.4] a fork never inherits old session data stored under the new id", async ({ page }) => {
  await openApp(page, { seed: { "pulpito:sem-area-vip-na-casa-do-rei": sessionState({ i: 4, started: true }) }, hash: "#/editar" });
  await page.locator("#edPassage").fill("Outra passagem");
  const left = await readKey(page, "pulpito:sem-area-vip-na-casa-do-rei");
  expect(left === null || left.started === false).toBe(true);
});

// ---------------------------------------------------------------------------
// Editing the sermon fields
// ---------------------------------------------------------------------------

test("[N-9.4][N-12.1] editing title, passage and a slide title changes the presenter; switching views and reloading keep everything", { tag: ["@mobile"] }, async ({ page }) => {
  await openEditor(page);
  await page.locator("#edTitle").fill("Novo título");
  await page.locator("#edPassage").fill("Jo 3.16");
  await slideTitle(page, 1).fill("Prece de abertura");
  await present(page);
  await expect(page.locator("#stage .capa h1.titulo")).toHaveText("Novo título");
  await expect(page.locator("#stage .capa .rotulo")).toHaveText("Jo 3.16 · Tempo estimado: 20 min");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#count")).toHaveText("1 / 10");
  await expect(page.locator("#stage h1.titulo")).toHaveText("Prece de abertura");

  await page.reload();
  await expect(page.locator("#count")).toHaveText("1 / 10");
  await expect(page.locator("#stage h1.titulo")).toHaveText("Prece de abertura");
  await go(page, "#/editar");
  await expect(page.locator("#edTitle")).toHaveValue("Novo título");
  await expect(page.locator("#edPassage")).toHaveValue("Jo 3.16");
  await expect(slideTitle(page, 1)).toHaveValue("Prece de abertura");
});

test("[N-9.1] the reference, the version and the verses are editable and reach the working copy", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  await page.locator("#edReadingRef").fill("Sl 23");
  await page.locator("#edReadingVersion").fill("TST");
  await page.locator("#edVerses").fill("1 Texto de teste um.\n2 Texto de teste dois.");
  const s = (await workingCopy(page)).sermon;
  expect(s.reading.reference).toBe("Sl 23");
  expect(s.reading.version).toBe("TST");
  expect(s.reading.verses).toEqual([{ n: 1, text: "Texto de teste um." }, { n: 2, text: "Texto de teste dois." }]);
  expect((await workingCopy(page)).dirty).toBe(true);
});

test("[N-9.2] label and minutes: the presenter shows 2,5 min and the item timer; clearing the minutes removes both", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  const c1 = card(page, 1);
  await field(c1, "Rótulo").fill("Novo rótulo");
  await field(c1, "Minutos previstos").fill("2.5");
  expect((await slideOf(page, 1)).minutes).toBe(2.5);
  await present(page);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#stage .rotulo")).toHaveText("Novo rótulo · 2,5 min");
  await expect(page.locator("#slideTimerBox")).not.toHaveCSS("visibility", "hidden");

  await go(page, "#/editar");
  await field(card(page, 1), "Minutos previstos").fill("");
  expect("minutes" in (await slideOf(page, 1))).toBe(false);
  await present(page);
  await expect(page.locator("#stage .rotulo")).toHaveText("Novo rótulo");
  await expect(page.locator("#slideTimerBox")).toHaveCSS("visibility", "hidden");
});

test("[N-9.2] points: add (focused), remove without asking, reorder; the presenter follows", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  const c1 = card(page, 1);
  await expect(pointInputs(page, 1)).toHaveCount(3);
  expect(await values(pointInputs(page, 1))).toEqual(["alfa", "beta", "gama"]);

  await button(c1, "Adicionar lembrete").click();
  await expect(field(c1, "Lembrete 4")).toBeFocused();
  await page.keyboard.type("delta");
  expect(await values(pointInputs(page, 1))).toEqual(["alfa", "beta", "gama", "delta"]);

  const dialogs = await countDialogs(page, async () => {
    await button(c1, "Remover lembrete 1").click();
    await expect(pointInputs(page, 1)).toHaveCount(3);
  });
  expect(dialogs).toBe(0);
  expect(await values(pointInputs(page, 1))).toEqual(["beta", "gama", "delta"]);

  await button(c1, "Mover lembrete 3 para cima").click();
  expect(await values(pointInputs(page, 1))).toEqual(["beta", "delta", "gama"]);
  await button(c1, "Mover lembrete 1 para baixo").click();
  expect(await values(pointInputs(page, 1))).toEqual(["delta", "beta", "gama"]);
  expect((await slideOf(page, 1)).points).toEqual(["delta", "beta", "gama"]);

  await present(page);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#stage ul.topicos li")).toHaveText(["delta", "beta", "gama"]);
});

test("[N-9.2][N-9.5] editing a point does not re-render the list: focus and caret stay", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  const first = field(card(page, 1), "Lembrete 1");
  await first.click();
  await page.keyboard.press("End");
  await page.keyboard.type("123");
  await expect(first).toBeFocused();
  await expect(first).toHaveValue("alfa123");
});

test("[N-9.2][N-11.4] blocks: add (focused label), change kind, reorder, and remove with a confirm when there is content", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  const blocks = blocksOf(page, 1);
  await expect(blocks).toHaveCount(2);
  await expect(field(blocks.nth(0), "Título do bloco")).toHaveValue("Notas");
  await expect(field(blocks.nth(0), "Formato")).toHaveValue("items");
  await expect(field(blocks.nth(0), "Conteúdo")).toHaveValue("x1\nx2");
  await expect(field(blocks.nth(1), "Formato")).toHaveValue("text");

  await field(blocks.nth(1), "Formato").selectOption("paragraphs");
  await field(blocks.nth(1), "Conteúdo").fill("um\n\ndois");
  expect((await slideOf(page, 1)).details[1]).toEqual({ label: "Texto", paragraphs: ["um", "dois"] });
  await field(blocks.nth(0), "Conteúdo").fill("  a  \n\n b ");
  expect((await slideOf(page, 1)).details[0]).toEqual({ label: "Notas", items: ["a", "b"] });
  await field(blocks.nth(0), "Conteúdo").fill("x1\nx2");

  await present(page);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("d");
  await expect(page.locator("#panelBody h3")).toHaveText(["Notas", "Texto"]);
  await expect(page.locator("#panelBody ol li")).toHaveText(["x1", "x2"]);
  await expect(page.locator("#panelBody p")).toHaveText(["um", "dois"]);

  await go(page, "#/editar");
  await button(card(page, 1), "Mover bloco 2 para cima").click();
  await expect(field(blocksOf(page, 1).nth(0), "Título do bloco")).toHaveValue("Texto");
  expect((await slideOf(page, 1)).details.map((b) => b.label)).toEqual(["Texto", "Notas"]);

  const dismissed = answerNextDialog(page, "dismiss");
  await button(blocksOf(page, 1).nth(0), "Remover bloco 1").click();
  expect((await dismissed).message).toBe("Remover o bloco “Texto”?");
  await expect(blocksOf(page, 1)).toHaveCount(2);
  const accepted = answerNextDialog(page, "accept");
  await button(blocksOf(page, 1).nth(0), "Remover bloco 1").click();
  await accepted;
  await expect(blocksOf(page, 1)).toHaveCount(1);
  expect((await slideOf(page, 1)).details.map((b) => b.label)).toEqual(["Notas"]);
});

test("[N-9.2][N-11.4] a new empty block is removed without asking; one with content but no title asks Remover este bloco?", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  const c1 = card(page, 1);
  await button(c1, "Adicionar bloco").click();
  const blocks = blocksOf(page, 1);
  await expect(blocks).toHaveCount(3);
  await expect(field(blocks.nth(2), "Título do bloco")).toBeFocused();
  await expect(field(blocks.nth(2), "Formato")).toHaveValue("text");

  const none = await countDialogs(page, async () => {
    await button(blocks.nth(2), "Remover bloco 3").click();
    await expect(blocksOf(page, 1)).toHaveCount(2);
  });
  expect(none).toBe(0);

  await button(c1, "Adicionar bloco").click();
  await field(blocksOf(page, 1).nth(2), "Conteúdo").fill("abc");
  const asked = answerNextDialog(page, "accept");
  await button(blocksOf(page, 1).nth(2), "Remover bloco 3").click();
  expect((await asked).message).toBe("Remover este bloco?");
  await expect(blocksOf(page, 1)).toHaveCount(2);
});

// ---------------------------------------------------------------------------
// Adding, removing and moving slides
// ---------------------------------------------------------------------------

test("[N-9.3] Adicionar slide appends an item and focuses its title", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  await expect(page.locator("#edSlides > li")).toHaveCount(3);
  await page.locator("#btnAddSlide").click();
  await expect(page.locator("#edSlides > li")).toHaveCount(4);
  await expect(card(page, 3).locator("h3.ed-slide-heading")).toHaveText("Slide 3");
  await expect(slideTitle(page, 3)).toBeFocused();
  await expect(field(card(page, 3), "Tipo do slide")).toHaveValue("item");
  await page.keyboard.type("Terceiro");
  expect(await slideOf(page, 3)).toMatchObject({ type: "item", title: "Terceiro", label: "", points: [] });
  await present(page);
  await toSlide(page, 3);
  await expect(page.locator("#count")).toHaveText("3 / 3");
});

test("[N-9.3][N-11.4] removing a slide with content asks first (dismiss keeps it, accept removes it); an empty one goes without a dialog", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  const dismissed = answerNextDialog(page, "dismiss");
  await button(card(page, 1), "Remover slide 1").click();
  expect((await dismissed).message).toBe("Remover o slide 1 (“Primeiro”)? O conteúdo dele será perdido.");
  await expect(page.locator("#edSlides > li")).toHaveCount(3);

  await page.locator("#btnAddSlide").click();
  await expect(page.locator("#edSlides > li")).toHaveCount(4);
  const none = await countDialogs(page, async () => {
    await button(card(page, 3), "Remover slide 3").click();
    await expect(page.locator("#edSlides > li")).toHaveCount(3);
  });
  expect(none).toBe(0);

  await page.locator("#btnAddSlide").click();
  await field(card(page, 3), "Rótulo").fill("só rótulo");
  const noTitle = answerNextDialog(page, "dismiss");
  await button(card(page, 3), "Remover slide 3").click();
  expect((await noTitle).message).toBe("Remover o slide 3? O conteúdo dele será perdido.");
  await expect(page.locator("#edSlides > li")).toHaveCount(4);

  const accepted = answerNextDialog(page, "accept");
  await button(card(page, 1), "Remover slide 1").click();
  await accepted;
  await expect(page.locator("#edSlides > li")).toHaveCount(3);
  expect(await titles(page)).toEqual(["Segundo", ""]);
});

test("[N-14.2] after removing a slide, focus goes to the next slide's heading, or to Adicionar slide", async ({ page }) => {
  await openEditor(page, { sermon: numberedSermon(3) });
  const accepted1 = answerNextDialog(page, "accept");
  await button(card(page, 1), "Remover slide 1").click();
  await accepted1;
  await expect(page.locator("#edSlides > li")).toHaveCount(3);
  await expect(card(page, 1).locator("h3.ed-slide-heading")).toBeFocused();

  const accepted2 = answerNextDialog(page, "accept");
  await button(card(page, 2), "Remover slide 2").click();
  await accepted2;
  await expect(page.locator("#edSlides > li")).toHaveCount(2);
  await expect(page.locator("#btnAddSlide")).toBeFocused();
});

test("[N-9.3][N-14.2] the move buttons reorder, keep focus on the moved slide and announce the new position", async ({ page }) => {
  await openEditor(page, { sermon: numberedSermon(4) });
  expect(await titles(page)).toEqual(["S1", "S2", "S3", "S4"]);
  const live = page.locator("#editorLive");

  await button(card(page, 2), "Mover slide 2 para baixo").click();
  expect(await titles(page)).toEqual(["S1", "S3", "S2", "S4"]);
  await expect(button(card(page, 3), "Mover slide 3 para baixo")).toBeFocused();
  await expect(live).toHaveText("Slide movido para a posição 3.");

  await button(card(page, 3), "Mover slide 3 para cima").click();
  expect(await titles(page)).toEqual(["S1", "S2", "S3", "S4"]);
  await expect(button(card(page, 2), "Mover slide 2 para cima")).toBeFocused();
  await expect(live).toHaveText("Slide movido para a posição 2.");

  await button(card(page, 2), "Mover slide 2 para cima").click();
  expect(await titles(page)).toEqual(["S2", "S1", "S3", "S4"]);
  await expect(button(card(page, 1), "Mover slide 1 para baixo"), "up is disabled at the top, so focus goes to the other button").toBeFocused();
  await expect(live).toHaveText("Slide movido para a posição 1.");

  await button(card(page, 3), "Mover slide 3 para baixo").click();
  expect(await titles(page)).toEqual(["S2", "S1", "S4", "S3"]);
  await expect(button(card(page, 4), "Mover slide 4 para cima")).toBeFocused();
  expect((await workingCopy(page)).sermon.slides.map((s) => s.title)).toEqual([undefined, "S2", "S1", "S4", "S3"]);
});

test.describe("drag and drop", () => {
  test.use({ viewport: { width: 1366, height: 4000 } });

  test("[N-9.3] a mouse drag of slide 2's handle below the middle of slide 4 gives 1, 3, 4, 2, 5; the cover has no handle", async ({ page }) => {
    await openEditor(page, { sermon: numberedSermon(5) });
    await expect(page.locator("#edSlides > li.ed-cover .ed-handle")).toHaveCount(0);
    const handle = await card(page, 2).locator(".ed-handle").boundingBox();
    const target = await card(page, 4).boundingBox();
    const x = handle.x + handle.width / 2;
    const y = handle.y + handle.height / 2;

    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 25, { steps: 4 });
    await page.mouse.move(x, target.y + target.height * 0.75, { steps: 12 });
    await expect(card(page, 2)).toHaveClass(/ed-dragging/);
    await expect(page.locator("#edSlides .ed-drop-before, #edSlides .ed-drop-after")).toHaveCount(1);
    await page.mouse.up();

    expect(await titles(page)).toEqual(["S1", "S3", "S4", "S2", "S5"]);
    await expect(page.locator("#edSlides .ed-dragging")).toHaveCount(0);
    await expect(page.locator("#edSlides .ed-drop-before, #edSlides .ed-drop-after")).toHaveCount(0);
    await expect(page.locator("#editorLive")).toHaveText("Slide movido para a posição 4.");
    expect((await workingCopy(page)).sermon.slides.map((s) => s.title).slice(1)).toEqual(["S1", "S3", "S4", "S2", "S5"]);
  });

  test("[N-9.3] dropping a slide where it started changes nothing", async ({ page }) => {
    await openEditor(page, { sermon: numberedSermon(3) });
    const handle = await card(page, 2).locator(".ed-handle").boundingBox();
    const x = handle.x + handle.width / 2;
    const y = handle.y + handle.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 10, { steps: 3 });
    await page.mouse.up();
    expect(await titles(page)).toEqual(["S1", "S2", "S3"]);
  });
});

test.describe("touch drag", () => {
  test.use({ viewport: { width: 393, height: 3000 } });

  test("[N-9.3] a touch drag of slide 1's handle below the middle of slide 3 reorders (CDP touch events)", { tag: ["@mobile-only"] }, async ({ page }) => {
    await openEditor(page, { sermon: numberedSermon(3) });
    const handle = await card(page, 1).locator(".ed-handle").boundingBox();
    const target = await card(page, 3).boundingBox();
    const x = handle.x + handle.width / 2;
    const y = handle.y + handle.height / 2;
    const endY = target.y + target.height * 0.75;

    const cdp = await page.context().newCDPSession(page);
    const touch = (type, px, py) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: px, y: py }] });
    await touch("touchStart", x, y);
    const steps = 12;
    for (let k = 1; k <= steps; k++) await touch("touchMove", x, y + ((endY - y) * k) / steps);
    await touch("touchEnd", x, endY);

    await expect.poll(() => titles(page)).toEqual(["S2", "S3", "S1"]);
    await expect(page.locator("#editorLive")).toHaveText("Slide movido para a posição 3.");
  });
});

// ---------------------------------------------------------------------------
// Changing the type
// ---------------------------------------------------------------------------

test("[N-9.2] item to reading with reminders asks first: dismiss keeps the reminders, accept drops them; back to item adds an empty list", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  const c1 = card(page, 1);
  const type = field(c1, "Tipo do slide");

  const dismissed = answerNextDialog(page, "dismiss");
  await type.selectOption("reading");
  expect((await dismissed).message).toBe(MSG_TYPE_TO_READING);
  await expect(type).toHaveValue("item");
  await expect(pointInputs(page, 1)).toHaveCount(3);
  expect((await slideOf(page, 1)).type).toBe("item");

  const accepted = answerNextDialog(page, "accept");
  await type.selectOption("reading");
  expect((await accepted).message).toBe(MSG_TYPE_TO_READING);
  await expect(c1.getByRole("group", { name: "Lembretes (até 3)" })).toHaveCount(0);
  const slide = await slideOf(page, 1);
  expect(slide).toMatchObject({ type: "reading", label: "Parte um", title: "Primeiro" });
  expect("points" in slide).toBe(false);
  expect(slide.details).toHaveLength(2);

  const none = await countDialogs(page, async () => {
    await field(card(page, 1), "Tipo do slide").selectOption("item");
    await expect(card(page, 1).getByRole("group", { name: "Lembretes (até 3)" })).toHaveCount(1);
  });
  expect(none).toBe(0);
  await expect(pointInputs(page, 1)).toHaveCount(0);
  expect((await slideOf(page, 1)).points).toEqual([]);
});

test("[N-9.2] item to reading without reminders needs no confirm", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  const none = await countDialogs(page, async () => {
    await field(card(page, 2), "Tipo do slide").selectOption("reading");
    await expect(field(card(page, 2), "Tipo do slide")).toHaveValue("reading");
  });
  expect(none).toBe(0);
  expect((await slideOf(page, 2)).type).toBe("reading");
});

// ---------------------------------------------------------------------------
// Robustness
// ---------------------------------------------------------------------------

test("[N-9.6] deleting slides during a started session keeps the current slide in range; with no slides left the cover shows the empty state", async ({ page }) => {
  const errors = trackErrors(page);
  await openApp(page, {
    sermon: emptySlidesSermon(10),
    seed: { "pulpito:muitos-vazios": sessionState({ i: 9, started: true }) },
  });
  await expect(page.locator("#count")).toHaveText("9 / 10");
  await go(page, "#/editar");
  const slides = page.locator("#edSlides > li");
  await expect(slides).toHaveCount(11);
  for (let removed = 0; removed < 7; removed++) {
    await button(card(page, 4), "Remover slide 4").click();
    await expect(slides).toHaveCount(10 - removed);
  }
  await expect(slides).toHaveCount(4);
  await present(page);
  await expect(page.locator("#count")).toHaveText("3 / 3");

  await go(page, "#/editar");
  for (let k = 0; k < 3; k++) await button(card(page, 1), "Remover slide 1").click();
  await expect(slides).toHaveCount(1);
  await present(page);
  await expect(page.locator("#btnStart")).toBeDisabled();
  await expect(page.locator("#noSlidesMsg")).toBeVisible();
  await expect(page.locator("#count")).toHaveText("");
  errors.assertNone();
});

test("[N-12.3] when the browser cannot save the working copy, an edit shows the warning until the next successful save", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  await page.evaluate(() => {
    window.__setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "pulpito-app:current") throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      return window.__setItem.call(this, key, value);
    };
  });
  await page.locator("#edTitle").fill("Não cabe");
  await expect(page.locator("#editorStatus")).toHaveText(MSG_WORKING_SAVE_FAILED);

  await page.evaluate(() => {
    Storage.prototype.setItem = window.__setItem;
  });
  await page.locator("#edTitle").fill("Agora cabe");
  await expect(page.locator("#editorStatus")).not.toHaveText(MSG_WORKING_SAVE_FAILED);
  expect((await workingCopy(page)).sermon.title).toBe("Agora cabe");
});

test("[N-9.3][N-2.4] the editor enforces the schema limits: 200 slides, 20 reminders and 50 blocks", async ({ page }) => {
  await openEditor(page, { sermon: emptySlidesSermon(199) });
  await expect(page.locator("#edSlides > li")).toHaveCount(200);
  await expect(page.locator("#btnAddSlide")).toBeDisabled();

  const full = sermon({
    id: "cheio",
    slides: [
      cover(),
      item("Lotado", {
        points: Array.from({ length: 20 }, (_, k) => `p${k + 1}`),
        details: Array.from({ length: 50 }, (_, k) => ({ label: `b${k + 1}`, text: "t" })),
      }),
      item("Normal", { points: ["a"], details: [{ label: "x", text: "y" }] }),
    ],
  });
  await openEditor(page, { sermon: full });
  await expect(button(card(page, 1), "Adicionar lembrete")).toBeDisabled();
  await expect(button(card(page, 1), "Adicionar bloco")).toBeDisabled();
  await expect(button(card(page, 2), "Adicionar lembrete")).toBeEnabled();
  await expect(button(card(page, 2), "Adicionar bloco")).toBeEnabled();
  await expect(page.locator("#btnAddSlide")).toBeEnabled();
});

test("[N-9.2][N-2.4] text typed in the editor can never make the working copy invalid: it reloads", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  await page.locator("#edVerses").fill(Array.from({ length: 5 }, (_, k) => `${k + 1} v${k + 1}`).join("\n"));
  await field(card(page, 1), "Minutos previstos").fill("900");
  await field(blocksOf(page, 1).nth(0), "Conteúdo").fill("\n\n   \n");
  await page.reload();
  await go(page, "#/editar");
  await expect(page.locator("#edSlides > li")).toHaveCount(3);
  const slide = await slideOf(page, 1);
  expect(slide.minutes).toBe(600);
  expect((await workingCopy(page)).sermon.reading.verses).toHaveLength(5);
});

test("[N-9.4] Salvar na biblioteca from the editor saves the working copy and clears the unsaved mark", async ({ page }) => {
  await openEditor(page, { sermon: richSermon(), dirty: true });
  await page.locator("#btnEditorSave").click();
  await expect(page.locator("#editorStatus")).toHaveText("Sermão salvo na biblioteca.");
  expect((await workingCopy(page)).dirty).toBe(false);
  expect((await readKey(page, "pulpito-app:library")).entries.map((e) => e.id)).toEqual(["rico"]);
});

test("[N-3.5] Salvar na biblioteca on the example is refused", async ({ page }) => {
  await openEditor(page);
  await page.locator("#btnEditorSave").click();
  await expect(page.locator("#editorStatus")).toHaveText(
    "O sermão de exemplo está sempre disponível e não precisa ser salvo. Edite-o para criar a sua cópia."
  );
  expect(await readKey(page, "pulpito-app:library")).toBeNull();
});

test("[N-9.1] the editor view has no console or page errors while editing the example end to end", async ({ page }) => {
  const errors = trackErrors(page);
  await openEditor(page);
  await field(card(page, 2), "Rótulo").fill("Abertura");
  await button(card(page, 2), "Mover slide 2 para baixo").click();
  await button(card(page, 3), "Mover slide 3 para cima").click();
  await page.locator("#btnAddSlide").click();
  await present(page);
  await toSlide(page, 1);
  errors.assertNone();
});

// ---------------------------------------------------------------------------
// 14.10 Minutes accept a decimal comma whatever the browser's locale
// ---------------------------------------------------------------------------

for (const locale of ["pt-BR", "en-US", "de-DE"]) {
  test.describe(`minutes typed with a comma (${locale})`, () => {
    test.use({ locale });

    test(`[14.10][N-9.2] typing 2,5 gives the label line "… · 2,5 min" and stores minutes 2.5 (${locale})`, async ({ page }) => {
      await openEditor(page, { sermon: richSermon() });
      const c1 = card(page, 1);
      const minutes = field(c1, "Minutos previstos");
      await expect(minutes).toHaveAttribute("type", "text");
      await expect(minutes).toHaveAttribute("inputmode", "decimal");
      await expect(minutes).toHaveAttribute("autocomplete", "off");
      await minutes.fill("");
      expect("minutes" in (await slideOf(page, 1))).toBe(false);
      await minutes.pressSequentially("2,5");
      await expect(minutes).toHaveValue("2,5");
      expect((await slideOf(page, 1)).minutes).toBe(2.5);

      await present(page);
      await page.keyboard.press("ArrowRight");
      await expect(page.locator("#stage .rotulo")).toHaveText("Parte um · 2,5 min");
      await expect(page.locator("#slideTimerBox")).not.toHaveCSS("visibility", "hidden");
    });
  });
}

test("[14.10][N-9.2] a decimal point still works, and a nonsense value removes the minutes", async ({ page }) => {
  await openEditor(page, { sermon: richSermon() });
  const minutes = field(card(page, 1), "Minutos previstos");
  await minutes.fill("1.5");
  expect((await slideOf(page, 1)).minutes).toBe(1.5);
  await minutes.fill("abc");
  expect("minutes" in (await slideOf(page, 1))).toBe(false);
  await minutes.fill("1,333");
  expect((await slideOf(page, 1)).minutes).toBe(1.33);
});
