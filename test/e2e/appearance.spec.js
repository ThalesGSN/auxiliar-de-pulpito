const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const { openApp, go, toSlide, readKey, rawKey, trackErrors, workingCopy, importText, KEYS, clickMore, reload, visit } = require("./helpers/app");
const { fixtureJson, fixtureText, exampleJson, EXPECTED } = require("./helpers/fixtures");
const { sermon, cover, item, richSermon, emptyReadingExample } = require("./helpers/sermons");
const { openDesign, design, selectSlide, thumb, FORK_ID, MSG } = require("./helpers/editor");
const { fontList, contrast, toRgbString } = require("./helpers/style");

const html = (page) => page.locator("html");
const cssVar = (page, name) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
// PLAN-editor 5.3: the accent and font controls live in the editor's Design popover (#edDesign).
const radio = (page, name) => page.locator("#edDesign").getByRole("radio", { name, exact: true });
const choose = (page, group, text) => page.locator(`#edDesign #${group}`).getByText(text, { exact: true }).click();
const openDesignAt = async (page, options = {}) => {
  await openApp(page, { ...options, hash: "#/editar" });
  await openDesign(page);
};
const adjusted = (page, hex) => page.evaluate(async (h) => (await import(new URL("js/core/index.js", document.baseURI).href)).core.adjustAccent(h, document.documentElement.dataset.theme), hex);
const withLook = (appearance, id = "com-aparencia") => {
  const s = sermon({ id, title: "Com aparência", slides: [cover(), item("Um", { label: "Parte", minutes: 2, points: ["p"], details: [{ label: "Nota", text: "t" }] }), { type: "reading", label: "Leitura", title: "Sl 1" }], verses: [{ n: 1, text: "Versículo." }] });
  if (appearance) s.appearance = appearance;
  return s;
};
const timerSermon = fixtureJson("timer-sermon.json");
const DEFAULT_SERMON_FONTS = fontList(EXPECTED.FONTS[0].sermon);
const DEFAULT_READING_FONTS = fontList(EXPECTED.FONTS[0].reading);

// Browsers re-serialize some family names in computed values (Chromium turns BlinkMacSystemFont into
// "system-ui"), so expected stacks are compared with what the browser computes for them on a probe element.
const computedStack = async (page, stack) =>
  fontList(
    await page.evaluate((value) => {
      const probe = document.createElement("span");
      probe.style.fontFamily = value;
      document.body.append(probe);
      const computed = getComputedStyle(probe).fontFamily;
      probe.remove();
      return computed;
    }, stack)
  );

async function hold(page) {
  await page.keyboard.press("t");
  await page.clock.runFor(300);
}

// ---------------------------------------------------------------------------
// The dark theme must be exactly today's look (PLAN 7.2)
// ---------------------------------------------------------------------------

test.describe("dark theme oracle", () => {
  test.use({ colorScheme: "dark" });

  test("[N-6.1][R-9.1][N-8.1] with default settings in the dark theme, every row of the PLAN 7.2 oracle matches", async ({ page }) => {
    await openApp(page, { clock: true });
    const one = (sel) => page.locator(sel).first();

    await expect(html(page)).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(14, 15, 17)");
    await expect(page.locator("body")).toHaveCSS("color", "rgb(242, 240, 234)");
    expect(fontList(await page.locator("body").evaluate((el) => getComputedStyle(el).fontFamily))).toEqual(
      await computedStack(page, EXPECTED.FONTS[0].sermon)
    );
    expect(DEFAULT_SERMON_FONTS).toEqual(["-apple-system", "BlinkMacSystemFont", "SF Pro Display", "Segoe UI", "Inter", "Roboto", "sans-serif"]);

    await expect(one("#stage .capa h1.titulo")).toHaveCSS("font-weight", "700");
    expect(fontList(await one("#stage .capa h1.titulo").evaluate((el) => getComputedStyle(el).fontFamily))).toEqual(
      await computedStack(page, EXPECTED.FONTS[0].sermon)
    );
    await expect(one("#stage .capa .rotulo")).toHaveCSS("color", "rgb(227, 179, 91)");
    await expect(one("#stage .capa .dica")).toHaveCSS("color", "rgb(85, 85, 79)");
    await expect(one("#stage .capa kbd")).toHaveCSS("border-top-color", "rgb(58, 59, 64)");
    await expect(page.locator("#btnStart")).toHaveCSS("background-color", "rgb(242, 240, 234)");
    await expect(page.locator("#btnStart")).toHaveCSS("color", "rgb(14, 15, 17)");
    await expect(page.locator("#count")).toHaveCSS("color", "rgb(139, 138, 134)");
    await expect(page.locator(".panel")).toHaveCSS("background-color", "rgb(22, 23, 26)");
    await expect(page.locator(".panel")).toHaveCSS("border-left-color", "rgb(42, 43, 47)");
    await expect(page.locator(".panel-body")).toHaveCSS("color", "rgb(217, 214, 206)");
    await expect(page.locator(".scrim")).toHaveCSS("background-color", "rgba(0, 0, 0, 0.35)");
    await expect(page.locator(".progress")).toHaveCSS("background-color", "rgb(42, 43, 47)");
    await expect(page.locator("#bar")).toHaveCSS("background-color", "rgb(227, 179, 91)");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#0e0f11");

    await page.keyboard.press("ArrowRight"); // slide 1, 2 minutes
    await expect(page.locator("#count")).toHaveText("1 / 10");
    await page.clock.runFor(100_000);
    await hold(page);
    await expect(page.locator(".slide-timer")).toHaveClass(/warn/);
    await expect(page.locator(".slide-timer.warn")).toHaveCSS("background-color", "rgb(245, 197, 24)");
    await expect(page.locator(".slide-timer.warn b")).toHaveCSS("color", "rgb(17, 17, 17)");
    await page.keyboard.press("t");
    await page.clock.runFor(30_000);
    await hold(page);
    await expect(page.locator(".slide-timer")).toHaveClass(/over/);
    await expect(page.locator(".slide-timer.over")).toHaveCSS("background-color", "rgb(229, 56, 59)");
    await expect(page.locator(".slide-timer.over b")).toHaveCSS("color", "rgb(255, 255, 255)");

    await page.keyboard.press("ArrowRight"); // slide 2: points and notes
    await expect(page.locator("#count")).toHaveText("2 / 10");
    await expect(one(".topicos li")).toHaveCSS("color", "rgb(201, 199, 192)");
    await expect(one(".panel-body h3")).toHaveCSS("color", "rgb(227, 179, 91)");

    await page.keyboard.press("ArrowRight"); // slide 3: reading with text
    await expect(page.locator("#count")).toHaveText("3 / 10");
    await expect(page.locator(".texto")).toHaveCSS("color", "rgb(231, 228, 219)");
    expect(fontList(await page.locator(".texto").evaluate((el) => getComputedStyle(el).fontFamily))).toEqual(DEFAULT_READING_FONTS);
    await expect(page.locator("#btnEdit"), "no replace button while the text is there").toHaveCount(0);
  });

  test("[N-6.1][N-7.1] in the dark theme the default accent is the stored gold and no adjustment note is shown", async ({ page }) => {
    await openDesignAt(page);
    expect(await cssVar(page, "--accent")).toBe("#e3b35b");
    await expect(page.locator("#edDesign #accentNote")).toHaveText("");
    await expect(radio(page, "Dourado")).toBeChecked();
    await expect(radio(page, "Padrão (sistema + Iowan)")).toBeChecked();
  });
});

// ---------------------------------------------------------------------------
// Light theme, system following, persistence (now driven from #edDesign)
// ---------------------------------------------------------------------------

test.describe("light theme", () => {
  test.use({ colorScheme: "light" });

  test("[N-6.2][N-6.3][N-7.2] with a light system and default settings: data-theme, variables, theme-color, adjusted accent and the note in #edDesign", { tag: ["@mobile"] }, async ({ page }) => {
    await openApp(page);
    await expect(html(page)).toHaveAttribute("data-theme", "light");
    await expect(html(page)).toHaveAttribute("data-theme-setting", "system");
    await expect(html(page)).toHaveAttribute("data-font", "padrao");
    expect((await cssVar(page, "--bg")).toLowerCase()).toBe("#f7f5f0");
    expect((await cssVar(page, "--panel")).toLowerCase()).toBe("#ffffff");
    expect((await cssVar(page, "--fg")).toLowerCase()).toBe("#1b1a17");
    expect(await cssVar(page, "--accent")).toBe("#886b37");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#f7f5f0");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(247, 245, 240)");

    await go(page, "#/editar");
    await openDesign(page);
    await expect(page.locator("#edDesign #accentNote")).toHaveText("Para manter a leitura no tema claro, a cor exibida foi ajustada para #886b37.");
    await expect(page.locator("#accentNote")).toHaveAttribute("aria-live", "polite");
  });

  test("[A-3][N-6.2] the editor's dark switch applies at once, persists, writes only the theme, and neither dirties nor forks the sermon", async ({ page }) => {
    await openApp(page, { seed: { [KEYS.settings]: { theme: "system", accent: "#6ea8fe", font: "charter" } }, hash: "#/editar" });
    await clickMore(page, "#edTheme");
    await expect(page.locator("#edTheme")).toHaveAttribute("aria-checked", "true");
    await expect(html(page)).toHaveAttribute("data-theme", "dark");
    await expect(html(page)).toHaveAttribute("data-theme-setting", "dark");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#0e0f11");
    expect(await readKey(page, KEYS.settings)).toEqual({ theme: "dark", accent: "#6ea8fe", font: "charter" });
    expect(await cssVar(page, "--accent")).toBe("#6ea8fe");
    const wc = await workingCopy(page);
    expect(wc === null || (wc.sermon.id === "sermao-exemplo" && wc.dirty === false), "not forked, not dirty").toBe(true);
    await expect(page.locator("#editorExampleNotice")).toBeVisible();
    await expect(page.locator("#btnUndo")).toBeDisabled();

    await reload(page);
    await expect(html(page)).toHaveAttribute("data-theme", "dark");
    await expect(html(page)).toHaveAttribute("data-theme-setting", "dark");
    await expect(page.locator("#edTheme")).toHaveAttribute("aria-checked", "true");
    await clickMore(page, "#edTheme");
    await expect(html(page)).toHaveAttribute("data-theme", "light");
    await expect(html(page)).toHaveAttribute("data-theme-setting", "light");
  });

  test("[A-3][N-6.2][N-6.3] the default system setting follows the system live; an explicit choice ignores it", async ({ page }) => {
    await openDesignAt(page);
    await expect(html(page)).toHaveAttribute("data-theme", "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(html(page)).toHaveAttribute("data-theme", "dark");
    await expect(html(page)).toHaveAttribute("data-theme-setting", "system");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#0e0f11");
    await page.emulateMedia({ colorScheme: "light" });
    await expect(html(page)).toHaveAttribute("data-theme", "light");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#f7f5f0");

    await clickMore(page, "#edTheme"); // light → explicit dark
    await clickMore(page, "#edTheme"); // explicit light
    await expect(html(page)).toHaveAttribute("data-theme-setting", "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(html(page)).toHaveAttribute("data-theme", "light");
  });

  test("[A-2][N-6.3] no flash: at DOMContentLoaded the font and accent come from the working copy's appearance, else the legacy settings, else the defaults", async ({ page }) => {
    await page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        const root = document.documentElement;
        window.__dcl = {
          theme: root.dataset.theme,
          setting: root.dataset.themeSetting,
          font: root.dataset.font,
          accent: root.style.getPropertyValue("--accent").trim(),
          themeColor: document.querySelector('meta[name="theme-color"]').getAttribute("content"),
        };
      });
    });
    await openApp(page);
    expect(await page.evaluate(() => window.__dcl)).toEqual({ theme: "light", setting: "system", font: "padrao", accent: "#886b37", themeColor: "#f7f5f0" });

    await openApp(page, { seed: { [KEYS.settings]: { theme: "dark", accent: "#6ea8fe", font: "georgia" } } });
    expect(await page.evaluate(() => window.__dcl)).toEqual({ theme: "dark", setting: "dark", font: "georgia", accent: "#6ea8fe", themeColor: "#0e0f11" });

    await openApp(page, { seed: { [KEYS.settings]: { theme: "light", accent: "#6ea8fe", font: "verdana" } } });
    expect(await page.evaluate(() => window.__dcl)).toEqual({ theme: "light", setting: "light", font: "verdana", accent: "#4a71aa", themeColor: "#f7f5f0" });

    await openApp(page, {
      sermon: withLook({ accent: "#5cc08a", font: "humanista" }),
      seed: { [KEYS.settings]: { theme: "dark", accent: "#6ea8fe", font: "verdana" } },
    });
    expect(await page.evaluate(() => window.__dcl)).toEqual({ theme: "dark", setting: "dark", font: "humanista", accent: "#5cc08a", themeColor: "#0e0f11" });

    await openApp(page, { sermon: withLook({ font: "charter" }), seed: { [KEYS.settings]: { theme: "light", accent: "#6ea8fe", font: "verdana" } } });
    expect(await page.evaluate(() => window.__dcl)).toEqual({ theme: "light", setting: "light", font: "charter", accent: "#4a71aa", themeColor: "#f7f5f0" });
  });
});

test.describe("dark system, no flash", () => {
  test.use({ colorScheme: "dark" });

  test("[A-2][N-6.3] dark: a working copy's appearance is on <html> at DOMContentLoaded; with nothing stored, the defaults", async ({ page }) => {
    await page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        const root = document.documentElement;
        window.__dcl = { theme: root.dataset.theme, font: root.dataset.font, accent: root.style.getPropertyValue("--accent").trim() };
      });
    });
    await openApp(page);
    expect(await page.evaluate(() => window.__dcl)).toEqual({ theme: "dark", font: "padrao", accent: "#e3b35b" });
    await openApp(page, { sermon: withLook({ accent: "#000000", font: "georgia" }) });
    expect(await page.evaluate(() => window.__dcl)).toEqual({ theme: "dark", font: "georgia", accent: "#808080" });
  });
});

// ---------------------------------------------------------------------------
// Accent color
// ---------------------------------------------------------------------------

for (const theme of ["dark", "light"]) {
  for (const preset of EXPECTED.ACCENT_PRESETS) {
    for (const via of ["legacy settings", "sermon appearance"]) {
      test(`[N-7.1][N-7.2][N-14.4][A-2] ${theme} theme, preset ${preset.label} (${via}): the shown accent reaches 4.5:1 against the page and the panel`, async ({ page }) => {
        const seed = via === "legacy settings"
          ? { seed: { [KEYS.settings]: { theme, accent: preset.hex, font: "padrao" } } }
          : { sermon: withLook({ accent: preset.hex }), seed: { [KEYS.settings]: { theme, accent: "#e3b35b", font: "padrao" } } };
        await openApp(page, seed);
        const row = EXPECTED.ADJUST_ACCENT.find((r) => r[0] === preset.hex);
        const expected = theme === "dark" ? row[1] : row[2];
        expect(await cssVar(page, "--accent")).toBe(expected);
        const bg = await page.locator("body").evaluate((el) => getComputedStyle(el).backgroundColor);
        const panel = await page.locator(".panel").evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(contrast(expected, bg), "against body").toBeGreaterThanOrEqual(4.5);
        expect(contrast(expected, panel), "against panel").toBeGreaterThanOrEqual(4.5);
        await expect(page.locator("#stage .capa .rotulo")).toHaveCSS("color", toRgbString(expected));
      });
    }
  }
}

test("[A-3][N-7.1] choosing a preset in #edDesign sets --accent and the sermon's appearance, forks the example, and leaves the settings alone", async ({ page }) => {
  await openDesignAt(page);
  const labels = EXPECTED.ACCENT_PRESETS.map((p) => p.label);
  await expect(page.locator("#edDesign #accentGroup legend")).toHaveText("Cor de destaque");
  await expect(page.locator('#edDesign #accentChoices input[name="accent"]')).toHaveCount(6);
  for (const label of [...labels, "Personalizada"]) await expect(radio(page, label)).toBeAttached();
  for (const p of EXPECTED.ACCENT_PRESETS) {
    await expect(page.locator(`#accentChoices input[name="accent"][value="${p.id}"]`)).toBeAttached();
    expect(await page.locator("#accentChoices label.choice .swatch").evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor))).toContain(toRgbString(p.hex));
  }
  await expect(page.locator('#accentChoices input[name="accent"][value="custom"]')).toBeAttached();
  await expect(page.locator("#edDesign #accentCustom")).toHaveAttribute("type", "color");
  await expect(page.locator("#accentCustom")).toHaveAttribute("aria-label", "Escolher a cor personalizada");
  const settingsBefore = await rawKey(page, KEYS.settings);

  await choose(page, "accentGroup", "Azul");
  await expect(radio(page, "Azul")).toBeChecked();
  expect(await cssVar(page, "--accent")).toBe(await adjusted(page, "#6ea8fe"));
  await expect.poll(async () => (await workingCopy(page))?.sermon.appearance).toEqual({ accent: "#6ea8fe" });
  expect((await workingCopy(page)).sermon.id).toBe(FORK_ID);
  expect((await workingCopy(page)).dirty).toBe(true);
  await expect(page.locator("#editorStatus")).toHaveText(MSG.fork);
  expect(await rawKey(page, KEYS.settings)).toBe(settingsBefore);
  await expect(page.locator("#accentCustom")).toHaveValue("#6ea8fe");

  await reload(page);
  await openDesign(page);
  await expect(radio(page, "Azul")).toBeChecked();
  expect(await cssVar(page, "--accent")).toBe(await adjusted(page, "#6ea8fe"));
});

test.describe("custom accent in the dark theme", () => {
  test.use({ colorScheme: "dark" });

  test("[A-3][N-7.1][N-7.2] a custom #000000 is shown as #808080 with the note; it is stored in the sermon", async ({ page }) => {
    await openDesignAt(page, { sermon: richSermon() });
    await page.locator("#accentCustom").fill("#000000");
    await expect(radio(page, "Personalizada")).toBeChecked();
    expect(await cssVar(page, "--accent")).toBe("#808080");
    await expect(page.locator("#accentNote")).toHaveText("Para manter a leitura no tema escuro, a cor exibida foi ajustada para #808080.");
    await expect.poll(async () => (await workingCopy(page)).sermon.appearance).toEqual({ accent: "#000000" });
    expect(await readKey(page, KEYS.settings)).toBeNull();

    await reload(page);
    await openDesign(page);
    await expect(radio(page, "Personalizada")).toBeChecked();
    expect(await cssVar(page, "--accent")).toBe("#808080");
  });

  test("[A-3][N-7.1] checking Personalizada stores the color input's value in the sermon", async ({ page }) => {
    await openDesignAt(page, { sermon: richSermon() });
    const value = await page.locator("#accentCustom").inputValue();
    await choose(page, "accentGroup", "Personalizada");
    await expect(radio(page, "Personalizada")).toBeChecked();
    await expect.poll(async () => (await workingCopy(page)).sermon.appearance?.accent).toBe(value);
  });
});

test.describe("hostile stored settings", () => {
  test.use({ colorScheme: "dark" });

  test("[N-7.3][N-13.3] an invalid accent, font and theme in storage fall back to the defaults, with no errors", async ({ page }) => {
    const errors = trackErrors(page);
    await openApp(page, { seed: { [KEYS.settings]: '{"accent":"red;}</style><script>","font":"x\\"}","theme":"neon"}' } });
    await expect(html(page)).toHaveAttribute("data-theme", "dark");
    await expect(html(page)).toHaveAttribute("data-theme-setting", "system");
    await expect(html(page)).toHaveAttribute("data-font", "padrao");
    expect(await cssVar(page, "--accent")).toBe("#e3b35b");
    expect(fontList(await cssVar(page, "--font-sermon"))).toEqual(DEFAULT_SERMON_FONTS);
    expect(fontList(await cssVar(page, "--font-reading"))).toEqual(DEFAULT_READING_FONTS);
    await expect(page.locator("#stage .capa h1.titulo")).toBeVisible();
    await go(page, "#/editar");
    await openDesign(page);
    await expect(radio(page, "Dourado")).toBeChecked();
    errors.assertNone();
  });

  test("[N-7.3][N-13.3] settings that are not JSON at all give the defaults", async ({ page }) => {
    await openApp(page, { seed: { [KEYS.settings]: "{not json" } });
    await expect(html(page)).toHaveAttribute("data-font", "padrao");
    expect(await cssVar(page, "--accent")).toBe("#e3b35b");
  });
});

// ---------------------------------------------------------------------------
// Fonts
// ---------------------------------------------------------------------------

test("[A-3][N-8.1] OpenDyslexic is served from app/fonts: fetched only once chosen, same origin, regular and bold", async ({ page }) => {
  const urls = [];
  page.on("request", (r) => urls.push(r.url()));
  await openApp(page, { sermon: withLook(null), hash: "#/editar" });
  expect(urls.filter((u) => u.includes("/fonts/")), "not fetched before the dialog shows it").toEqual([]);
  await openDesign(page);
  await choose(page, "fontGroup", "OpenDyslexic (para dislexia)");
  await expect(html(page)).toHaveAttribute("data-font", "opendyslexic");
  await expect.poll(async () => (await workingCopy(page)).sermon.appearance).toEqual({ font: "opendyslexic" });
  const loaded = await page.evaluate(async () => {
    await document.fonts.load('400 16px "OpenDyslexic"');
    await document.fonts.load('700 16px "OpenDyslexic"');
    return [...document.fonts].filter((f) => f.family.replace(/"/g, "") === "OpenDyslexic" && f.status === "loaded").map((f) => f.weight).sort();
  });
  expect(loaded).toEqual(["400", "700"]);
  expect(urls.filter((u) => !u.startsWith("data:") && !u.includes("/app/"))).toEqual([]);
  expect(urls.some((u) => u.endsWith("/app/fonts/opendyslexic-400.woff2"))).toBe(true);
});

test("[A-3][N-8.1][N-8.2] the font group: six radios with exact labels, each in its own font; Georgia changes the canvas, thumbnails, presenter and panel, stored in the sermon", async ({ page }) => {
  await openDesignAt(page, { sermon: withLook(null) });
  await expect(page.locator("#edDesign #fontGroup legend")).toHaveText("Fonte do sermão");
  const radios = page.locator('#edDesign #fontGroup input[type="radio"][name="font"]');
  await expect(radios).toHaveCount(6);
  expect(await radios.evaluateAll((els) => els.map((e) => e.value))).toEqual(EXPECTED.FONTS.map((f) => f.id));
  for (const f of EXPECTED.FONTS) {
    await expect(radio(page, f.label)).toBeAttached();
    const label = page.locator("#fontGroup label").filter({ hasText: f.label });
    await expect(label).toHaveCount(1);
    expect(fontList(await label.evaluate((el) => getComputedStyle(el).fontFamily)), f.id).toEqual(await computedStack(page, f.sermon));
  }
  await expect(radio(page, "Padrão (sistema + Iowan)")).toBeChecked();

  const georgia = EXPECTED.FONTS.find((f) => f.id === "georgia");
  await choose(page, "fontGroup", georgia.label);
  await expect(radio(page, georgia.label)).toBeChecked();
  await expect(html(page)).toHaveAttribute("data-font", "georgia");
  expect(fontList(await cssVar(page, "--font-sermon"))).toEqual(fontList(georgia.sermon));
  expect(fontList(await cssVar(page, "--font-reading"))).toEqual(fontList(georgia.reading));
  await expect.poll(async () => (await workingCopy(page)).sermon.appearance).toEqual({ font: "georgia" });
  expect(await readKey(page, KEYS.settings)).toBeNull();

  const fontsOf = (sel) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).fontFamily);
  await page.keyboard.press("Escape");
  expect(fontList(await fontsOf("#edCanvas .titulo"))).toEqual(fontList(georgia.sermon));
  expect(fontList(await fontsOf("#edThumbs .ed-thumb-view .titulo"))).toEqual(fontList(georgia.sermon));
  await selectSlide(page, 2);
  expect(fontList(await fontsOf("#edCanvas .texto"))).toEqual(fontList(georgia.reading));

  await go(page, "#/");
  expect(fontList(await fontsOf("#stage .capa h1.titulo"))).toEqual(fontList(georgia.sermon));
  await toSlide(page, 1);
  await page.keyboard.press("d");
  expect(fontList(await fontsOf("#panelBody"))).toEqual(fontList(georgia.sermon));
  await page.keyboard.press("d");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".texto")).toBeVisible();
  expect(fontList(await fontsOf(".texto"))).toEqual(fontList(georgia.reading));

  await reload(page);
  await expect(html(page)).toHaveAttribute("data-font", "georgia");
});

test("[N-8.1][N-8.2] the font does not reach the top bar, the timers or the paste textarea", async ({ page }) => {
  await openApp(page, { sermon: emptyReadingExample(), seed: { [KEYS.settings]: { theme: "dark", accent: "#e3b35b", font: "verdana" } } });
  await toSlide(page, 3);
  await page.locator("#btnEdit").click();
  const fonts = (sel) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).fontFamily);
  const verdana = fontList(EXPECTED.FONTS.find((f) => f.id === "verdana").sermon);
  expect(fontList(await fonts("#stage h1.titulo"))).toEqual(verdana);
  expect(fontList(await fonts("#panelBody"))).toEqual(verdana);
  expect(fontList(await fonts("#txtIn"))).not.toEqual(verdana);
  expect(fontList(await fonts("#timer"))).not.toEqual(verdana);
  expect(fontList(await fonts(".top"))).not.toEqual(verdana);
});

test("[N-8.1] every font choice applies its own stack on the presenter", async ({ page }) => {
  await openApp(page);
  for (const f of EXPECTED.FONTS) {
    await page.evaluate((id) => {
      localStorage.setItem("pulpito-app:settings", JSON.stringify({ theme: "dark", accent: "#e3b35b", font: id }));
    }, f.id);
    await reload(page);
    await expect(html(page)).toHaveAttribute("data-font", f.id);
    const used = await page.locator("#stage .capa h1.titulo").evaluate((el) => getComputedStyle(el).fontFamily);
    expect(fontList(used), f.id).toEqual(await computedStack(page, f.sermon));
  }
});

// ---------------------------------------------------------------------------
// Per-sermon appearance
// ---------------------------------------------------------------------------

test.describe("per sermon", () => {
  test.use({ colorScheme: "dark" });

  test("[A-2] switching sermons through the library switches the accent and the font; a sermon without one shows the legacy settings, else gold", async ({ page }) => {
    const a = withLook({ accent: "#5cc08a", font: "georgia" }, "sermao-a");
    a.title = "Sermão A";
    const b = withLook(null, "sermao-b");
    b.title = "Sermão B";
    const entry = (s) => ({ id: s.id, name: s.title, savedAt: "2026-02-02T10:00:00.000Z", sermon: s });
    const library = { version: 1, entries: [entry(a), entry(b)] };
    await openApp(page, { sermon: a, seed: { [KEYS.library]: library } });
    expect(await cssVar(page, "--accent")).toBe("#5cc08a");
    await expect(html(page)).toHaveAttribute("data-font", "georgia");

    page.on("dialog", (d) => d.accept());
    await go(page, "#/biblioteca");
    await page.getByRole("button", { name: "Abrir Sermão B", exact: true }).click();
    await expect.poll(async () => (await workingCopy(page)).sermon.id).toBe("sermao-b");
    expect(await cssVar(page, "--accent")).toBe("#e3b35b");
    await expect(html(page)).toHaveAttribute("data-font", "padrao");

    await go(page, "#/biblioteca");
    await page.getByRole("button", { name: "Abrir Sermão A", exact: true }).click();
    await expect.poll(async () => (await workingCopy(page)).sermon.id).toBe("sermao-a");
    expect(await cssVar(page, "--accent")).toBe("#5cc08a");
    await expect(html(page)).toHaveAttribute("data-font", "georgia");

    await page.evaluate(() => localStorage.setItem("pulpito-app:settings", JSON.stringify({ theme: "system", accent: "#b59cf0", font: "verdana" })));
    await go(page, "#/biblioteca");
    await page.getByRole("button", { name: "Abrir Sermão B", exact: true }).click();
    await expect.poll(async () => (await workingCopy(page)).sermon.id).toBe("sermao-b");
    await reload(page);
    expect(await cssVar(page, "--accent")).toBe("#b59cf0");
    await expect(html(page)).toHaveAttribute("data-font", "verdana");
  });

  test("[A-3][E-7.1] undo reverts an accent change (the variable and the working copy); redo re-applies it", async ({ page }) => {
    await openDesignAt(page, { sermon: richSermon() });
    await choose(page, "accentGroup", "Coral");
    expect(await cssVar(page, "--accent")).toBe("#f08a6c");
    await expect.poll(async () => (await workingCopy(page)).sermon.appearance).toEqual({ accent: "#f08a6c" });
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => "appearance" in (await workingCopy(page)).sermon).toBe(false);
    expect(await cssVar(page, "--accent")).toBe("#e3b35b");
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect.poll(async () => (await workingCopy(page)).sermon.appearance).toEqual({ accent: "#f08a6c" });
    expect(await cssVar(page, "--accent")).toBe("#f08a6c");
    await openDesign(page);
    await expect(radio(page, "Coral")).toBeChecked();
  });

  test("[A-3] Usar padrão is hidden without an appearance, removes it when clicked, and the look falls back", async ({ page }) => {
    await openDesignAt(page, { sermon: richSermon(), seed: { [KEYS.settings]: { theme: "system", accent: "#6ea8fe", font: "charter" } } });
    const reset = page.locator("#btnAppearanceReset");
    await expect(reset).toHaveAttribute("aria-label", "Usar padrão");
    await expect(reset).toBeHidden();
    await expect(page.locator("#edDesign p.hint").filter({ hasText: "ficam salvas" })).toHaveCount(0);
    await expect(page.locator("#edDesign #themeGroup")).toHaveCount(0);
    expect(await cssVar(page, "--accent")).toBe("#6ea8fe");
    await expect(html(page)).toHaveAttribute("data-font", "charter");

    await choose(page, "accentGroup", "Verde");
    await choose(page, "fontGroup", "Georgia (serifada)");
    await expect.poll(async () => (await workingCopy(page)).sermon.appearance).toEqual({ accent: "#5cc08a", font: "georgia" });
    await expect(reset).toBeVisible();
    await reset.hover();
    await expect.poll(() => reset.evaluate((b) => getComputedStyle(b, "::after").opacity)).toBe("1");
    await reset.click();
    await expect.poll(async () => "appearance" in (await workingCopy(page)).sermon).toBe(false);
    expect(await cssVar(page, "--accent")).toBe("#6ea8fe");
    await expect(html(page)).toHaveAttribute("data-font", "charter");
    await expect(radio(page, "Azul")).toBeChecked();
    await expect(radio(page, "Charter (serifada)")).toBeChecked();
    await expect(reset).toBeHidden();
    await expect(page.locator("#btnDesignClose")).toBeFocused();
    expect(await readKey(page, KEYS.settings)).toEqual({ theme: "system", accent: "#6ea8fe", font: "charter" });
  });

  test("[A-1][A-2] importing a JSON with an appearance (paste and file) applies it; an invalid one warns and falls back", async ({ page }) => {
    await openApp(page);
    await importText(page, fixtureText("appearance.json"));
    await expect(page.locator("#jsonResult")).toHaveAttribute("data-state", "success");
    await expect.poll(async () => (await workingCopy(page)).sermon.appearance).toEqual({ accent: "#5cc08a", font: "georgia" });
    expect(await cssVar(page, "--accent")).toBe("#5cc08a");
    await expect(html(page)).toHaveAttribute("data-font", "georgia");

    await importText(page, fixtureText("appearance-invalid.json"));
    await expect(page.locator("#jsonResult")).toHaveAttribute("data-state", "success");
    await expect(page.locator("#jsonResult")).toContainText('Campo "appearance.accent": não é uma cor válida (use o formato #rrggbb); foi ignorado.');
    await expect(page.locator("#jsonResult")).toContainText('Campo "appearance.font": não é uma fonte conhecida; foi ignorado.');
    expect(await cssVar(page, "--accent")).toBe("#e3b35b");
    await expect(html(page)).toHaveAttribute("data-font", "padrao");

    await go(page, "#/biblioteca");
    await page.locator("#fileInput").setInputFiles(path.join(__dirname, "..", "fixtures", "appearance.json"));
    await expect.poll(async () => (await workingCopy(page)).sermon.id).toBe("com-aparencia");
    expect(await cssVar(page, "--accent")).toBe("#5cc08a");
    await expect(html(page)).toHaveAttribute("data-font", "georgia");
    void fs;
  });

  test("[A-3][E-8.1] the popover: aria-expanded toggles; Esc, ✕ and a click outside close it and return focus; fieldsets with legends; a polite note", async ({ page }) => {
    await openApp(page, { hash: "#/editar" });
    const btn = page.locator("#btnDesign");
    await expect(btn).toHaveAttribute("aria-haspopup", "dialog");
    await expect(btn).toHaveAttribute("aria-controls", "edDesign");
    await expect(btn).toHaveAttribute("aria-expanded", "false");
    await expect(design(page)).toBeHidden();
    await btn.click();
    await expect(btn).toHaveAttribute("aria-expanded", "true");
    await expect(design(page)).toBeVisible();
    await expect(design(page)).toHaveAttribute("role", "dialog");
    await expect(design(page)).toHaveAttribute("aria-labelledby", "edDesignHeading");
    await expect(page.locator("#edDesign h2#edDesignHeading")).toHaveText("Design");
    await expect(page.locator("#btnDesignClose")).toHaveText("✕");
    await expect(page.locator("#btnDesignClose")).toHaveAttribute("aria-label", "Fechar");
    for (const [id, legend] of [["accentGroup", "Cor de destaque"], ["fontGroup", "Fonte do sermão"]]) {
      await expect(page.locator(`#edDesign #${id}`)).toHaveJSProperty("tagName", "FIELDSET");
      await expect(page.locator(`#${id} > legend`)).toHaveText(legend);
    }
    await expect(page.locator('#edDesign input[name="theme"]')).toHaveCount(0);
    await expect(page.locator("#accentNote")).toHaveAttribute("aria-live", "polite");

    await page.keyboard.press("Escape");
    await expect(design(page)).toBeHidden();
    await expect(btn).toHaveAttribute("aria-expanded", "false");
    await expect(btn).toBeFocused();

    await btn.click();
    await page.locator("#btnDesignClose").click();
    await expect(design(page)).toBeHidden();
    await expect(btn).toBeFocused();

    await btn.click();
    await expect(design(page)).toBeVisible();
    await page.locator("#edSlideName").click();
    await expect(design(page)).toBeHidden();
    await expect(btn).toHaveAttribute("aria-expanded", "false");
    expect(exampleJson().appearance).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// 14.7 Appearance still applies when storage throws
// ---------------------------------------------------------------------------

const throwingStorage = () => {
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    get() {
      throw new DOMException("denied", "SecurityError");
    },
  });
};

test.describe("localStorage getter throws, light system", () => {
  test.use({ colorScheme: "light" });

  test("[14.7][N-6.2][N-6.3][R-8.6] the defaults apply: theme follows the system (light), no errors", async ({ page }) => {
    const errors = trackErrors(page);
    await page.addInitScript(throwingStorage);
    await visit(page, "/app/index.html");
    await expect(html(page)).toHaveAttribute("data-theme", "light");
    await expect(html(page)).toHaveAttribute("data-theme-setting", "system");
    await expect(html(page)).toHaveAttribute("data-font", "padrao");
    expect(await cssVar(page, "--accent")).toBe("#886b37");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#f7f5f0");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(247, 245, 240)");

    await go(page, "#/editar");
    await expect(page.locator("body")).toHaveAttribute("data-view", "editor");
    await openDesign(page);
    await expect(radio(page, "Dourado")).toBeChecked();
    await expect(radio(page, "Padrão (sistema + Iowan)")).toBeChecked();
    errors.assertNone();
  });

  test("[14.7][N-6.2] with storage unreadable, the system theme still follows prefers-color-scheme live, and a choice applies for the current page", async ({ page }) => {
    const errors = trackErrors(page);
    await page.addInitScript(throwingStorage);
    await visit(page, "/app/index.html#/editar");
    await openDesign(page);
    await expect(html(page)).toHaveAttribute("data-theme", "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(html(page)).toHaveAttribute("data-theme", "dark");
    await page.keyboard.press("Escape");
    await clickMore(page, "#edTheme"); // dark → explicit light
    await expect(html(page)).toHaveAttribute("data-theme", "light");
    await expect(page.locator("#edTheme")).toHaveAttribute("aria-checked", "false");
    errors.assertNone();
  });
});

test.describe("localStorage getter throws, dark system", () => {
  test.use({ colorScheme: "dark" });

  test("[14.7][N-6.3] the dark system gives the dark theme and the default gold", async ({ page }) => {
    const errors = trackErrors(page);
    await page.addInitScript(throwingStorage);
    await visit(page, "/app/index.html");
    await expect(html(page)).toHaveAttribute("data-theme", "dark");
    expect(await cssVar(page, "--accent")).toBe("#e3b35b");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#0e0f11");
    errors.assertNone();
  });
});
