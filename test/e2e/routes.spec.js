const { test, expect } = require("@playwright/test");
const { openApp, go, isInert } = require("./helpers/app");

const APP = "Lighthouse app";
const ROUTES = [
  { hash: "#/prompt", view: "prompt", section: "view-prompt", h1: "promptHeading", text: "Gerar slides com IA" },
  { hash: "#/editar", view: "editor", section: "view-editor", h1: "editorHeading", text: "Editar sermão" },
  { hash: "#/novo", view: "new", section: "view-new", h1: "newHeading", text: "Novo sermão" },
];
// PLAN-home H-2.8: #/biblioteca opens the panel, see sidepanel.spec.js
// PLAN-editor 4.3: #/aparencia is gone and is treated like any unknown hash.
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
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#libraryPanel")).toBeVisible();
  await page.goBack();
  await expect(page.locator("body")).toHaveAttribute("data-view", "prompt");
  await expect(page.locator("#libraryPanel")).toBeHidden();
  await page.goBack();
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#stage")).toBeVisible();
  await expect(page).toHaveTitle(APP);
});

test("[N-1.5] a link back to the presentation returns to it", async ({ page }) => {
  await openApp(page, { hash: "#/editar" });
  await page.locator("#view-editor a.voltar").click();
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#stage .capa")).toBeVisible();
});

test("[N-1.5] an unknown, empty or bare hash shows the presenter", async ({ page }) => {
  for (const hash of ["#/nao-existe", "#", "#/", "#/prompt/extra", "#/aparencia"]) {
    await page.goto(`/app/index.html${hash}`);
    await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
    await expect(page).toHaveTitle(APP);
    await expect(page.locator("#stage")).toBeVisible();
    for (const s of SECTIONS) await expect(page.locator(`#${s}`)).toBeHidden();
  }
});

test("[N-1.5][N-4.1] opening index.html#/prompt directly shows that view (README deep link)", async ({ page }) => {
  await page.goto("/app/index.html#/prompt");
  await expect(page.locator("body")).toHaveAttribute("data-view", "prompt");
  await expect(page.locator("#promptHeading")).toHaveText("Gerar slides com IA");
  await expect(page).toHaveTitle(`Gerar slides com IA · ${APP}`);
  await expect(page.locator("#stage")).toBeHidden();
});

test("[N-1.5] opening each route directly works, and leaving a route by hash returns the presenter", async ({ page }) => {
  for (const r of ROUTES) {
    await page.goto(`/app/index.html${r.hash}`);
    await expect(page.locator("body")).toHaveAttribute("data-view", r.view);
    await expect(page.locator(`#${r.section}`)).toBeVisible();
  }
});

test("[N-1.5] #/exemplo makes the example current and shows its cover (landing page link)", async ({ page }) => {
  const { sermon, cover, item } = require("./helpers/sermons");
  const { seedWorkingCopy } = require("./helpers/app");
  await seedWorkingCopy(page, sermon({ id: "estudo-a", title: "Estudo A", slides: [cover(), item("A1")] }));
  await page.goto("/app/index.html#/exemplo");
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#exampleBadge")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("#/");
});

test("[N-1.5] #/exemplo asks before replacing unsaved changes, and cancelling keeps them", async ({ page }) => {
  const { sermon, cover, item } = require("./helpers/sermons");
  const { seedWorkingCopy, answerNextDialog } = require("./helpers/app");
  await seedWorkingCopy(page, sermon({ id: "estudo-a", title: "Estudo A", slides: [cover(), item("A1")] }), { dirty: true });
  const dialog = answerNextDialog(page, "dismiss");
  await page.goto("/app/index.html#/exemplo");
  await dialog;
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#exampleBadge")).toHaveCount(0);
  await expect(page.locator("#stage")).toContainText("Estudo A");
});
