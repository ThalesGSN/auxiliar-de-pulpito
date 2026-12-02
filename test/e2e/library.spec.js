const { test, expect } = require("@playwright/test");
const { openApp, go, workingCopy, readKey, rawKey, answerNextDialog, importText, failWrites, restoreWrites, libMenu, libSave } = require("./helpers/app");
const { sermon, cover, item, sessionState } = require("./helpers/sermons");
const { fixtureText } = require("./helpers/fixtures");

const NOTICE =
  "Atenção: os sermões salvos aqui ficam guardados apenas neste navegador, neste aparelho. Eles não são permanentes: limpar os dados de navegação, usar uma janela privada (anônima) ou trocar de navegador ou de aparelho pode apagá-los. Para não perder nada, use “Salvar arquivo no computador” e guarde os arquivos em uma pasta fácil de encontrar.";
const MSG_UNSAVED = (title) =>
  `O sermão atual (“${title}”) tem alterações que não foram salvas na biblioteca nem exportadas. Se continuar, elas serão perdidas. Continuar?`;

const body = (page) => page.locator("body");
const status = (page) => page.locator("#libraryStatus");
const itemOf = (page, id) => page.locator(`#libraryList li.lib-card[data-id="${id}"]`);

const confirmDelete = async (page, name, { accept = true } = {}) => {
  await page.getByRole("button", { name: `Excluir ${name}`, exact: true }).click();
  const dialog = page.locator("#libDeleteDialog");
  await expect(dialog).toBeVisible();
  await expect(page.locator("#libDeleteName")).toHaveText(name);
  await expect(dialog).toContainText("Esta ação não pode ser desfeita");
  await page.locator(accept ? "#btnLibDeleteConfirm" : "#btnLibDeleteCancel").click();
  await expect(dialog).toBeHidden();
};

const sermonA = () => sermon({ id: "estudo-a", title: "Estudo A", passage: "Sl 1", slides: [cover(), item("A1"), item("A2")] });
const sermonB = () => sermon({ id: "estudo-b", title: "Estudo B", passage: "Sl 2", slides: [cover(), item("B1"), item("B2"), item("B3")] });
const entry = (s, name, savedAt) => ({ id: s.id, name, savedAt, sermon: s });
const library = (...entries) => ({ version: 1, entries });
const A_AT = "2026-02-02T10:00:00.000Z";
const B_AT = "2026-02-01T10:00:00.000Z";
const LIB = () => library(entry(sermonA(), "Estudo A", A_AT), entry(sermonB(), "Estudo B", B_AT));

async function openLibrary(page, options = {}) {
  await openApp(page, { ...options, hash: "#/biblioteca" });
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#libraryPanel")).toBeVisible();
}

test("[N-11.2] saving in the browser first shows the non-permanence warning in a small dialog; Cancelar saves nothing", { tag: ["@mobile"] }, async ({ page }) => {
  await openLibrary(page, { sermon: sermonA(), dirty: true });
  await expect(page.locator("#storageNotice")).toBeHidden();
  await libMenu(page, "#miSaveLibrary");
  await expect(page.locator("#libSaveDialog")).toBeVisible();
  await expect(page.locator("#storageNotice")).toHaveText(NOTICE);
  await expect(page.locator("#storageNotice")).toHaveAttribute("role", "note");
  await page.locator("#btnLibSaveCancel").click();
  await expect(page.locator("#libSaveDialog")).toBeHidden();
  expect(await readKey(page, "pulpito-app:library")).toBeNull();
  await libMenu(page, "#miSaveLibrary");
  await page.keyboard.press("Escape");
  await expect(page.locator("#libSaveDialog")).toBeHidden();
  await expect(page.locator("#libraryPanel")).toBeVisible();
  expect(await readKey(page, "pulpito-app:library")).toBeNull();
});

test("[N-11.2] the panel itself carries no warning, with or without saved sermons", async ({ page }) => {
  await openLibrary(page, { seed: { "pulpito-app:library": LIB() } });
  await expect(page.locator("#storageNotice")).toBeHidden();
  await expect(page.locator("#libraryList li")).toHaveCount(2);
});

test("[N-11.1][N-3.2][H-2.5] the panel: heading, no current-sermon block, every action in the ⋯ menu, and the empty list", async ({ page }) => {
  await openLibrary(page);
  await expect(page.locator("#libraryHeading")).toHaveText("Sermões salvos");
  await expect(page.locator("#libraryPanel h3:visible")).toHaveCount(0);
  await expect(page.locator("#libCurrent")).toHaveCount(0);
  await expect(page.locator("#libraryPanel .toolbar:visible")).toHaveCount(0);
  await expect(page.locator("#libTabs")).toHaveCount(0);
  await page.locator("#btnLibMenu").click();
  await expect(page.locator("#libMenu [role=menuitem]:visible")).toHaveText([
    "Salvar na biblioteca", "Salvar arquivo no computador", "Abrir sermão do computador…", "Carregar sermão de exemplo", "Conectar ao Google Drive",
  ]);
  await page.keyboard.press("Escape");
  await expect(page.locator("#libMenu")).toBeHidden();
  await expect(page.locator("#libNew")).toHaveCount(0);
  await expect(status(page)).toHaveAttribute("role", "status");
  await expect(page.locator("#libraryImportResult")).toHaveAttribute("aria-live", "polite");
  await expect(page.locator("#libraryEmpty")).toHaveText("Nenhum sermão salvo ainda.");
  await expect(page.locator("#libraryList li")).toHaveCount(0);
});

test("[N-11.1] saving adds the card (cover, source icon, edit and delete) and marks the current one", async ({ page }) => {
  await openLibrary(page, { sermon: sermonA(), dirty: true, clock: true });
  await libSave(page);
  await expect(status(page)).toHaveText("Sermão salvo na biblioteca.");
  await expect(page.locator("#libraryEmpty")).toBeHidden();
  const row = itemOf(page, "estudo-a");
  await expect(row.locator(".lib-thumb .slide.capa .titulo")).toHaveText("Estudo A");
  await expect(row.locator(".lib-name, .lib-meta")).toHaveCount(0); // the cover already says it
  await expect(row.locator(".lib-open")).toHaveAttribute("title", "Estudo A · Sl 1 · salvo em 01/03/2026 15:00");
  await expect(row).toHaveAttribute("data-current", "true");
  await expect(row.getByRole("button", { name: "Abrir Estudo A", exact: true })).toBeVisible();
  await expect(row.getByRole("button", { name: "Editar Estudo A", exact: true })).toBeVisible();
  await expect(row.getByRole("button", { name: "Excluir Estudo A", exact: true })).toBeVisible();
  await expect(row.locator(".lib-src")).toHaveAttribute("aria-label", "Salvo neste navegador");
  expect((await workingCopy(page)).dirty).toBe(false);
  expect((await readKey(page, "pulpito-app:library")).entries).toHaveLength(1);
});

test("[lib-rail] one card per line, with a big cover filling the card's width", async ({ page }) => {
  await openLibrary(page, { seed: { "pulpito-app:library": LIB() } });
  await page.waitForTimeout(500); // the slide-in
  const a = await itemOf(page, "estudo-a").boundingBox();
  const b = await itemOf(page, "estudo-b").boundingBox();
  expect(Math.abs(a.x - b.x)).toBeLessThanOrEqual(1);
  expect(b.y).toBeGreaterThan(a.y + a.height - 1);
  const thumb = await itemOf(page, "estudo-a").locator(".lib-thumb").boundingBox();
  expect(thumb.width).toBeGreaterThan(a.width - 24);
  expect(thumb.width).toBeGreaterThan(200);
  expect(thumb.width / thumb.height).toBeCloseTo(1.6, 1);
});

test("[N-11.1] an entry without a passage has only the date in its tooltip; saving again updates the same entry", async ({ page }) => {
  await openLibrary(page, { sermon: sermon({ id: "sem-passagem", title: "Sem passagem", passage: "" }), clock: true });
  await libSave(page);
  await expect(itemOf(page, "sem-passagem").locator(".lib-open")).toHaveAttribute("title", "Sem passagem · salvo em 01/03/2026 15:00");
  await libSave(page);
  await expect(page.locator("#libraryList li")).toHaveCount(1);
});

test("[N-3.5][N-11.1] saving the example is refused with the explanation", async ({ page }) => {
  await openLibrary(page);
  await libSave(page, { warn: false });
  await expect(status(page)).toHaveText("O sermão de exemplo está sempre disponível e não precisa ser salvo. Edite-o para criar a sua cópia.");
  await expect(page.locator("#libraryEmpty")).toBeVisible();
  expect(await readKey(page, "pulpito-app:library")).toBeNull();
});

test("[N-11.1] the list is ordered by date, newest first, and marks only the current sermon", async ({ page }) => {
  await openLibrary(page, { sermon: sermonB(), seed: { "pulpito-app:library": LIB() } });
  await expect(page.locator("#libraryList li.lib-card")).toHaveCount(2);
  expect(await page.locator("#libraryList li.lib-card").evaluateAll((els) => els.map((e) => e.dataset.id))).toEqual(["estudo-a", "estudo-b"]);
  await expect(itemOf(page, "estudo-b")).toHaveAttribute("data-current", "true");
  await expect(itemOf(page, "estudo-a")).not.toHaveAttribute("data-current", "true");
  await expect(itemOf(page, "estudo-a").locator(".lib-open")).toHaveAttribute("title", "Estudo A · Sl 1 · salvo em 02/02/2026 07:00");
});

test("[N-11.1][R-8.4] opening an entry presents it and resumes its own session", async ({ page }) => {
  await openLibrary(page, {
    seed: { "pulpito-app:library": LIB(), "pulpito:estudo-b": sessionState({ i: 2, started: true, acc: 5000 }) },
  });
  await page.getByRole("button", { name: "Abrir Estudo B", exact: true }).click();
  await expect(body(page)).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#count")).toHaveText("2 / 3");
  await expect(page.locator("#stage h1.titulo")).toHaveText("B2");
  expect((await workingCopy(page)).sermon.id).toBe("estudo-b");
  expect((await workingCopy(page)).dirty).toBe(false);
  await go(page, "#/biblioteca");
  await expect(itemOf(page, "estudo-b")).toHaveAttribute("data-current", "true");
});

test("[N-11.1][N-11.4] deleting: dismiss keeps it; accept removes the entry and the sermon's stored session and reading text", async ({ page }) => {
  await openLibrary(page, {
    sermon: sermonB(),
    seed: {
      "pulpito-app:library": LIB(),
      "pulpito:estudo-a": sessionState({ i: 1, started: true }),
      "pulpito:estudo-a:leitura": [{ n: 1, text: "Texto guardado." }],
      "pulpito:estudo-b": sessionState({ i: 1, started: true }),
    },
  });
  await confirmDelete(page, "Estudo A", { accept: false });
  await expect(itemOf(page, "estudo-a")).toHaveCount(1);
  expect(await readKey(page, "pulpito:estudo-a")).not.toBeNull();

  await confirmDelete(page, "Estudo A");
  await expect(status(page)).toHaveText("“Estudo A” foi excluído da biblioteca.");
  await expect(itemOf(page, "estudo-a")).toHaveCount(0);
  await expect(itemOf(page, "estudo-b")).toHaveCount(1);
  expect(await rawKey(page, "pulpito:estudo-a")).toBeNull();
  expect(await rawKey(page, "pulpito:estudo-a:leitura")).toBeNull();
  expect(await rawKey(page, "pulpito:estudo-b")).not.toBeNull();
});

test("[N-11.3][N-11.4] deleting the saved copy of the current sermon marks it as unsaved again and keeps its stored data", async ({ page }) => {
  await openLibrary(page, {
    sermon: sermonB(),
    seed: { "pulpito-app:library": LIB(), "pulpito:estudo-b": sessionState({ i: 2, started: true }) },
  });
  await confirmDelete(page, "Estudo B");
  await expect(itemOf(page, "estudo-b")).toHaveCount(0);
  expect((await workingCopy(page)).dirty).toBe(true);
  expect(await rawKey(page, "pulpito:estudo-b")).not.toBeNull();
});

test("[N-3.3][N-11.3] Carregar sermão de exemplo goes straight to the labeled example when nothing is unsaved", async ({ page }) => {
  await openLibrary(page, { sermon: sermonA() });
  await libMenu(page, "#miLoadExample");
  await expect(body(page)).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#exampleBadge")).toHaveText("Sermão de exemplo");
  await expect(page.locator("#stage .capa h1.titulo")).toHaveText("Sem área VIP na casa do Rei");
  expect((await workingCopy(page)).sermon.id).toBe("sermao-exemplo");
});

test("[N-3.3][N-11.3][N-11.4][H-2.3] loading the example or an entry while unsaved asks MSG_UNSAVED; dismissing changes nothing", async ({ page }) => {
  await openLibrary(page, { sermon: sermonA(), dirty: true, seed: { "pulpito-app:library": library(entry(sermonB(), "Estudo B", B_AT)) } });

  const first = answerNextDialog(page, "dismiss");
  await libMenu(page, "#miLoadExample");
  expect((await first).message).toBe(MSG_UNSAVED("Estudo A"));
  await expect(body(page)).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#libraryPanel")).toBeVisible();
  expect((await workingCopy(page)).sermon.id).toBe("estudo-a");

  const second = answerNextDialog(page, "dismiss");
  await page.getByRole("button", { name: "Abrir Estudo B", exact: true }).click();
  expect((await second).message).toBe(MSG_UNSAVED("Estudo A"));
  await expect(body(page)).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#libraryPanel")).toBeVisible();
  const wc = await workingCopy(page);
  expect(wc.sermon.id).toBe("estudo-a");
  expect(wc.dirty).toBe(true);

  const third = answerNextDialog(page, "accept");
  await page.getByRole("button", { name: "Abrir Estudo B", exact: true }).click();
  await third;
  await expect(body(page)).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#libraryPanel")).toBeHidden();
  const after = await workingCopy(page);
  expect(after.sermon.id).toBe("estudo-b");
  expect(after.dirty).toBe(false);
});

test("[N-12.3] when the browser refuses the library write, saving shows the message and the sermon stays unsaved", async ({ page }) => {
  await openLibrary(page, { sermon: sermonA(), dirty: true });
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "pulpito-app:library") throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await libSave(page);
  await expect(status(page)).toHaveText(
    "Não foi possível salvar na biblioteca: o armazenamento do navegador está cheio ou indisponível. Use “Salvar arquivo” para guardar um arquivo."
  );
  await expect(page.locator("#libraryList li")).toHaveCount(0);
  expect((await workingCopy(page)).dirty).toBe(true);
});

test("[N-11.1][N-5.3] a saved sermon and an imported one with the same id never share a library slot", async ({ page }) => {
  await openApp(page);
  await importText(page, fixtureText("collision-a.json"));
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await go(page, "#/biblioteca");
  await libSave(page);
  await importText(page, fixtureText("collision-b.json"));
  // The id collision is a warning, so the import stays on the prompt page to show it.
  await expect(page.locator("#jsonResult ul.import-issues.warnings")).toBeVisible();
  await go(page, "#/biblioteca");
  await libSave(page);
  expect(await page.locator("#libraryList li.lib-card").evaluateAll((els) => els.map((e) => e.dataset.id).sort())).toEqual(["mesmo-id", "mesmo-id-2"]);
});

// ---------------------------------------------------------------------------
// 14.4 Delete reports write failures
// ---------------------------------------------------------------------------

const MSG_LIBRARY_WRITE_FAILED =
  "Não foi possível alterar a biblioteca: o armazenamento do navegador está cheio ou indisponível. Nada foi mudado.";

for (const [label, errorName] of [["quota", "QuotaExceededError"], ["unavailable", "SecurityError"]]) {
  test(`[14.4][N-12.3][N-11.4] a failed delete (${label}) shows the write-failed message, keeps the entry and removes no session or reading data`, async ({ page }) => {
    await openLibrary(page, {
      sermon: sermonB(),
      seed: {
        "pulpito-app:library": LIB(),
        "pulpito:estudo-a": sessionState({ i: 1, started: true }),
        "pulpito:estudo-a:leitura": [{ n: 1, text: "Texto guardado." }],
      },
    });
    const before = await rawKey(page, "pulpito-app:library");
    await failWrites(page, "pulpito-app:library", errorName);

    await confirmDelete(page, "Estudo A");
    await expect(status(page)).toHaveText(MSG_LIBRARY_WRITE_FAILED);
    await expect(itemOf(page, "estudo-a")).toHaveCount(1);
    await expect(itemOf(page, "estudo-b")).toHaveCount(1);
    expect(await rawKey(page, "pulpito-app:library")).toBe(before);
    expect(await rawKey(page, "pulpito:estudo-a")).not.toBeNull();
    expect(await rawKey(page, "pulpito:estudo-a:leitura")).not.toBeNull();

    await restoreWrites(page);
    await confirmDelete(page, "Estudo A");
    await expect(status(page)).toHaveText("“Estudo A” foi excluído da biblioteca.");
    await expect(itemOf(page, "estudo-a")).toHaveCount(0);
    expect(await rawKey(page, "pulpito:estudo-a")).toBeNull();
    expect(await rawKey(page, "pulpito:estudo-a:leitura")).toBeNull();
  });
}

test("[14.4] deleting the current sermon's entry with a failed write does not mark the sermon unsaved", async ({ page }) => {
  await openLibrary(page, { sermon: sermonB(), seed: { "pulpito-app:library": LIB() } });
  await failWrites(page, "pulpito-app:library");
  await confirmDelete(page, "Estudo B");
  await expect(status(page)).toHaveText(MSG_LIBRARY_WRITE_FAILED);
  await expect(itemOf(page, "estudo-b")).toHaveCount(1);
  expect((await workingCopy(page)).dirty).toBe(false);
});

// ---------------------------------------------------------------------------
// 14.16 Invalid saved dates
// ---------------------------------------------------------------------------

test("[14.16][N-11.1] an entry whose savedAt is not a valid date omits 'salvo em …' and never shows NaN", async ({ page }) => {
  const bad = entry(sermonA(), "Estudo A", "isto não é uma data");
  const empty = entry(sermon({ id: "sem-passagem", title: "Sem passagem", passage: "", slides: [cover(), item("X1")] }), "Sem passagem", "ontem");
  const good = entry(sermonB(), "Estudo B", B_AT);
  await openLibrary(page, { seed: { "pulpito-app:library": library(bad, empty, good) } });
  await expect(page.locator("#libraryList li.lib-card")).toHaveCount(3);
  await expect(itemOf(page, "estudo-a").locator(".lib-open")).toHaveAttribute("title", "Estudo A · Sl 1");
  await expect(itemOf(page, "sem-passagem").locator(".lib-open")).toHaveAttribute("title", "Sem passagem");
  await expect(itemOf(page, "estudo-b").locator(".lib-open")).toHaveAttribute("title", "Estudo B · Sl 2 · salvo em 01/02/2026 07:00");
  await expect(page.locator("#libraryPanel")).not.toContainText("NaN");
  await expect(page.locator("#libraryPanel")).not.toContainText("Invalid");
  await expect(itemOf(page, "estudo-a").locator(".lib-open")).not.toHaveAttribute("title", /salvo em/);
});

// ---------------------------------------------------------------------------
// The unified list: covers, edit button, source icon, the ⋯ menu
// ---------------------------------------------------------------------------

test("[lib-rail] every card shows the sermon's cover; the cover is that sermon's title", async ({ page }) => {
  await openLibrary(page, { seed: { "pulpito-app:library": LIB() } });
  const card = itemOf(page, "estudo-a");
  await expect(card.locator(".lib-thumb .slide.capa .titulo")).toHaveText("Estudo A");
  await expect(itemOf(page, "estudo-b").locator(".lib-thumb .slide.capa .titulo")).toHaveText("Estudo B");
  const box = await card.locator(".lib-thumb").boundingBox();
  expect(box.width / box.height).toBeCloseTo(1.6, 1);
});

test("[lib-rail] the edit button opens that sermon in the editor and closes the panel", async ({ page }) => {
  await openLibrary(page, { seed: { "pulpito-app:library": LIB() } });
  await page.getByRole("button", { name: "Editar Estudo B", exact: true }).click();
  await expect(body(page)).toHaveAttribute("data-view", "editor");
  await expect(page.locator("#libraryPanel")).toBeHidden();
  expect((await workingCopy(page)).sermon.id).toBe("estudo-b");
});

test("[lib-rail] the ⋯ menu holds opening from the computer and connecting to Google Drive", async ({ page }) => {
  await openLibrary(page);
  await page.locator("#btnLibMenu").click();
  await expect(page.locator("#btnLibMenu")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#libMenu [role=menuitem]:visible")).toContainText(["Abrir sermão do computador…", "Conectar ao Google Drive"]);
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#miOpenComputer").click();
  await chooser;
  await expect(page.locator("#libMenu")).toBeHidden();
});

test("[lib-rail] the delete box says it cannot be undone and Escape cancels it", async ({ page }) => {
  await openLibrary(page, { seed: { "pulpito-app:library": LIB() } });
  await page.getByRole("button", { name: "Excluir Estudo A", exact: true }).click();
  await expect(page.locator("#libDeleteDialog")).toContainText("Esta ação não pode ser desfeita");
  await page.keyboard.press("Escape");
  await expect(page.locator("#libDeleteDialog")).toBeHidden();
  await expect(page.locator("#libraryPanel")).toBeVisible();
  await expect(itemOf(page, "estudo-a")).toHaveCount(1);
});

test("[lib-rail] hovering a card shows its title, biblical reference and estimated time", async ({ page }) => {
  await openLibrary(page, { seed: { "pulpito-app:library": LIB() } });
  const hover = itemOf(page, "estudo-a").locator(".lib-hover");
  await expect(hover).toHaveCSS("opacity", "0");
  await itemOf(page, "estudo-a").locator(".lib-open").hover();
  await expect(hover).toHaveCSS("opacity", "1");
  await expect(hover.locator(".lib-hover-title")).toHaveText("Estudo A");
  await expect(hover).toContainText("Sl 1");
  await expect(hover.locator(".lib-hover-time")).toHaveText(/^Tempo estimado: \d/);
  await expect(itemOf(page, "estudo-b").locator(".lib-hover")).toHaveCSS("opacity", "0");
});
