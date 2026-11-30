const { test, expect } = require("@playwright/test");
const { openApp, workingCopy, readKey, answerNextDialog, go } = require("./helpers/app");
const { sermon, sessionState } = require("./helpers/sermons");

const body = (page) => page.locator("body");

test("[N-9.7][N-9.8] Novo sermão: an empty title shows the error; a title opens the editor with only the cover and Start disabled", { tag: ["@mobile"] }, async ({ page }) => {
  await openApp(page, { hash: "#/novo" });
  await expect(page.locator("#newHeading")).toHaveText("Novo sermão");
  await expect(page.locator("#view-new").getByText("Comece pelo título e adicione os slides no editor, ou gere os slides a partir do texto do sermão com IA.", { exact: true })).toBeVisible();
  await expect(page.locator("#newSermonForm")).toHaveAttribute("novalidate", "");
  await expect(page.locator("#view-new").getByLabel("Título do sermão", { exact: true })).toHaveAttribute("id", "newTitle");
  await expect(page.locator("#newTitle")).toHaveAttribute("maxlength", "300");
  await expect(page.locator("#btnCreateSermon")).toHaveText("Criar sermão");
  await expect(page.locator("#btnCreateSermon")).toHaveAttribute("type", "submit");
  await expect(page.locator("#newTitleError")).toHaveAttribute("role", "alert");
  await expect(page.locator("#newTitleError")).toHaveText("");
  const cancel = page.locator("#view-new a", { hasText: "Cancelar" });
  await expect(cancel).toHaveAttribute("href", "#/");

  await page.locator("#btnCreateSermon").click();
  await expect(page.locator("#newTitleError")).toHaveText("Informe o título do sermão.");
  await expect(page.locator("#newTitle")).toBeFocused();
  await expect(body(page)).toHaveAttribute("data-view", "new");

  await page.locator("#newTitle").fill("   ");
  await page.locator("#btnCreateSermon").click();
  await expect(page.locator("#newTitleError")).toHaveText("Informe o título do sermão.");
  await expect(body(page)).toHaveAttribute("data-view", "new");

  await page.locator("#newTitle").fill("Meu sermão");
  await page.locator("#btnCreateSermon").click();
  await expect(body(page)).toHaveAttribute("data-view", "editor");
  await expect(page.locator("#edTitle")).toHaveValue("Meu sermão");
  await expect(page.locator("#edThumbs > li.ed-thumb")).toHaveCount(1);
  await expect(page.locator("#edEmpty")).toBeVisible();
  await expect(page.locator("#edEmpty")).toHaveText("Este sermão ainda não tem slides.");
  await expect(page.locator("#btnAddSlide")).toBeVisible();
  const wc = await workingCopy(page);
  expect(wc.sermon).toMatchObject({ id: "meu-sermao", title: "Meu sermão", passage: "" });
  expect(wc.sermon.slides).toEqual([{ type: "cover" }]);
  expect(wc.dirty).toBe(false);

  await page.locator("#btnEditorPresent").click();
  await expect(page.locator("#btnStart")).toBeDisabled();
  await expect(page.locator("#noSlidesMsg")).toHaveText("Este sermão ainda não tem slides. Use “Editar” para adicioná-los.");
  await expect(page.locator("#exampleBadge")).toHaveCount(0);
});

test("[N-9.7] the title is trimmed, Enter submits the form, and the form is reset afterwards", async ({ page }) => {
  await openApp(page, { hash: "#/novo" });
  await page.locator("#newTitle").fill("  Com espaços  ");
  await page.locator("#newTitle").press("Enter");
  await expect(body(page)).toHaveAttribute("data-view", "editor");
  await expect(page.locator("#edTitle")).toHaveValue("Com espaços");
  expect((await workingCopy(page)).sermon.id).toBe("com-espacos");
  await go(page, "#/novo");
  await expect(page.locator("#newTitle")).toHaveValue("");
  await expect(page.locator("#newTitleError")).toHaveText("");
});

test("[N-9.7][N-12.2] a new id is unique across the example, the working copy and the library", async ({ page }) => {
  await openApp(page, { sermon: sermon({ id: "meu-sermao", title: "Meu sermão" }), hash: "#/novo" });
  await page.locator("#newTitle").fill("Meu sermão");
  await page.locator("#btnCreateSermon").click();
  await expect(body(page)).toHaveAttribute("data-view", "editor");
  expect((await workingCopy(page)).sermon.id).toBe("meu-sermao-2");
});

test("[N-9.7][N-12.2] a leftover session stored under the id the new sermon takes is removed", async ({ page }) => {
  await openApp(page, {
    seed: {
      "pulpito:meu-sermao": sessionState({ i: 3, started: true, acc: 9000 }),
      "pulpito:meu-sermao:leitura": [{ n: 1, text: "Sobra de um sermão antigo." }],
    },
    hash: "#/novo",
  });
  await page.locator("#newTitle").fill("Meu sermão");
  await page.locator("#btnCreateSermon").click();
  await expect(body(page)).toHaveAttribute("data-view", "editor");
  expect(await readKey(page, "pulpito:meu-sermao:leitura")).toBeNull();
  const session = await readKey(page, "pulpito:meu-sermao");
  expect(session === null || (session.started === false && session.i === 0)).toBe(true);
  await page.locator("#btnEditorPresent").click();
  await expect(page.locator("#btnStart")).toHaveText("Start");
});

test("[N-9.7][N-5.4][N-11.3] creating a sermon while the current one has unsaved edits asks first", async ({ page }) => {
  await openApp(page, { sermon: sermon({ title: "Em edição" }), dirty: true, hash: "#/novo" });
  await page.locator("#newTitle").fill("Outro");
  const dismissed = answerNextDialog(page, "dismiss");
  await page.locator("#btnCreateSermon").click();
  expect((await dismissed).message).toBe(
    "O sermão atual (“Em edição”) tem alterações que não foram salvas na biblioteca nem exportadas. Se continuar, elas serão perdidas. Continuar?"
  );
  await expect(body(page)).toHaveAttribute("data-view", "new");
  expect((await workingCopy(page)).sermon.id).toBe("teste-simples");

  const accepted = answerNextDialog(page, "accept");
  await page.locator("#btnCreateSermon").click();
  await accepted;
  await expect(body(page)).toHaveAttribute("data-view", "editor");
  expect((await workingCopy(page)).sermon.id).toBe("outro");
});
