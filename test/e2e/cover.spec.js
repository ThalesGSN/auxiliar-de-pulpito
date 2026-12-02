const { test, expect } = require("@playwright/test");
const { openApp, isInert, readKey, trackErrors, KEYS, workingCopy } = require("./helpers/app");
const { fixtureJson } = require("./helpers/fixtures");
const { emptyReadingExample, EMPTY_READING_ID, EMPTY_READING_KEY } = require("./helpers/sermons");

const DICA =
  "→ espaço avançar · ← voltar · D detalhes · T pausar cronômetro · F fixar painel No toque: deslize para os lados ou toque nas bordas da tela.";
const NAV = [["linkEdit", "Editar", "#/editar"]];
// PLAN-editor 4.4: the Aparência link is gone. PLAN-home H-1.5: Novo sermão and Sermões salvos moved to #homeBar

test(
  "[R-4.1.1][R-4.1.3][R-4.1.5][R-4.1.6] cover: label line, title, Start, hint line; top bar, progress bar and zones are hidden",
  { tag: ["@mobile"] },
  async ({ page }) => {
    await openApp(page);
    const cover = page.locator("#stage .capa");
    await expect(page.locator("body")).toHaveClass(/on-capa/);
    await expect(cover.locator(".rotulo")).toHaveText("Tiago 2.1-13 · Tempo estimado: 20 min");
    await expect(cover.locator("h1.titulo")).toHaveText("Sem área VIP na casa do Rei");
    await expect(page.locator("#btnStart")).toHaveText("Start");
    await expect(page.locator("#btnStart")).toBeEnabled();
    await expect(cover.locator(".dica")).toHaveText(DICA);
    await expect(page.locator(".top")).toBeHidden();
    await expect(page.locator(".progress")).toBeHidden();
    expect(await isInert(page.locator("#zPrev"))).toBe(true);
    expect(await isInert(page.locator("#zNext"))).toBe(true);
    await expect(page.locator("#count")).toHaveText("");
    await expect(page.locator("#btnReset")).toHaveCount(0);
  }
);

test("[R-4.1.1] the cover hint line has the exact kbd structure from PLAN 1.2", async ({ page }) => {
  await openApp(page);
  const dica = page.locator("#stage .capa .dica");
  await expect(dica.locator("kbd")).toHaveText(["→", "espaço", "←", "D", "T", "F"]);
  await expect(dica.locator("br")).toHaveCount(1);
});

test("[R-4.1.2] a sub-minute sermon shows the estimate in seconds", async ({ page }) => {
  await openApp(page, { sermon: fixtureJson("sub-minute.json") });
  await expect(page.locator("#stage .capa .rotulo")).toHaveText("Sl 117 · Tempo estimado: 30 s");
});

test("[R-4.1.3][R-4.1.4][R-8.5] Start, Continuar, Reiniciar do zero; Reset keeps pinned and the pasted text", async ({ page }) => {
  const pasted = [{ n: 1, text: "Texto de teste um." }];
  await openApp(page, { sermon: emptyReadingExample(), seed: { [EMPTY_READING_KEY]: pasted } });
  await page.locator("#btnStart").click();
  await expect(page.locator("#count")).toHaveText("1 / 10");

  await page.keyboard.press("f");
  await expect(page.locator("body")).toHaveClass(/pinned/);
  await page.keyboard.press("Home");
  await expect(page.locator("#btnStart")).toHaveText("Continuar");
  await expect(page.locator("#btnReset")).toHaveText("Reiniciar do zero");

  await page.locator("#btnReset").click();
  await expect(page.locator("#btnStart")).toHaveText("Start");
  await expect(page.locator("#btnReset")).toHaveCount(0);
  await expect(page.locator("#timer")).toHaveText("00:00");
  expect(await readKey(page, `pulpito:${EMPTY_READING_ID}`)).toMatchObject({
    i: 0, started: false, acc: 0, runSince: null, mark: null, sAcc: {}, pinned: true,
  });
  expect(await readKey(page, EMPTY_READING_KEY)).toEqual(pasted);
});

test("[N-15.1][N-15.4][H-1.5] #coverNav has only the Editar link; Enter on it navigates and does not start", { tag: ["@mobile"] }, async ({ page }) => {
  await openApp(page);
  const nav = page.getByRole("navigation", { name: "Mais opções" });
  await expect(nav).toHaveAttribute("id", "coverNav");
  const links = nav.locator("a");
  await expect(links).toHaveText(NAV.map((n) => n[1]));
  for (let k = 0; k < NAV.length; k++) {
    await expect(links.nth(k)).toHaveAttribute("id", NAV[k][0]);
    await expect(links.nth(k)).toHaveAttribute("href", NAV[k][2]);
  }

  await expect(nav.locator("button")).toHaveCount(0);
  await expect(page.locator("#linkAppearance")).toHaveCount(0);
  await page.locator("#linkEdit").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("body")).toHaveAttribute("data-view", "editor");
  await expect(page.locator("#editorHeading")).toBeFocused();
  const session = await readKey(page, "pulpito:sermao-exemplo");
  expect(session === null || session.started === false).toBe(true);
});

test("[N-15.4] every cover link reaches its view", async ({ page }) => {
  const views = ["editor"];
  await openApp(page);
  for (let k = 0; k < NAV.length; k++) {
    await page.locator(`#${NAV[k][0]}`).click();
    await expect(page.locator("body")).toHaveAttribute("data-view", views[k]);
    await page.goBack();
    await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  }
});

test("[N-9.8][N-15.2] cover-only sermon: Start disabled, a short message, keys do nothing, no errors, empty passage label", async ({ page }) => {
  const errors = trackErrors(page);
  await openApp(page, { sermon: fixtureJson("cover-only.json") });
  await expect(page.locator("#btnStart")).toBeDisabled();
  await expect(page.locator("#noSlidesMsg")).toHaveText("Este sermão ainda não tem slides. Use “Editar” para adicioná-los.");
  await expect(page.locator("#stage .capa .rotulo")).toHaveText("Tempo estimado: 0 s");
  for (const key of ["ArrowRight", "Space", "Enter", "PageDown", "End", "d", "t"]) {
    await page.keyboard.press(key);
  }
  await expect(page.locator("body")).toHaveClass(/on-capa/);
  await expect(page.locator("#count")).toHaveText("");
  expect(await page.locator("#bar").evaluate((el) => el.style.width)).toBe("0%");
  await expect(page.locator("#btnStart")).toBeDisabled();
  errors.assertNone();
});

test("[N-3.3] after the first visit the example is the working copy and it is stored", async ({ page }) => {
  await openApp(page);
  const wc = await workingCopy(page);
  expect(wc).toMatchObject({ version: 1, dirty: false });
  expect(wc.sermon.id).toBe("sermao-exemplo");
  expect(await readKey(page, KEYS.current)).not.toBeNull();
});

// ---------------------------------------------------------------------------
// 14.8 Enter and Space on buttons inside the slide
// ---------------------------------------------------------------------------

for (const key of ["Enter", "Space"]) {
  test(`[14.8][R-4.1.4][R-8.5] on the cover after a started session, focusing #btnReset and pressing ${key} resets`, async ({ page }) => {
    await openApp(page);
    await page.locator("#btnStart").click();
    await expect(page.locator("#count")).toHaveText("1 / 10");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Home");
    await expect(page.locator("#btnStart")).toHaveText("Continuar");

    await page.locator("#btnReset").focus();
    await page.keyboard.press(key);
    await expect(page.locator("#btnStart")).toHaveText("Start");
    await expect(page.locator("#btnReset")).toHaveCount(0);
    await expect(page.locator("#timer")).toHaveText("00:00");
    await expect(page.locator("#count")).toHaveText("");
    await expect(page.locator("body")).toHaveClass(/on-capa/);
    expect(await readKey(page, "pulpito:sermao-exemplo")).toMatchObject({ i: 0, started: false, acc: 0, runSince: null });
  });

  test(`[14.8][R-6.4] focusing #btnStart and pressing ${key} starts once: slide 1, not slide 2`, async ({ page }) => {
    await openApp(page);
    await page.locator("#btnStart").focus();
    await page.keyboard.press(key);
    await expect(page.locator("#count")).toHaveText("1 / 10");
    await expect(page.locator("body")).not.toHaveClass(/on-capa/);
  });
}

test("[14.8][N-15.4][H-1.4] Enter on a focused cover link still follows the link", async ({ page }) => {
  await openApp(page);
  await page.locator("#homeNew").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("body")).toHaveAttribute("data-view", "editor");
  await expect(page.locator("#newDialog")).toBeVisible();
});
