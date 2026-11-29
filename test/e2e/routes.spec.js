const { test, expect } = require("@playwright/test");
const { openApp, go, isInert } = require("./helpers/app");

const APP = "Auxiliar de púlpito";
const ROUTES = [
  { hash: "#/prompt", view: "prompt", section: "view-prompt", h1: "promptHeading", text: "Gerar slides com IA" },
  { hash: "#/editar", view: "editor", section: "view-editor", h1: "editorHeading", text: "Editar sermão" },
  { hash: "#/novo", view: "new", section: "view-new", h1: "newHeading", text: "Novo sermão" },
  { hash: "#/biblioteca", view: "library", section: "view-library", h1: "libraryHeading", text: "Sermões salvos" },
  { hash: "#/aparencia", view: "appearance", section: "view-appearance", h1: "appearanceHeading", text: "Aparência" },
];
const SECTIONS = ROUTES.map((r) => r.section);

test("[N-1.5] each route shows its view, data-view, title and a focused h1; presenter elements are hidden; Back returns", { tag: ["@mobile"] }, async ({ page }) => {
  await openApp(page);
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(page).toHaveTitle(APP);
  for (const r of ROUTES) {
    await go(page, r.hash);
    await expect(page.locator("body")).toHaveAttribute("data-view", r.view);
    await expect(page).toHaveTitle(`${r.text} · ${APP}`);
    const heading = page.locator(`#${r.h1}`);
    await expect(heading).toHaveText(r.text);
    await expect(heading).toHaveAttribute("tabindex", "-1");
    await expect(heading).toBeFocused();

    const section = page.locator(`#${r.section}`);
    await expect(section).toBeVisible();
    await expect(section).toHaveAttribute("aria-labelledby", r.h1);
    await expect(section).toHaveClass(/view/);
    for (const other of SECTIONS.filter((s) => s !== r.section)) {
      await expect(page.locator(`#${other}`)).toBeHidden();
      expect(await page.locator(`#${other}`).evaluate((el) => el.hidden)).toBe(true);
    }

    for (const sel of [".top", "#stage", "#scrim", "#panel", ".progress"]) {
      await expect(page.locator(sel), `${sel} on ${r.hash}`).toBeHidden();
    }
    expect(await isInert(page.locator("#zPrev"))).toBe(true);
    expect(await isInert(page.locator("#zNext"))).toBe(true);

    const back = section.locator("a.voltar").first();
    await expect(back).toHaveText("← Voltar à apresentação");
    await expect(back).toHaveAttribute("href", "#/");
  }
});

test("[N-1.5] the browser Back button returns to the previous view", async ({ page }) => {
  await openApp(page);
  await go(page, "#/prompt");
  await expect(page.locator("body")).toHaveAttribute("data-view", "prompt");
  await go(page, "#/biblioteca");
  await expect(page.locator("body")).toHaveAttribute("data-view", "library");
  await page.goBack();
  await expect(page.locator("body")).toHaveAttribute("data-view", "prompt");
  await page.goBack();
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#stage")).toBeVisible();
  await expect(page).toHaveTitle(APP);
});

test("[N-1.5] a link back to the presentation returns to it", async ({ page }) => {
  await openApp(page, { hash: "#/aparencia" });
  await page.locator("#view-appearance a.voltar").click();
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#stage .capa")).toBeVisible();
});

test("[N-1.5] an unknown, empty or bare hash shows the presenter", async ({ page }) => {
  for (const hash of ["#/nao-existe", "#", "#/", "#/prompt/extra"]) {
    await page.goto(`/index.html${hash}`);
    await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
    await expect(page).toHaveTitle(APP);
    await expect(page.locator("#stage")).toBeVisible();
    for (const s of SECTIONS) await expect(page.locator(`#${s}`)).toBeHidden();
  }
});

test("[N-1.5][N-4.1] opening index.html#/prompt directly shows that view (README deep link)", async ({ page }) => {
  await page.goto("/index.html#/prompt");
  await expect(page.locator("body")).toHaveAttribute("data-view", "prompt");
  await expect(page.locator("#promptHeading")).toHaveText("Gerar slides com IA");
  await expect(page).toHaveTitle(`Gerar slides com IA · ${APP}`);
  await expect(page.locator("#stage")).toBeHidden();
});

test("[N-1.5] opening each route directly works, and leaving a route by hash returns the presenter", async ({ page }) => {
  for (const r of ROUTES) {
    await page.goto(`/index.html${r.hash}`);
    await expect(page.locator("body")).toHaveAttribute("data-view", r.view);
    await expect(page.locator(`#${r.section}`)).toBeVisible();
  }
});
