const { test, expect } = require("@playwright/test");
const { openApp, go, toSlide, importText } = require("./helpers/app");
const { heights } = require("./helpers/snippets");
const { promptExampleText } = require("./helpers/fixtures");

const MOBILE = { tag: ["@mobile-only"] };
const VIEWS = [
  ["#/prompt", "prompt"],
  ["#/editar", "editor"],
  ["#/novo", "new"],
  ["#/biblioteca", "library"],
  ["#/aparencia", "appearance"],
];
const LONG_VERSES = Array.from({ length: 14 }, (_, k) => ({
  n: k + 1,
  text: `Versículo de teste número ${k + 1} com texto suficiente para ocupar várias linhas numa tela estreita de celular, sem nenhuma palavra gigante.`,
}));

const overflow = (page) =>
  page.evaluate(() => {
    const active = document.querySelector(".view:not([hidden])");
    return {
      html: [document.documentElement.scrollWidth, document.documentElement.clientWidth],
      body: [document.body.scrollWidth, document.body.clientWidth],
      view: active ? [active.scrollWidth, active.clientWidth] : null,
    };
  });

function assertFits(o, where) {
  expect(o.html[0], `${where}: documentElement scrollWidth`).toBeLessThanOrEqual(o.html[1]);
  expect(o.body[0], `${where}: body scrollWidth`).toBeLessThanOrEqual(o.body[1]);
  if (o.view) expect(o.view[0], `${where}: active view scrollWidth`).toBeLessThanOrEqual(o.view[1]);
}

for (const theme of ["light", "dark"]) {
  test(`[N-15.6][R-2.5][N-14.2] ${theme}: at phone width every view fits without horizontal scrolling`, MOBILE, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await openApp(page, {
      seed: {
        "pulpito:sermao-exemplo:leitura": LONG_VERSES,
        "pulpito-app:library": {
          version: 1,
          entries: [
            {
              id: "estudo-longo",
              name: "Um estudo com um nome razoavelmente comprido para testar a quebra de linha",
              savedAt: "2026-02-02T10:00:00.000Z",
              sermon: { schemaVersion: 1, id: "estudo-longo", title: "Estudo", passage: "Sl 1", reading: { reference: "Sl 1", version: "", verses: [] }, slides: [{ type: "cover" }] },
            },
          ],
        },
      },
    });
    expect(page.viewportSize().width).toBeLessThan(768);
    assertFits(await overflow(page), "cover");

    for (const [hash, view] of VIEWS) {
      await go(page, hash);
      await expect(page.locator("body")).toHaveAttribute("data-view", view);
      assertFits(await overflow(page), hash);
    }

    await go(page, "#/prompt");
    await page.locator("#promptMinutes").fill("45");
    await page.locator("#jsonInput").fill("{ texto inválido");
    await page.locator("#btnLoadJson").click();
    await expect(page.locator("#jsonResult")).toHaveAttribute("data-state", "error");
    assertFits(await overflow(page), "prompt with an error");
    await importText(page, promptExampleText());
    await expect(page.locator("#jsonResult")).toHaveAttribute("data-state", "success");
    assertFits(await overflow(page), "prompt with a success");
  });

  test(`[N-15.6][R-9.2] ${theme}: the cover, an item slide, the reading slide and the open panel fit the phone width`, MOBILE, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await openApp(page, { seed: { "pulpito:sermao-exemplo:leitura": LONG_VERSES } });
    assertFits(await overflow(page), "cover");

    await toSlide(page, 5); // the longest title of the example
    assertFits(await overflow(page), "item slide");
    const title = await page.locator("#stage h1.titulo").evaluate((el) => ({
      size: parseFloat(getComputedStyle(el).fontSize),
      fits: el.scrollWidth <= el.clientWidth + 1,
    }));
    expect(title.fits, "the title wraps inside the stage").toBe(true);
    const vw = page.viewportSize().width;
    expect(title.size, "very large type, but not larger than a fifth of the width in portrait").toBeGreaterThanOrEqual(24);
    expect(title.size).toBeLessThanOrEqual(vw * 0.2);

    await page.keyboard.press("d");
    await expect(page.locator("body")).toHaveClass(/panel-open/);
    assertFits(await overflow(page), "item slide with the panel open");
    await page.keyboard.press("Escape");

    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator("#count")).toHaveText("3 / 10");
    await expect(page.locator("#texto")).toBeVisible();
    assertFits(await overflow(page), "reading slide");
  });

  test(`[N-15.6][N-14.2] ${theme}: new buttons and inputs are at least 44 px tall on a phone`, MOBILE, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await openApp(page);
    for (const [hash, view] of VIEWS) {
      await go(page, hash);
      await expect(page.locator("body")).toHaveAttribute("data-view", view);
      const controls = page.locator(
        `#view-${view} :is(button, select, textarea, input:not([type=radio]):not([type=checkbox]):not([type=file]):not([type=hidden]))`
      );
      const sizes = await controls.evaluateAll(heights);
      expect(sizes.length, `${hash} has controls`).toBeGreaterThan(0);
      const short = sizes.filter((s) => s.height < 43.9);
      expect(short, `${hash}: controls shorter than 44 px`).toEqual([]);
    }
  });
}

test("[N-15.6] the cover links wrap on a phone instead of overflowing", MOBILE, async ({ page }) => {
  await openApp(page);
  const nav = page.locator("#coverNav");
  await expect(nav).toBeVisible();
  const box = await nav.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width + 1);
  for (const a of await page.locator("#coverNav a").all()) {
    const b = await a.boundingBox();
    expect(b.x + b.width).toBeLessThanOrEqual(page.viewportSize().width + 1);
  }
});
