const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const { openApp, toSlide, readKey, go, isInert, importText } = require("./helpers/app");
const { fixtureJson, fixtureText, exampleJson } = require("./helpers/fixtures");
const { sermon, cover, reading, emptyReadingExample, EMPTY_READING_KEY: KEY } = require("./helpers/sermons");

// The example now carries Bible text (PLAN 15), so the paste flow runs on a copy without it (PLAN 15.2).
const EX = emptyReadingExample();

const PLACEHOLDER = "Cole aqui o texto com os números dos versículos (ex.: 1 Meus irmãos... 2 Porque, se...)";
const PASTE = "1 Primeira frase de teste. 2 Segunda frase aqui. 3 Terceira frase por fim.";
const PASTED = [
  { n: 1, text: "Primeira frase de teste." },
  { n: 2, text: "Segunda frase aqui." },
  { n: 3, text: "Terceira frase por fim." },
];
const PASTED_TEXT = "1Primeira frase de teste. 2Segunda frase aqui. 3Terceira frase por fim.";

test("[R-4.3.1][R-4.3.3][R-4.3.7] the reading slide: label line, reference and version, empty-text message, zones off", { tag: ["@mobile"] }, async ({ page }) => {
  await openApp(page, { sermon: EX });
  await toSlide(page, 3);
  const slide = page.locator("#stage .leitura");
  await expect(page.locator("body")).toHaveClass(/on-leitura/);
  await expect(slide.locator(".head .rotulo")).toHaveText("Leitura · 2 min");
  await expect(slide.locator(".head h1.titulo")).toHaveText(/^Tiago 2\.1-13\s*NAA$/);
  await expect(slide.locator(".head h1.titulo span.versao")).toHaveText("NAA");
  await expect(slide.locator(".vazio")).toContainText("O texto da NAA ainda não foi inserido.");
  await expect(page.locator("#btnEdit")).toHaveText("Colar texto NAA");
  expect(await isInert(page.locator("#zPrev"))).toBe(true);
  expect(await isInert(page.locator("#zNext"))).toBe(true);
  await expect(page.locator("#colar")).not.toHaveClass(/on/);
});

test("[R-4.3.1][R-7.2] the panel title is the slide title; the stage shows the reading reference instead", async ({ page }) => {
  await openApp(page, {
    sermon: sermon({ passage: "Sl 9", slides: [cover(), reading({ title: "Título da leitura" })] }),
  });
  await toSlide(page, 1);
  await expect(page.locator("#stage .leitura h1.titulo")).toContainText("Sl 9");
  await expect(page.locator("#stage .leitura h1.titulo")).not.toContainText("Título da leitura");
  await expect(page.locator("#panelTitle")).toHaveText("Título da leitura");
});

test("[R-4.3.2][R-4.3.3][R-4.3.4][R-4.3.5] paste: open, cancel, save; verse numbers as sup; the replace link", { tag: ["@mobile"] }, async ({ page }) => {
  await openApp(page, { sermon: EX });
  await toSlide(page, 3);
  await page.locator("#btnEdit").click();
  await expect(page.locator("#colar")).toHaveClass(/on/);
  await expect(page.locator("#txtIn")).toBeFocused();
  await expect(page.locator("#txtIn")).toHaveAttribute("placeholder", PLACEHOLDER);
  await expect(page.locator("#btnOk")).toHaveText("Salvar");
  await expect(page.locator("#btnCancel")).toHaveText("Cancelar");

  await page.locator("#btnCancel").click();
  await expect(page.locator("#colar")).not.toHaveClass(/on/);
  await expect(page.locator("#texto")).toHaveCount(0);

  await page.locator("#btnEdit").click();
  await page.locator("#txtIn").fill(PASTE);
  await page.locator("#btnOk").click();
  await expect(page.locator("#texto")).toBeVisible();
  await expect(page.locator("#texto sup")).toHaveText(["1", "2", "3"]);
  await expect(page.locator("#texto")).toHaveText(PASTED_TEXT);
  await expect(page.locator("#btnEdit")).toHaveText("substituir texto");
  await expect(page.locator("#stage .vazio")).toHaveCount(0);
  expect(await page.locator("#texto").evaluate((el) => {
    const cs = getComputedStyle(el);
    return { select: cs.userSelect, overflowY: cs.overflowY };
  })).toMatchObject({ select: "text" });
  const overflowY = await page.locator("#texto").evaluate((el) => getComputedStyle(el).overflowY);
  expect(["auto", "scroll"]).toContain(overflowY);
});

test("[R-4.3.4][R-4.3.5] substituir texto replaces the text", async ({ page }) => {
  await openApp(page, { sermon: EX });
  await toSlide(page, 3);
  await page.locator("#btnEdit").click();
  await page.locator("#txtIn").fill(PASTE);
  await page.locator("#btnOk").click();
  await page.locator("#btnEdit").click();
  await expect(page.locator("#colar")).toHaveClass(/on/);
  await page.locator("#txtIn").fill("1 Texto novo de teste. 2 Mais um versículo de teste.");
  await page.locator("#btnOk").click();
  await expect(page.locator("#texto")).toHaveText("1Texto novo de teste. 2Mais um versículo de teste.");
  await expect(page.locator("#texto sup")).toHaveCount(2);
});

test("[R-4.3.5][R-4.3.6][R-8.3][R-8.5] a saved paste is stored as [{n,text}], survives reload and Reset", async ({ page }) => {
  await openApp(page, { sermon: EX });
  await toSlide(page, 3);
  await page.locator("#btnEdit").click();
  await page.locator("#txtIn").fill(PASTE);
  await page.locator("#btnOk").click();
  expect(await readKey(page, KEY)).toEqual(PASTED);

  await page.reload();
  await expect(page.locator("#count")).toHaveText("3 / 10");
  await expect(page.locator("#texto")).toHaveText(PASTED_TEXT);

  await page.keyboard.press("Home");
  await page.locator("#btnReset").click();
  expect(await readKey(page, KEY)).toEqual(PASTED);
  await toSlide(page, 3);
  await expect(page.locator("#texto")).toHaveText(PASTED_TEXT);
});

test("[R-4.3.5][R-4.3.6] an empty paste does nothing", async ({ page }) => {
  await openApp(page, { sermon: EX });
  await toSlide(page, 3);
  await page.locator("#btnEdit").click();
  await page.locator("#txtIn").fill("   \n  ");
  await page.locator("#btnOk").click();
  expect(await readKey(page, KEY)).toBeNull();
  await expect(page.locator("#texto")).toHaveCount(0);
  await expect(page.locator("#btnEdit")).toHaveText("Colar texto NAA");
});

test("[R-4.3.6] the paste parser strips footnote markers and splits verses in sequence", async ({ page }) => {
  await openApp(page, { sermon: EX });
  await toSlide(page, 3);
  await page.locator("#btnEdit").click();
  await page.locator("#txtIn").fill("1 Texto #1Co 1.26 com nota. 2 Outro #Mt 5.3 trecho.");
  await page.locator("#btnOk").click();
  expect(await readKey(page, KEY)).toEqual([
    { n: 1, text: "Texto com nota." },
    { n: 2, text: "Outro trecho." },
  ]);
});

test("[R-4.3.5] a legacy {n,t} text stored for the sermon is shown", async ({ page }) => {
  await openApp(page, {
    sermon: EX,
    seed: { [KEY]: [{ n: 1, t: "Texto legado um." }, { n: 2, t: "Texto legado dois." }] },
  });
  await toSlide(page, 3);
  await expect(page.locator("#texto")).toHaveText("1Texto legado um. 2Texto legado dois.");
  await expect(page.locator("#btnEdit")).toHaveText("substituir texto");
});

test("[N-15.3] with an empty version the reading slide says O texto ainda não foi inserido. and Colar texto", async ({ page }) => {
  await openApp(page, { sermon: fixtureJson("no-version.json") });
  await toSlide(page, 1);
  await expect(page.locator("#stage .vazio")).toContainText("O texto ainda não foi inserido.");
  await expect(page.locator("#stage .vazio")).not.toContainText("O texto da");
  await expect(page.locator("#btnEdit")).toHaveText("Colar texto");
});

test("[N-3.4][N-12.4][N-10.1] pasting on the example does not fork it, and the export contains the pasted verses", async ({ page }) => {
  await openApp(page);
  await toSlide(page, 3);
  await page.locator("#btnEdit").click();
  await page.locator("#txtIn").fill(PASTE);
  await page.locator("#btnOk").click();
  await page.keyboard.press("Home");
  await expect(page.locator("#exampleBadge")).toHaveText("Sermão de exemplo");

  await go(page, "#/biblioteca");
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#btnLibExport").click()]);
  expect(download.suggestedFilename()).toBe("sem-area-vip-na-casa-do-rei.json");
  const exported = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
  expect(exported.id).toBe("sermao-exemplo");
  expect(exported.reading.verses).toEqual(PASTED);
});

test("[N-9.5][N-12.4] editing the verses in the editor updates the reading slide and the override key; clearing removes both", async ({ page }) => {
  await openApp(page, { sermon: fixtureJson("timer-sermon.json") });
  await toSlide(page, 4);
  await expect(page.locator("#texto")).toHaveText("1Primeiro versículo de teste. 2Segundo versículo de teste.");

  await page.locator("#btnEdit").click();
  await page.locator("#txtIn").fill(PASTE);
  await page.locator("#btnOk").click();
  expect(await readKey(page, "pulpito:timer-teste:leitura")).toEqual(PASTED);

  // PLAN-editor 5.5: #edVerses is now an in-place editable on the reading slide's canvas.
  const openReading = async () => {
    await go(page, "#/editar");
    await page.locator('#edThumbs > li.ed-thumb[data-type="reading"]').first().click();
    await expect(page.locator("#edCanvas")).toHaveAttribute("data-type", "reading");
  };
  await openReading();
  await page.locator("#edVerses").focus();
  expect(await page.locator("#edVerses").evaluate((el) => el.textContent)).toBe(PASTED.map((v) => `${v.n} ${v.text}`).join("\n"));
  await page.locator("#edVerses").fill("1 Do editor um.\n2 Do editor dois.");
  await expect.poll(() => readKey(page, "pulpito:timer-teste:leitura")).toEqual([
    { n: 1, text: "Do editor um." },
    { n: 2, text: "Do editor dois." },
  ]);
  await page.locator("#edTitle").focus();
  await expect(page.locator("#edVerses sup")).toHaveText(["1", "2"]);
  await page.locator("#btnEditorPresent").click();
  await expect(page.locator("#texto")).toHaveText("1Do editor um. 2Do editor dois.");

  await openReading();
  await page.locator("#edVerses").fill("");
  await expect.poll(() => readKey(page, "pulpito:timer-teste:leitura")).toBeNull();
  await page.locator("#btnEditorPresent").click();
  await expect(page.locator("#texto")).toHaveCount(0);
  await expect(page.locator("#btnEdit")).toHaveText("Colar texto TST");
});

// ---------------------------------------------------------------------------
// 14.3 Pasted readings are never cut
// ---------------------------------------------------------------------------

const MSG_READING_TOO_LONG =
  "Este texto é longo demais para ser guardado: cada versículo pode ter até 100.000 caracteres, e a leitura, até 999 versículos.";

async function openPasteBox(page, options = {}) {
  await openApp(page, { sermon: EX, ...options });
  await toSlide(page, 3);
  await page.locator("#btnEdit").click();
  await expect(page.locator("#colar")).toHaveClass(/on/);
}

test("[14.3][R-4.3.5][R-4.3.6] pasting 6,000 characters with no verse numbers shows the whole text, and it is still whole after a reload", async ({ page }) => {
  const text = "palavra ".repeat(800).trim().slice(0, 6000).trim();
  expect(text.length).toBeGreaterThan(5000);
  await openPasteBox(page);
  await page.locator("#txtIn").fill(text);
  await page.locator("#btnOk").click();
  await expect(page.locator("#texto sup")).toHaveText(["1"]);
  expect((await page.locator("#texto").textContent()).length).toBe(1 + text.length);
  expect(await readKey(page, KEY)).toEqual([{ n: 1, text }]);
  await page.reload();
  await expect(page.locator("#count")).toHaveText("3 / 10");
  expect((await page.locator("#texto").textContent()).length).toBe(1 + text.length);
  expect(await readKey(page, KEY)).toEqual([{ n: 1, text }]);
});

test("[14.3] #pasteError is a hidden, empty alert while there is no error", async ({ page }) => {
  await openPasteBox(page);
  await expect(page.locator("#pasteError")).toHaveAttribute("role", "alert");
  await expect(page.locator("#pasteError")).toHaveText("");
  await expect(page.locator("#pasteError")).toBeHidden();
});

test("[14.3] more than 999 verses are not saved: the box stays open with the text intact and #pasteError explains", async ({ page }) => {
  const text = Array.from({ length: 1000 }, (_, k) => `${k + 1} v${k + 1}`).join(" ");
  await openPasteBox(page);
  await page.locator("#txtIn").fill(text);
  await page.locator("#btnOk").click();
  await expect(page.locator("#pasteError")).toHaveText(MSG_READING_TOO_LONG);
  await expect(page.locator("#pasteError")).toBeVisible();
  await expect(page.locator("#colar")).toHaveClass(/on/);
  await expect(page.locator("#txtIn")).toHaveValue(text);
  await expect(page.locator("#texto")).toHaveCount(0);
  expect(await readKey(page, KEY)).toBeNull();
});

test("[14.3] a verse longer than 100,000 characters is not saved either", async ({ page }) => {
  const text = "1 " + "a".repeat(100_001);
  await openPasteBox(page);
  await page.locator("#txtIn").fill(text);
  await page.locator("#btnOk").click();
  await expect(page.locator("#pasteError")).toHaveText(MSG_READING_TOO_LONG);
  await expect(page.locator("#colar")).toHaveClass(/on/);
  expect(await page.locator("#txtIn").inputValue()).toHaveLength(text.length);
  expect(await readKey(page, KEY)).toBeNull();
});

test("[14.3] exactly 999 verses, and a verse of exactly 100,000 characters, are saved whole", async ({ page }) => {
  const many = Array.from({ length: 999 }, (_, k) => `${k + 1} v${k + 1}`).join(" ");
  await openPasteBox(page);
  await page.locator("#txtIn").fill(many);
  await page.locator("#btnOk").click();
  await expect(page.locator("#texto sup")).toHaveCount(999);
  expect(await readKey(page, KEY)).toHaveLength(999);

  await page.locator("#btnEdit").click();
  await page.locator("#txtIn").fill("1 " + "a".repeat(100_000));
  await page.locator("#btnOk").click();
  await expect(page.locator("#texto sup")).toHaveCount(1);
  expect((await readKey(page, KEY))[0].text).toHaveLength(100_000);
});

test("[14.3] opening or cancelling the paste box clears the error", async ({ page }) => {
  const text = Array.from({ length: 1000 }, (_, k) => `${k + 1} v`).join(" ");
  await openPasteBox(page);
  await page.locator("#txtIn").fill(text);
  await page.locator("#btnOk").click();
  await expect(page.locator("#pasteError")).toHaveText(MSG_READING_TOO_LONG);

  await page.locator("#btnCancel").click();
  await expect(page.locator("#colar")).not.toHaveClass(/on/);
  await expect(page.locator("#pasteError")).toHaveText("");
  await page.locator("#btnEdit").click();
  await expect(page.locator("#colar")).toHaveClass(/on/);
  await expect(page.locator("#pasteError")).toHaveText("");
  await expect(page.locator("#pasteError")).toBeHidden();
});

// ---------------------------------------------------------------------------
// 14.8 Enter and Space on buttons inside the slide
// ---------------------------------------------------------------------------

for (const key of ["Enter", "Space"]) {
  test(`[14.8][R-6.2][N-15.4] on the reading slide, focusing the paste button and pressing ${key} opens the box and the counter does not change`, async ({ page }) => {
    await openApp(page, { sermon: EX });
    await toSlide(page, 3);
    await page.locator("#btnEdit").focus();
    await page.keyboard.press(key);
    await expect(page.locator("#colar")).toHaveClass(/on/);
    await expect(page.locator("#count")).toHaveText("3 / 10");
    await expect(page.locator("#txtIn")).toBeFocused();
  });
}

test("[14.8][R-4.3.5] typing a text, Tab to Salvar and Enter saves the verses without changing the slide; Cancelar with Enter closes", async ({ page }) => {
  await openApp(page, { sermon: EX });
  await toSlide(page, 3);
  await page.locator("#btnEdit").click();
  await page.locator("#txtIn").fill(PASTE);
  await page.keyboard.press("Tab");
  await expect(page.locator("#btnOk")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#texto")).toHaveText(PASTED_TEXT);
  await expect(page.locator("#count")).toHaveText("3 / 10");
  expect(await readKey(page, KEY)).toEqual(PASTED);

  await page.locator("#btnEdit").click();
  await page.locator("#btnCancel").focus();
  await page.keyboard.press("Space");
  await expect(page.locator("#colar")).not.toHaveClass(/on/);
  await expect(page.locator("#count")).toHaveText("3 / 10");
});

test("[14.8] the other shortcuts are unchanged while a stage button has focus: arrows still navigate", async ({ page }) => {
  await openApp(page, { sermon: EX });
  await toSlide(page, 3);
  await page.locator("#btnEdit").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#count")).toHaveText("2 / 10");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#count")).toHaveText("3 / 10");
  await page.locator("#btnEdit").focus();
  await page.keyboard.press("d");
  await expect(page.locator("body")).toHaveClass(/panel-open/);
});

// ---------------------------------------------------------------------------
// 15.1 The example's reading slide shows the Bíblia Livre Para Todos text
// ---------------------------------------------------------------------------

const BLT = fixtureJson("blt-tiago-2.json");
const BLT_TEXT = BLT.verses.map((v) => `${v.n}${v.text}`).join(" ");
const BLT_NOTE = exampleJson().slides[3].details[0].text;

test("[15.1][N-3.1][R-4.3.2] the example's reading slide shows the 13 BLT verses at once, with the BLT label and no paste button", { tag: ["@mobile"] }, async ({ page }) => {
  await openApp(page);
  await toSlide(page, 3);
  const slide = page.locator("#stage .leitura");
  await expect(slide.locator(".head .rotulo")).toHaveText("Leitura · 2 min");
  await expect(slide.locator(".head h1.titulo")).toHaveText(/^Tiago 2\.1-13\s*BLT$/);
  await expect(slide.locator(".head h1.titulo span.versao")).toHaveText("BLT");
  await expect(page.locator("#texto sup")).toHaveText(Array.from({ length: 13 }, (_, k) => String(k + 1)));
  await expect(page.locator("#texto")).toHaveText(BLT_TEXT);
  await expect(page.locator("#texto")).toContainText(BLT.verses[0].text);
  await expect(page.locator("#texto")).toContainText(BLT.verses[12].text);
  await expect(slide.locator(".vazio")).toHaveCount(0);
  await expect(page.getByText("Colar texto")).toHaveCount(0);
  await expect(page.getByText("ainda não foi inserido")).toHaveCount(0);
  await expect(page.locator("#colar")).not.toHaveClass(/on/);
});

test("[15.1][R-7.2] the panel of the example's reading slide shows the Texto bíblico block, not a placeholder", async ({ page }) => {
  await openApp(page);
  await toSlide(page, 3);
  await page.keyboard.press("d");
  await expect(page.locator("body")).toHaveClass(/panel-open/);
  await expect(page.locator("#panelTitle")).toHaveText("Tiago 2.1-13");
  await expect(page.locator("#panelBody h3")).toHaveText(["Texto bíblico"]);
  await expect(page.locator("#panelBody p")).toHaveText([BLT_NOTE]);
  await expect(page.locator("#panelBody .nada")).toHaveCount(0);
  expect(BLT_NOTE).toBe(
    "Tiago 2.1-13 na Bíblia Livre Para Todos (BLT), © 2022 Free Bible Ministry, Inc., sem alterações. Licença Creative Commons Atribuição-CompartilhaIgual 4.0 Internacional: creativecommons.org/licenses/by-sa/4.0. Fonte: ebible.org/porblt."
  );
});

test("[15.1][N-3.3] Carregar sermão de exemplo shows the BLT text again, and the text survives a reload", async ({ page }) => {
  await openApp(page, { sermon: fixtureJson("collision-a.json") });
  await go(page, "#/biblioteca");
  await page.locator("#btnLoadExample").click();
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await toSlide(page, 3);
  await expect(page.locator("#texto sup")).toHaveCount(13);
  await page.reload();
  await expect(page.locator("#count")).toHaveText("3 / 10");
  await expect(page.locator("#texto")).toHaveText(BLT_TEXT);
});

test("[15.1][R-4.3.4][N-3.4] replacing the example's BLT text is not an edit (no fork); loading the example again brings the BLT text back", async ({ page }) => {
  await openApp(page);
  await toSlide(page, 3);
  await page.locator("#btnEdit").click();
  await page.locator("#txtIn").fill(PASTE);
  await page.locator("#btnOk").click();
  await expect(page.locator("#texto")).toHaveText(PASTED_TEXT);
  expect((await readKey(page, "pulpito-app:current")).sermon.id).toBe("sermao-exemplo");

  await go(page, "#/biblioteca");
  await page.locator("#btnLoadExample").click();
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#count")).toHaveText("3 / 10");
  await expect(page.locator("#texto")).toHaveText(BLT_TEXT);
});

// ---------------------------------------------------------------------------
// 15.2 The restored text of a sermon without verses (the override), on the empty-reading example
// ---------------------------------------------------------------------------

test("[N-12.4][15.2] opening a saved sermon whose verses are empty restores the text pasted for its id", async ({ page }) => {
  const saved = { id: EX.id, name: "Exemplo sem texto", savedAt: "2026-02-01T10:00:00.000Z", sermon: EX };
  await openApp(page, {
    sermon: fixtureJson("collision-a.json"),
    seed: { "pulpito-app:library": { version: 1, entries: [saved] }, [KEY]: PASTED },
  });
  await go(page, "#/biblioteca");
  await page.getByRole("button", { name: "Abrir Exemplo sem texto", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await toSlide(page, 3);
  await expect(page.locator("#texto")).toHaveText(PASTED_TEXT);
});

test("[15.2][R-7.2] the empty-reading example shows Colar texto NAA and the read-aloud placeholder in the panel", async ({ page }) => {
  await openApp(page, { sermon: EX });
  await toSlide(page, 3);
  await expect(page.locator("#btnEdit")).toHaveText("Colar texto NAA");
  await page.keyboard.press("d");
  await expect(page.locator("#panelTitle")).toHaveText("Tiago 2.1-13");
  await expect(page.locator("#panelBody .nada")).toHaveText("Ler o texto em voz alta.");
  await expect(page.locator("#exampleBadge")).toHaveCount(0);
});
