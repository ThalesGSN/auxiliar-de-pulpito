const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const { launch, lh, seed, go, openLibrary, sermon, sermonText, workingCopy, srmFiles, readJson, mkTmp, cleanupTmp, trackErrors, KEYS } = require("./helpers/electron");

// Review findings (see test/desktop/CONTRACT.md).

let ctx;
test.afterEach(async () => {
  if (ctx) await ctx.app.close().catch(() => {});
  ctx = null;
  cleanupTmp();
});

function prefill(files) {
  const docs = mkTmp();
  const root = path.join(docs, "Lighthouse Sermons");
  fs.mkdirSync(root, { recursive: true });
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(root, name), text);
  return docs;
}
const current = (win) => win.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), KEYS.current);

test("Abrir arquivo: a file identical to one in the folder (same id) just opens that sermon, without errors", async () => {
  const text = sermonText({ id: "dup", title: "Duplicado" });
  const docs = prefill({ "Duplicado.srm": text });
  ctx = await launch({ docs });
  const { app, win } = ctx;
  const errors = trackErrors(win);
  const file = path.join(mkTmp(), "copia.srm");
  fs.writeFileSync(file, text);
  await lh(app, (_, p) => globalThis.__lighthouse.stubDialogs({ open: p }), file);
  await openLibrary(win);
  await expect(win.locator('#libraryList li.lib-item[data-file="Duplicado.srm"]')).toBeVisible();
  await win.locator("#btnLibOpen").click();
  await expect(win.locator("#libraryImportResult")).toHaveAttribute("data-state", "success");
  await expect(win.locator("#libCurrentTitle")).toHaveText("Duplicado");
  expect((await current(win)).sermon.id).toBe("dup");
  errors.assertNone();
});

test("Abrir arquivo: a different sermon with an id already in the folder is imported under a new id, without errors", async () => {
  const docs = prefill({ "Original.srm": sermonText({ id: "dup", title: "Original" }) });
  ctx = await launch({ docs });
  const { app, win } = ctx;
  const errors = trackErrors(win);
  const file = path.join(mkTmp(), "outro.srm");
  fs.writeFileSync(file, sermonText({ id: "dup", title: "Outro conteúdo" }));
  await lh(app, (_, p) => globalThis.__lighthouse.stubDialogs({ open: p }), file);
  await openLibrary(win);
  await expect(win.locator('#libraryList li.lib-item[data-file="Original.srm"]')).toBeVisible();
  await win.locator("#btnLibOpen").click();
  await expect(win.locator("#libraryImportResult")).toHaveAttribute("data-state", "success");
  await expect(win.locator("#libCurrentTitle")).toHaveText("Outro conteúdo");
  const id = (await current(win)).sermon.id;
  expect(id).not.toBe("dup");
  expect(id).toMatch(/^dup/);
  await expect(win.locator("#libraryImportResult")).toContainText(id);
  errors.assertNone();
});

test("launching with a .srm path (double-click / file association) opens it in the presenter", async () => {
  const dir = mkTmp();
  const file = path.join(dir, "Duplo clique.srm");
  fs.writeFileSync(file, sermonText({ id: "duplo-clique", title: "Aberto pelo sistema" }));
  ctx = await launch({ args: [file] });
  const { win } = ctx;
  const errors = trackErrors(win);
  await expect(win.locator("#stage .capa h1.titulo")).toHaveText("Aberto pelo sistema", { timeout: 10000 });
  await expect(win.locator("body")).toHaveAttribute("data-view", "presenter");
  expect((await current(win)).sermon.id).toBe("duplo-clique");
  errors.assertNone();
});

test("launching with a non-.srm or missing path argument opens the app normally", async () => {
  const dir = mkTmp();
  fs.writeFileSync(path.join(dir, "notas.txt"), "x");
  ctx = await launch({ args: [path.join(dir, "notas.txt"), path.join(dir, "falta.srm")] });
  await expect(ctx.win.locator("#stage")).toBeVisible();
  await expect(ctx.win.locator("#stage .capa h1.titulo")).toHaveText("Sem área VIP na casa do Rei");
});

test("quitting right after an edit (inside the autosave delay) still saves the latest edit", async () => {
  ctx = await launch();
  const { app, win, root, docs, userData } = ctx;
  await seed(win, workingCopy(sermon({ id: "fecha", title: "Antes" })));
  await go(win, "#/editar");
  await expect(win.locator("body")).toHaveAttribute("data-view", "editor");
  await win.locator("#edTitle").fill("Editado antes de fechar");
  await app.close(); // well within the 800 ms autosave delay
  ctx = null;
  expect(srmFiles(root)).toHaveLength(1);
  expect(readJson(path.join(root, srmFiles(root)[0])).title).toBe("Editado antes de fechar");
  ctx = await launch({ docs, userData });
  await openLibrary(ctx.win);
  await expect(ctx.win.locator("#libraryList li.lib-item")).toHaveCount(1);
});

test("a file with an NFD-accented name and double spaces is listed and can be opened, renamed and deleted", async () => {
  const nfd = "Sermão  de Páscoa.srm";
  const docs = prefill({ [nfd]: sermonText({ id: "nfd", title: "Páscoa" }) });
  ctx = await launch({ docs });
  const { app, win } = ctx;
  const root = path.join(docs, "Lighthouse Sermons");
  await openLibrary(win);
  const item = win.locator("#libraryList li.lib-item");
  await expect(item).toHaveCount(1);
  expect(await item.first().getAttribute("data-file")).toBe(nfd);
  await item.first().locator('button[data-action="open"]').click();
  await expect(win.locator("#stage .capa h1.titulo")).toHaveText("Páscoa");
  await openLibrary(win);
  await win.locator('#libraryList li.lib-item button[data-action="rename"]').first().click();
  await win.locator("#desktopRenameInput").fill("Renomeado");
  await win.locator("#btnDesktopRenameOk").click();
  await expect.poll(() => srmFiles(root)).toEqual(["Renomeado.srm"]);
  await lh(app, () => globalThis.__lighthouse.stubDialogs({ confirm: true }));
  await win.locator('#libraryList li.lib-item[data-file="Renomeado.srm"] button[data-action="delete"]').click();
  await expect.poll(() => srmFiles(root)).toEqual([]);
});
