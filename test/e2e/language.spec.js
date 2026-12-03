// @ts-check
const { test, expect } = require("@playwright/test");
const { libMenu, clickMore, reload, visit } = require("./helpers/app");

const LANG_KEY = "pulpito-app:lang";
const stored = (page) => page.evaluate((k) => localStorage.getItem(k), LANG_KEY);

test.describe("an English browser", () => {
  test.use({ locale: "en-US" });

  test("gets the app in English: markup, cover, views, titles and the prompt", async ({ page }) => {
    await visit(page, "/app/index.html");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("#coverNav > *")).toHaveText(["Edit"]);
    await expect(page.locator("#btnLang")).toHaveText("EN");
    await expect(page.locator("#btnLang")).toHaveAttribute("aria-label", "Language: English (EN). Switch to Português");
    await expect(page.locator("#homeNew")).toHaveText("New sermon");
    await expect(page.locator("#exampleBadge")).toHaveText("Example sermon");
    await expect(page.locator("#btnDet")).toHaveText("≡ Details");
    await expect(page.locator("#btnDet")).toHaveAttribute("title", "Details (D)");

    await page.evaluate(() => (location.hash = "#/prompt"));
    await expect(page).toHaveTitle("Generate slides with AI · Lighthouse app");
    await expect(page.locator("#btnCopyPrompt")).toHaveText("Copy prompt");
    await expect(page.locator("#promptText")).toHaveValue(/^You will turn a sermon into slides/);
    await page.locator("#jsonInput").fill("hello");
    await page.locator("#btnLoadJson").click();
    await expect(page.locator("#jsonResult")).toContainText("No JSON object was found in the text");

    await page.evaluate(() => (location.hash = "#/biblioteca"));
    await expect(page.locator("#libraryPanel")).toBeVisible();
    await expect(page.locator("#libraryHeading")).toHaveText("Saved sermons");
    await page.locator("#btnLibMenu").click();
    await expect(page.locator("#miSaveFile")).toHaveText("Save file to computer");
    expect(await stored(page)).toBeNull(); // following the browser stores nothing
  });
});

test("[H-1.2] a Portuguese browser gets Portuguese; the cover button switches to English and back, and the choice is kept", async ({ page }) => {
  await visit(page, "/app/index.html");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.locator("#btnLang")).toHaveText("PT");
  await expect(page.locator("#btnLang")).toHaveAttribute("aria-label", "Idioma: Português (PT). Mudar para English");

  await clickMore(page, "#btnLang");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("#btnLang")).toHaveText("EN");
  await expect(page.locator("#linkEdit")).toHaveText("Edit");
  expect(await stored(page)).toBe("en");

  await reload(page);
  await expect(page.locator("#linkEdit")).toHaveText("Edit");

  await clickMore(page, "#btnLang");
  await expect(page.locator("#linkEdit")).toHaveText("Editar");
  expect(await stored(page)).toBe("pt");
});

test("switching keeps the presentation where it was", async ({ page }) => {
  await visit(page, "/app/index.html");
  await page.locator("#btnStart").click();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Home");
  await expect(page.locator("#btnStart")).toHaveText("Continuar");
  await clickMore(page, "#btnLang");
  await expect(page.locator("#btnStart")).toHaveText("Continue");
  await expect(page.locator("#btnReset")).toHaveText("Start over");
});

test("?lang=en in the address chooses English, is stored and leaves the address", async ({ page }) => {
  await visit(page, "/app/index.html?lang=en#/novo");
  await expect(page.locator("#newDialogTitle")).toHaveText("How do you want to start?");
  expect(new URL(page.url()).search).toBe("");
  expect(new URL(page.url()).hash).toBe("#/editar");
  expect(await stored(page)).toBe("en");
});

test.describe("the English example", () => {
  test.use({ locale: "en-US" });

  test("an English browser starts on the English example; #/exemplo and Load example sermon open it too", async ({ page }) => {
    await visit(page, "/app/index.html");
    await expect(page.locator("h1.titulo")).toHaveText("No VIP section in the King’s house");
    await expect(page.locator("#exampleBadge")).toHaveText("Example sermon");
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("pulpito-app:current")).sermon.id);
    expect(stored).toBe("sermon-example");

    await visit(page, "/app/index.html#/exemplo");
    await expect(page.locator("h1.titulo")).toHaveText("No VIP section in the King’s house");

    await page.evaluate(() => (location.hash = "#/biblioteca"));
    await libMenu(page, "#miLoadExample");
    await expect(page.locator("h1.titulo")).toHaveText("No VIP section in the King’s house");
  });

  test("editing the English example makes a copy with a new id, which a language switch leaves alone", async ({ page }) => {
    const current = () => page.evaluate(() => JSON.parse(localStorage.getItem("pulpito-app:current")).sermon);
    await visit(page, "/app/index.html#/editar");
    await expect(page.locator("#editorExampleNotice")).toBeVisible();
    await page.locator("#edTitle").fill("My own title");
    await expect(page.locator("#editorStatus")).toHaveText(/^A copy of the example was created for you to edit/);
    await expect.poll(async () => (await current()).id).toBe("no-vip-section-in-the-king-s-house");
    await page.evaluate(() => (location.hash = "#/"));
    await clickMore(page, "#btnLang");
    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
    await expect(page.locator("h1.titulo")).toHaveText("My own title");
    expect((await current()).id).toBe("no-vip-section-in-the-king-s-house");
  });
});

test("switching language swaps the unedited example for the other language's, and keeps a sermon of your own", async ({ page }) => {
  await visit(page, "/app/index.html");
  await expect(page.locator("h1.titulo")).toHaveText("Sem área VIP na casa do Rei");
  await clickMore(page, "#btnLang");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("h1.titulo")).toHaveText("No VIP section in the King’s house");
  await expect(page.locator("#exampleBadge")).toBeVisible();
  await clickMore(page, "#btnLang");
  await expect(page.locator("h1.titulo")).toHaveText("Sem área VIP na casa do Rei");
});
