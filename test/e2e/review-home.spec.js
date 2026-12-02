// Regression tests for the review of the home redesign (bar wrap, Safari fallback, opaque bar, tap targets, contrast, lang, inert).
const { test, expect } = require("@playwright/test");
const { openApp, go, libMenu } = require("./helpers/app");
const { contrast, parseColor } = require("./helpers/style");
const { sermon } = require("./helpers/sermons");

const MOBILE = { tag: ["@mobile"] };
const MOBILE_ONLY = { tag: ["@mobile-only"] };

// On main (before #edLang and #edTheme) the editor's top bar was 61 px tall at 1280 and 165 px at phone widths.
for (const locale of ["pt-BR", "en-US"]) {
  test.describe(`editor bar in ${locale}`, () => {
    test.use({ locale });
    // 320 px: main was 265 in Portuguese and 165 in English; the English one gains a row (see the report), so it is allowed 215.
    for (const [w, h, max] of [[1280, 800, 66], [393, 851, 166], [320, 568, locale === "pt-BR" ? 266 : 216]]) {
      test(`[review 1] ${w}x${h}: the editor top bar does not grow (at most ${max}px) and its controls stay on one row at desktop width`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: h });
        await openApp(page, { hash: "#/editar" });
        await expect(page.locator("body")).toHaveAttribute("data-view", "editor");
        const m = await page.evaluate(() => {
          const top = document.querySelector("header.ed-top");
          const rect = (id) => document.getElementById(id).getBoundingClientRect();
          return { height: top.getBoundingClientRect().height, lang: rect("edLang").top, theme: rect("edTheme").top, save: rect("btnEditorSaveMenu").top };
        });
        expect(m.height).toBeLessThanOrEqual(max);
        expect(Math.abs(m.lang - m.theme), "language button and switch share a row").toBeLessThan(20);
        if (w >= 1280) expect(Math.abs(m.save - m.lang), "Salvar arquivo stays on the first row").toBeLessThan(20);
        if (w <= 393) {
          for (const id of ["edLang", "edTheme"]) {
            const b = await page.locator(`#${id}`).boundingBox();
            expect(b.height, id).toBeGreaterThanOrEqual(43.9);
          }
        }
        await expect(page.locator("#edLang")).toHaveAttribute("aria-label", /\(/);
        await expect(page.locator("#edTheme")).toBeVisible();
      });
    }
  });
}

test("[review 2] without Element.checkVisibility the panel's focus trap and focus restore still work", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    delete Element.prototype.checkVisibility;
  });
  await openApp(page);
  await page.locator("#btnLibrary").click();
  await expect(page.locator("#libraryPanel")).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement.closest("#libraryPanel"))).toBe(true);
  }
  await page.keyboard.press("Shift+Tab");
  expect(await page.evaluate(() => !!document.activeElement.closest("#libraryPanel"))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.locator("#libraryPanel")).toBeHidden();
  await expect(page.locator("#btnLibrary")).toBeFocused();
  // opening an entry closes the panel (closeLibrary must not throw)
  await page.locator("#btnLibrary").click();
  await libMenu(page, "#miLoadExample");
  await expect(page.locator("#libraryPanel")).toBeHidden();
  expect(errors).toEqual([]);
});

test("[review 3] the cover's bar controls are opaque, so a scrolling cover never shows through them", async ({ page }) => {
  await openApp(page);
  for (const sel of ["#btnLibrary", "#btnLang", "#homeNew"]) {
    const bg = await page.locator(sel).evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(parseColor(bg).a, `${sel} background ${bg}`).toBe(1);
  }
});

test("[review 4] #linkEdit is at least 44 px tall on a phone", MOBILE_ONLY, async ({ page }) => {
  await openApp(page);
  const b = await page.locator("#linkEdit").boundingBox();
  expect(b.height).toBeGreaterThanOrEqual(43.9);
});

for (const scheme of ["light", "dark"]) {
  test(`[review 5] ${scheme}: the switch outline has at least 3:1 against the page`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openApp(page);
    const c = await page.locator("#btnTheme .ts-track").evaluate((e) => {
      const s = getComputedStyle(e);
      return { border: s.borderTopColor, bg: getComputedStyle(document.body).backgroundColor };
    });
    expect(contrast(parseColor(c.border), parseColor(c.bg))).toBeGreaterThanOrEqual(3);
  });
}

test("[review 7] the other language's name in the button's name carries its own lang", async ({ page }) => {
  await openApp(page);
  const info = async () =>
    page.locator("#btnLang").evaluate((b) => {
      const ids = b.getAttribute("aria-labelledby");
      const node = ids && document.getElementById(ids.split(" ")[0]);
      return { text: node && node.textContent, langs: node ? [...node.querySelectorAll("[lang]")].map((n) => [n.lang, n.textContent]) : null };
    });
  expect(await info()).toEqual({ text: "Idioma: Português (PT). Mudar para English", langs: [["en", "English"]] });
  await page.locator("#btnLang").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  expect(await info()).toEqual({ text: "Language: English (EN). Switch to Português", langs: [["pt-BR", "Português"]] });
  await expect(page.locator("#btnLang")).toHaveAccessibleName("Language: English (EN). Switch to Português");
});

test("[review 8] while the panel is open the details panel, the edge zones and the progress bar are inert; closing restores them", async ({ page }) => {
  await openApp(page, { sermon: sermon({ id: "e" }) });
  await page.keyboard.press("ArrowRight");
  const state = () =>
    page.evaluate(() => ["panel", "zPrev", "zNext"].map((id) => document.getElementById(id).inert).concat(document.querySelector(".progress").inert));
  expect(await state()).toEqual([true, false, false, false]);
  await go(page, "#/biblioteca");
  await expect(page.locator("#libraryPanel")).toBeVisible();
  expect(await state()).toEqual([true, true, true, true]);
  await page.keyboard.press("Escape");
  await expect(page.locator("#libraryPanel")).toBeHidden();
  expect(await state()).toEqual([true, false, false, false]);
  await page.keyboard.press("d");
  expect(await state()).toEqual([false, false, false, false]);
});
