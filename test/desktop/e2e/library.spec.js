const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const { launch, lh, seed, go, openLibrary, sermon, sermonText, workingCopy, srmFiles, readJson, mkTmp, cleanupTmp } = require("./helpers/electron");

let ctx;
test.afterEach(async () => {
  if (ctx) await ctx.app.close().catch(() => {});
  ctx = null;
  cleanupTmp();
});

const entry = (win, file) => win.locator(`#libraryList li.lib-card[data-key="${file}"]`);

/** Puts sermon files in "<docs>/Lighthouse Sermons" before the app starts. */
function prefill(files) {
  const docs = mkTmp();
  const root = path.join(docs, "Lighthouse Sermons");
  fs.mkdirSync(root, { recursive: true });
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(root, name), text);
  return docs;
}

test("first launch creates Documents/Lighthouse Sermons; the panel shows its path and 'Abrir pasta' instead of the browser warning", async () => {
  ctx = await launch();
  const { app, win, root } = ctx;
  await expect.poll(() => fs.existsSync(root)).toBe(true);
  expect(await lh(app, () => globalThis.__lighthouse.libraryRoot)).toBe(root);
  await openLibrary(win);
  await expect(win.locator("#desktopFolderNotice")).toBeVisible();
  await expect(win.locator("#desktopFolderPath")).toHaveText(root);
  await expect(win.locator("#btnOpenFolder")).toBeVisible();
  await expect(win.locator("#storageNotice")).toBeHidden();
  await expect(win.locator("#desktopFolderError")).toBeHidden();
  await win.locator("#btnOpenFolder").click();
  await expect.poll(() => lh(app, () => globalThis.__lighthouse.opened)).toContain(root);
});

test("the editor shows no browser-only storage warning on desktop", async () => {
  ctx = await launch();
  const { win } = ctx;
  await seed(win, workingCopy(sermon()));
  await go(win, "#/editar");
  await expect(win.locator("body")).toHaveAttribute("data-view", "editor");
  await expect(win.locator("#editorStorageNotice")).toBeHidden();
});

test("a folder that cannot be created shows the error banner with 'Tentar novamente'", async () => {
  const docs = mkTmp();
  const blocker = path.join(docs, "not-a-dir");
  fs.writeFileSync(blocker, "x");
  ctx = await launch({ docs: blocker });
  const { win } = ctx;
  await openLibrary(win);
  await expect(win.locator("#desktopFolderError")).toBeVisible();
  await expect(win.locator("#desktopFolderError")).toHaveAttribute("role", "alert");
  await expect(win.locator("#btnFolderRetry")).toBeVisible();
  await win.locator("#btnLibMenu").click();
  await expect(win.locator("#miSaveFile"), "saving a file elsewhere still works").toBeEnabled();
});

test("editing a sermon autosaves it to a .srm file in the folder within ~2 s, and keeps using the same file", async () => {
  ctx = await launch();
  const { win, root } = ctx;
  await seed(win, workingCopy(sermon({ id: "auto", title: "Rascunho" })));
  await go(win, "#/editar");
  await expect(win.locator("body")).toHaveAttribute("data-view", "editor");
  await win.locator("#edTitle").fill("Meu sermão novo");
  await expect.poll(() => srmFiles(root), { timeout: 3000 }).toHaveLength(1);
  const [file] = srmFiles(root);
  await expect.poll(() => readJson(path.join(root, file)).title, { timeout: 3000 }).toBe("Meu sermão novo");
  expect(readJson(path.join(root, file)).id).toBe("auto");

  await win.locator("#edTitle").fill("Meu sermão revisto");
  await expect.poll(() => readJson(path.join(root, file)).title, { timeout: 3000 }).toBe("Meu sermão revisto");
  expect(srmFiles(root), "the same file is updated, no new one").toEqual([file]);
});

test("the example sermon is not autosaved while it is unedited", async () => {
  ctx = await launch();
  const { win, root } = ctx;
  await go(win, "#/editar");
  await expect(win.locator("body")).toHaveAttribute("data-view", "editor");
  await win.waitForTimeout(1500);
  expect(srmFiles(root)).toEqual([]);
});

test("'Salvar' writes '<title>.srm' and lists it; saving again updates the same file", async () => {
  ctx = await launch();
  const { win, root } = ctx;
  await seed(win, workingCopy(sermon({ id: "estudo-a", title: "Estudo A" }), true));
  await openLibrary(win);
  await win.locator("#btnLibMenu").click();
  await expect(win.locator("#miSaveLibrary")).toHaveText("Salvar");
  await win.locator("#miSaveLibrary").click();
  await expect(win.locator("#libSaveDialog"), "no browser warning on the desktop").toBeHidden();
  await expect.poll(() => srmFiles(root)).toEqual(["Estudo A.srm"]);
  expect(readJson(path.join(root, "Estudo A.srm")).id).toBe("estudo-a");
  await expect(entry(win, "Estudo A.srm")).toBeVisible();
  await expect(win.locator("#libraryEmpty")).toBeHidden();
  await win.locator("#btnLibMenu").click();
  await win.locator("#miSaveLibrary").click();
  await win.waitForTimeout(500);
  expect(srmFiles(root)).toEqual(["Estudo A.srm"]);
});

test("a file written into the folder from outside appears in the open panel", async () => {
  ctx = await launch();
  const { win, root } = ctx;
  await openLibrary(win);
  await expect.poll(() => fs.existsSync(root)).toBe(true);
  fs.writeFileSync(path.join(root, "Externo.srm"), sermonText({ id: "externo", title: "Vindo de fora" }));
  await expect(entry(win, "Externo.srm")).toBeVisible({ timeout: 5000 });
  await expect(entry(win, "Externo.srm").locator(".lib-open")).toHaveAttribute("aria-label", "Abrir Externo");
  fs.unlinkSync(path.join(root, "Externo.srm"));
  await expect(entry(win, "Externo.srm")).toHaveCount(0, { timeout: 5000 });
});

test("files already in the folder are listed (newest first); a broken one is flagged; temp and dot files are not listed", async () => {
  const docs = prefill({
    "Velho.srm": sermonText({ id: "velho", title: "Título velho" }),
    "Novo.srm": sermonText({ id: "novo", title: "Título novo" }),
    "Ruim.srm": "{ não é json",
    ".Novo.srm.123.tmp": "x",
    ".oculto.srm": sermonText({ id: "oculto" }),
  });
  const root = path.join(docs, "Lighthouse Sermons");
  fs.utimesSync(path.join(root, "Velho.srm"), 1_700_000_000, 1_700_000_000);
  fs.utimesSync(path.join(root, "Ruim.srm"), 1_700_000_100, 1_700_000_100);
  fs.utimesSync(path.join(root, "Novo.srm"), 1_700_000_200, 1_700_000_200);
  ctx = await launch({ docs });
  const { win } = ctx;
  await openLibrary(win);
  await expect(win.locator("#libraryList li.lib-card")).toHaveCount(3);
  expect(await win.locator("#libraryList li.lib-card").evaluateAll((els) => els.map((e) => e.dataset.key))).toEqual(["Novo.srm", "Ruim.srm", "Velho.srm"]);
  await expect(entry(win, "Ruim.srm")).toHaveAttribute("data-invalid", "true");
  await expect(entry(win, "Novo.srm")).not.toHaveAttribute("data-invalid", "true");
});

test("opening an entry presents it; edits then autosave into that same file", async () => {
  const docs = prefill({ "Velho.srm": sermonText({ id: "velho", title: "Título velho" }) });
  ctx = await launch({ docs });
  const { win } = ctx;
  const root = path.join(docs, "Lighthouse Sermons");
  await openLibrary(win);
  await win.getByRole("button", { name: "Abrir Velho", exact: true }).click();
  await expect(win.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(win.locator("#stage .capa h1.titulo")).toHaveText("Título velho");
  await go(win, "#/editar");
  await win.locator("#edTitle").fill("Título editado");
  await expect.poll(() => readJson(path.join(root, "Velho.srm")).title, { timeout: 3000 }).toBe("Título editado");
  expect(srmFiles(root)).toEqual(["Velho.srm"]);
});

test("opening a broken file shows the import errors and changes nothing", async () => {
  const docs = prefill({ "Ruim.srm": "{ não é json" });
  ctx = await launch({ docs });
  const { win } = ctx;
  await openLibrary(win);
  await win.getByRole("button", { name: "Abrir Ruim", exact: true }).click();
  await expect(win.locator("#libraryImportResult")).toHaveAttribute("data-state", "error");
});

test("deleting asks in the page (not a native box), says it cannot be undone, and moves the file into the (test) trash", async () => {
  const docs = prefill({ "Apagar.srm": sermonText({ id: "apagar", title: "Apagar" }) });
  ctx = await launch({ docs });
  const { app, win } = ctx;
  const root = path.join(docs, "Lighthouse Sermons");
  await openLibrary(win);

  await win.getByRole("button", { name: "Excluir Apagar", exact: true }).click();
  await expect(win.locator("#libDeleteDialog")).toContainText("Esta ação não pode ser desfeita");
  await win.locator("#btnLibDeleteCancel").click();
  await win.waitForTimeout(300);
  expect(srmFiles(root), "cancelled: the file stays").toEqual(["Apagar.srm"]);

  await win.getByRole("button", { name: "Excluir Apagar", exact: true }).click();
  await win.locator("#btnLibDeleteConfirm").click();
  await expect.poll(() => srmFiles(root)).toEqual([]);
  const trashDir = await lh(app, () => globalThis.__lighthouse.trashDir);
  expect(srmFiles(trashDir)).toEqual(["Apagar.srm"]);
  await expect(entry(win, "Apagar.srm")).toHaveCount(0);
});

test("the edit button on a folder entry opens that sermon in the editor", async () => {
  const docs = prefill({ "Velho.srm": sermonText({ id: "velho", title: "Título velho" }) });
  ctx = await launch({ docs });
  const { win } = ctx;
  await openLibrary(win);
  await expect(entry(win, "Velho.srm").locator(".lib-src")).toHaveAttribute("aria-label", "Pasta de sermões do computador");
  await expect(entry(win, "Velho.srm").locator(".lib-thumb .slide.capa .titulo")).toHaveText("Título velho");
  await win.getByRole("button", { name: "Editar Velho", exact: true }).click();
  await expect(win.locator("body")).toHaveAttribute("data-view", "editor");
  await expect(win.locator("#edTitle")).toHaveValue("Título velho");
});

test("the ⋯ menu's open-from-computer opens a sermon from elsewhere through the (stubbed) dialog in main", async () => {
  ctx = await launch();
  const { app, win } = ctx;
  const elsewhere = mkTmp();
  const file = path.join(elsewhere, "De fora.srm");
  fs.writeFileSync(file, sermonText({ id: "de-fora", title: "Sermão de fora" }));
  await lh(app, (_, p) => globalThis.__lighthouse.stubDialogs({ open: p }), file);
  await openLibrary(win);
  await win.locator("#btnLibMenu").click();
  await win.locator("#miOpenComputer").click();
  await expect(win.locator("#libraryImportResult")).toHaveAttribute("data-state", "success");
  await expect.poll(() => win.evaluate(() => JSON.parse(localStorage.getItem("pulpito-app:current") || "{}").sermon?.title)).toBe("Sermão de fora");
});

test("a cancelled open dialog changes nothing", async () => {
  ctx = await launch();
  const { app, win } = ctx;
  await lh(app, () => globalThis.__lighthouse.stubDialogs({ open: null }));
  await openLibrary(win);
  const before = await win.evaluate(() => JSON.parse(localStorage.getItem("pulpito-app:current") || "{}").sermon?.title);
  await win.locator("#btnLibMenu").click();
  await win.locator("#miOpenComputer").click();
  await win.waitForTimeout(300);
  expect(await win.evaluate(() => JSON.parse(localStorage.getItem("pulpito-app:current") || "{}").sermon?.title)).toBe(before);
  await expect(win.locator("#libraryImportResult")).not.toHaveAttribute("data-state", "error");
});

test("'Salvar arquivo no computador' saves the canonical .srm where the (stubbed) save dialog says", async () => {
  ctx = await launch();
  const { app, win } = ctx;
  const out = path.join(mkTmp(), "copia.srm");
  await lh(app, (_, p) => globalThis.__lighthouse.stubDialogs({ save: p }), out);
  await seed(win, workingCopy(sermon({ id: "exportar", title: "Para exportar" }), true));
  await openLibrary(win);
  await win.locator("#btnLibMenu").click();
  await win.locator("#miSaveFile").click();
  await expect.poll(() => fs.existsSync(out)).toBe(true);
  const saved = readJson(out);
  expect(saved.id).toBe("exportar");
  expect(saved.title).toBe("Para exportar");
});

test("creating a new sermon writes its file to the folder at once", async () => {
  ctx = await launch();
  const { win, root } = ctx;
  await go(win, "#/novo");
  await win.locator("#newTitle").fill("Sermão do domingo");
  await win.locator("#btnCreateSermon").click();
  await expect(win.locator("body")).toHaveAttribute("data-view", "editor");
  await expect.poll(() => srmFiles(root)).toHaveLength(1);
  expect(readJson(path.join(root, srmFiles(root)[0])).title).toBe("Sermão do domingo");
});

test("with autosave off the file changes only on Ctrl/Cmd+S", async () => {
  ctx = await launch();
  const { win, root } = ctx;
  await seed(win, workingCopy(sermon({ id: "manual", title: "Manual" })));
  await go(win, "#/editar");
  await expect(win.locator("#autosaveToggle")).toHaveAttribute("aria-checked", "true");
  await win.locator("#autosaveToggle").click();
  await expect(win.locator("#autosaveToggle")).toHaveAttribute("aria-checked", "false");
  await win.locator("#edTitle").fill("Só na memória");
  await win.waitForTimeout(1800);
  expect(srmFiles(root)).toHaveLength(0);
  await expect(win.locator("#autosaveHint")).toBeVisible();
  await win.keyboard.press(process.platform === "darwin" ? "Meta+S" : "Control+S");
  await expect.poll(() => srmFiles(root)).toHaveLength(1);
  expect(readJson(path.join(root, srmFiles(root)[0])).title).toBe("Só na memória");
  await expect(win.locator("#autosaveHint")).toBeHidden();
});

test("the panel is one list with no tabs and no browser-library wording, and Ctrl/Cmd+O opens the file dialog", async () => {
  ctx = await launch();
  const { app, win } = ctx;
  await openLibrary(win);
  await expect(win.locator("#libTabs")).toHaveCount(0);
  await expect(win.locator("#storageNotice")).toBeHidden();
  await win.locator("#btnLibMenu").click();
  await expect(win.locator("#libMenu [role=menuitem]:visible")).toContainText(["Salvar", "Salvar arquivo no computador", "Abrir sermão do computador…"]);
  await win.keyboard.press("Escape");
  // innerText leaves out what is not shown: the web-only save warning sits in a closed dialog
  expect(await win.locator("#libraryPanel").evaluate((panel) => panel.innerText)).not.toMatch(/biblioteca/i);
  await win.locator("#btnLibraryClose").click();
  const elsewhere = mkTmp();
  const file = path.join(elsewhere, "Atalho.srm");
  fs.writeFileSync(file, sermonText({ id: "atalho", title: "Pelo atalho" }));
  await lh(app, (_, p) => globalThis.__lighthouse.stubDialogs({ open: p }), file);
  await win.keyboard.press(process.platform === "darwin" ? "Meta+O" : "Control+O");
  await expect.poll(() => win.evaluate(() => JSON.parse(localStorage.getItem("pulpito-app:current") || "{}").sermon?.title)).toBe("Pelo atalho");
});
