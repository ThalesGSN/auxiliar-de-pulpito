const { test, expect } = require("@playwright/test");
const { reload } = require("./helpers/app");

// The app's code is split in chunks that load when first needed (app/js/lazy.js). The first screen must not pay for them.
const requestsOf = (page) => {
  const urls = [];
  page.on("request", (r) => urls.push(new URL(r.url()).pathname.replace(/^\/app\//, "")));
  return urls;
};
const has = (urls, prefix) => urls.some((u) => u.startsWith(prefix));

test("the first screen loads only the eager modules and one language file", async ({ page }) => {
  const urls = requestsOf(page);
  await page.goto("/app/");
  await expect(page.locator("#stage .capa h1.titulo")).toBeVisible();
  await page.waitForTimeout(800); // before the 1.5 s of the desktop-app note (a chunk of its own)
  for (const lazy of ["js/features/", "js/core/prompt.js", "js/core/editor-ops.js", "js/core/drive.js"]) expect(has(urls, lazy), lazy).toBe(false);
  expect(urls.filter((u) => u.startsWith("i18n/"))).toEqual(["i18n/pt-BR.json"]);
  expect(urls.filter((u) => u.startsWith("css/"))).toEqual(["css/index.css"]);
  // A first visit has no stored sermon, so the example is what the page starts on: its file is fetched, once.
  expect(urls.filter((u) => u.startsWith("assets/"))).toEqual(["assets/examples/pt-BR.json"]);
});

test("a returning visit does not fetch the example sermon", async ({ page }) => {
  await page.goto("/app/");
  await expect(page.locator("#stage .capa h1.titulo")).toBeVisible();
  const urls = requestsOf(page);
  await reload(page);
  await expect(page.locator("#stage .capa h1.titulo")).toBeVisible();
  await page.waitForTimeout(300);
  expect(urls.filter((u) => u.startsWith("assets/"))).toEqual([]);
});

test("English loads en.json and not pt-BR.json", async ({ page }) => {
  const urls = requestsOf(page);
  await page.goto("/app/?lang=en");
  await expect(page.locator("#btnStart")).toHaveText("Start");
  expect(urls.filter((u) => u.startsWith("i18n/"))).toEqual(["i18n/en.json"]);
  expect(urls.filter((u) => u.startsWith("assets/"))).toEqual(["assets/examples/en.json"]);
});

test("each view brings its own chunk when it is opened, and not before", async ({ page }) => {
  const urls = requestsOf(page);
  await page.goto("/app/");
  await expect(page.locator("#stage .capa h1.titulo")).toBeVisible();

  await page.goto("/app/#/prompt");
  await expect(page.locator("body")).toHaveAttribute("data-view", "prompt");
  await expect(page.locator("#view-prompt h1")).toBeFocused();
  expect(has(urls, "js/features/prompt-view.js")).toBe(true);
  expect(has(urls, "js/core/prompt.js")).toBe(true);
  expect(has(urls, "js/features/editor/")).toBe(false);
  expect(has(urls, "js/features/library.js")).toBe(false);

  await page.goto("/app/#/editar");
  await expect(page.locator("body")).toHaveAttribute("data-view", "editor");
  expect(has(urls, "js/features/editor/index.js")).toBe(true);
  expect(has(urls, "js/core/editor-ops.js")).toBe(true);
  expect(has(urls, "js/features/library.js")).toBe(false);
  expect(has(urls, "js/features/desktop.js")).toBe(false);

  await page.goto("/app/#/biblioteca");
  await expect(page.locator("#libraryPanel")).toBeVisible();
  expect(has(urls, "js/features/library.js")).toBe(true);
  expect(has(urls, "js/features/drive.js")).toBe(true);
  expect(has(urls, "js/features/desktop.js")).toBe(false);
});

test("opening the library by its button loads the library chunk on the first click", async ({ page }) => {
  const urls = requestsOf(page);
  await page.goto("/app/");
  await expect(page.locator("#stage .capa h1.titulo")).toBeVisible();
  expect(has(urls, "js/features/library.js")).toBe(false);
  await page.locator("#btnLibrary").click();
  await expect(page.locator("#libraryPanel")).toBeVisible();
  expect(has(urls, "js/features/library.js")).toBe(true);
});
