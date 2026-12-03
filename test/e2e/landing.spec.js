const { test, expect } = require("@playwright/test");
const { trackErrors, seedWorkingCopy, reload, visit } = require("./helpers/app");
const { sermon, cover, item } = require("./helpers/sermons");

const LANG_KEY = "pulpito-app:lang"; // the landing page shares the app's language key

test("[landing] the three actions point at the app, its example and its saved sermons", { tag: ["@mobile"] }, async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await expect(page.locator("#heroOpen")).toHaveAttribute("href", "app/");
  await expect(page.locator("#heroExample")).toHaveAttribute("href", "app/#/exemplo");
  await expect(page.locator("#heroLoad")).toHaveAttribute("href", "app/#/biblioteca");
  await expect(page.locator("#footExample")).toHaveAttribute("href", "app/#/exemplo");
  await expect(page.locator("#footLoad")).toHaveAttribute("href", "app/#/biblioteca");
  errors.assertNone();
});

test("[landing] Portuguese by default; the switch turns the page to English and the choice survives a reload", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.locator("h1")).toHaveText("Apresentador de sermões para quem prega");
  await page.locator("#langSwitch").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("h1")).toHaveText("Sermon presenter for preachers");
  await expect(page.locator("#heroExample")).toHaveText("See the example sermon");
  await expect(page.locator("#langSwitch")).toHaveText("PT");
  expect(await page.evaluate((k) => localStorage.getItem(k), LANG_KEY)).toBe("en");
  await reload(page);
  await expect(page.locator("h1")).toHaveText("Sermon presenter for preachers");
  await page.locator("#langSwitch").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.locator("h1")).toHaveText("Apresentador de sermões para quem prega");
});

test("[landing] an English browser gets the English page", async ({ browser }) => {
  const context = await browser.newContext({ locale: "en-US" });
  const page = await context.newPage();
  await page.goto(test.info().project.use.baseURL + "/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await context.close();
});

test("[landing] 'Ver o sermão de exemplo' opens the app on the example's cover", async ({ page }) => {
  await seedWorkingCopy(page, sermon({ id: "estudo-a", title: "Estudo A", slides: [cover(), item("A1")] }));
  await page.goto("/");
  await page.locator("#heroExample").click();
  await expect(page).toHaveURL(/\/app\/#\/$/);
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#exampleBadge")).toBeVisible();
});

test("[landing] 'Carregar um sermão' opens Sermões salvos, where a file can be opened", async ({ page }) => {
  await page.goto("/");
  await page.locator("#heroLoad").click();
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#libraryPanel")).toBeVisible();
  await page.locator("#btnLibMenu").click();
  await expect(page.locator("#miOpenComputer")).toBeVisible();
});

test("[landing] the page loads nothing from another origin", async ({ page }) => {
  const origin = new URL(test.info().project.use.baseURL).origin;
  const foreign = [];
  page.on("request", (r) => {
    if (new URL(r.url()).origin !== origin && !r.url().startsWith("data:")) foreign.push(r.url());
  });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.mouse.wheel(0, 20000);
  await page.waitForLoadState("networkidle");
  expect(foreign).toEqual([]);
});

test("[landing] ?lang=en gives the English page, is saved for the app and leaves the address; links into the app carry ?lang=en", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?lang=en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveTitle("Lighthouse app: a sermon presenter for preachers");
  await expect(page.locator("h1")).toHaveText("Sermon presenter for preachers");
  await expect(page.locator(".pm__title")).toHaveText("God honours those the world despises");
  await expect(page.locator("#credits")).toHaveText("Bible text in the example: World English Bible, public domain");
  expect(new URL(page.url()).search).toBe("");
  expect(await page.evaluate((k) => localStorage.getItem(k), LANG_KEY)).toBe("en");
  await expect(page.locator("#heroOpen")).toHaveAttribute("href", "app/?lang=en");
  await expect(page.locator("#heroExample")).toHaveAttribute("href", "app/?lang=en#/exemplo");
  await expect(page.locator("#heroLoad")).toHaveAttribute("href", "app/?lang=en#/biblioteca");
  await expect(page.locator("#footExample")).toHaveAttribute("href", "app/?lang=en#/exemplo");
  // no Portuguese left in the visible text, apart from the switch back to Portuguese
  const text = await page.evaluate(() => document.body.innerText);
  expect(text).not.toMatch(/sermão|Abrir|você|Português/);
  errors.assertNone();
});

test("[landing] in English, 'See the example sermon' opens the app in English on the English example", async ({ browser }) => {
  const context = await browser.newContext({ locale: "en-US", baseURL: test.info().project.use.baseURL });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator("#heroExample")).toHaveText("See the example sermon");
  await page.locator("#heroExample").click();
  await expect(page).toHaveURL(/\/app\/#\/$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("#exampleBadge")).toHaveText("Example sermon");
  await expect(page.locator("h1.titulo")).toHaveText("No VIP section in the King’s house");
  await context.close();
});

test("[landing] the switch from English saves Portuguese, which the app then follows", async ({ page }) => {
  await page.goto("/?lang=en");
  await page.locator("#langSwitch").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.locator("#heroExample")).toHaveAttribute("href", "app/#/exemplo");
  await visit(page, "/app/index.html");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.locator("h1.titulo")).toHaveText("Sem área VIP na casa do Rei");
});
