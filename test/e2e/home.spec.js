// @ts-check
// PLAN-home 6.2: the cover's action bar (#homeBar) and its copies in the editor's top bar.
const { test, expect } = require("@playwright/test");
const { openApp, openMore, go, readKey, rawKey, KEYS, reload, visit } = require("./helpers/app");
const { colorInfo } = require("./helpers/snippets");
const { contrast, toRgbString } = require("./helpers/style");
const { fixtureJson } = require("./helpers/fixtures");
const { openDesign, cssVar } = require("./helpers/editor");
const { sermon } = require("./helpers/sermons");

const MOBILE = { tag: ["@mobile"] };
const MOBILE_ONLY = { tag: ["@mobile-only"] };
const BAR = ["#btnLibrary", "#btnMore", "#homeNew"];
const LANG_KEY = "pulpito-app:lang";
const PT_LABEL = "Idioma: Português (PT). Mudar para English";
const EN_LABEL = "Language: English (EN). Switch to Português";
const SESSION = "pulpito:sermao-exemplo";

const body = (page) => page.locator("body");
const html = (page) => page.locator("html");

/** The example session was never started (absent or started: false). */
async function notStarted(page) {
  const s = await readKey(page, SESSION);
  expect(s === null || s.started === false, "the session is not started").toBe(true);
}

const intersects = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Contrast check as in a11y.spec.js: 4.5:1, or 3:1 for large text. Returns how many elements were checked. */
async function check(page, selector, where) {
  const infos = await page.locator(selector).evaluateAll(colorInfo);
  for (const info of infos) {
    if (info.disabled) continue;
    const large = info.fontSize >= 24 || (info.fontWeight >= 700 && info.fontSize >= 18.66);
    const ratio = contrast(info.color, info.background);
    expect(ratio, `${where}: ${info.label} "${info.text}" ${info.color} on ${info.background}`).toBeGreaterThanOrEqual(large ? 3 : 4.5);
  }
  return infos.length;
}

test("[H-1.1] on the cover the bar shows the burger at the left and language, theme, new sermon at the right; hidden elsewhere", MOBILE, async ({ page }) => {
  await openApp(page);
  await expect(body(page)).toHaveClass(/on-capa/);
  const bar = page.locator("#homeBar");
  await expect(bar).toBeVisible();
  await expect(page.locator("#stage #homeBar")).toHaveCount(0);
  await expect(page.locator(".top")).toBeHidden();

  const vw = page.viewportSize().width;
  const boxes = {};
  for (const sel of BAR) {
    await expect(page.locator(sel), sel).toBeVisible();
    boxes[sel] = await page.locator(sel).boundingBox();
    expect(boxes[sel].y + boxes[sel].height, `${sel}: bottom`).toBeLessThanOrEqual(70);
  }
  for (const sel of BAR.slice(1)) expect(boxes["#btnLibrary"].x + boxes["#btnLibrary"].width, `burger left of ${sel}`).toBeLessThanOrEqual(boxes[sel].x);
  expect(boxes["#btnMore"].x).toBeLessThan(boxes["#homeNew"].x);
  expect(boxes["#homeNew"].x + boxes["#homeNew"].width).toBeGreaterThanOrEqual(vw - 80);

  await page.locator("#btnStart").click();
  await expect(page.locator("#count")).toHaveText("1 / 10");
  await expect(bar).toBeHidden();
  await page.keyboard.press("Home");
  await expect(body(page)).toHaveClass(/on-capa/);
  await expect(bar).toBeVisible();
  for (const hash of ["#/editar", "#/novo", "#/prompt"]) {
    await go(page, hash);
    await expect(body(page)).not.toHaveAttribute("data-view", "presenter");
    await expect(bar, hash).toBeHidden();
  }
});

test("[H-1.1] no bar control overlaps the cover content, also with a 120-character title", MOBILE, async ({ page }) => {
  const long = "Um título muito comprido para testar se a barra de ações cobre o conteúdo da capa em telas pequenas ou grandes demais";
  const title = long.padEnd(120, " x").slice(0, 120);
  expect(title).toHaveLength(120);
  for (const options of [{}, { sermon: sermon({ id: "titulo-longo", title }) }]) {
    await openApp(page, options);
    await expect(page.locator("#homeBar")).toBeVisible();
    const content = await page.locator("#stage .capa > *").evaluateAll((els) =>
      els
        .filter((el) => el.checkVisibility())
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { label: el.tagName + (el.id ? "#" + el.id : "") + "." + el.className, x: r.x, y: r.y, width: r.width, height: r.height };
        })
        .filter((r) => r.width > 0 && r.height > 0)
    );
    expect(content.length).toBeGreaterThan(2);
    for (const sel of BAR) {
      const b = await page.locator(sel).boundingBox();
      const hits = content.filter((c) => intersects(b, c)).map((c) => c.label);
      expect(hits, `${sel} overlaps the cover content`).toEqual([]);
    }
  }
});

test("[H-1.2][H-3.3] the language button: globe and code, a label naming both languages; it switches, persists and updates the bar", async ({ page }) => {
  await openApp(page);
  const lang = page.locator("#btnLang");
  await openMore(page);
  await expect(lang).toHaveText("PT");
  await expect(lang).toHaveAttribute("aria-label", PT_LABEL);
  await expect(lang).toHaveAttribute("title", PT_LABEL);
  await expect(lang.locator('svg[aria-hidden="true"]')).toHaveCount(1);
  expect(await lang.getAttribute("lang")).toBeNull();

  await lang.click();
  await expect(html(page)).toHaveAttribute("lang", "en");
  await openMore(page);
  await expect(lang).toHaveText("EN");
  await expect(lang).toHaveAttribute("aria-label", EN_LABEL);
  await expect(lang).toHaveAttribute("title", EN_LABEL);
  await expect(page.locator("#linkEdit")).toHaveText("Edit");
  await expect(page.locator("#homeNew")).toHaveText("New sermon");
  await expect(page.locator("#btnTheme")).toHaveAttribute("aria-label", "Dark theme");
  await expect(page.locator("#btnTheme")).toHaveAttribute("title", "Light or dark theme, on this device");
  await expect(page.locator("#btnLibrary")).toHaveAttribute("aria-label", "Saved sermons");
  expect(await rawKey(page, LANG_KEY)).toBe("en");

  await reload(page);
  await expect(html(page)).toHaveAttribute("lang", "en");
  await openMore(page);
  await expect(lang).toHaveText("EN");

  await lang.click();
  await expect(html(page)).toHaveAttribute("lang", "pt-BR");
  await expect(lang).toHaveText("PT");
  expect(await rawKey(page, LANG_KEY)).toBe("pt");
});

test.describe("theme switch, light system", () => {
  test.use({ colorScheme: "light" });

  test("[H-1.3] the theme switch shows the effective theme and sets it explicitly; only settings.theme is written", async ({ page }) => {
    await openApp(page, { seed: { [KEYS.settings]: { theme: "system", accent: "#6ea8fe", font: "charter" } } });
    const sw = page.locator("#btnTheme");
    await openMore(page);
    await expect(sw).toHaveAttribute("role", "switch");
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await expect(html(page)).toHaveAttribute("data-theme", "light");
    await expect(html(page)).toHaveAttribute("data-theme-setting", "system");
    await expect(sw.locator("svg.ts-sun")).toHaveCount(1);
    await expect(sw.locator("svg.ts-moon")).toHaveCount(1);
    const working = await rawKey(page, KEYS.current);

    await sw.click();
    await expect(html(page)).toHaveAttribute("data-theme", "dark");
    await expect(html(page)).toHaveAttribute("data-theme-setting", "dark");
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#0e0f11");
    expect(await readKey(page, KEYS.settings)).toEqual({ theme: "dark", accent: "#6ea8fe", font: "charter" });
    expect(await rawKey(page, KEYS.current), "the working copy is untouched (not dirty, not forked)").toBe(working);

    await reload(page);
    await openMore(page);
    await expect(html(page)).toHaveAttribute("data-theme", "dark");
    await expect(sw).toHaveAttribute("aria-checked", "true");

    await sw.click();
    await expect(html(page)).toHaveAttribute("data-theme", "light");
    await expect(sw).toHaveAttribute("aria-checked", "false");
    expect((await readKey(page, KEYS.settings)).theme).toBe("light");
  });

  test("[H-1.3] the home and editor switches stay in sync; with the system setting the switch follows the OS", async ({ page }) => {
    await openApp(page);
    await openMore(page);
    await page.locator("#btnTheme").click();
    await expect(html(page)).toHaveAttribute("data-theme", "dark");

    await go(page, "#/editar");
    await expect(body(page)).toHaveAttribute("data-view", "editor");
    await openMore(page, "ed");
    await expect(page.locator("#edTheme")).toHaveAttribute("aria-checked", "true");

    await page.locator("#edTheme").click();
    await expect(html(page)).toHaveAttribute("data-theme", "light");
    await expect(page.locator("#edTheme")).toHaveAttribute("aria-checked", "false");

    // The theme setting has no "system" control any more: put it back as a fresh device would have it.
    await page.evaluate((key) => localStorage.removeItem(key), KEYS.settings);
    await reload(page);
    await go(page, "#/");
    await expect(body(page)).toHaveAttribute("data-view", "presenter");
    await openMore(page);
    await expect(page.locator("#btnTheme")).toHaveAttribute("aria-checked", "false");
    await expect(html(page)).toHaveAttribute("data-theme-setting", "system");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("#btnTheme")).toHaveAttribute("aria-checked", "true");
    await expect(html(page)).toHaveAttribute("data-theme", "dark");
  });
});

test("[H-1.3][H-2.10] Space and Enter on the theme switch and Enter on the language button never start the session", async ({ page }) => {
  await openApp(page);
  const before = await html(page).getAttribute("data-theme");
  await openMore(page);
  await page.locator("#btnTheme").focus();
  await page.keyboard.press("Space");
  await expect(html(page)).not.toHaveAttribute("data-theme", before || "");
  await page.keyboard.press("Enter");
  await expect(html(page)).toHaveAttribute("data-theme", before || "");
  await expect(page.locator("#count")).toHaveText("");
  await expect(body(page)).toHaveClass(/on-capa/);
  await expect(page.locator("#btnStart")).toHaveText("Start");
  await notStarted(page);

  await openMore(page);
  await page.locator("#btnLang").focus();
  await page.keyboard.press("Enter");
  await expect(html(page)).toHaveAttribute("lang", "en");
  await openMore(page);
  await expect(page.locator("#btnLang")).toHaveText("EN");
  await expect(page.locator("#count")).toHaveText("");
  await expect(body(page)).toHaveClass(/on-capa/);
  await expect(page.locator("#btnStart")).toHaveText("Start");
  await notStarted(page);
});

test("[H-1.4] #homeNew is a link to #/novo with an icon and the text Novo sermão; click and Enter open the new view", async ({ page }) => {
  await openApp(page);
  const link = page.locator("#homeNew");
  await expect(link).toHaveJSProperty("tagName", "A");
  await expect(link).toHaveAttribute("href", "#/novo");
  await expect(link).toHaveText("Novo sermão");
  await expect(link.locator("svg")).toHaveCount(1);

  await link.click();
  await expect(body(page)).toHaveAttribute("data-view", "editor");
  await expect(page.locator("#newDialog")).toBeVisible();
  await reload(page);
  await go(page, "#/");
  await expect(body(page)).toHaveAttribute("data-view", "presenter");

  await link.focus();
  await page.keyboard.press("Enter");
  await expect(body(page)).toHaveAttribute("data-view", "editor");
  await expect(page.locator("#newDialog")).toBeVisible();
});

test("[H-1.5] #coverNav keeps only the Editar link; the other links and the language button left it", async ({ page }) => {
  await openApp(page);
  const nav = page.getByRole("navigation", { name: "Mais opções" });
  await expect(nav).toHaveAttribute("id", "coverNav");
  await expect(nav.locator("a")).toHaveCount(1);
  await expect(nav.locator("a")).toHaveText("Editar");
  await expect(nav.locator("a")).toHaveAttribute("id", "linkEdit");
  await expect(nav.locator("a")).toHaveAttribute("href", "#/editar");
  await expect(nav.locator("button")).toHaveCount(0);
  await expect(page.locator("#linkNew")).toHaveCount(0);
  await expect(page.locator("#linkLibrary")).toHaveCount(0);
  await expect(page.locator("#homeBar #btnMore")).toHaveCount(1);
});

test("[H-1.6] on a phone every bar control is at least 44 × 44, the new-sermon text is visually hidden but named, nothing scrolls sideways", MOBILE_ONLY, async ({ page }) => {
  for (const theme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: theme });
    await openApp(page);
    await expect(page.locator("#homeBar")).toBeVisible();
    const vw = page.viewportSize().width;
    expect(vw).toBeLessThan(560);
    for (const sel of BAR) {
      const b = await page.locator(sel).boundingBox();
      expect(b.width, `${theme} ${sel}: width`).toBeGreaterThanOrEqual(43.9);
      expect(b.height, `${theme} ${sel}: height`).toBeGreaterThanOrEqual(43.9);
      expect(b.x, `${theme} ${sel}: left edge`).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, `${theme} ${sel}: right edge`).toBeLessThanOrEqual(vw);
    }
    const label = await page.locator("#homeNew .home-label").boundingBox();
    expect(label === null || label.width <= 1, `${theme}: the label is visually hidden`).toBe(true);
    await expect(page.locator("#homeNew")).toHaveAccessibleName("Novo sermão");
    await openMore(page);
    await expect(page.locator("#btnLang .lang-code")).toBeVisible();
    const o = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(o[0], `${theme}: no horizontal scroll`).toBeLessThanOrEqual(o[1]);
  }
});

test("[H-1.6] on a desktop the new-sermon label is shown", async ({ page }) => {
  await openApp(page);
  await expect(page.locator("#homeNew .home-label")).toBeVisible();
  await expect(page.locator("#homeNew .home-label")).toHaveText("Novo sermão");
});

test("[H-1.7] the editor's top bar has the same language button and theme switch; the presenter's .top gets nothing", async ({ page }) => {
  await openApp(page);
  const topIds = await page.locator(".top [id]").evaluateAll((els) => els.map((e) => e.id));
  // PLAN-home lists slideTimerBox, count, btnDet, timer; #slideTimer (inside #slideTimerBox) was already there.
  expect(topIds).toEqual(["slideTimerBox", "slideTimer", "count", "btnDet", "timer"]);

  await go(page, "#/editar");
  await expect(body(page)).toHaveAttribute("data-view", "editor");
  const order = await page.locator("header.ed-top").evaluate((top) => {
    const all = [...top.querySelectorAll("*")];
    return ["#edDesign", "#edLang", "#edTheme", "#btnEditorPresent"].map((sel) => all.indexOf(top.querySelector(sel)));
  });
  expect(order.every((k) => k >= 0), `all inside header.ed-top: ${order}`).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);

  const edLang = page.locator("#edLang");
  await openMore(page, "ed");
  await expect(edLang).toHaveText("PT");
  await expect(edLang).toHaveAttribute("aria-label", PT_LABEL);
  await expect(edLang).toHaveAttribute("title", PT_LABEL);
  await expect(page.locator("#edTheme")).toHaveAttribute("role", "switch");

  const before = await html(page).getAttribute("data-theme");
  await page.locator("#edTheme").click();
  await expect(html(page)).not.toHaveAttribute("data-theme", before || "");

  await edLang.click();
  await expect(html(page)).toHaveAttribute("lang", "en");
  expect(new URL(page.url()).hash).toBe("#/editar");
  await expect(page.locator("#editorHeading")).toHaveText("Edit sermon");
  await openMore(page, "ed");
  await expect(page.locator("#edLang")).toHaveText("EN");
});

test("[H-1.7] on a phone the editor's language button and theme switch are at least 44 px tall and the view does not overflow", MOBILE_ONLY, async ({ page }) => {
  await openApp(page, { hash: "#/editar" });
  await expect(body(page)).toHaveAttribute("data-view", "editor");
  await openMore(page, "ed");
  for (const sel of ["#edMore", "#edLang", "#edTheme"]) {
    const b = await page.locator(sel).boundingBox();
    expect(b, `${sel} is rendered`).not.toBeNull();
    expect(b.height, `${sel}: height`).toBeGreaterThanOrEqual(43.9);
  }
  const o = await page.evaluate(() => {
    const v = document.getElementById("view-editor");
    return { html: [document.documentElement.scrollWidth, document.documentElement.clientWidth], view: [v.scrollWidth, v.clientWidth] };
  });
  expect(o.html[0]).toBeLessThanOrEqual(o.html[1]);
  expect(o.view[0]).toBeLessThanOrEqual(o.view[1]);
});

for (const theme of ["light", "dark"]) {
  test(`[H-1.8] ${theme}: the bar's text meets 4.5:1 and its focus ring uses the accent`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await openApp(page);
    await expect(page.locator("#homeBar")).toBeVisible();

    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press("Tab");
    await expect(page.locator("#btnLibrary")).toBeFocused();
    const ring = await page.locator("#btnLibrary").evaluate((el) => {
      const cs = getComputedStyle(el);
      return { style: cs.outlineStyle, color: cs.outlineColor };
    });
    expect(ring.style).toBe("solid");
    expect(ring.color).toBe(toRgbString(await cssVar(page, "--accent")));

    await openMore(page);
    expect(await check(page, "#homeBar :is(.lang-code, .home-label), #homeNew", `${theme} bar`)).toBeGreaterThanOrEqual(3);
  });
}

test.describe("a sermon with its own accent, dark", () => {
  test.use({ colorScheme: "dark" });

  test("[H-1.8] the switch's thumb takes the sermon's accent", async ({ page }) => {
    await openApp(page, { sermon: fixtureJson("appearance.json") });
    await openMore(page);
    await expect(page.locator("#btnTheme")).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("#btnTheme .ts-thumb")).toHaveCSS("background-color", "rgb(92, 192, 138)");
  });
});

test("[H-1.9] with the details panel pinned on the cover, the bar ends at the panel's left edge", async ({ page }) => {
  await openApp(page);
  await page.locator("#btnStart").click();
  await expect(page.locator("#count")).toHaveText("1 / 10");
  await page.keyboard.press("f");
  await expect(body(page)).toHaveClass(/pinned/);
  await page.keyboard.press("Home");
  await expect(body(page)).toHaveClass(/on-capa/);
  await expect(body(page)).toHaveClass(/pinned/);
  const vw = page.viewportSize().width;
  const panel = await page.locator("#panel").boundingBox();
  const b = await page.locator("#homeNew").boundingBox();
  expect(b.x + b.width).toBeLessThanOrEqual(vw - panel.width + 1);
});

test.describe("a Spanish browser", () => {
  test.use({ locale: "es-ES" });

  test("[H-3.3] a browser in neither Portuguese nor English gets English, and nothing is stored", async ({ page }) => {
    await visit(page, "/app/index.html");
    await expect(html(page)).toHaveAttribute("lang", "en");
    await openMore(page);
    await expect(page.locator("#btnLang")).toHaveText("EN");
    await expect(page.locator("#btnLang")).toHaveAttribute("aria-label", EN_LABEL);
    expect(await rawKey(page, LANG_KEY)).toBeNull();
  });
});
