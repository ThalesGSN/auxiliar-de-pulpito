const { test, expect } = require("@playwright/test");
const { openApp, go } = require("./helpers/app");

const buildPrompt = (page, opts) => page.evaluate(async (o) => (await import(new URL("js/core/index.js", document.baseURI).href)).core.buildPrompt(o), opts);
const text = (page) => page.locator("#promptText");
const hint = (page) => page.locator("#promptMinutesHint");

const INTRO = "Use qualquer chatbot de IA para transformar o seu sermão em slides. É só seguir estes passos:";
const STEPS = [
  "Copie o prompt abaixo.",
  "Cole o prompt no seu chatbot preferido.",
  "Anexe o PDF do seu sermão, ou cole o texto dele logo depois do prompt, e envie.",
  "Copie o JSON que o chatbot gerar.",
  "Cole aqui embaixo a resposta do chatbot e toque em “Gerar slides”.",
];
const PRIVACY =
  "Este app não envia o seu sermão para lugar nenhum. O texto só vai para o chatbot que você escolher, quando você mesmo colar lá.";
const HINT_EMPTY = "Deixe em branco para o chatbot estimar o tempo de cada slide.";
const HINT_INVALID = "Use um número inteiro de 1 a 240, ou deixe em branco.";
const COPIED = "Prompt copiado. Agora cole no seu chatbot preferido e anexe o PDF do sermão (ou cole o texto dele logo depois).";
const COPY_FAILED = "Não foi possível copiar automaticamente. O prompt foi selecionado: copie-o manualmente.";

test("[N-4.1][N-4.2][N-1.6] the prompt page: texts, fields and the live prompt", { tag: ["@mobile"] }, async ({ page }) => {
  await page.goto("/app/index.html#/prompt");
  await expect(page.locator("#promptHeading")).toHaveText("Gerar slides com IA");
  await expect(page.locator("#promptIntro")).toHaveText(INTRO);
  await expect(page.locator("#promptPrivacy")).toHaveText(PRIVACY);
  await expect(page.locator("#promptSteps li")).toHaveText(STEPS);
  await expect(page.locator("#promptChatbotSteps li")).toHaveText(STEPS.slice(1, 4));
  await expect(page.locator("#view-prompt h2")).toHaveText(["Passo 1 · Copie o prompt", "Passo 5 · Cole a resposta do chatbot aqui"]);

  const minutes = page.getByLabel("Duração total desejada, em minutos (opcional)");
  await expect(minutes).toHaveAttribute("id", "promptMinutes");
  for (const [attr, value] of [["type", "number"], ["min", "1"], ["max", "240"], ["step", "1"], ["inputmode", "numeric"]]) {
    await expect(minutes).toHaveAttribute(attr, value);
  }
  await expect(hint(page)).toHaveText(HINT_EMPTY);
  await expect(hint(page)).toHaveAttribute("aria-live", "polite");

  await expect(page.getByLabel("Prompt", { exact: true })).toHaveAttribute("id", "promptText");
  await expect(text(page)).toHaveAttribute("readonly", "");
  const expected = await buildPrompt(page, {});
  await expect(text(page)).toHaveValue(expected);
  expect(expected).toContain("cerca de 130 palavras por minuto");

  await expect(page.locator("#btnCopyPrompt")).toHaveText("Copiar prompt");
  await expect(page.locator("#promptCopyStatus")).toHaveAttribute("role", "status");
  await expect(page.getByLabel("Resposta do chatbot (JSON)")).toHaveAttribute("id", "jsonInput");
  for (const [attr, value] of [["spellcheck", "false"], ["autocapitalize", "off"], ["autocomplete", "off"]]) {
    await expect(page.locator("#jsonInput")).toHaveAttribute(attr, value);
  }
  await expect(page.locator("#btnLoadJson")).toHaveText("Gerar slides");
  await expect(page.locator("#promptFileHint")).toHaveText("Também é possível abrir um arquivo .srm salvo no computador em Sermões salvos.");
  const link = page.locator("#promptFileHint a");
  await expect(link).toHaveText("Sermões salvos");
  await expect(link).toHaveAttribute("href", "#/biblioteca");
});

test("[N-4.3] a valid total updates the prompt and the hint; an invalid one falls back to estimating", { tag: ["@mobile"] }, async ({ page }) => {
  await page.goto("/app/index.html#/prompt");
  const minutes = page.locator("#promptMinutes");

  await minutes.fill("30");
  await expect(hint(page)).toHaveText("O chatbot vai distribuir 30 minutos entre os slides.");
  await expect(text(page)).toHaveValue(await buildPrompt(page, { totalMinutes: 30 }));
  const prompt = await text(page).inputValue();
  expect(prompt).toContain("O sermão inteiro deve durar 30 minutos.");
  expect(prompt).toContain('A soma de todos os "minutes" deve ser exatamente 30.');

  for (const bad of ["0", "241", "2.5", "-4"]) {
    await minutes.fill(bad);
    await expect(hint(page), bad).toHaveText(HINT_INVALID);
    await expect(text(page), bad).toHaveValue(await buildPrompt(page, {}));
  }

  await minutes.fill("45");
  await expect(hint(page)).toHaveText("O chatbot vai distribuir 45 minutos entre os slides.");
  await expect(text(page)).toHaveValue(await buildPrompt(page, { totalMinutes: 45 }));

  await minutes.fill("");
  await expect(hint(page)).toHaveText(HINT_EMPTY);
  await expect(text(page)).toHaveValue(await buildPrompt(page, {}));
});

test("[N-4.4] with clipboard permission the prompt is copied and the status says so", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/app/index.html#/prompt");
  await page.locator("#promptMinutes").fill("20");
  await expect(hint(page)).toHaveText("O chatbot vai distribuir 20 minutos entre os slides.");
  await page.locator("#btnCopyPrompt").click();
  await expect(page.locator("#promptCopyStatus")).toHaveText(COPIED);
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  expect(clipboard).toBe(await text(page).inputValue());
  expect(clipboard).toContain("O sermão inteiro deve durar 20 minutos.");
});

test("[N-4.4] when the Clipboard API rejects, the fallback selects the prompt and runs execCommand('copy'); success is reported", async ({ page }) => {
  await page.addInitScript(() => {
    window.__copies = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("blocked")) } });
    document.execCommand = (cmd) => {
      const ta = document.getElementById("promptText");
      window.__copies.push({ cmd, start: ta.selectionStart, end: ta.selectionEnd, length: ta.value.length });
      return true;
    };
  });
  await page.goto("/app/index.html#/prompt");
  await page.locator("#btnCopyPrompt").click();
  await expect(page.locator("#promptCopyStatus")).toHaveText(COPIED);
  const calls = await page.evaluate(() => window.__copies);
  expect(calls).toHaveLength(1);
  expect(calls[0].cmd).toBe("copy");
  expect(calls[0].start).toBe(0);
  expect(calls[0].end).toBe(calls[0].length);
  expect(calls[0].length).toBeGreaterThan(1000);
});

test("[N-4.4] when the Clipboard API is absent the fallback is used as well", async ({ page }) => {
  await page.addInitScript(() => {
    window.__copies = 0;
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    document.execCommand = () => {
      window.__copies += 1;
      return true;
    };
  });
  await page.goto("/app/index.html#/prompt");
  await page.locator("#btnCopyPrompt").click();
  await expect(page.locator("#promptCopyStatus")).toHaveText(COPIED);
  expect(await page.evaluate(() => window.__copies)).toBe(1);
});

test("[N-4.4][N-14.3] when copying fails the status says so and the whole prompt is selected and focused", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("blocked")) } });
    document.execCommand = () => false;
  });
  await page.goto("/app/index.html#/prompt");
  await page.locator("#btnCopyPrompt").click();
  await expect(page.locator("#promptCopyStatus")).toHaveText(COPY_FAILED);
  await expect(text(page)).toBeFocused();
  const selection = await text(page).evaluate((el) => ({ start: el.selectionStart, end: el.selectionEnd, length: el.value.length }));
  expect(selection.start).toBe(0);
  expect(selection.end).toBe(selection.length);
});

test("[N-4.1] the prompt page is reachable from the new sermon page and shows the same prompt", async ({ page }) => {
  await openApp(page, { hash: "#/novo" });
  await expect(page.locator("#linkPrompt")).toHaveCount(0);
  await expect(page.locator("#newPrompt")).toHaveText("Gerar slides do sermão com IA");
  await page.locator("#newPrompt").click();
  await expect(page.locator("body")).toHaveAttribute("data-view", "prompt");
  await expect(text(page)).toHaveValue(await buildPrompt(page, {}));
  await go(page, "#/");
});

test("[N-4.5] the open-in-chatbot buttons copy the prompt and open the chatbot prefilled (never sending it)", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/app/index.html#/prompt");
  await page.evaluate(() => { window.__opened = []; window.open = (...args) => { window.__opened.push(args); return null; }; });
  for (const [id, host, path] of [["#btnOpenClaude", "claude.ai", "/new"], ["#btnOpenChatgpt", "chatgpt.com", "/"], ["#btnOpenCopilot", "copilot.microsoft.com", "/"]]) {
    await page.evaluate(() => { window.__opened.length = 0; });
    await page.locator(id).click();
    await expect.poll(() => page.evaluate(() => window.__opened.length)).toBe(1);
    const [url, target, features] = await page.evaluate(() => window.__opened[0]);
    const parsed = new URL(url);
    expect(parsed.hostname).toBe(host);
    expect(parsed.pathname).toBe(path);
    expect(parsed.searchParams.get("q")).toBe(await text(page).inputValue());
    expect(target).toBe("_blank");
    expect(features).toContain("noopener");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await text(page).inputValue());
    await expect(page.locator("#promptCopyStatus")).toHaveText("Prompt copiado e chatbot aberto com ele já preenchido. Confira e envie.");
  }
});
