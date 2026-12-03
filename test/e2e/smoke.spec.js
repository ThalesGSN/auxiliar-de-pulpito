const { test, expect } = require("@playwright/test");
const { trackErrors, visit } = require("./helpers/app");

const cover = (page) => page.locator("#stage .capa");

test(
  "[N-1.1][N-3.3][R-4.1.1] the example cover loads (badge, title, estimated time) with no console or page errors",
  { tag: ["@smoke", "@mobile"] },
  async ({ page }) => {
    const errors = trackErrors(page);
    await visit(page, "/app/index.html");
    await expect(page.locator("#exampleBadge")).toHaveText("Sermão de exemplo");
    await expect(cover(page).locator("h1.titulo")).toHaveText("Sem área VIP na casa do Rei");
    await expect(cover(page).locator(".rotulo")).toHaveText("Tiago 2.1-13 · Tempo estimado: 20 min");
    await expect(page.locator("#btnStart")).toHaveText("Start");
    errors.assertNone();
  }
);

