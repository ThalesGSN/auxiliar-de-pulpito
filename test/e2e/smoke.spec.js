const { test, expect } = require("@playwright/test");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { trackErrors } = require("./helpers/app");
const { ROOT } = require("./helpers/fixtures");

const cover = (page) => page.locator("#stage .capa");

test(
  "[N-1.1][N-3.3][R-4.1.1] the example cover loads (badge, title, estimated time) with no console or page errors",
  { tag: ["@smoke", "@mobile"] },
  async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/app/index.html");
    await expect(page.locator("#exampleBadge")).toHaveText("Sermão de exemplo");
    await expect(cover(page).locator("h1.titulo")).toHaveText("Sem área VIP na casa do Rei");
    await expect(cover(page).locator(".rotulo")).toHaveText("Tiago 2.1-13 · Tempo estimado: 20 min");
    await expect(page.locator("#btnStart")).toHaveText("Start");
    errors.assertNone();
  }
);

test("[N-1.1][R-2.2][R-2.1] over file://: the cover renders, Start then ArrowRight shows 2 / 10, and a reload resumes", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto(pathToFileURL(path.join(ROOT, "app", "index.html")).href);
  await expect(cover(page).locator("h1.titulo")).toHaveText("Sem área VIP na casa do Rei");
  await page.locator("#btnStart").click();
  await expect(page.locator("#count")).toHaveText("1 / 10");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#count")).toHaveText("2 / 10");
  await page.reload();
  await expect(page.locator("#count")).toHaveText("2 / 10");
  errors.assertNone();
});
