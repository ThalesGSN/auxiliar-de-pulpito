const { test, expect } = require("@playwright/test");
const { openApp, go, workingCopy, readKey, rawKey, answerNextDialog, importText, failWrites, restoreWrites } = require("./helpers/app");
const { sermon, cover, item, sessionState } = require("./helpers/sermons");
const { fixtureText } = require("./helpers/fixtures");

const NOTICE =
  "Atenção: os sermões salvos aqui ficam guardados apenas neste navegador, neste aparelho. Eles não são permanentes: limpar os dados de navegação, usar uma janela privada (anônima) ou trocar de navegador ou de aparelho pode apagá-los. Para não perder nada, use “Salvar arquivo no computador” e guarde os arquivos em uma pasta fácil de encontrar.";
const MSG_UNSAVED = (title) =>
  `O sermão atual (“${title}”) tem alterações que não foram salvas na biblioteca nem exportadas. Se continuar, elas serão perdidas. Continuar?`;

const body = (page) => page.locator("body");
const status = (page) => page.locator("#libraryStatus");
const itemOf = (page, id) => page.locator(`#libraryList li.lib-item[data-id="${id}"]`);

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

test("[N-11.2] #storageNotice always shows the non-permanence warning", { tag: ["@mobile"] }, async ({ page }) => {
  await openLibrary(page);
  await expect(page.locator("#storageNotice")).toBeVisible();
  await expect(page.locator("#storageNotice")).toHaveText(NOTICE);
  await expect(page.locator("#storageNotice")).toHaveAttribute("role", "note");
});

test("[N-11.2] the notice stays visible with saved sermons too", async ({ page }) => {
  await openLibrary(page, { seed: { "pulpito-app:library": LIB() } });
  await expect(page.locator("#storageNotice")).toHaveText(NOTICE);
  await expect(page.locator("#libraryList li")).toHaveCount(2);
});

test("[N-11.1][N-3.2][H-2.5] the page for the example: headings, current sermon, labels, buttons and the empty list", async ({ page }) => {
  await openLibrary(page);
  await expect(page.locator("#libraryHeading")).toHaveText("Sermões salvos");
  await expect(page.locator("#libraryPanel h3:visible")).toHaveText(["Sermão atual"]);
  await expect(page.locator("#libTabs [role=tab]:visible")).toHaveText(["Biblioteca", "Computador", "Google Drive"]);
  await expect(page.locator("#libCurrentTitle")).toHaveText("Sem área VIP na casa do Rei");
  await expect(page.locator("#libCurrentExample")).toHaveText("Sermão de exemplo");
  await expect(page.locator("#libCurrentExample")).toBeVisible();
  await expect(page.locator("#libCurrentDirty")).toBeHidden();
  await expect(page.locator("#btnLibSave")).toHaveText("Salvar na biblioteca");
  await expect(page.locator("#btnLibExport")).toHaveText("Salvar arquivo no computador");
  await expect(page.locator("#btnLoadExample")).toHaveText("Carregar sermão de exemplo");
  await page.locator("#tabComputer").click();
  await expect(page.locator("#btnLibOpen")).toHaveText("Abrir arquivo");
  await page.locator("#tabLocal").click();
  await expect(page.locator("#libNew")).toHaveCount(0);
  await expect(status(page)).toHaveAttribute("role", "status");
  await expect(page.locator("#libraryImportResult")).toHaveAttribute("aria-live", "polite");
  await expect(page.locator("#libraryEmpty")).toHaveText("Nenhum sermão salvo ainda.");
  await expect(page.locator("#libraryList li")).toHaveCount(0);
});

test("[N-11.1] a user's own sermon is not labeled as the example; unsaved changes are flagged", async ({ page }) => {
  await openLibrary(page, { sermon: sermonA(), dirty: true });
  await expect(page.locator("#libCurrentTitle")).toHaveText("Estudo A");
  await expect(page.locator("#libCurrentExample")).toBeHidden();
  await expect(page.locator("#libCurrentDirty")).toBeVisible();
  await expect(page.locator("#libCurrentDirty")).toHaveText("Alterações não salvas");
});

test("[N-11.1] saving adds the entry (name, passage, date, current marker) and clears the unsaved mark", async ({ page }) => {
  await openLibrary(page, { sermon: sermonA(), dirty: true, clock: true });
  await page.locator("#btnLibSave").click();
  await expect(status(page)).toHaveText("Sermão salvo na biblioteca.");
  await expect(page.locator("#libCurrentDirty")).toBeHidden();
  await expect(page.locator("#libraryEmpty")).toBeHidden();
  const row = itemOf(page, "estudo-a");
  await expect(row.locator(".lib-name")).toHaveText("Estudo A");
  await expect(row.locator(".lib-meta")).toHaveText("Sl 1 · salvo em 01/03/2026 15:00");
  await expect(row.locator(".lib-current")).toHaveText("(atual)");
  await expect(row.getByRole("button", { name: "Abrir Estudo A", exact: true })).toHaveText("Abrir");
  await expect(row.getByRole("button", { name: "Renomear Estudo A", exact: true })).toHaveText("Renomear");
  await expect(row.getByRole("button", { name: "Excluir Estudo A", exact: true })).toHaveText("Excluir");
  expect((await workingCopy(page)).dirty).toBe(false);
  expect((await readKey(page, "pulpito-app:library")).entries).toHaveLength(1);
});

test("[N-11.1] an entry without a passage shows only the date; saving again updates the same entry", async ({ page }) => {
  await openLibrary(page, { sermon: sermon({ id: "sem-passagem", title: "Sem passagem", passage: "" }), clock: true });
  await page.locator("#btnLibSave").click();
  await expect(itemOf(page, "sem-passagem").locator(".lib-meta")).toHaveText("salvo em 01/03/2026 15:00");
  await page.locator("#btnLibSave").click();
  await expect(page.locator("#libraryList li")).toHaveCount(1);
});

test("[N-3.5][N-11.1] saving the example is refused with the explanation", async ({ page }) => {
  await openLibrary(page);
  await page.locator("#btnLibSave").click();
  await expect(status(page)).toHaveText("O sermão de exemplo está sempre disponível e não precisa ser salvo. Edite-o para criar a sua cópia.");
  await expect(page.locator("#libraryEmpty")).toBeVisible();
  expect(await readKey(page, "pulpito-app:library")).toBeNull();
});

test("[N-11.1] the list is ordered by date, newest first, and marks only the current sermon", async ({ page }) => {
  await openLibrary(page, { sermon: sermonB(), seed: { "pulpito-app:library": LIB() } });
  await expect(page.locator("#libraryList li.lib-item")).toHaveCount(2);
  expect(await page.locator("#libraryList li.lib-item").evaluateAll((els) => els.map((e) => e.dataset.id))).toEqual(["estudo-a", "estudo-b"]);
  await expect(itemOf(page, "estudo-b").locator(".lib-current")).toBeVisible();
  await expect(itemOf(page, "estudo-a").locator(".lib-current")).toHaveCount(0);
  await expect(itemOf(page, "estudo-a").locator(".lib-meta")).toHaveText("Sl 1 · salvo em 02/02/2026 07:00");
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
  await expect(page.locator("#libCurrentTitle")).toHaveText("Estudo B");
  await expect(itemOf(page, "estudo-b").locator(".lib-current")).toBeVisible();
});

test("[N-11.1] renaming: the prompt offers the current name; the new name, an empty name and a cancel", async ({ page }) => {
  await openLibrary(page, { sermon: sermonB(), seed: { "pulpito-app:library": LIB() } });
  const rename = page.getByRole("button", { name: "Renomear Estudo A", exact: true });

  const asked = answerNextDialog(page, "accept", "Nome novo");
  await rename.click();
  const info = await asked;
  expect(info.type).toBe("prompt");
  expect(info.message).toBe("Novo nome para “Estudo A”:");
  expect(info.defaultValue).toBe("Estudo A");
  await expect(status(page)).toHaveText("Nome alterado.");
  await expect(itemOf(page, "estudo-a").locator(".lib-name")).toHaveText("Nome novo");
  await expect(page.getByRole("button", { name: "Abrir Nome novo", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Excluir Nome novo", exact: true })).toBeVisible();
  expect((await readKey(page, "pulpito-app:library")).entries.find((e) => e.id === "estudo-a")).toMatchObject({ name: "Nome novo" });
  expect((await readKey(page, "pulpito-app:library")).entries.find((e) => e.id === "estudo-a").sermon.title, "only the entry name changes").toBe("Estudo A");

  const empty = answerNextDialog(page, "accept", "   ");
  await page.getByRole("button", { name: "Renomear Nome novo", exact: true }).click();
  expect((await empty).defaultValue).toBe("Nome novo");
  await expect(status(page)).toHaveText("O nome não pode ficar vazio.");
  await expect(itemOf(page, "estudo-a").locator(".lib-name")).toHaveText("Nome novo");

  await go(page, "#/biblioteca");
  const cancelled = answerNextDialog(page, "dismiss");
  await page.getByRole("button", { name: "Renomear Nome novo", exact: true }).click();
  await cancelled;
  await expect(itemOf(page, "estudo-a").locator(".lib-name")).toHaveText("Nome novo");
  await expect(status(page)).not.toHaveText("Nome alterado.");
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
  const del = page.getByRole("button", { name: "Excluir Estudo A", exact: true });
  const dismissed = answerNextDialog(page, "dismiss");
  await del.click();
  expect((await dismissed).message).toBe("Excluir “Estudo A” da biblioteca? Esta ação não pode ser desfeita.");
  await expect(itemOf(page, "estudo-a")).toHaveCount(1);
  expect(await readKey(page, "pulpito:estudo-a")).not.toBeNull();

  const accepted = answerNextDialog(page, "accept");
  await del.click();
  await accepted;
  await expect(status(page)).toHaveText("“Estudo A” foi excluído da biblioteca.");
  await expect(itemOf(page, "estudo-a")).toHaveCount(0);
  await expect(itemOf(page, "estudo-b")).toHaveCount(1);
  expect(await rawKey(page, "pulpito:estudo-a")).toBeNull();
  expect(await rawKey(page, "pulpito:estudo-a:leitura")).toBeNull();
  expect(await rawKey(page, "pulpito:estudo-b")).not.toBeNull();
  await expect(page.locator("#libCurrentDirty")).toBeHidden();
});

test("[N-11.3][N-11.4] deleting the saved copy of the current sermon marks it as unsaved again and keeps its stored data", async ({ page }) => {
  await openLibrary(page, {
    sermon: sermonB(),
    seed: { "pulpito-app:library": LIB(), "pulpito:estudo-b": sessionState({ i: 2, started: true }) },
  });
  await expect(page.locator("#libCurrentDirty")).toBeHidden();
  const accepted = answerNextDialog(page, "accept");
  await page.getByRole("button", { name: "Excluir Estudo B", exact: true }).click();
  await accepted;
  await expect(itemOf(page, "estudo-b")).toHaveCount(0);
  await expect(page.locator("#libCurrentDirty")).toBeVisible();
  expect((await workingCopy(page)).dirty).toBe(true);
  expect(await rawKey(page, "pulpito:estudo-b")).not.toBeNull();
});

test("[N-3.3][N-11.3] Carregar sermão de exemplo goes straight to the labeled example when nothing is unsaved", async ({ page }) => {
  await openLibrary(page, { sermon: sermonA() });
  await page.locator("#btnLoadExample").click();
  await expect(body(page)).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#exampleBadge")).toHaveText("Sermão de exemplo");
  await expect(page.locator("#stage .capa h1.titulo")).toHaveText("Sem área VIP na casa do Rei");
  expect((await workingCopy(page)).sermon.id).toBe("sermao-exemplo");
});

test("[N-3.3][N-11.3][N-11.4][H-2.3] loading the example or an entry while unsaved asks MSG_UNSAVED; dismissing changes nothing", async ({ page }) => {
  await openLibrary(page, { sermon: sermonA(), dirty: true, seed: { "pulpito-app:library": library(entry(sermonB(), "Estudo B", B_AT)) } });

  const first = answerNextDialog(page, "dismiss");
  await page.locator("#btnLoadExample").click();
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
  await page.locator("#btnLibSave").click();
  await expect(status(page)).toHaveText(
    "Não foi possível salvar na biblioteca: o armazenamento do navegador está cheio ou indisponível. Use “Salvar arquivo” para guardar um arquivo."
  );
  await expect(page.locator("#libCurrentDirty")).toBeVisible();
  await expect(page.locator("#libraryList li")).toHaveCount(0);
  expect((await workingCopy(page)).dirty).toBe(true);
});

test("[N-11.1][N-5.3] a saved sermon and an imported one with the same id never share a library slot", async ({ page }) => {
  await openApp(page);
  await importText(page, fixtureText("collision-a.json"));
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await go(page, "#/biblioteca");
  await page.locator("#btnLibSave").click();
  await importText(page, fixtureText("collision-b.json"));
  // The id collision is a warning, so the import stays on the prompt page to show it.
  await expect(page.locator("#jsonResult ul.import-issues.warnings")).toBeVisible();
  await go(page, "#/biblioteca");
  await page.locator("#btnLibSave").click();
  expect(await page.locator("#libraryList li.lib-item").evaluateAll((els) => els.map((e) => e.dataset.id).sort())).toEqual(["mesmo-id", "mesmo-id-2"]);
});

// ---------------------------------------------------------------------------
// 14.4 Rename and delete report write failures
// ---------------------------------------------------------------------------

const MSG_LIBRARY_WRITE_FAILED =
  "Não foi possível alterar a biblioteca: o armazenamento do navegador está cheio ou indisponível. Nada foi mudado.";

for (const [label, errorName] of [["quota", "QuotaExceededError"], ["unavailable", "SecurityError"]]) {
  test(`[14.4][N-12.3][N-11.1] a failed rename (${label}) shows the write-failed message, keeps the name and the entry; once writes work it succeeds`, async ({ page }) => {
    await openLibrary(page, { sermon: sermonB(), seed: { "pulpito-app:library": LIB() } });
    const before = await rawKey(page, "pulpito-app:library");
    await failWrites(page, "pulpito-app:library", errorName);

    const asked = answerNextDialog(page, "accept", "Nome que não cabe");
    await page.getByRole("button", { name: "Renomear Estudo A", exact: true }).click();
    await asked;
    await expect(status(page)).toHaveText(MSG_LIBRARY_WRITE_FAILED);
    await expect(status(page)).not.toHaveText("Nome alterado.");
    await expect(itemOf(page, "estudo-a").locator(".lib-name")).toHaveText("Estudo A");
    await expect(itemOf(page, "estudo-a")).toHaveCount(1);
    expect(await rawKey(page, "pulpito-app:library")).toBe(before);

    await restoreWrites(page);
    const again = answerNextDialog(page, "accept", "Nome que cabe");
    await page.getByRole("button", { name: "Renomear Estudo A", exact: true }).click();
    await again;
    await expect(status(page)).toHaveText("Nome alterado.");
    await expect(itemOf(page, "estudo-a").locator(".lib-name")).toHaveText("Nome que cabe");
  });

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

    const accepted = answerNextDialog(page, "accept");
    await page.getByRole("button", { name: "Excluir Estudo A", exact: true }).click();
    expect((await accepted).message).toBe("Excluir “Estudo A” da biblioteca? Esta ação não pode ser desfeita.");
    await expect(status(page)).toHaveText(MSG_LIBRARY_WRITE_FAILED);
    await expect(itemOf(page, "estudo-a")).toHaveCount(1);
    await expect(itemOf(page, "estudo-b")).toHaveCount(1);
    expect(await rawKey(page, "pulpito-app:library")).toBe(before);
    expect(await rawKey(page, "pulpito:estudo-a")).not.toBeNull();
    expect(await rawKey(page, "pulpito:estudo-a:leitura")).not.toBeNull();

    await restoreWrites(page);
    const again = answerNextDialog(page, "accept");
    await page.getByRole("button", { name: "Excluir Estudo A", exact: true }).click();
    await again;
    await expect(status(page)).toHaveText("“Estudo A” foi excluído da biblioteca.");
    await expect(itemOf(page, "estudo-a")).toHaveCount(0);
    expect(await rawKey(page, "pulpito:estudo-a")).toBeNull();
    expect(await rawKey(page, "pulpito:estudo-a:leitura")).toBeNull();
  });
}

test("[14.4] deleting the current sermon's entry with a failed write does not mark the sermon unsaved", async ({ page }) => {
  await openLibrary(page, { sermon: sermonB(), seed: { "pulpito-app:library": LIB() } });
  await failWrites(page, "pulpito-app:library");
  const accepted = answerNextDialog(page, "accept");
  await page.getByRole("button", { name: "Excluir Estudo B", exact: true }).click();
  await accepted;
  await expect(status(page)).toHaveText(MSG_LIBRARY_WRITE_FAILED);
  await expect(itemOf(page, "estudo-b")).toHaveCount(1);
  await expect(page.locator("#libCurrentDirty")).toBeHidden();
  expect((await workingCopy(page)).dirty).toBe(false);
});

test("[14.4] the empty-name message is shown only for an empty name, never for a write failure", async ({ page }) => {
  await openLibrary(page, { sermon: sermonB(), seed: { "pulpito-app:library": LIB() } });
  const empty = answerNextDialog(page, "accept", "   ");
  await page.getByRole("button", { name: "Renomear Estudo A", exact: true }).click();
  await empty;
  await expect(status(page)).toHaveText("O nome não pode ficar vazio.");

  await failWrites(page, "pulpito-app:library");
  const named = answerNextDialog(page, "accept", "Algum nome");
  await page.getByRole("button", { name: "Renomear Estudo A", exact: true }).click();
  await named;
  await expect(status(page)).toHaveText(MSG_LIBRARY_WRITE_FAILED);
  await expect(status(page)).not.toContainText("vazio");
});

// ---------------------------------------------------------------------------
// 14.16 Invalid saved dates
// ---------------------------------------------------------------------------

test("[14.16][N-11.1] an entry whose savedAt is not a valid date omits 'salvo em …' and never shows NaN", async ({ page }) => {
  const bad = entry(sermonA(), "Estudo A", "isto não é uma data");
  const empty = entry(sermon({ id: "sem-passagem", title: "Sem passagem", passage: "", slides: [cover(), item("X1")] }), "Sem passagem", "ontem");
  const good = entry(sermonB(), "Estudo B", B_AT);
  await openLibrary(page, { seed: { "pulpito-app:library": library(bad, empty, good) } });
  await expect(page.locator("#libraryList li.lib-item")).toHaveCount(3);
  await expect(itemOf(page, "estudo-a").locator(".lib-meta")).toHaveText("Sl 1");
  await expect(itemOf(page, "sem-passagem").locator(".lib-meta")).toHaveText("");
  await expect(itemOf(page, "estudo-b").locator(".lib-meta")).toHaveText("Sl 2 · salvo em 01/02/2026 07:00");
  await expect(page.locator("#libraryPanel")).not.toContainText("NaN");
  await expect(page.locator("#libraryPanel")).not.toContainText("Invalid");
  await expect(itemOf(page, "estudo-a").locator(".lib-meta")).not.toContainText("salvo em");
});
