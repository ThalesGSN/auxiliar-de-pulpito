const { test, expect } = require("@playwright/test");
const { openApp, workingCopy, readKey, answerNextDialog, go } = require("./helpers/app");
const { sermon, sessionState } = require("./helpers/sermons");

const body = (page) => page.locator("body");
const dialog = (page) => page.locator("#newDialog");

test("[N-9.7][N-9.8] Novo sermão opens the editor on an empty sermon with a window asking how to start", { tag: ["@mobile"] }, async ({ page }) => {
  await openApp(page, { hash: "#/novo" });
  await expect(body(page)).toHaveAttribute("data-view", "editor");
  expect(new URL(page.url()).hash).toBe("#/editar");
  await expect(dialog(page)).toBeVisible();
  await expect(page.locator("#newDialogTitle")).toHaveText("Como você quer começar?");
  await expect(page.locator("#ndBlank")).toBeVisible();
  await expect(page.locator("#ndAi")).toBeVisible();
  const wc = await workingCopy(page);
  expect(wc.sermon).toMatchObject({ title: "", passage: "" });
  expect(wc.sermon.slides).toEqual([{ type: "cover" }]);
});

test("[N-9.7] the window cannot be dismissed: Escape and a click outside leave it open", async ({ page }) => {
  await openApp(page, { hash: "#/novo" });
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(dialog(page)).toBeVisible();
  await page.locator("#ndAi").click();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeVisible();
  await expect(page.locator("#ndAiStep")).toBeVisible();
});

test("[N-9.7] starting from scratch closes the window; the sermon cannot be saved without a title", async ({ page }) => {
  await openApp(page, { hash: "#/novo" });
  await page.locator("#ndBlank").click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.locator("#edTitle")).toBeFocused();
  await page.locator("#btnEditorSaveMenu").click();
  await page.locator("#btnEditorSave").click();
  await expect(page.locator("#editorStatus")).toHaveText("Informe o título do sermão.");
  await expect(page.locator("#edTitle")).toBeFocused();
  await page.locator("#edTitle").fill("Meu sermão");
  await page.locator("#btnEditorSaveMenu").click();
  await page.locator("#btnEditorSave").click();
  await expect(page.locator("#editorStatus")).not.toHaveText("Informe o título do sermão.");
});

test("[N-9.7] the AI step builds the prompt, goes back, and a pasted answer opens that sermon in the editor", async ({ page }) => {
  await openApp(page, { hash: "#/novo" });
  await page.locator("#ndAi").click();
  await expect(page.locator("#ndChoose")).toBeHidden();
  await expect(page.locator("#npText")).not.toHaveValue("");
  await page.locator("#npMinutes").fill("30");
  await expect(page.locator("#npMinutesHint")).not.toHaveText("");
  await page.locator("#ndBack").click();
  await expect(page.locator("#ndChoose")).toBeVisible();
  await page.locator("#ndAi").click();
  await page.locator("#npJson").fill(JSON.stringify({ schemaVersion: 1, id: "vindo-da-ia", title: "Vindo da IA", passage: "", reading: { reference: "", version: "", verses: [] }, slides: [{ type: "cover" }] }));
  await page.locator("#npLoad").click();
  await expect(dialog(page)).toBeHidden();
  await expect(body(page)).toHaveAttribute("data-view", "editor");
  await expect(page.locator("#edTitle")).toHaveValue("Vindo da IA");
});

test("[N-9.7][N-12.2] a new sermon gets an id unique across the example, the working copy and the library", async ({ page }) => {
  await openApp(page, { sermon: sermon({ id: "sermao", title: "Outro" }), hash: "#/novo" });
  expect((await workingCopy(page)).sermon.id).toBe("sermao-2");
});

test("[N-9.7][N-12.2] a leftover session stored under the id the new sermon takes is removed", async ({ page }) => {
  await openApp(page, {
    seed: {
      "pulpito:sermao": sessionState({ i: 3, started: true, acc: 9000 }),
      "pulpito:sermao:leitura": [{ n: 1, text: "Sobra de um sermão antigo." }],
    },
    hash: "#/novo",
  });
  expect(await readKey(page, "pulpito:sermao:leitura")).toBeNull();
  const session = await readKey(page, "pulpito:sermao");
  expect(session === null || (session.started === false && session.i === 0)).toBe(true);
});

test("[N-9.7][N-5.4][N-11.3] creating a sermon while the current one has unsaved edits asks first", async ({ page }) => {
  await openApp(page, { sermon: sermon({ title: "Em edição" }), dirty: true });
  const dismissed = answerNextDialog(page, "dismiss");
  await go(page, "#/novo");
  expect((await dismissed).message).toBe(
    "O sermão atual (“Em edição”) tem alterações que não foram salvas na biblioteca nem exportadas. Se continuar, elas serão perdidas. Continuar?"
  );
  await expect(dialog(page)).toBeHidden();
  expect((await workingCopy(page)).sermon.id).toBe("teste-simples");

  const accepted = answerNextDialog(page, "accept");
  await go(page, "#/novo");
  await accepted;
  await expect(dialog(page)).toBeVisible();
  expect((await workingCopy(page)).sermon.title).toBe("");
});

test("[N-9.7] the window's back button returns to the presentation and keeps the sermon that was open", async ({ page }) => {
  await openApp(page, { sermon: sermon({ title: "Em edição" }), dirty: true });
  const accepted = answerNextDialog(page, "accept");
  await go(page, "#/novo");
  await accepted;
  await expect(dialog(page)).toBeVisible();
  await page.locator("#ndLeave").click();
  await expect(dialog(page)).toBeHidden();
  await expect(body(page)).toHaveAttribute("data-view", "presenter");
  const wc = await workingCopy(page);
  expect(wc.sermon.id).toBe("teste-simples");
  expect(wc.dirty).toBe(true);
});
