const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const { saveVia } = require("./helpers/editor");
const { openApp, go, workingCopy, failWrites, restoreWrites, KEYS } = require("./helpers/app");
const { fixtureText, fixtureJson, exampleText } = require("./helpers/fixtures");
const { richSermon } = require("./helpers/sermons");

const result = (page) => page.locator("#libraryImportResult");
const body = (page) => page.locator("body");
const file = (name, text) => ({ name, mimeType: "application/json", buffer: Buffer.from(text) });

async function openLibrary(page, options = {}) {
  await openApp(page, { ...options, hash: "#/biblioteca" });
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#libraryPanel")).toBeVisible();
}

test("[N-10.2] the ⋯ menu's 'Abrir sermão do computador' opens the hidden file input", async ({ page }) => {
  await openLibrary(page);
  await page.locator("#btnLibMenu").click();
  const input = page.locator("#fileInput");
  await expect(input).toHaveAttribute("type", "file");
  await expect(input).toHaveAttribute("accept", ".srm,.json,application/json");
  await expect(input).toBeHidden();
  await expect(page.locator("#miOpenComputer")).toHaveText("Abrir sermão do computador…");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#miOpenComputer").click()]);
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

test("[N-10.1][N-2.7][N-3.1] Salvar arquivo on the example downloads the exact example file; opening it brings the example back", async ({ page }) => {
  await openLibrary(page);
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#btnLibExport").click()]);
  expect(download.suggestedFilename()).toBe("sem-area-vip-na-casa-do-rei.srm");
  const downloaded = fs.readFileSync(await download.path(), "utf8");
  expect(downloaded).toBe(exampleText());
  await expect(page.locator("#libraryStatus")).toHaveText("Arquivo “sem-area-vip-na-casa-do-rei.srm” gerado para download.");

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

test("[N-10.1] Salvar arquivo from the editor downloads the working copy in canonical form and clears the unsaved mark", async ({ page }) => {
  await openApp(page, { hash: "#/editar" });
  await page.locator("#edTitle").fill("Meu sermão baixado");
  expect((await workingCopy(page)).dirty).toBe(true);
  const [download] = await Promise.all([page.waitForEvent("download"), saveVia(page, "#btnEditorExport")]);
  expect(download.suggestedFilename()).toBe("meu-sermao-baixado.srm");
  const body = fs.readFileSync(await download.path(), "utf8");
  const parsed = JSON.parse(body);
  expect(parsed.title).toBe("Meu sermão baixado");
  expect(parsed.schemaVersion).toBe(1);
  expect(Object.keys(parsed)).toEqual(["schemaVersion", "id", "title", "passage", "reading", "slides"]);
  expect(body).toBe(JSON.stringify(parsed, null, 2) + "\n");
  await expect(page.locator("#editorStatus")).toHaveText("Arquivo “meu-sermao-baixado.srm” gerado para download.");
  expect((await workingCopy(page)).dirty).toBe(false);
  await go(page, "#/biblioteca");
  await expect(page.locator("#libCurrentDirty")).toBeHidden();
});

// ---------------------------------------------------------------------------
// 14.5 Working-copy write failures are always visible
// ---------------------------------------------------------------------------

const MSG_WORKING_SAVE_FAILED =
  "Atenção: não foi possível guardar as alterações neste navegador. Use “Salvar arquivo” para não perder o trabalho.";

test("[14.5][N-10.2][N-12.3] opening a file whose working-copy write fails shows the warning after the success line in #libraryImportResult", async ({ page }) => {
  await openLibrary(page);
  await failWrites(page, KEYS.current);
  await page.locator("#fileInput").setInputFiles(file("a.json", fixtureText("collision-a.json")));
  await expect(result(page)).toHaveAttribute("data-state", "success");
  await expect(result(page).locator("p.import-summary")).toHaveText("Sermão “Sermão A” carregado com 1 slide.");
  await expect(result(page)).toContainText(MSG_WORKING_SAVE_FAILED);
  const text = await result(page).textContent();
  expect(text.indexOf(MSG_WORKING_SAVE_FAILED)).toBeGreaterThan(text.indexOf("carregado com 1 slide."));
});

test("[14.5][N-3.3][N-12.3][H-2.3] Carregar sermão de exemplo and opening a library entry show the warning in #libraryStatus when the write fails", async ({ page }) => {
  const saved = fixtureJson("collision-b.json");
  await openLibrary(page, {
    sermon: fixtureJson("collision-a.json"),
    seed: { "pulpito-app:library": { version: 1, entries: [{ id: saved.id, name: "Sermão B", savedAt: "2026-02-01T10:00:00.000Z", sermon: saved }] } },
  });
  await failWrites(page, KEYS.current);

  await page.locator("#btnLoadExample").click();
  await expect(page.locator("#libraryStatus")).toHaveText(MSG_WORKING_SAVE_FAILED);
  await expect(page.locator("#libraryStatus")).toBeVisible(); // PLAN-home H-2.3: the panel stays open on a failed write

  await go(page, "#/biblioteca");
  await restoreWrites(page);
  await failWrites(page, KEYS.current);
  await page.getByRole("button", { name: "Abrir Sermão B", exact: true }).click();
  await expect(page.locator("#libraryStatus")).toHaveText(MSG_WORKING_SAVE_FAILED);
  await expect(page.locator("#libraryStatus")).toBeVisible();
});

test("[14.5][N-12.3] #editorStatus keeps the warning through editor re-renders until the next successful working-copy write", async ({ page }) => {
  await openApp(page, { sermon: richSermon(), hash: "#/editar" });
  await failWrites(page, KEYS.current);
  const status = page.locator("#editorStatus");

  await page.locator("#edTitle").fill("Não cabe");
  await expect(status).toHaveText(MSG_WORKING_SAVE_FAILED);

  await page.locator("#btnAddSlide").click(); // structural change: the rail and canvas are re-rendered
  await expect(page.locator("#edThumbs > li.ed-thumb")).toHaveCount(4);
  await expect(status).toHaveText(MSG_WORKING_SAVE_FAILED);
  await page.locator('#edThumbs > li.ed-thumb[data-index="2"]').focus();
  await page.keyboard.press("Alt+ArrowUp"); // PLAN-editor 5.5: moves slide 2 up
  await expect(page.locator('#edThumbs > li.ed-thumb[data-index="1"]')).toBeFocused();
  await expect(status).toHaveText(MSG_WORKING_SAVE_FAILED);
  await page.locator('#edThumbs > li.ed-thumb[data-index="1"]').click();
  await page.locator("#edAddPoint").click();
  await expect(status).toHaveText(MSG_WORKING_SAVE_FAILED);

  await restoreWrites(page);
  await page.locator("#edTitle").fill("Agora cabe");
  await expect(status).not.toHaveText(MSG_WORKING_SAVE_FAILED);
  expect((await workingCopy(page)).sermon.title).toBe("Agora cabe");
});

// ---------------------------------------------------------------------------
// 14.6 The library view refreshes after opening a file
// ---------------------------------------------------------------------------

test("[14.6][N-10.2][N-3.2][H-2.3] after opening a file in #/biblioteca, 'Sermão atual', the example flag and (atual) follow the new working copy at once", async ({ page }) => {
  const a = fixtureJson("collision-a.json");
  await openLibrary(page, {
    seed: { "pulpito-app:library": { version: 1, entries: [{ id: a.id, name: "Sermão A", savedAt: "2026-02-02T10:00:00.000Z", sermon: a }] } },
  });
  await expect(page.locator("#libCurrentTitle")).toHaveText("Sem área VIP na casa do Rei");
  await expect(page.locator("#libCurrentExample")).toBeVisible();
  await expect(page.locator(`#libraryList li.lib-card[data-id="${a.id}"] .lib-current`)).toHaveCount(0);

  await page.locator("#fileInput").setInputFiles(file("a.json", fixtureText("collision-a.json")));
  await expect(result(page)).toHaveAttribute("data-state", "success");
  await expect(body(page)).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#libraryPanel")).toBeVisible();
  await expect(page.locator("#libCurrentTitle")).toHaveText("Sermão A");
  await expect(page.locator("#libCurrentExample")).toBeHidden();
  await expect(page.locator(`#libraryList li.lib-card[data-id="${a.id}"] .lib-current`)).toHaveText("(atual)");

  await page.locator("#fileInput").setInputFiles(file("exemplo.json", exampleText()));
  await expect(page.locator("#libCurrentTitle")).toHaveText("Sem área VIP na casa do Rei");
  await expect(page.locator("#libCurrentExample")).toBeVisible();
  await expect(page.locator(`#libraryList li.lib-card[data-id="${a.id}"] .lib-current`)).toHaveCount(0);
});

test("[14.6][N-11.3] opening a file shows an unsaved mark only when the new sermon is unsaved: none right after a load", async ({ page }) => {
  await openLibrary(page);
  await page.locator("#fileInput").setInputFiles(file("a.json", fixtureText("collision-a.json")));
  await expect(page.locator("#libCurrentTitle")).toHaveText("Sermão A");
  await expect(page.locator("#libCurrentDirty")).toBeHidden();
});
