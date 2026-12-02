"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");
const { fixtureText } = require("./helpers/fixtures");

const C = loadCore();

const FENCE = "`".repeat(3);
const START = "--- INÍCIO DO EXEMPLO ---";
const END = "--- FIM DO EXEMPLO ---";
const FIELD_NAMES = [
  "schemaVersion", "id", "title", "passage", "reading", "reference", "version", "verses", "slides", "type",
  "cover", "item", "label", "minutes", "points", "details", "items", "text", "paragraphs",
];
const COMMON = [
  START, END, "mesmo idioma do sermão original", "Nunca escreva o texto bíblico de memória",
  "Se nenhum texto de sermão tiver sido fornecido", "Responda com um único objeto JSON válido",
  "sem blocos de código e sem crases", "no máximo 3", "apenas *itálico* e **negrito**",
  ...FIELD_NAMES.map((f) => `"${f}"`),
];
const NO_TOTAL_INPUTS = [undefined, 0, 241, 2.5, "30", null, -3, NaN, Infinity, {}, "abc"];

// PLAN.md 11.2, character for character.
const tempo = (n) =>
  n === undefined
    ? "Estime os minutos de cada slide, exceto a capa, pelo tamanho do que será falado nele: cerca de 130 palavras por minuto; orações curtas costumam levar de 1 a 2 minutos. Use múltiplos de 0.5 (por exemplo 1, 1.5, 2), escritos com ponto decimal."
    : `O sermão inteiro deve durar ${n} minutos. Distribua esse tempo entre os slides, exceto a capa, de acordo com a quantidade de conteúdo falado em cada um; orações curtas costumam levar de 1 a 2 minutos. Use múltiplos de 0.5 (por exemplo 1, 1.5, 2), escritos com ponto decimal. A soma de todos os "minutes" deve ser exatamente ${n}.`;
const conferir = (n) =>
  n === undefined ? '- Todo slide, exceto a capa, tem "minutes".' : `- A soma de todos os "minutes" é exatamente ${n}.`;

function expectedPrompt(n) {
  return fixtureText("prompt-template.txt")
    .replace("{{TEMPO}}", () => tempo(n))
    .replace("{{CONFERIR_TEMPO}}", () => conferir(n))
    .replace("{{EXEMPLO}}", () => JSON.stringify(C.PROMPT_EXAMPLE, null, 2));
}

test("[N-4.1][N-4.2] the prompt without a total equals the PLAN 11.1 template with the 11.2 replacements", () => {
  assert.equal(C.buildPrompt(), expectedPrompt(undefined));
  assert.equal(C.buildPrompt({}), expectedPrompt(undefined));
});

test("[N-4.3] the prompt with a total equals the template with the total placeholders filled", () => {
  for (const n of [1, 30, 45, 240]) assert.equal(C.buildPrompt({ totalMinutes: n }), expectedPrompt(n), String(n));
});

test("[N-4.2] both variants contain the fixed instructions and every field name in quotes", () => {
  for (const prompt of [C.buildPrompt(), C.buildPrompt({ totalMinutes: 30 })]) {
    for (const needle of COMMON) assert.ok(prompt.includes(needle), `missing: ${needle}`);
  }
});

test("[N-4.3] with 30 minutes the prompt states the total and the exact-sum rule", () => {
  const prompt = C.buildPrompt({ totalMinutes: 30 });
  assert.ok(prompt.includes("O sermão inteiro deve durar 30 minutos."));
  assert.ok(prompt.includes('A soma de todos os "minutes" deve ser exatamente 30.'));
  assert.ok(prompt.includes('- A soma de todos os "minutes" é exatamente 30.'));
  assert.ok(!prompt.includes("cerca de 130 palavras por minuto"));
});

test("[N-4.3] without a valid total the prompt asks the chatbot to estimate (0, 241, 2.5, '30', null, undefined, ...)", () => {
  for (const bad of NO_TOTAL_INPUTS) {
    const prompt = C.buildPrompt({ totalMinutes: bad });
    assert.ok(prompt.includes("cerca de 130 palavras por minuto"), String(bad));
    assert.ok(!prompt.includes("deve ser exatamente"), String(bad));
    assert.ok(!prompt.includes("O sermão inteiro deve durar"), String(bad));
    assert.equal(prompt, expectedPrompt(undefined), String(bad));
  }
});

test("[N-4.1] no variant contains three backticks, http, < or >", () => {
  for (const prompt of [C.buildPrompt(), C.buildPrompt({ totalMinutes: 30 }), C.buildPrompt({ totalMinutes: 240 }), C.buildPrompt({ totalMinutes: 0 })]) {
    assert.ok(prompt.length > 1000);
    assert.ok(!prompt.includes(FENCE));
    assert.ok(!prompt.includes("http"));
    assert.ok(!prompt.includes("<"));
    assert.ok(!prompt.includes(">"));
  }
});

test("[N-4.2] the text between the markers is the example JSON, and it loads cleanly", () => {
  for (const prompt of [C.buildPrompt(), C.buildPrompt({ totalMinutes: 30 })]) {
    const a = prompt.indexOf(START);
    const b = prompt.indexOf(END);
    assert.ok(a >= 0 && b > a);
    const between = prompt.slice(a + START.length, b).trim();
    assert.equal(between, JSON.stringify(C.PROMPT_EXAMPLE, null, 2));
    const r = C.readSermonText(between);
    assert.equal(r.ok, true);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.warnings, []);
    assert.deepEqual(r.sermon, C.PROMPT_EXAMPLE);
  }
});

test("[N-4.1] the output ends with the sermon-text line followed by a single newline", () => {
  for (const prompt of [C.buildPrompt(), C.buildPrompt({ totalMinutes: 12 })]) {
    assert.ok(prompt.endsWith("TEXTO DO SERMÃO (logo abaixo desta linha ou em anexo):\n"));
    assert.ok(!prompt.endsWith("\n\n"));
  }
});

test("[N-4.1] buildPrompt is deterministic", () => {
  assert.equal(C.buildPrompt({ totalMinutes: 30 }), C.buildPrompt({ totalMinutes: 30 }));
  assert.equal(C.buildPrompt(), C.buildPrompt());
});

test("the prompt asks for the sermon (pasted or uploaded) when none is provided, in both languages", () => {
  assert.match(C.buildPrompt({ lang: "pt" }), /nem colado nesta mensagem, nem em arquivo anexo.*cole o texto do sermão ou envie o arquivo/);
  assert.match(C.buildPrompt({ lang: "en" }), /neither pasted in this message nor in an attached file.*paste the text of the sermon or upload the file/);
});

test("aiLink: prefilled address for each chatbot, home page when too long, null when unknown", () => {
  const text = "Olá & \"mundo\"\n";
  assert.equal(C.aiLink("claude", text).url, "https://claude.ai/new?q=" + encodeURIComponent(text));
  assert.equal(C.aiLink("chatgpt", text).url, "https://chatgpt.com/?q=" + encodeURIComponent(text));
  assert.equal(C.aiLink("copilot", text).url, "https://copilot.microsoft.com/?q=" + encodeURIComponent(text));
  assert.equal(C.aiLink("claude", text).prefilled, true);
  assert.deepEqual({ ...C.aiLink("chatgpt", "x".repeat(20000)) }, { url: "https://chatgpt.com/", prefilled: false });
  assert.equal(C.aiLink("other", text), null);
});
