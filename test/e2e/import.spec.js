const { test, expect } = require("@playwright/test");
const { openApp, importText, go, workingCopy, answerNextDialog, readKey, trackErrors, failWrites, restoreWrites, KEYS } = require("./helpers/app");
const { fixtureText, fixtureJson, promptExampleText } = require("./helpers/fixtures");
const { sermon } = require("./helpers/sermons");

const result = (page) => page.locator("#jsonResult");
const summary = (page) => result(page).locator("p.import-summary");
const errorItems = (page) => result(page).locator("ul.import-issues.errors li");
const warningItems = (page) => result(page).locator("ul.import-issues.warnings li");
const ERROR_SUMMARY = "Não foi possível carregar o sermão. Corrija os itens abaixo e tente de novo.";

test("[N-5.1] the example from the prompt loads: summary, then straight to the presentation with the new sermon on the cover", { tag: ["@mobile"] }, async ({ page }) => {
  await openApp(page);
  await importText(page, promptExampleText());
  await expect(result(page)).toHaveAttribute("data-state", "success");
  await expect(result(page)).toHaveAttribute("aria-live", "polite");
  await expect(summary(page)).toHaveText("Sermão “O Bom Pastor” carregado com 4 slides.");
  await expect(result(page).locator(".import-issues")).toHaveCount(0);
  await expect(page.locator("#jsonInput")).toHaveValue(promptExampleText());

  // A clean import goes straight to the presentation, without a click on the go button.
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#stage .capa h1.titulo")).toHaveText("O Bom Pastor");
  await expect(page.locator("#stage .capa .rotulo")).toHaveText("João 10.11-18 · Tempo estimado: 12 min");
  await expect(page.locator("#exampleBadge")).toHaveCount(0);
});

test("[N-5.1] a single slide is reported as 1 slide", async ({ page }) => {
  await openApp(page);
  await importText(page, fixtureText("no-label.json"));
  await expect(summary(page)).toHaveText("Sermão “Sermão sem rótulo” carregado com 1 slide.");
});

test("[N-2.6] chatbot-output.txt (prose, a fenced block and a stray brace) loads", async ({ page }) => {
  await openApp(page);
  await importText(page, fixtureText("chatbot-output.txt"));
  await expect(result(page)).toHaveAttribute("data-state", "success");
  await expect(summary(page)).toHaveText("Sermão “O Bom Pastor” carregado com 4 slides.");
  expect((await workingCopy(page)).sermon.id).toBe("o-bom-pastor");
});

test("[N-5.2][N-2.5] invalid-syntax.txt gives one error with line and column; the working copy is unchanged", async ({ page }) => {
  await openApp(page);
  const before = await workingCopy(page);
  await importText(page, fixtureText("invalid-syntax.txt"));
  await expect(result(page)).toHaveAttribute("data-state", "error");
  await expect(summary(page)).toHaveText(ERROR_SUMMARY);
  await expect(errorItems(page)).toHaveText(["JSON inválido na linha 3, coluna 3: caractere inesperado “\"”."]);
  await expect(result(page).locator("button.import-go")).toHaveCount(0);
  expect(await workingCopy(page)).toEqual(before);
  await expect(page.locator("#jsonInput")).toHaveValue(fixtureText("invalid-syntax.txt"));
  await go(page, "#/");
  await expect(page.locator("#stage .capa h1.titulo")).toHaveText("Sem área VIP na casa do Rei");
});

test("[N-5.2][N-2.5] invalid-schema.json lists the four exact messages, in order", async ({ page }) => {
  await openApp(page);
  await importText(page, fixtureText("invalid-schema.json"));
  await expect(result(page)).toHaveAttribute("data-state", "error");
  await expect(errorItems(page)).toHaveText([
    'Campo "title": é obrigatório.',
    'Slide 2 (“Ok”), campo "points[1]": deve ser um texto (recebido: número).',
    'Slide 3, campo "type": deve ser um texto (recebido: número).',
    'Slide 4 (“Tempo”), campo "minutes": deve estar entre 0 e 600 (recebido: -1).',
  ]);
});

test("[N-5.2] blank input and text without an object give a single clear error", async ({ page }) => {
  await openApp(page);
  await importText(page, "   ");
  await expect(errorItems(page)).toHaveText(["Nada para carregar: cole o JSON gerado pelo chatbot."]);
  await importText(page, "sem json aqui");
  await expect(errorItems(page)).toHaveText(["Não encontrei um objeto JSON no texto: ele deve começar com { e terminar com }."]);
  await importText(page, '{"schemaVersion": 2, "title": "T", "slides": []}');
  await expect(errorItems(page)).toHaveText(['Campo "schemaVersion": a versão 2 não é suportada; este app lê a versão 1.']);
});

test("[N-5.2][N-2.4] more than 50 errors are capped, with a final line counting the rest", async ({ page }) => {
  const slides = [{ type: "cover" }, ...Array.from({ length: 60 }, () => ({ type: 5, title: "x" }))];
  await openApp(page);
  await importText(page, JSON.stringify({ schemaVersion: 1, id: "t", title: "T", slides }));
  await expect(errorItems(page)).toHaveCount(51);
  await expect(errorItems(page).last()).toHaveText("… e mais 10 erros.");
});

test("[N-5.1][N-2.2] warnings.json loads with its nine warnings and three slides", async ({ page }) => {
  await openApp(page);
  await importText(page, fixtureText("warnings.json"));
  await expect(result(page)).toHaveAttribute("data-state", "success");
  await expect(summary(page)).toHaveText("Sermão “Avisos” carregado com 3 slides.");
  await expect(result(page).locator("p.import-warnings-title")).toHaveText("Avisos:");
  const shown = await warningItems(page).allTextContents();
  expect(shown).toHaveLength(9);
  expect(new Set(shown.map((s) => s.trim()))).toEqual(
    new Set([
      'Campo "schemaVersion": ausente; foi considerada a versão 1.',
      'Campo "id": ausente ou inválido; foi usado "avisos".',
      'Slide 1 (“Sem capa”), campo "minutes": o texto "2,5" foi convertido para o número 2.5.',
      'Slide 1 (“Sem capa”), campo "points": tem 4 lembretes; o recomendado é no máximo 3.',
      'Slide 1 (“Sem capa”), campo "detials": desconhecido; foi ignorado.',
      'Slide 2 (“Sem tipo”), campo "type": ausente; foi considerado "item".',
      "Slide 3: capa fora da primeira posição; foi removida.",
      'Slide 4 (“Tipo estranho”), campo "type": "secao" não é um tipo conhecido; foi considerado "item".',
      'Campo "slides": o primeiro slide não era a capa; uma capa foi adicionada no início.',
    ])
  );
  await expect(result(page).locator("button.import-go")).toHaveText("Ir para a apresentação");
  const stored = (await workingCopy(page)).sermon;
  expect(stored.id).toBe("avisos");
  expect(stored.slides).toHaveLength(4);
});

test("[N-5.2] more than 50 warnings are capped, with a final line counting the rest", async ({ page }) => {
  const slides = [{ type: "cover" }, ...Array.from({ length: 60 }, () => ({ type: "zz", title: "x" }))];
  await openApp(page);
  await importText(page, JSON.stringify({ schemaVersion: 1, id: "t", title: "T", slides }));
  await expect(result(page)).toHaveAttribute("data-state", "success");
  await expect(warningItems(page)).toHaveCount(51);
  await expect(warningItems(page).last()).toHaveText("… e mais 10 avisos.");
});

test("[N-13.1][N-13.2] malicious.json: every payload is shown as literal text; nothing executes or pollutes", async ({ page }) => {
  const errors = trackErrors(page);
  await openApp(page);
  await importText(page, fixtureText("malicious.json"));
  await expect(result(page)).toHaveAttribute("data-state", "success");
  await expect(summary(page)).toContainText("<script>window.__xss=1</script>");
  await expect(result(page)).toContainText("__proto__");
  await expect(result(page)).toContainText("constructor");
  const stored = (await workingCopy(page)).sermon;
  expect(stored.id).toBe("img-src-x-onerror-window-xss-1");

  await result(page).locator("button.import-go").click();
  const cover = page.locator("#stage .capa");
  await expect(cover.locator("h1.titulo")).toHaveText("<script>window.__xss=1</script>");
  await expect(cover.locator(".rotulo")).toContainText("<img src=x onerror=window.__xss=1>");

  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#count")).toHaveText("1 / 2");
  await expect(page.locator("#stage h1.titulo strong")).toHaveText("<img src=x onerror=window.__xss=1>");
  await expect(page.locator("#stage .rotulo")).toHaveText("<b>x</b>");
  await expect(page.locator("#stage ul.topicos li em")).toHaveText("<script>window.__xss=1</script>");
  await expect(page.locator("#panelBody h3")).toHaveText("<h1>x</h1>");
  await expect(page.locator("#panelBody p")).toHaveText("<a href=javascript:window.__xss=1>link</a>");
  await expect(page.locator("#stage h1")).toHaveCount(1);
  for (const container of ["#stage", "#panelBody"]) {
    await expect(page.locator(`${container} :is(img, script, iframe, svg, a, b)`), container).toHaveCount(0);
  }

  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#count")).toHaveText("2 / 2");
  await expect(page.locator("#stage .leitura h1.titulo")).toContainText("</h1><svg onload=window.__xss=1>");
  await expect(page.locator("#stage .leitura .versao")).toHaveText("<b>NAA</b>");
  await expect(page.locator("#texto")).toHaveText("1<iframe srcdoc=x></iframe>");
  await expect(page.locator("#stage h1")).toHaveCount(1);
  await expect(page.locator("#stage :is(img, script, iframe, svg, a, b)")).toHaveCount(0);

  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  expect(await page.evaluate(() => ({}).polluted)).toBeUndefined();
  expect(await page.evaluate(() => Object.prototype.polluted)).toBeUndefined();
  errors.assertNone();
});

test("[N-5.3] a different sermon with a repeated id is renamed with a warning; the same sermon keeps its id", async ({ page }) => {
  await openApp(page);
  await importText(page, fixtureText("collision-a.json"));
  await expect(summary(page)).toHaveText("Sermão “Sermão A” carregado com 1 slide.");
  expect((await workingCopy(page)).sermon.id).toBe("mesmo-id");
  await go(page, "#/biblioteca");
  await page.locator("#btnLibSave").click();
  await expect(page.locator("#libraryStatus")).toHaveText("Sermão salvo na biblioteca.");

  await importText(page, fixtureText("collision-b.json"));
  await expect(result(page)).toHaveAttribute("data-state", "success");
  await expect(summary(page)).toHaveText("Sermão “Sermão B” carregado com 1 slide.");
  await expect(warningItems(page)).toHaveText(['Campo "id": já existe outro sermão com o id "mesmo-id"; este foi carregado como "mesmo-id-2".']);
  const wc = await workingCopy(page);
  expect(wc.sermon.id).toBe("mesmo-id-2");
  expect(wc.sermon.title).toBe("Sermão B");

  await importText(page, fixtureText("collision-a.json"));
  await expect(result(page)).toHaveAttribute("data-state", "success");
  await expect(summary(page)).toHaveText("Sermão “Sermão A” carregado com 1 slide.");
  await expect(result(page).locator("ul.import-issues.warnings")).toHaveCount(0);
  expect((await workingCopy(page)).sermon.id).toBe("mesmo-id");
});

test("[N-5.3][N-3.5][N-12.2] a different sermon that claims the example id is renamed; a renamed id never inherits old session data", async ({ page }) => {
  await openApp(page, { seed: { "pulpito:sermao-exemplo-2": { i: 1, started: true, acc: 5, runSince: null, mark: null, sAcc: {}, pinned: false } } });
  const impostor = { ...fixtureJson("collision-a.json"), id: "sermao-exemplo" };
  await importText(page, JSON.stringify(impostor));
  await expect(warningItems(page)).toHaveText(['Campo "id": já existe outro sermão com o id "sermao-exemplo"; este foi carregado como "sermao-exemplo-2".']);
  expect((await workingCopy(page)).sermon.id).toBe("sermao-exemplo-2");
  const leftover = await readKey(page, "pulpito:sermao-exemplo-2");
  expect(leftover === null || leftover.started === false).toBe(true);
});

test("[N-5.4][N-11.3] with unsaved edits, dismissing the confirm cancels the load; accepting replaces the working copy", async ({ page }) => {
  await openApp(page, { sermon: sermon({ title: "Em edição" }), dirty: true });
  const message =
    "O sermão atual (“Em edição”) tem alterações que não foram salvas na biblioteca nem exportadas. Se continuar, elas serão perdidas. Continuar?";

  const dismissed = answerNextDialog(page, "dismiss");
  await importText(page, promptExampleText());
  expect((await dismissed).message).toBe(message);
  expect((await dismissed).type).toBe("confirm");
  await expect(result(page)).toHaveAttribute("data-state", "cancelled");
  await expect(summary(page)).toHaveText("Carregamento cancelado.");
  let wc = await workingCopy(page);
  expect(wc.sermon.id).toBe("teste-simples");
  expect(wc.dirty).toBe(true);

  const accepted = answerNextDialog(page, "accept");
  await page.locator("#btnLoadJson").click();
  expect((await accepted).message).toBe(message);
  await expect(result(page)).toHaveAttribute("data-state", "success");
  await expect(summary(page)).toHaveText("Sermão “O Bom Pastor” carregado com 4 slides.");
  wc = await workingCopy(page);
  expect(wc.sermon.id).toBe("o-bom-pastor");
  expect(wc.dirty).toBe(false);
});

test("[N-5.4] with no unsaved edits there is no confirm at all", async ({ page }) => {
  await openApp(page);
  let dialogs = 0;
  page.on("dialog", (d) => {
    dialogs += 1;
    d.dismiss();
  });
  await importText(page, promptExampleText());
  await expect(result(page)).toHaveAttribute("data-state", "success");
  expect(dialogs).toBe(0);
});

test("[N-5.1][N-12.1] an imported sermon is the working copy and survives a reload; it is not added to the library", async ({ page }) => {
  await openApp(page);
  await importText(page, promptExampleText());
  await expect(result(page)).toHaveAttribute("data-state", "success");
  await page.reload();
  await go(page, "#/");
  await expect(page.locator("#stage .capa h1.titulo")).toHaveText("O Bom Pastor");
  await go(page, "#/biblioteca");
  await expect(page.locator("#libraryEmpty")).toBeVisible();
  await expect(page.locator("#libraryList li")).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// 14.5 Working-copy write failures are always visible
// ---------------------------------------------------------------------------

const MSG_WORKING_SAVE_FAILED =
  "Atenção: não foi possível guardar as alterações neste navegador. Use “Salvar arquivo” para não perder o trabalho.";

for (const [label, errorName] of [["quota", "QuotaExceededError"], ["unavailable", "SecurityError"]]) {
  test(`[14.5][N-12.3] an import whose working-copy write fails (${label}) still loads, and the warning follows the success line in #jsonResult`, async ({ page }) => {
    await openApp(page);
    await failWrites(page, KEYS.current, errorName);
    await importText(page, promptExampleText());
    await expect(result(page)).toHaveAttribute("data-state", "success");
    await expect(summary(page)).toHaveText("Sermão “O Bom Pastor” carregado com 4 slides.");
    await expect(result(page)).toContainText(MSG_WORKING_SAVE_FAILED);
    const text = await result(page).textContent();
    expect(text.indexOf("carregado com 4 slides.")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf(MSG_WORKING_SAVE_FAILED), "after the success line").toBeGreaterThan(text.indexOf("carregado com 4 slides."));

    await result(page).locator("button.import-go").click();
    await expect(page.locator("#stage .capa h1.titulo")).toHaveText("O Bom Pastor");
  });
}

test("[14.5] when the working-copy write succeeds the import result has no such warning", async ({ page }) => {
  await openApp(page);
  await importText(page, promptExampleText());
  await expect(result(page)).toHaveAttribute("data-state", "success");
  await expect(result(page)).not.toContainText("não foi possível guardar");
});

test("[14.5] the warning is not shown for a refused import (nothing is written) and is gone after a later successful import", async ({ page }) => {
  await openApp(page);
  await failWrites(page, KEYS.current);
  await importText(page, fixtureText("invalid-syntax.txt"));
  await expect(result(page)).toHaveAttribute("data-state", "error");
  await expect(result(page)).not.toContainText("não foi possível guardar");
  await restoreWrites(page);
  await importText(page, promptExampleText());
  await expect(result(page)).toHaveAttribute("data-state", "success");
  await expect(result(page)).not.toContainText("não foi possível guardar");
});
