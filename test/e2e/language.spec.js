// @ts-check
const { test, expect } = require("@playwright/test");

const LANG_KEY = "pulpito-app:lang";
const stored = (page) => page.evaluate((k) => localStorage.getItem(k), LANG_KEY);

test.describe("an English browser", () => {
  test.use({ locale: "en-US" });

  test("gets the app in English: markup, cover, views, titles and the prompt", async ({ page }) => {
    await page.goto("/app/index.html");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("#coverNav > *")).toHaveText(["Edit", "New sermon", "Saved sermons", "Português"]);
    await expect(page.locator("#btnLang")).toHaveAttribute("lang", "pt-BR");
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
    await expect(page.locator("#libraryHeading")).toHaveText("Saved sermons");
    await expect(page.locator("#btnLibExport")).toHaveText("Save file to computer");
    expect(await stored(page)).toBeNull(); // following the browser stores nothing
  });
});

test("a Portuguese browser gets Portuguese; the cover button switches to English and back, and the choice is kept", async ({ page }) => {
  await page.goto("/app/index.html");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.locator("#btnLang")).toHaveText("English");
  await expect(page.locator("#btnLang")).toHaveAttribute("lang", "en");

  await page.locator("#btnLang").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("#linkEdit")).toHaveText("Edit");
  expect(await stored(page)).toBe("en");

  await page.reload();
  await expect(page.locator("#linkEdit")).toHaveText("Edit");

  await page.locator("#btnLang").click();
  await expect(page.locator("#linkEdit")).toHaveText("Editar");
  expect(await stored(page)).toBe("pt");
});

test("switching keeps the presentation where it was", async ({ page }) => {
  await page.goto("/app/index.html");
  await page.locator("#btnStart").click();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Home");
  await expect(page.locator("#btnStart")).toHaveText("Continuar");
  await page.locator("#btnLang").click();
  await expect(page.locator("#btnStart")).toHaveText("Continue");
  await expect(page.locator("#btnReset")).toHaveText("Start over");
});

test("?lang=en in the address chooses English, is stored and leaves the address", async ({ page }) => {
  await page.goto("/app/index.html?lang=en#/novo");
  await expect(page.locator("#newHeading")).toHaveText("New sermon");
  expect(new URL(page.url()).search).toBe("");
  expect(new URL(page.url()).hash).toBe("#/novo");
  expect(await stored(page)).toBe("en");
});
