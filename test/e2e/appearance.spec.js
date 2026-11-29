const { test, expect } = require("@playwright/test");
const { openApp, go, toSlide, readKey, trackErrors, KEYS } = require("./helpers/app");
const { fixtureJson, EXPECTED } = require("./helpers/fixtures");
const { fontList, contrast, toRgbString } = require("./helpers/style");

const html = (page) => page.locator("html");
const cssVar = (page, name) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
const radio = (page, name) => page.getByRole("radio", { name, exact: true });
const choose = (page, group, text) => page.locator(`#${group}`).getByText(text, { exact: true }).click();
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
    await openApp(page, { clock: true, seed: { "pulpito:sermao-exemplo:leitura": [{ n: 1, text: "Texto de teste." }] } });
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
    await expect(page.locator(".editar-txt")).toHaveCSS("color", "rgb(85, 85, 79)");
  });

  test("[N-6.1][N-7.1] in the dark theme the default accent is the stored gold and no adjustment note is shown", async ({ page }) => {
    await openApp(page, { hash: "#/aparencia" });
    expect(await cssVar(page, "--accent")).toBe("#e3b35b");
    await expect(page.locator("#accentNote")).toHaveText("");
    await expect(radio(page, "Dourado")).toBeChecked();
    await expect(radio(page, "Seguir o sistema")).toBeChecked();
    await expect(radio(page, "Padrão (sistema + Iowan)")).toBeChecked();
  });
});

// ---------------------------------------------------------------------------
// Light theme, system following and persistence
// ---------------------------------------------------------------------------

test.describe("light theme", () => {
  test.use({ colorScheme: "light" });

  test("[N-6.2][N-6.3][N-7.2] with a light system and default settings: data-theme, variables, theme-color, adjusted accent and the note", { tag: ["@mobile"] }, async ({ page }) => {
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

    await go(page, "#/aparencia");
    await expect(page.locator("#accentNote")).toHaveText("Para manter a leitura no tema claro, a cor exibida foi ajustada para #886b37.");
    await expect(page.locator("#accentNote")).toHaveAttribute("aria-live", "polite");
  });

  test("[N-6.2] choosing Escuro under a light system applies at once and persists across a reload", async ({ page }) => {
    await openApp(page, { hash: "#/aparencia" });
    await choose(page, "themeGroup", "Escuro");
    await expect(radio(page, "Escuro")).toBeChecked();
    await expect(html(page)).toHaveAttribute("data-theme", "dark");
    await expect(html(page)).toHaveAttribute("data-theme-setting", "dark");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#0e0f11");
    expect((await readKey(page, KEYS.settings)).theme).toBe("dark");
    expect(await cssVar(page, "--accent")).toBe("#e3b35b");
    await expect(page.locator("#accentNote")).toHaveText("");

    await page.reload();
    await expect(html(page)).toHaveAttribute("data-theme", "dark");
    await expect(html(page)).toHaveAttribute("data-theme-setting", "dark");
    await expect(radio(page, "Escuro")).toBeChecked();

    await choose(page, "themeGroup", "Claro");
    await expect(html(page)).toHaveAttribute("data-theme", "light");
    await expect(html(page)).toHaveAttribute("data-theme-setting", "light");
  });

  test("[N-6.2][N-6.3] Seguir o sistema follows the system live; an explicit choice ignores it", async ({ page }) => {
    await openApp(page, { hash: "#/aparencia" });
    await expect(html(page)).toHaveAttribute("data-theme", "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(html(page)).toHaveAttribute("data-theme", "dark");
    await expect(html(page)).toHaveAttribute("data-theme-setting", "system");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#0e0f11");
    await page.emulateMedia({ colorScheme: "light" });
    await expect(html(page)).toHaveAttribute("data-theme", "light");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#f7f5f0");

    await choose(page, "themeGroup", "Claro");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(html(page)).toHaveAttribute("data-theme", "light");
  });

  test("[N-6.3] the theme, accent and font are on <html> by DOMContentLoaded (no flash): seeded and default", async ({ page }) => {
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
  });
});

// ---------------------------------------------------------------------------
// Accent color
// ---------------------------------------------------------------------------

for (const theme of ["dark", "light"]) {
  for (const preset of EXPECTED.ACCENT_PRESETS) {
    test(`[N-7.1][N-7.2][N-14.4] ${theme} theme, preset ${preset.label}: the shown accent reaches 4.5:1 against the page and the panel`, async ({ page }) => {
      await openApp(page, { seed: { [KEYS.settings]: { theme, accent: preset.hex, font: "padrao" } } });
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

test("[N-7.1] choosing a preset applies and stores the user's color; the choice persists", async ({ page }) => {
  await openApp(page, { hash: "#/aparencia" });
  const labels = EXPECTED.ACCENT_PRESETS.map((p) => p.label);
  await expect(page.locator("#accentGroup legend")).toHaveText("Cor de destaque");
  await expect(page.locator('#accentGroup input[name="accent"]')).toHaveCount(6);
  for (const label of [...labels, "Personalizada"]) await expect(radio(page, label)).toBeAttached();
  for (const p of EXPECTED.ACCENT_PRESETS) {
    await expect(page.locator(`#accentGroup input[name="accent"][value="${p.id}"]`)).toBeAttached();
    expect(await page.locator("#accentGroup .swatch").evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor))).toContain(toRgbString(p.hex));
  }
  await expect(page.locator('#accentGroup input[name="accent"][value="custom"]')).toBeAttached();
  await expect(page.locator("#accentCustom")).toHaveAttribute("type", "color");
  await expect(page.locator("#accentCustom")).toHaveAttribute("aria-label", "Escolher a cor personalizada");

  await choose(page, "accentGroup", "Azul");
  await expect(radio(page, "Azul")).toBeChecked();
  expect((await readKey(page, KEYS.settings)).accent).toBe("#6ea8fe");
  await page.reload();
  await expect(radio(page, "Azul")).toBeChecked();
  expect(await cssVar(page, "--accent")).toBe(await page.evaluate(() => PulpitCore.adjustAccent("#6ea8fe", document.documentElement.dataset.theme)));
});

test.describe("custom accent in the dark theme", () => {
  test.use({ colorScheme: "dark" });

  test("[N-7.1][N-7.2][N-14.4] a custom #000000 is shown as #808080, the note says so, and the choice persists", async ({ page }) => {
    await openApp(page, { hash: "#/aparencia" });
    await page.locator("#accentCustom").fill("#000000");
    await expect(radio(page, "Personalizada")).toBeChecked();
    expect(await cssVar(page, "--accent")).toBe("#808080");
    await expect(page.locator("#accentNote")).toHaveText("Para manter a leitura no tema escuro, a cor exibida foi ajustada para #808080.");
    expect((await readKey(page, KEYS.settings)).accent).toBe("#000000");

    await page.reload();
    await expect(radio(page, "Personalizada")).toBeChecked();
    expect(await cssVar(page, "--accent")).toBe("#808080");
  });

  test("[N-7.1] checking Personalizada stores the color input's value", async ({ page }) => {
    await openApp(page, { hash: "#/aparencia" });
    const value = await page.locator("#accentCustom").inputValue();
    await choose(page, "accentGroup", "Personalizada");
    await expect(radio(page, "Personalizada")).toBeChecked();
    expect((await readKey(page, KEYS.settings)).accent).toBe(value);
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
    await go(page, "#/aparencia");
    await expect(radio(page, "Dourado")).toBeChecked();
    await expect(radio(page, "Seguir o sistema")).toBeChecked();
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

test("[N-8.1][N-8.2] the font group: five radios, exact labels, each label set in its own font, live preview", async ({ page }) => {
  await openApp(page, { hash: "#/aparencia" });
  await expect(page.locator("#fontGroup legend")).toHaveText("Fonte do sermão");
  const radios = page.locator('#fontGroup input[type="radio"][name="font"]');
  await expect(radios).toHaveCount(5);
  expect(await radios.evaluateAll((els) => els.map((e) => e.value))).toEqual(EXPECTED.FONTS.map((f) => f.id));
  for (const f of EXPECTED.FONTS) {
    await expect(radio(page, f.label)).toBeAttached();
    const label = page.locator("#fontGroup label").filter({ hasText: f.label });
    await expect(label).toHaveCount(1);
    expect(fontList(await label.evaluate((el) => getComputedStyle(el).fontFamily)), f.id).toEqual(await computedStack(page, f.sermon));
  }
  await expect(radio(page, "Padrão (sistema + Iowan)")).toBeChecked();

  const preview = page.locator("#fontPreview");
  await expect(preview).toHaveAttribute("aria-label", "Pré-visualização da fonte");
  await expect(preview.locator(".rotulo")).toHaveText("Exemplo · 3 min");
  await expect(preview.locator("p.preview-title")).toHaveText("A misericórdia triunfa sobre o juízo");
  await expect(preview.locator("ul.topicos li")).toHaveText(["Falar e agir diante do Juiz"]);
  await expect(preview.locator("p.preview-reading")).toHaveText("1Exemplo do texto bíblico na fonte escolhida. 2Ajuste até ficar confortável de ler no púlpito.");
  await expect(preview.locator("p.preview-reading sup")).toHaveText(["1", "2"]);
  await expect(page.locator("#view-appearance").getByText("As escolhas são salvas automaticamente neste navegador.")).toBeVisible();
});

test("[N-8.1][N-8.2] choosing Georgia sets the variables and the fonts of the cover title, the reading text and the preview; it persists", async ({ page }) => {
  await openApp(page, { sermon: timerSermon, hash: "#/aparencia" });
  const georgia = EXPECTED.FONTS.find((f) => f.id === "georgia");
  await choose(page, "fontGroup", georgia.label);
  await expect(radio(page, georgia.label)).toBeChecked();
  await expect(html(page)).toHaveAttribute("data-font", "georgia");
  expect(fontList(await cssVar(page, "--font-sermon"))).toEqual(fontList(georgia.sermon));
  expect(fontList(await cssVar(page, "--font-reading"))).toEqual(fontList(georgia.reading));
  expect((await readKey(page, KEYS.settings)).font).toBe("georgia");

  const fontsOf = (sel) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).fontFamily);
  expect(fontList(await fontsOf("#fontPreview .preview-title"))).toEqual(fontList(georgia.sermon));
  expect(fontList(await fontsOf("#fontPreview .preview-reading"))).toEqual(fontList(georgia.reading));

  await go(page, "#/");
  expect(fontList(await fontsOf("#stage .capa h1.titulo"))).toEqual(fontList(georgia.sermon));
  await toSlide(page, 4);
  await expect(page.locator(".texto")).toBeVisible();
  expect(fontList(await fontsOf(".texto"))).toEqual(fontList(georgia.reading));

  await page.reload();
  await expect(html(page)).toHaveAttribute("data-font", "georgia");
  expect(fontList(await fontsOf(".texto"))).toEqual(fontList(georgia.reading));
});

test("[N-8.1][N-8.2] the font does not reach the top bar, the timers or the paste textarea", async ({ page }) => {
  await openApp(page, { seed: { [KEYS.settings]: { theme: "dark", accent: "#e3b35b", font: "verdana" } } });
  await toSlide(page, 3);
  await page.locator("#btnEdit").click();
  const fonts = (sel) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).fontFamily);
  const verdana = fontList(EXPECTED.FONTS.find((f) => f.id === "verdana").sermon);
  expect(fontList(await fonts("#stage h1.titulo"))).toEqual(verdana);
  expect(fontList(await fonts("#panelBody"))).toEqual(verdana);
  expect(fontList(await fonts("#txtIn"))).not.toEqual(verdana);
  expect(fontList(await fonts("#timer"))).not.toEqual(verdana);
  expect(fontList(await fonts("#view-appearance"))).not.toEqual(verdana);
});

test("[N-8.1] every font choice applies its own stack on the presenter", async ({ page }) => {
  await openApp(page);
  for (const f of EXPECTED.FONTS) {
    await page.evaluate((id) => {
      localStorage.setItem("pulpito-app:settings", JSON.stringify({ theme: "dark", accent: "#e3b35b", font: id }));
    }, f.id);
    await page.reload();
    await expect(html(page)).toHaveAttribute("data-font", f.id);
    const used = await page.locator("#stage .capa h1.titulo").evaluate((el) => getComputedStyle(el).fontFamily);
    expect(fontList(used), f.id).toEqual(await computedStack(page, f.sermon));
  }
});

test("[N-6.2] the appearance page: theme radios with their exact labels, the legend and the autosave note", async ({ page }) => {
  await openApp(page, { hash: "#/aparencia" });
  await expect(page.locator("#appearanceHeading")).toHaveText("Aparência");
  await expect(page.locator("#themeGroup legend")).toHaveText("Tema");
  const themeRadios = page.locator('#themeGroup input[type="radio"][name="theme"]');
  await expect(themeRadios).toHaveCount(3);
  expect(await themeRadios.evaluateAll((els) => els.map((e) => e.value))).toEqual(["system", "light", "dark"]);
  for (const label of ["Seguir o sistema", "Claro", "Escuro"]) await expect(radio(page, label)).toBeAttached();
  expect(await page.locator("#accentGroup input").count()).toBeGreaterThanOrEqual(7);
  await expect(page.locator("#fontGroup")).toHaveJSProperty("tagName", "FIELDSET");
  await expect(page.locator("#accentGroup")).toHaveJSProperty("tagName", "FIELDSET");
  await expect(page.locator("#themeGroup")).toHaveJSProperty("tagName", "FIELDSET");
  await expect(page.locator("#view-appearance").getByText("As escolhas são salvas automaticamente neste navegador.")).toBeVisible();
  await expect(page.locator("#view-appearance a.voltar")).toHaveText("← Voltar à apresentação");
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

  test("[14.7][N-6.2][N-6.3][R-8.6] the defaults apply: theme follows the system (light), Seguir o sistema is checked, no errors", async ({ page }) => {
    const errors = trackErrors(page);
    await page.addInitScript(throwingStorage);
    await page.goto("/index.html");
    await expect(html(page)).toHaveAttribute("data-theme", "light");
    await expect(html(page)).toHaveAttribute("data-theme-setting", "system");
    await expect(html(page)).toHaveAttribute("data-font", "padrao");
    expect(await cssVar(page, "--accent")).toBe("#886b37");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#f7f5f0");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(247, 245, 240)");

    await go(page, "#/aparencia");
    await expect(page.locator("body")).toHaveAttribute("data-view", "appearance");
    await expect(radio(page, "Seguir o sistema")).toBeChecked();
    await expect(radio(page, "Dourado")).toBeChecked();
    await expect(radio(page, "Padrão (sistema + Iowan)")).toBeChecked();
    errors.assertNone();
  });

  test("[14.7][N-6.2] with storage unreadable, the system theme still follows prefers-color-scheme live, and a choice applies for the current page", async ({ page }) => {
    const errors = trackErrors(page);
    await page.addInitScript(throwingStorage);
    await page.goto("/index.html#/aparencia");
    await expect(html(page)).toHaveAttribute("data-theme", "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(html(page)).toHaveAttribute("data-theme", "dark");
    await choose(page, "themeGroup", "Claro");
    await expect(html(page)).toHaveAttribute("data-theme", "light");
    await expect(radio(page, "Claro")).toBeChecked();
    errors.assertNone();
  });
});

test.describe("localStorage getter throws, dark system", () => {
  test.use({ colorScheme: "dark" });

  test("[14.7][N-6.3] the dark system gives the dark theme and the default gold", async ({ page }) => {
    const errors = trackErrors(page);
    await page.addInitScript(throwingStorage);
    await page.goto("/index.html");
    await expect(html(page)).toHaveAttribute("data-theme", "dark");
    expect(await cssVar(page, "--accent")).toBe("#e3b35b");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#0e0f11");
    errors.assertNone();
  });
});
