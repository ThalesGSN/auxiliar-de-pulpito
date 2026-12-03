const { test, expect } = require("@playwright/test");
const { openApp, go, KEYS, T0, reload, visit } = require("./helpers/app");
const { exampleJson } = require("./helpers/fixtures");
const { toRgbString } = require("./helpers/style");
const { domTree, presenterStyles, readSnapshot, writeSnapshot } = require("./helpers/snapshot");

// PLAN-editor 5.4. The presenter must not change while the editor is rebuilt.
// The fixtures test/fixtures/presenter-snapshot.json and presenter-styles.json were recorded from the
// app at commit e40635c (before any implementation) by the RECORD=1 test below:
//   RECORD=1 npx playwright test test/e2e/regression.spec.js --project=desktop -g "record"
// The hand edits are dropping #linkAppearance (A-4) and #linkNew, #linkLibrary, #btnLang (PLAN-home H-1.5)
// from the cover nav; the recorder does it. Also dropped by hand: #btnEdit and #colar on the reading slide
// (with the text present there is no replace button), and the .editar-txt style row.

const SLIDE_COUNT = exampleJson().slides.length; // 11: the cover + 10

const cssVar = (page, name) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

/** Drops nodes whose attrs.id is in `ids` (used for the removed Aparência link). */
function dropIds(node, ids) {
  if (!node.children) return node;
  const children = node.children.filter((c) => !ids.includes(c.attrs && c.attrs.id)).map((c) => dropIds(c, ids));
  return { ...node, children };
}

/** Visits every slide of the example (cover first) and, per slide, the stage and panel with the panel closed and open. */
async function presenterTrees(page) {
  const out = [];
  for (let i = 0; i < SLIDE_COUNT; i++) {
    if (i > 0) await page.keyboard.press("ArrowRight");
    if (i > 0) await expect(page.locator("#count")).toHaveText(`${i} / ${SLIDE_COUNT - 1}`);
    const closed = { stage: await domTree(page.locator("#stage")), panel: await domTree(page.locator("#panel")) };
    await page.keyboard.press("d");
    await expect(page.locator("body")).toHaveClass(/panel-open/);
    const open = { stage: await domTree(page.locator("#stage")), panel: await domTree(page.locator("#panel")) };
    await page.keyboard.press("d");
    await expect(page.locator("body")).not.toHaveClass(/panel-open/);
    const drop = (t) => ({ stage: dropIds(t.stage, ["linkAppearance", "linkNew", "linkLibrary", "btnLang"]), panel: t.panel });
    out.push({ index: i, closed: drop(closed), open: drop(open) });
  }
  return out;
}

/** Per slide, the computed styles of the 7.2 elements with the panel open. */
async function presenterStyleTable(page) {
  const out = [];
  for (let i = 0; i < SLIDE_COUNT; i++) {
    if (i > 0) await page.keyboard.press("ArrowRight");
    if (i > 0) await expect(page.locator("#count")).toHaveText(`${i} / ${SLIDE_COUNT - 1}`);
    await page.keyboard.press("d");
    await expect(page.locator("body")).toHaveClass(/panel-open/);
    out.push({ index: i, styles: await presenterStyles(page) });
    await page.keyboard.press("d");
    await expect(page.locator("body")).not.toHaveClass(/panel-open/);
  }
  return out;
}

async function openPresenter(page, colorScheme) {
  await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
  await page.clock.install({ time: T0 });
  await visit(page, "/app/index.html");
  await page.clock.pauseAt(T0 + 10_000);
  await expect(page.locator("#stage .capa")).toBeVisible();
}

test.describe("recorder", () => {
  test.skip(process.env.RECORD !== "1", "records the fixtures; run with RECORD=1 on the pre-implementation app only");

  test("record the presenter structure and style fixtures", async ({ browser }) => {
    const fresh = async () => (await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo", baseURL: "http://127.0.0.1:4173" })).newPage();
    let page = await fresh();
    await openPresenter(page, "dark");
    writeSnapshot("presenter-snapshot.json", await presenterTrees(page));

    const styles = {};
    for (const scheme of ["dark", "light"]) {
      page = await fresh();
      await openPresenter(page, scheme);
      styles[scheme] = await presenterStyleTable(page);
    }
    writeSnapshot("presenter-styles.json", styles);
  });
});

test("[R-9.1][N-6.1] presenter structure: every slide of the example, with the panel closed and open, matches the recorded tree", async ({ page }) => {
  test.skip(process.env.RECORD === "1", "recording");
  await openPresenter(page, "dark");
  expect(await presenterTrees(page)).toEqual(readSnapshot("presenter-snapshot.json"));
});

for (const scheme of ["dark", "light"]) {
  test(`[R-9.1][N-6.1] presenter computed styles in the ${scheme} theme (default settings, the example) match the recorded values`, async ({ page }) => {
    test.skip(process.env.RECORD === "1", "recording");
    await openPresenter(page, scheme);
    expect(await presenterStyleTable(page)).toEqual(readSnapshot("presenter-styles.json")[scheme]);
  });
}

test.describe("a sermon with its own accent", () => {
  test.use({ colorScheme: "dark" });

  test("[A-2] the presenter's .rotulo, #bar, .panel-body h3 and .texto sup use the sermon's appearance accent; the default sermon still matches the 7.2 oracle", async ({ page }) => {
    const s = exampleJson();
    s.id = "com-cor-propria";
    s.appearance = { accent: "#5cc08a" };
    await openApp(page, { sermon: s });
    const green = toRgbString("#5cc08a");
    expect(await cssVar(page, "--accent")).toBe("#5cc08a");
    await expect(page.locator("#stage .capa .rotulo")).toHaveCSS("color", green);
    await expect(page.locator("#bar")).toHaveCSS("background-color", green);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#count")).toHaveText("2 / 10");
    await expect(page.locator(".panel-body h3").first()).toHaveCSS("color", green);
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#count")).toHaveText("3 / 10");
    await expect(page.locator(".texto sup").first()).toHaveCSS("color", green);

    // Back to the example (no appearance): the 7.2 gold.
    await page.evaluate(() => localStorage.clear());
    await reload(page);
    expect(await cssVar(page, "--accent")).toBe("#e3b35b");
    await expect(page.locator("#stage .capa .rotulo")).toHaveCSS("color", "rgb(227, 179, 91)");
    await expect(page.locator("#bar")).toHaveCSS("background-color", "rgb(227, 179, 91)");
  });
});

test("[N-15.1][A-4][H-1.5] the cover nav has exactly Editar; the Aparência link, view and heading do not exist", async ({ page }) => {
  await openApp(page);
  await expect(page.locator("#coverNav a")).toHaveText(["Editar"]);
  await expect(page.locator("#linkAppearance")).toHaveCount(0);
  await expect(page.locator("#view-appearance")).toHaveCount(0);
  await expect(page.locator("#appearanceHeading")).toHaveCount(0);
});

test("[A-4][N-1.5] #/aparencia is an unknown route: opened directly or by a hash change it shows the presenter", async ({ page }) => {
  await visit(page, "/app/index.html#/aparencia");
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(page).toHaveTitle("Lighthouse app");
  await expect(page.locator("#stage .capa")).toBeVisible();

  await go(page, "#/editar");
  await expect(page.locator("body")).toHaveAttribute("data-view", "editor");
  await go(page, "#/aparencia");
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(page).toHaveTitle("Lighthouse app");
  // Boot stores the example as the working copy on a first visit (cover.spec [N-3.3]); #/aparencia must not store anything else.
  const stored = await page.evaluate(() => localStorage.getItem("pulpito-app:current"));
  expect(stored === null || JSON.parse(stored).sermon.id === "sermao-exemplo").toBe(true);
  void KEYS;
});
