// @ts-check
// PLAN-home 6.3: the Sermões salvos side panel (#libraryPanel), which replaces the #/biblioteca view.
const { test, expect } = require("@playwright/test");
const {
  openApp, go, workingCopy, readKey, answerNextDialog, toSlide, libraryPanel, openLibraryPanel,
} = require("./helpers/app");
const { colorInfo, heights } = require("./helpers/snippets");
const { contrast, toRgbString } = require("./helpers/style");
const { fixtureText } = require("./helpers/fixtures");
const { cssVar } = require("./helpers/editor");
const { sermon, cover, item, sessionState } = require("./helpers/sermons");
const { swipe } = require("./helpers/swipe");

const MOBILE = { tag: ["@mobile"] };
const MOBILE_ONLY = { tag: ["@mobile-only"] };
const APP = "Lighthouse app";
const NOTICE =
  "Atenção: os sermões salvos aqui ficam guardados apenas neste navegador, neste aparelho. Eles não são permanentes: limpar os dados de navegação, usar uma janela privada (anônima) ou trocar de navegador ou de aparelho pode apagá-los. Para não perder nada, use “Salvar arquivo no computador” e guarde os arquivos em uma pasta fácil de encontrar.";
const NOTICE_EN =
  "Note: the sermons saved here are kept only in this browser, on this device. They are not permanent: clearing browsing data, using private (incognito) browsing or switching browsers or devices can erase them. To lose nothing, use “Save file to computer” and keep the files in a folder that is easy to find.";
const CLIENT_ID = "test-client.apps.googleusercontent.com";
const FOCUSABLE = 'a[href], button:not(:disabled), input:not([type=hidden]):not(:disabled), [tabindex]:not([tabindex="-1"])';

const body = (page) => page.locator("body");
const burger = (page) => page.locator("#btnLibrary");
const heading = (page) => page.locator("#libraryHeading");

const sermonA = () => sermon({ id: "estudo-a", title: "Estudo A", passage: "Sl 1", slides: [cover(), item("A1"), item("A2")] });
const sermonB = () => sermon({ id: "estudo-b", title: "Estudo B", passage: "Sl 2", slides: [cover(), item("B1"), item("B2"), item("B3")] });
const entry = (s, name, savedAt) => ({ id: s.id, name, savedAt, sermon: s });
const library = (...entries) => ({ version: 1, entries });
const LIB = () => library(entry(sermonA(), "Estudo A", "2026-02-02T10:00:00.000Z"), entry(sermonB(), "Estudo B", "2026-02-01T10:00:00.000Z"));
const ONE = () => library(entry(sermonA(), "Estudo A", "2026-02-02T10:00:00.000Z"));
const file = (name, text) => ({ name, mimeType: "application/json", buffer: Buffer.from(text) });

/** Serves index.html with a Google client id, so the Drive section shows (as in drive.spec.js). */
async function enableDrive(page) {
  await page.route("**/app/index.html", async (route) => {
    const response = await route.fetch();
    const text = (await response.text()).replace(/clientId: "[^"]*",/, `clientId: "${CLIENT_ID}",`);
    await route.fulfill({ response, body: text });
  });
}

/** Waits until the slide-in has finished (the panel sits at x = 0). */
async function settled(page) {
  await expect.poll(async () => Math.round((await libraryPanel(page).boundingBox())?.x ?? -1)).toBe(0);
}

async function expectClosed(page) {
  await expect(libraryPanel(page)).toBeHidden();
  await expect(body(page)).not.toHaveClass(/library-open/);
  await expect(burger(page)).toHaveAttribute("aria-expanded", "false");
}

/** Contrast check as in a11y.spec.js: 4.5:1, or 3:1 for large text. */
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

/** The session state of the example was never started. */
async function notStarted(page) {
  const s = await readKey(page, "pulpito:sermao-exemplo");
  expect(s === null || s.started === false, "the session is not started").toBe(true);
}

test("[H-2.1] the burger names the panel, controls it and reports whether it is open; the title follows", async ({ page }) => {
  await openApp(page);
  const b = burger(page);
  await expect(b).toHaveAttribute("aria-haspopup", "dialog");
  await expect(b).toHaveAttribute("aria-controls", "libraryPanel");
  await expect(b).toHaveAttribute("aria-expanded", "false");
  await expect(b).toHaveAccessibleName("Sermões salvos");
  await expect(b).toHaveAttribute("title", "Sermões salvos");

  await b.click();
  await expect(b).toHaveAttribute("aria-expanded", "true");
  await expect(body(page)).toHaveClass(/library-open/);
  await expect(libraryPanel(page)).toBeVisible();
  await expect(page).toHaveTitle(`Sermões salvos · ${APP}`);

  await page.locator("#btnLibraryClose").click();
  await expect(b).toHaveAttribute("aria-expanded", "false");
  await expect(page).toHaveTitle(APP);
});

test("[H-2.2] the panel is a modal dialog, full height at the left, inert while closed, 420 px or most of a phone", MOBILE, async ({ page }) => {
  await openApp(page);
  const panel = libraryPanel(page);
  await expect(panel).toHaveAttribute("role", "dialog");
  await expect(panel).toHaveAttribute("aria-modal", "true");
  await expect(panel).toHaveAttribute("aria-labelledby", "libraryHeading");
  await expect(heading(page)).toHaveJSProperty("tagName", "H2");
  await expect(heading(page)).toHaveText("Sermões salvos");
  await expect(heading(page)).toHaveAttribute("tabindex", "-1");
  await expect(page.locator("#view-library")).toHaveCount(0);

  await expect(panel).toBeHidden();
  expect(await panel.evaluate((el) => el.hasAttribute("inert"))).toBe(true);

  await openLibraryPanel(page);
  expect(await panel.evaluate((el) => el.hasAttribute("inert"))).toBe(false);
  await settled(page);
  const box = await panel.boundingBox();
  const { width: vw, height: vh } = page.viewportSize();
  expect(box.x).toBeCloseTo(0, 0);
  expect(box.y).toBeCloseTo(0, 0);
  expect(Math.abs(box.height - vh)).toBeLessThanOrEqual(1);
  if (vw >= 560) {
    expect(box.width).toBeLessThanOrEqual(421);
  } else {
    expect(box.width).toBeGreaterThanOrEqual(0.85 * vw);
    expect(box.width).toBeLessThan(vw);
  }
});

test("[H-2.2] with 30 saved sermons the panel body scrolls inside itself; the page and the heading stay put", async ({ page }) => {
  const entries = Array.from({ length: 30 }, (_, k) => {
    const s = sermon({ id: `estudo-${k + 1}`, title: `Estudo ${k + 1}`, slides: [cover(), item("X")] });
    return entry(s, `Estudo ${k + 1}`, `2026-02-${String((k % 27) + 1).padStart(2, "0")}T10:00:00.000Z`);
  });
  await openApp(page, { seed: { "pulpito-app:library": library(...entries) } });
  await openLibraryPanel(page);
  await settled(page);
  const scroller = page.locator("#libraryBody");
  await expect(scroller).toHaveCSS("overflow-y", "auto");
  const dims = await scroller.evaluate((el) => [el.scrollHeight, el.clientHeight]);
  expect(dims[0]).toBeGreaterThan(dims[1]);

  const b = await scroller.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.scrollingElement.scrollTop)).toBe(0);
  const h = await heading(page).boundingBox();
  expect(h.y).toBeGreaterThanOrEqual(0);
  expect(h.y + h.height).toBeLessThanOrEqual(page.viewportSize().height);
});

test("[H-2.2][N-15.6] on a phone, light and dark: every panel control is at least 44 px tall and nothing scrolls sideways", MOBILE_ONLY, async ({ page }) => {
  for (const theme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: theme });
    await openApp(page, { seed: { "pulpito-app:library": ONE() } });
    await openLibraryPanel(page);
    await settled(page);
    await expect(page.getByRole("button", { name: "Abrir Estudo A", exact: true })).toBeVisible();
    const sizes = await page.locator("#libraryPanel :is(button, input:not([type=file]):not([type=hidden]))").evaluateAll(heights);
    expect(sizes.length).toBeGreaterThan(5);
    expect(sizes.filter((s) => s.height < 43.9), `${theme}: controls shorter than 44 px`).toEqual([]);
    const o = await page.evaluate(() => ({
      html: [document.documentElement.scrollWidth, document.documentElement.clientWidth],
      body: [document.body.scrollWidth, document.body.clientWidth],
    }));
    expect(o.html[0], `${theme}: html`).toBeLessThanOrEqual(o.html[1]);
    expect(o.body[0], `${theme}: body`).toBeLessThanOrEqual(o.body[1]);
  }
});

test("[H-2.3] the panel closes with ✕, Escape and a click on the scrim; focus returns to the burger each time", async ({ page }) => {
  await openApp(page);
  const vw = page.viewportSize().width;
  const ways = {
    close: () => page.locator("#btnLibraryClose").click(),
    escape: () => page.keyboard.press("Escape"),
    scrim: () => page.mouse.click(vw - 20, 300),
  };
  for (const [name, close] of Object.entries(ways)) {
    await openLibraryPanel(page);
    await settled(page);
    await close();
    await expectClosed(page);
    await expect(burger(page), `${name}: focus back on the burger`).toBeFocused();
  }
});

test("[H-2.3][H-2.5][N-11.1] opening a saved sermon or the example closes the panel and shows it", async ({ page }) => {
  await openApp(page, { seed: { "pulpito-app:library": LIB() } });
  await openLibraryPanel(page);
  await page.getByRole("button", { name: "Abrir Estudo B", exact: true }).click();
  await expectClosed(page);
  await expect(page.locator("#stage .capa h1.titulo")).toHaveText("Estudo B");
  expect((await workingCopy(page)).sermon.id).toBe("estudo-b");

  await openLibraryPanel(page);
  await page.locator("#btnLoadExample").click();
  await expectClosed(page);
  await expect(page.locator("#exampleBadge")).toBeVisible();
});

test("[H-2.3] the panel stays open when a confirm is cancelled and after a file import; Ir para a apresentação closes it", async ({ page }) => {
  await openApp(page, { sermon: sermonA(), dirty: true, seed: { "pulpito-app:library": library(entry(sermonB(), "Estudo B", "2026-02-01T10:00:00.000Z")) } });
  await openLibraryPanel(page);
  const asked = answerNextDialog(page, "dismiss");
  await page.getByRole("button", { name: "Abrir Estudo B", exact: true }).click();
  await asked;
  await expect(libraryPanel(page)).toBeVisible();
  const wc = await workingCopy(page);
  expect(wc.sermon.id).toBe("estudo-a");
  expect(wc.dirty).toBe(true);

  // The working copy is dirty, so the import may ask first: accept it.
  page.on("dialog", (d) => d.accept().catch(() => {}));
  await page.locator("#fileInput").setInputFiles(file("a.json", fixtureText("collision-a.json")));
  await expect(page.locator("#libraryImportResult")).toHaveAttribute("data-state", "success");
  await expect(libraryPanel(page)).toBeVisible();
  await expect(page.locator("#stage .capa h1.titulo")).toHaveText("Sermão A");

  await page.locator("#libraryImportResult .import-go").click();
  await expectClosed(page);
  await expect(body(page)).toHaveAttribute("data-view", "presenter");
});

test("[H-2.4] focus: the heading on open (no ring), Tab and Shift+Tab stay inside, Escape gives it back to the burger", async ({ page }) => {
  await openApp(page, { seed: { "pulpito-app:library": LIB() } });
  await burger(page).click();
  await expect(libraryPanel(page)).toBeVisible();
  await expect(heading(page)).toBeFocused();
  await expect(heading(page)).toHaveCSS("outline-style", "none");

  for (let k = 0; k < 40; k++) {
    await page.keyboard.press("Tab");
    const inside = await page.evaluate(() => document.getElementById("libraryPanel").contains(document.activeElement));
    expect(inside, `Tab ${k + 1}: focus stays in the panel`).toBe(true);
  }

  await page.locator("#btnLibraryClose").focus();
  await page.keyboard.press("Shift+Tab");
  const last = await page.evaluate((sel) => {
    const items = [...document.getElementById("libraryPanel").querySelectorAll(sel)].filter((e) => e.checkVisibility());
    const end = items[items.length - 1];
    return { lastIsFocused: end === document.activeElement, last: end && (end.id || end.getAttribute("aria-label") || end.textContent) };
  }, FOCUSABLE);
  expect(last.lastIsFocused, `Shift+Tab from ✕ lands on the last control (${last.last})`).toBe(true);

  await page.keyboard.press("Escape");
  await expectClosed(page);
  await expect(burger(page)).toBeFocused();
});

test("[H-2.4] after renaming, focus is on that entry's Renomear; after deleting, on the heading; Tab stays inside", async ({ page }) => {
  await openApp(page, { sermon: sermonB(), seed: { "pulpito-app:library": LIB() } });
  await openLibraryPanel(page);

  const renamed = answerNextDialog(page, "accept", "Estudo Z");
  await page.getByRole("button", { name: "Renomear Estudo A", exact: true }).click();
  await renamed;
  await expect(page.locator('#libraryList li[data-id="estudo-a"] .lib-name')).toHaveText("Estudo Z");
  await expect(page.locator('#libraryList li[data-id="estudo-a"] button[data-action="rename"]')).toBeFocused();

  const deleted = answerNextDialog(page, "accept");
  await page.getByRole("button", { name: "Excluir Estudo Z", exact: true }).click();
  await deleted;
  await expect(page.locator('#libraryList li[data-id="estudo-a"]')).toHaveCount(0);
  await expect(heading(page)).toBeFocused();
  for (let k = 0; k < 5; k++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.getElementById("libraryPanel").contains(document.activeElement))).toBe(true);
  }
});

test("[H-2.4][H-2.10] opening a sermon that resumes on a slide closes the panel and leaves focus on nothing hidden", async ({ page }) => {
  await openApp(page, { seed: { "pulpito-app:library": LIB(), "pulpito:estudo-b": sessionState({ i: 2, started: true, acc: 5000 }) } });
  await openLibraryPanel(page);
  await page.getByRole("button", { name: "Abrir Estudo B", exact: true }).click();
  await expect(page.locator("#count")).toHaveText("2 / 3");
  await expectClosed(page);
  await expect(page.locator("#homeBar")).toBeHidden();
  const focus = await page.evaluate(() => ({
    isBody: document.activeElement === document.body || document.activeElement === null,
    visible: !!document.activeElement && document.activeElement.checkVisibility(),
  }));
  expect(focus.isBody || focus.visible, "focus is on body or on a visible element").toBe(true);
});

test("[H-2.6][N-11.2] the non-permanence warning is the first thing in the panel, fully visible without scrolling", MOBILE, async ({ page }) => {
  await openApp(page, { seed: { "pulpito-app:library": LIB() } });
  await openLibraryPanel(page);
  await settled(page);
  const notice = page.locator("#storageNotice");
  await expect(notice).toBeVisible();
  await expect(notice).toHaveText(NOTICE);
  await expect(notice).toHaveAttribute("role", "note");
  await expect(page.locator("#tabLocal")).toHaveAttribute("aria-selected", "true");
  const b = await notice.boundingBox();
  const { width: vw, height: vh } = page.viewportSize();
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(vw);
  expect(b.y + b.height).toBeLessThanOrEqual(vh);
});

test("[H-2.7] the empty state says so, and goes away once a sermon is saved", async ({ page }) => {
  await openApp(page, { sermon: sermonA() });
  await openLibraryPanel(page);
  await expect(page.locator("#libraryEmpty")).toBeVisible();
  await expect(page.locator("#libraryEmpty")).toHaveText("Nenhum sermão salvo ainda.");
  await expect(page.locator("#libraryList li")).toHaveCount(0);
  await page.locator("#btnLibSave").click();
  await expect(page.locator("#libraryStatus")).toHaveText("Sermão salvo na biblioteca.");
  await expect(page.locator("#libraryEmpty")).toBeHidden();
  await expect(page.locator("#libraryList li")).toHaveCount(1);
});

test("[H-2.5] every feature of the old page lives in the panel, with Google Drive last; #libNew is gone", async ({ page }) => {
  await openApp(page);
  await openLibraryPanel(page);
  await expect(page.locator("#libTabs [role=tab]:visible")).toHaveText(["Biblioteca", "Computador", "Google Drive"]);
  for (const id of ["btnLibSave", "btnLibExport", "btnLoadExample", "libCurrentTitle"]) {
    await expect(page.locator(`#libraryPanel #${id}`), id).toBeVisible();
  }
  await page.locator("#tabComputer").click();
  await expect(page.locator("#libraryPanel #btnLibOpen")).toBeVisible();
  for (const id of ["fileInput", "driveSection", "libraryStatus", "libraryImportResult", "storageUnavailable", "libraryEmpty", "libraryList"]) {
    await expect(page.locator(`#libraryPanel #${id}`), id).toHaveCount(1);
  }
  await expect(page.locator("#libNew")).toHaveCount(0);

  await enableDrive(page);
  await page.reload();
  await openLibraryPanel(page);
  await expect(page.locator("#libTabs [role=tab]:visible")).toHaveText(["Biblioteca", "Computador", "Google Drive"]);
  await page.locator("#tabDrive").click();
  await expect(page.locator("#libraryPanel #driveSection")).toBeVisible();
  await expect(page.locator("#libraryPanel #btnDriveSave")).toBeVisible();
});

test("[H-2.8] #/biblioteca is a deep link: it becomes #/ and opens the panel over the presenter, from anywhere", async ({ page }) => {
  await page.goto("/app/index.html#/biblioteca");
  await expect(body(page)).toHaveAttribute("data-view", "presenter");
  await expect(libraryPanel(page)).toBeVisible();
  expect(await page.evaluate(() => location.hash)).toBe("#/");
  await expect(page).toHaveTitle(`Sermões salvos · ${APP}`);
  await page.keyboard.press("Escape");
  await expectClosed(page);

  await go(page, "#/editar");
  await expect(body(page)).toHaveAttribute("data-view", "editor");
  await go(page, "#/biblioteca");
  await expect(body(page)).toHaveAttribute("data-view", "presenter");
  await expect(libraryPanel(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expectClosed(page);

  await toSlide(page, 2);
  await go(page, "#/biblioteca");
  await expect(libraryPanel(page)).toBeVisible();
  await expect(page.locator("#count")).toHaveText("2 / 10");
  await page.keyboard.press("Escape");
  await expectClosed(page);

  await go(page, "#/prompt");
  await expect(body(page)).toHaveAttribute("data-view", "prompt");
  await page.locator("#promptFileHint a").click();
  await expect(body(page)).toHaveAttribute("data-view", "presenter");
  await expect(libraryPanel(page)).toBeVisible();

  await go(page, "#/novo");
  await expect(body(page)).toHaveAttribute("data-view", "new");
  await expect(body(page)).not.toHaveClass(/library-open/);

  await go(page, "#/prompt");
  await expect(body(page)).toHaveAttribute("data-view", "prompt");
  await go(page, "#/biblioteca");
  await expect(libraryPanel(page)).toBeVisible();
  await page.goBack();
  await expect(body(page)).toHaveAttribute("data-view", "prompt");
  await expect(body(page)).not.toHaveClass(/library-open/);
});

test("[H-2.9] the panel slides in; with reduced motion nothing animates", async ({ page }) => {
  const durations = () =>
    page.evaluate(() => {
      const ms = (list) =>
        list.split(",").map((p) => {
          const m = /^\s*([\d.]+(?:e-?\d+)?)(ms|s)\s*$/i.exec(p);
          return m ? parseFloat(m[1]) * (m[2].toLowerCase() === "s" ? 1000 : 1) : 0;
        });
      const of = (sel) => {
        const el = document.querySelector(sel);
        return el ? ms(getComputedStyle(el).transitionDuration) : null;
      };
      return { panel: of("#libraryPanel"), scrim: of("#libraryScrim"), thumb: of("#btnTheme .ts-thumb") };
    });

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openApp(page);
  const normal = await durations();
  expect(normal.panel, "the panel has a transition").not.toBeNull();
  expect(Math.max(0, ...normal.panel)).toBeGreaterThan(0.01);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await openLibraryPanel(page);
  const reduced = await durations();
  for (const [name, list] of Object.entries(reduced)) {
    expect(list, `${name} exists`).not.toBeNull();
    expect(Math.max(0, ...list), `${name}: transition with reduced motion`).toBeLessThanOrEqual(0.01);
  }
});

for (const theme of ["light", "dark"]) {
  test(`[H-2.9][N-14.4] ${theme}: the panel uses --panel and its text is readable; with a custom accent the focus ring follows it`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await openApp(page, { seed: { "pulpito-app:library": ONE() } });
    await openLibraryPanel(page);
    await settled(page);
    await expect(libraryPanel(page)).toHaveCSS("background-color", toRgbString(await cssVar(page, "--panel")));
    expect(await check(page, "#libraryPanel :is(p, h2, h3, a, li, button, span.lib-meta, .hint)", `${theme} panel`)).toBeGreaterThan(5);

    const accented = sermon({ id: "com-cor", title: "Com cor" });
    accented.appearance = { accent: "#f08a6c" };
    await openApp(page, { sermon: accented, seed: { "pulpito-app:library": ONE() } });
    await openLibraryPanel(page);
    await expect(heading(page)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#btnLibraryClose")).toBeFocused();
    const accent = toRgbString(await cssVar(page, "--accent"));
    await expect(page.locator("#btnLibraryClose")).toHaveCSS("outline-color", accent);
    expect(await check(page, "#libraryPanel :is(p, h2, h3, a, li, button, span.lib-meta, .hint)", `${theme} panel, custom accent`)).toBeGreaterThan(5);
  });
}

const SHORTCUTS = ["ArrowRight", "Space", "PageDown", "End", "d", "t", "f"];

test("[H-2.10] with the panel open on the cover no shortcut acts; Escape closes only the panel", async ({ page }) => {
  await openApp(page);
  await openLibraryPanel(page);
  for (const key of SHORTCUTS) await page.keyboard.press(key);
  await expect(libraryPanel(page)).toBeVisible();
  await expect(page.locator("#count")).toHaveText("");
  await expect(body(page)).not.toHaveClass(/panel-open/);
  await expect(body(page)).toHaveClass(/on-capa/);
  await notStarted(page);

  await page.keyboard.press("Escape");
  await expectClosed(page);
  await expect(body(page)).not.toHaveClass(/panel-open/);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#count")).toHaveText("1 / 10");
});

test("[H-2.10] with the panel open over slide 2 no shortcut acts; Escape closes it; then the keys work again", async ({ page }) => {
  await openApp(page);
  await toSlide(page, 2);
  await go(page, "#/biblioteca");
  await expect(libraryPanel(page)).toBeVisible();
  for (const key of SHORTCUTS) await page.keyboard.press(key);
  await expect(page.locator("#count")).toHaveText("2 / 10");
  await expect(page.locator("#timer")).not.toHaveClass(/paused/);
  await expect(body(page)).not.toHaveClass(/pinned/);
  await expect(body(page)).not.toHaveClass(/panel-open/);
  await page.keyboard.press("Escape");
  await expectClosed(page);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#count")).toHaveText("3 / 10");
});

test("[H-2.10] opening the panel closes an unpinned details panel; a pinned one stays, under the library panel and its scrim", async ({ page }) => {
  await openApp(page);
  await page.keyboard.press("d");
  await expect(body(page)).toHaveClass(/panel-open/);
  await go(page, "#/biblioteca");
  await expect(libraryPanel(page)).toBeVisible();
  await expect(body(page)).not.toHaveClass(/panel-open/);
  await page.keyboard.press("Escape");
  await expectClosed(page);

  await page.locator("#btnStart").click();
  await expect(page.locator("#count")).toHaveText("1 / 10");
  await page.keyboard.press("f");
  await expect(body(page)).toHaveClass(/pinned/);
  await page.keyboard.press("Home");
  await expect(body(page)).toHaveClass(/on-capa/);
  await openLibraryPanel(page);
  await settled(page);
  await expect(body(page)).toHaveClass(/pinned/);

  const lib = await libraryPanel(page).boundingBox();
  const pinned = await page.locator("#panel").boundingBox();
  const hit = await page.evaluate(
    ({ a, b }) => {
      const at = (x, y) => document.elementFromPoint(x, y);
      const one = at(a.x, a.y);
      const two = at(b.x, b.y);
      return { inLibrary: !!one && !!one.closest("#libraryPanel"), overPinned: two ? two.id : null };
    },
    { a: { x: lib.x + lib.width / 2, y: lib.y + lib.height / 2 }, b: { x: pinned.x + pinned.width / 2, y: pinned.y + pinned.height / 2 } }
  );
  expect(hit.inLibrary, "the library panel is on top at its centre").toBe(true);
  expect(hit.overPinned, "the library scrim covers the pinned details panel").toBe("libraryScrim");
});

test("[H-2.10] Enter and Space on the focused burger open the panel and never start the session", async ({ page }) => {
  await openApp(page);
  for (const key of ["Enter", "Space"]) {
    await burger(page).focus();
    await page.keyboard.press(key);
    await expect(libraryPanel(page), key).toBeVisible();
    await expect(page.locator("#count")).toHaveText("");
    await expect(page.locator("#btnStart")).toHaveText("Start");
    await notStarted(page);
    await page.keyboard.press("Escape");
    await expectClosed(page);
  }
});

test("[H-2.10] swipes do nothing while the panel is open, and a swipe from the bar does not open the details panel", MOBILE_ONLY, async ({ page }) => {
  await openApp(page);
  const vw = page.viewportSize().width;
  await openLibraryPanel(page);
  await swipe(page, vw - 10, 300, vw - 130, 300);
  await expect(body(page)).not.toHaveClass(/panel-open/);
  await expect(libraryPanel(page)).toBeVisible();
  await swipe(page, 250, 400, 100, 400, { target: "#libraryBody" });
  await swipe(page, 100, 400, 250, 400, { target: "#libraryBody" });
  await expect(body(page)).not.toHaveClass(/panel-open/);
  await expect(libraryPanel(page)).toBeVisible();
  await expect(page.locator("#count")).toHaveText("");

  await page.keyboard.press("Escape");
  await expectClosed(page);
  const b = await page.locator("#homeNew").boundingBox();
  // From its centre (PLAN-home 6.3.21) and from a point inside it within the 30 px right edge zone.
  for (const x of [b.x + b.width / 2, b.x + b.width - 2]) {
    await swipe(page, x, b.y + b.height / 2, x - 120, b.y + b.height / 2, { target: "#homeNew" });
    await expect(body(page)).not.toHaveClass(/panel-open/);
  }
  await expect(page.locator("#count")).toHaveText("");
});

test.describe("an English browser", () => {
  test.use({ locale: "en-US" });

  test("[H-3.3][H-2.6][H-2.7] the panel in English: heading, warning, empty state, close button, sections", async ({ page }) => {
    await openApp(page);
    await openLibraryPanel(page);
    await expect(heading(page)).toHaveText("Saved sermons");
    await expect(page.locator("#storageNotice")).toHaveText(NOTICE_EN);
    await expect(page.locator("#storageNotice")).toBeVisible();
    await expect(page.locator("#libraryEmpty")).toHaveText("No saved sermons yet.");
    await expect(page.locator("#btnLibraryClose")).toHaveAttribute("aria-label", "Close");
    await expect(page.locator("#btnLibraryClose")).toHaveAttribute("title", "Close (Esc)");
    await expect(page.locator("#libTabs [role=tab]:visible")).toHaveText(["Library", "Computer", "Google Drive"]);
    await page.locator("#tabComputer").click();
    await expect(page.locator("#btnLibOpen")).toHaveText("Open file");
    await expect(burger(page)).toHaveAttribute("aria-label", "Saved sermons");
  });
});
