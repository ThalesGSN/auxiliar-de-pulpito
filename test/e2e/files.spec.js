const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const { openApp, go, workingCopy } = require("./helpers/app");
const { fixtureText, exampleText } = require("./helpers/fixtures");

const result = (page) => page.locator("#libraryImportResult");
const file = (name, text) => ({ name, mimeType: "application/json", buffer: Buffer.from(text) });

async function openLibrary(page) {
  await openApp(page, { hash: "#/biblioteca" });
  await expect(page.locator("body")).toHaveAttribute("data-view", "library");
}

test("[N-10.2] the Abrir arquivo JSON button opens the hidden file input", async ({ page }) => {
  await openLibrary(page);
  const input = page.locator("#fileInput");
  await expect(input).toHaveAttribute("type", "file");
  await expect(input).toHaveAttribute("accept", ".json,application/json");
  await expect(input).toBeHidden();
  await expect(page.locator("#btnLibOpen")).toHaveText("Abrir arquivo JSON");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#btnLibOpen").click()]);
  expect(chooser.isMultiple()).toBe(false);
});

test("[N-10.2] opening a valid file loads it with the same summary as pasted JSON", async ({ page }) => {
  await openLibrary(page);
  await page.locator("#fileInput").setInputFiles(file("a.json", fixtureText("collision-a.json")));
  await expect(result(page)).toHaveAttribute("data-state", "success");
  await expect(result(page).locator("p.import-summary")).toHaveText("Sermão “Sermão A” carregado com 1 slide.");
  expect((await workingCopy(page)).sermon.id).toBe("mesmo-id");
  await result(page).locator("button.import-go").click();
  await expect(page.locator("#stage .capa h1.titulo")).toHaveText("Sermão A");
});

test("[N-10.2] an invalid file shows the same errors and changes nothing", async ({ page }) => {
  await openLibrary(page);
  const before = await workingCopy(page);
  await page.locator("#fileInput").setInputFiles(file("ruim.json", fixtureText("invalid-schema.json")));
  await expect(result(page)).toHaveAttribute("data-state", "error");
  await expect(result(page).locator("ul.import-issues.errors li")).toHaveText([
    'Campo "title": é obrigatório.',
    'Slide 2 (“Ok”), campo "points[1]": deve ser um texto (recebido: número).',
    'Slide 3, campo "type": deve ser um texto (recebido: número).',
    'Slide 4 (“Tempo”), campo "minutes": deve estar entre 0 e 600 (recebido: -1).',
  ]);
  expect(await workingCopy(page)).toEqual(before);
});

test("[N-10.2][N-2.4] a file over 1 MB is refused with the file-size message and is not read", async ({ page }) => {
  await openLibrary(page);
  const before = await workingCopy(page);
  await page.locator("#fileInput").setInputFiles({ name: "grande.json", mimeType: "application/json", buffer: Buffer.alloc(1_048_577, 0x20) });
  await expect(result(page)).toHaveAttribute("data-state", "error");
  await expect(result(page).locator("ul.import-issues.errors li")).toHaveText(["O arquivo é grande demais (máximo 1 MB)."]);
  expect(await workingCopy(page)).toEqual(before);
});

test("[N-10.2] the same file can be opened twice in a row", async ({ page }) => {
  await openLibrary(page);
  const a = file("a.json", fixtureText("collision-a.json"));
  await page.locator("#fileInput").setInputFiles(a);
  await expect(result(page).locator("p.import-summary")).toHaveText("Sermão “Sermão A” carregado com 1 slide.");
  expect(await page.locator("#fileInput").evaluate((el) => el.value)).toBe("");

  await page.evaluate(() => document.querySelector("#libraryImportResult").replaceChildren());
  await expect(result(page).locator("p.import-summary")).toHaveCount(0);
  await page.locator("#fileInput").setInputFiles(a);
  await expect(result(page).locator("p.import-summary")).toHaveText("Sermão “Sermão A” carregado com 1 slide.");
});

test("[N-10.1][N-2.7][N-3.1] Salvar JSON on the example downloads the exact example file; opening it brings the example back", async ({ page }) => {
  await openLibrary(page);
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#btnLibExport").click()]);
  expect(download.suggestedFilename()).toBe("sem-area-vip-na-casa-do-rei.json");
  const downloaded = fs.readFileSync(await download.path(), "utf8");
  expect(downloaded).toBe(exampleText());
  await expect(page.locator("#libraryStatus")).toHaveText("Arquivo “sem-area-vip-na-casa-do-rei.json” gerado para download.");

  await page.locator("#fileInput").setInputFiles(file("outro.json", fixtureText("collision-a.json")));
  await expect(result(page)).toHaveAttribute("data-state", "success");
  expect((await workingCopy(page)).sermon.id).toBe("mesmo-id");

  await page.locator("#fileInput").setInputFiles(file("sem-area-vip-na-casa-do-rei.json", downloaded));
  await expect(result(page)).toHaveAttribute("data-state", "success");
  await expect(result(page).locator("ul.import-issues.warnings")).toHaveCount(0);
  await result(page).locator("button.import-go").click();
  await expect(page.locator("#exampleBadge")).toHaveText("Sermão de exemplo");
  await expect(page.locator("#stage .capa h1.titulo")).toHaveText("Sem área VIP na casa do Rei");
  expect((await workingCopy(page)).sermon.id).toBe("sermao-exemplo");
});

test("[N-10.1] Salvar JSON from the editor downloads the working copy in canonical form and clears the unsaved mark", async ({ page }) => {
  await openApp(page, { hash: "#/editar" });
  await page.locator("#edTitle").fill("Meu sermão baixado");
  expect((await workingCopy(page)).dirty).toBe(true);
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#btnEditorExport").click()]);
  expect(download.suggestedFilename()).toBe("meu-sermao-baixado.json");
  const body = fs.readFileSync(await download.path(), "utf8");
  const parsed = JSON.parse(body);
  expect(parsed.title).toBe("Meu sermão baixado");
  expect(parsed.schemaVersion).toBe(1);
  expect(Object.keys(parsed)).toEqual(["schemaVersion", "id", "title", "passage", "reading", "slides"]);
  expect(body).toBe(JSON.stringify(parsed, null, 2) + "\n");
  await expect(page.locator("#editorStatus")).toHaveText("Arquivo “meu-sermao-baixado.json” gerado para download.");
  expect((await workingCopy(page)).dirty).toBe(false);
  await go(page, "#/biblioteca");
  await expect(page.locator("#libCurrentDirty")).toBeHidden();
});
