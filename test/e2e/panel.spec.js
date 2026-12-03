const { test, expect } = require("@playwright/test");
const { openApp, toSlide, scrimActive, readKey, reload } = require("./helpers/app");
const { sessionState, emptyReadingExample } = require("./helpers/sermons");
const { toRgbString } = require("./helpers/style");

const body = (page) => page.locator("body");
const count = (page) => page.locator("#count");

test("[R-7.1][R-7.2][R-7.3] D toggles the panel; title and blocks of the slide; the accent color on block headings; lettered lists", async ({ page }) => {
  await openApp(page);
  await toSlide(page, 6);
  await expect(body(page)).not.toHaveClass(/panel-open/);
  await page.keyboard.press("d");
  await expect(body(page)).toHaveClass(/panel-open/);
  await expect(page.locator("#panel")).toHaveAttribute("aria-label", "Detalhes");
  await expect(page.locator("#panelTitle")).toHaveText("Deus honra quem o mundo despreza");
  await expect(page.locator("#panelBody h3")).toHaveText(["Ponto", "Explicação", "Foco redentor", "Ilustração", "Aplicação", "Transição"]);

  const ol = page.locator("#panelBody ol");
  await expect(ol).toHaveCount(1);
  await expect(ol.locator("li")).toHaveCount(3);
  await expect(ol.locator("li").first().locator("em")).toHaveText("A fé tem um centro");
  expect(await ol.evaluate((el) => getComputedStyle(el).listStyleType)).toBe("lower-alpha");
  await expect(page.locator("#panelBody p strong").first()).toContainText("I. Devemos amar sem favoritismo");

  const accent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim());
  await expect(page.locator("#panelBody h3").first()).toHaveCSS("color", toRgbString(accent));
});

test("[R-7.2][15.2] placeholders: reading slide, other slides and the cover (on the example without Bible text)", async ({ page }) => {
  await openApp(page, { sermon: emptyReadingExample() });
  await expect(page.locator("#panelTitle")).toHaveText("Sem área VIP na casa do Rei");
  await expect(page.locator("#panelBody .nada")).toHaveText("Sem detalhes para este item.");
  await toSlide(page, 1);
  await expect(page.locator("#panelTitle")).toHaveText("Oração inicial");
  await expect(page.locator("#panelBody .nada")).toHaveText("Sem detalhes para este item.");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(count(page)).toHaveText("3 / 10");
  await expect(page.locator("#panelTitle")).toHaveText("Tiago 2.1-13");
  await expect(page.locator("#panelBody .nada")).toHaveText("Ler o texto em voz alta.");
});

test("[R-7.3] the panel closes with the X button, Escape and the scrim", async ({ page }) => {
  await openApp(page);
  await toSlide(page, 2);

  await page.locator("#btnDet").click();
  await expect(body(page)).toHaveClass(/panel-open/);
  await expect(page.locator("#btnDet")).toHaveClass(/on/);
  await expect(page.locator("#btnClose")).toHaveText("✕");
  await expect(page.locator("#btnClose")).toHaveAttribute("title", "Fechar (Esc)");
  await page.locator("#btnClose").click();
  await expect(body(page)).not.toHaveClass(/panel-open/);

  await page.keyboard.press("d");
  await expect(body(page)).toHaveClass(/panel-open/);
  await page.keyboard.press("Escape");
  await expect(body(page)).not.toHaveClass(/panel-open/);

  await page.keyboard.press("d");
  await expect.poll(() => scrimActive(page)).toBe(true);
  let panelX = 0;
  await expect(async () => {
    const box = await page.locator("#panel").boundingBox(); // the panel slides in (transition: transform .3s)
    expect(Math.abs(box.x + box.width - page.viewportSize().width)).toBeLessThanOrEqual(1);
    panelX = box.x;
  }).toPass();
  await page.mouse.click(panelX / 2, 450);
  await expect(body(page)).not.toHaveClass(/panel-open/);
  await expect(count(page), "clicking the scrim must not change the slide").toHaveText("2 / 10");
  await expect.poll(() => scrimActive(page)).toBe(false);
});

test("[R-7.5] the panel follows the slide and scrolls back to the top on every slide change", async ({ page }) => {
  await openApp(page);
  await toSlide(page, 6);
  await page.keyboard.press("d");
  const metrics = await page.locator("#panelBody").evaluate((el) => {
    el.scrollTop = 200;
    return { scrollable: el.scrollHeight > el.clientHeight, top: el.scrollTop };
  });
  expect(metrics.scrollable, "slide 6 has enough notes to scroll").toBe(true);
  expect(metrics.top).toBeGreaterThan(0);

  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#panelTitle")).toHaveText("O Rei ordena um amor sem exceções");
  expect(await page.locator("#panelBody").evaluate((el) => el.scrollTop)).toBe(0);
  await expect(body(page)).toHaveClass(/panel-open/);
});

test("[R-7.4] at 1366 px, F pins the panel: body.pinned, no scrim, no Detalhes button, the stage shrinks by the panel width", async ({ page }) => {
  await openApp(page);
  await toSlide(page, 2);
  await page.keyboard.press("f");
  await expect(body(page)).toHaveClass(/pinned/);
  await expect(body(page)).toHaveClass(/panel-open/);
  await expect(page.locator("#btnDet")).toBeHidden();
  await expect.poll(() => scrimActive(page)).toBe(false);

  const vw = page.viewportSize().width;
  // the stage and the panel animate (transition: right / transform .3s): wait for the geometry to settle
  await expect(async () => {
    const panel = await page.locator("#panel").boundingBox();
    const stage = await page.locator("#stage").boundingBox();
    const top = await page.locator(".top").boundingBox();
    expect(panel.width).toBeGreaterThan(200);
    expect(Math.abs(stage.x + stage.width - (vw - panel.width))).toBeLessThanOrEqual(1);
    expect(Math.abs(top.x + top.width - (vw - panel.width))).toBeLessThanOrEqual(1);
    expect(Math.abs(panel.x + panel.width - vw)).toBeLessThanOrEqual(1);
  }).toPass();
  await expect(count(page)).toHaveText("2 / 10");
});

test("[R-7.4] #btnPin pins and unpins; the pin button reads Fixar and is visible on wide screens", async ({ page }) => {
  await openApp(page);
  await toSlide(page, 2);
  await page.keyboard.press("d");
  await expect(page.locator("#btnPin")).toBeVisible();
  await expect(page.locator("#btnPin")).toHaveText("Fixar");
  await expect(page.locator("#btnPin")).toHaveAttribute("title", "Fixar ao lado (F)");
  await page.locator("#btnPin").click();
  await expect(body(page)).toHaveClass(/pinned/);
  expect((await readKey(page, "pulpito:sermao-exemplo")).pinned).toBe(true);
  await page.locator("#btnPin").click();
  await expect(body(page)).not.toHaveClass(/pinned/);
  expect((await readKey(page, "pulpito:sermao-exemplo")).pinned).toBe(false);
});

test("[R-7.6] reloading a started session restores the pinned panel; an unstarted one does not", async ({ page }) => {
  await openApp(page);
  await toSlide(page, 2);
  await page.keyboard.press("f");
  await expect(body(page)).toHaveClass(/pinned/);
  await reload(page);
  await expect(body(page)).toHaveClass(/pinned/);
  await expect(body(page)).toHaveClass(/panel-open/);
  await expect(count(page)).toHaveText("2 / 10");
});

test("[R-7.6] a pinned preference without a started session does not open the panel", async ({ page }) => {
  await openApp(page, { seed: { "pulpito:sermao-exemplo": sessionState({ pinned: true, started: false }) } });
  await expect(page.locator("#btnStart")).toHaveText("Start");
  await expect(body(page)).not.toHaveClass(/panel-open/);
  await expect(body(page)).not.toHaveClass(/pinned/);
});

test("[R-7.4] on a phone, the pin button is not visible and F opens the panel without pinning", { tag: ["@mobile-only"] }, async ({ page }) => {
  await openApp(page);
  await toSlide(page, 2);
  await page.locator("#btnDet").click();
  await expect(body(page)).toHaveClass(/panel-open/);
  await expect(page.locator("#btnPin")).toBeHidden();
  await page.locator("#btnClose").click();
  await expect(body(page)).not.toHaveClass(/panel-open/);
  await page.keyboard.press("f");
  await expect(body(page)).toHaveClass(/panel-open/);
  await expect(body(page)).not.toHaveClass(/pinned/);
});
