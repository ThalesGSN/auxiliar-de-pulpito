"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");
const { fixtureText } = require("./helpers/fixtures");

const C = loadCore();

const HEAD = (line, column) => `JSON inválido na linha ${line}, coluna ${column}: `;
const TXT = {
  end: "o texto terminou antes do fim do JSON",
  smart: "aspas tipográficas (“ ” ‘ ’) não são válidas; use aspas retas (\")",
  single: "aspas simples (') não são válidas; use aspas duplas (\")",
  control: "quebra de linha ou caractere de controle dentro de um texto",
  escape: "sequência de escape inválida",
};

function assertSyntaxError(res, { reason, line, column, offset, message, code = "json-syntax" }) {
  assert.equal(res.ok, false);
  const e = res.error;
  assert.equal(e.level, "error");
  assert.equal(e.code, code);
  assert.equal(e.path, "");
  assert.equal(e.slide, null);
  if (reason !== undefined) assert.equal(e.reason, reason);
  assert.equal(e.line, line, "line");
  assert.equal(e.column, column, "column");
  if (offset !== undefined) assert.equal(e.offset, offset, "offset");
  assert.equal(e.message, message);
}

// Syntax vectors that behave identically in parseJson and extractJson.
const BOTH = [
  {
    id: "J1", text: '{"a": 1,}', reason: "trailing-comma", line: 1, column: 8, offset: 7,
    message: HEAD(1, 8) + "vírgula sobrando antes de “}”.",
  },
  {
    id: "J2", text: '{\n  "title": "X"\n  "slides": []\n}', reason: "unexpected-char", line: 3, column: 3,
    offset: '{\n  "title": "X"\n  "slides": []\n}'.indexOf('"slides"'),
    message: HEAD(3, 3) + "caractere inesperado “\"”.",
  },
  {
    id: "J3", text: "{'title': 'X'}", reason: "single-quote", line: 1, column: 2, offset: 1,
    message: HEAD(1, 2) + TXT.single + ".",
  },
  {
    id: "J4", text: "{“title”: 1}", reason: "smart-quote", line: 1, column: 2, offset: 1,
    message: HEAD(1, 2) + TXT.smart + ".",
  },
  {
    id: "J5", text: '{"title": "a', reason: "unexpected-end", line: 1, column: 13, offset: 12,
    message: HEAD(1, 13) + TXT.end + ".",
  },
  {
    id: "J6", text: '{"a": "x\ny"}', reason: "control-char", line: 1, column: 9, offset: 8,
    message: HEAD(1, 9) + TXT.control + ".",
  },
  {
    id: "J7", text: '{"a": "\\q"}', reason: "invalid-escape", line: 1, column: 8, offset: 7,
    message: HEAD(1, 8) + TXT.escape + ".",
  },
  {
    id: "J8", text: '{"a": tru}', reason: "unexpected-char", line: 1, column: 10, offset: 9,
    message: HEAD(1, 10) + "caractere inesperado “}”.",
  },
  {
    id: "J9", text: '{"a": 01}', reason: "unexpected-char", line: 1, column: 8, offset: 7,
    message: HEAD(1, 8) + "caractere inesperado “1”.",
  },
];

for (const v of BOTH) {
  test(`[N-2.5][N-2.6][N-13.1] ${v.id} parseJson reports ${v.reason} at ${v.line}:${v.column}`, () => {
    assertSyntaxError(C.parseJson(v.text), v);
  });
  test(`[N-2.5][N-2.6][N-13.1] ${v.id} extractJson reports ${v.reason} at ${v.line}:${v.column}`, () => {
    assertSyntaxError(C.extractJson(v.text), v);
  });
}

test("[N-2.5] J10 extractJson ignores prose and stray braces after the value; J10b parseJson does not", () => {
  const text = '{"a":1} fim }';
  const x = C.extractJson(text);
  assert.equal(x.ok, true);
  assert.deepEqual(x.value, { a: 1 });
  assert.equal(x.start, 0);
  assert.equal(x.end, 7);
  assertSyntaxError(C.parseJson(text), {
    reason: "unexpected-char", line: 1, column: 9, offset: 8,
    message: HEAD(1, 9) + "caractere inesperado “f”.",
  });
});

test("[N-13.1] J11 nesting deeper than 32 levels is json-too-deep at the 33rd bracket; 32 levels are fine", () => {
  const deep = '{"a":' + "[".repeat(32) + "]".repeat(32) + "}";
  const expected = { code: "json-too-deep", line: 1, column: 37, offset: 36, message: HEAD(1, 37) + "níveis demais de aninhamento (máximo 32)." };
  assertSyntaxError(C.parseJson(deep), expected);
  assertSyntaxError(C.extractJson(deep), expected);
  const ok = '{"a":' + "[".repeat(31) + "]".repeat(31) + "}";
  assert.equal(C.parseJson(ok).ok, true);
  assert.equal(C.extractJson(ok).ok, true);
});

test("[N-2.6] J12 extractJson takes the object from a fenced block with prose and stray braces around it", () => {
  const text = 'Aqui está:\n```json\n{"title":"T","slides":[]}\n```\nEspero ter ajudado {';
  const r = C.extractJson(text);
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { title: "T", slides: [] });
  assert.equal(r.start, text.indexOf('{"title"'));
  assert.equal(r.end, r.start + '{"title":"T","slides":[]}'.length);
});

test("[N-2.6] J13 the fence wins over braces that appear earlier in the prose", () => {
  const r = C.extractJson('Use {chaves}. ```json\n{"title":"T","slides":[]}\n```');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { title: "T", slides: [] });
});

test("[N-2.6] J14 extractJson finds an object in plain prose", () => {
  const r = C.extractJson('Claro! Aqui está o JSON:\n{"title":"T","slides":[]}\nQualquer dúvida, avise.');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { title: "T", slides: [] });
});

test("[N-2.6][N-2.5] J15 an unclosed fence reports unexpected-end at the end of the text", () => {
  const text = '```json\n{"title": "T"';
  assertSyntaxError(C.extractJson(text), {
    reason: "unexpected-end", line: 2, column: 14, offset: text.length,
    message: HEAD(2, 14) + TXT.end + ".",
  });
  assert.equal(text.length, 21);
});

test("[N-2.4] J16 blank text is json-empty and J17 text without an object is json-not-found", () => {
  for (const [text, code, message] of [
    ["   \n ", "json-empty", "Nada para carregar: cole o JSON gerado pelo chatbot."],
    ["sem json aqui", "json-not-found", "Não encontrei um objeto JSON no texto: ele deve começar com { e terminar com }."],
  ]) {
    const r = C.extractJson(text);
    assert.equal(r.ok, false);
    assert.deepEqual(
      { level: r.error.level, code: r.error.code, path: r.error.path, slide: r.error.slide, message: r.error.message },
      { level: "error", code, path: "", slide: null, message }
    );
  }
});

test("[N-2.6] J18 smart quotes inside strings are fine", () => {
  const text = '{"title": "“Olá”", "slides": []}';
  for (const fn of [C.parseJson, C.extractJson]) {
    const r = fn(text);
    assert.equal(r.ok, true);
    assert.equal(r.value.title, "“Olá”");
  }
});

test("[N-2.6] J19 a leading BOM before the object is accepted by extractJson", () => {
  const r = C.extractJson("﻿" + '{"title":"T","slides":[]}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { title: "T", slides: [] });
});

test("[N-13.1] J20 a __proto__ key becomes an own property and never pollutes", () => {
  const text = '{"__proto__": {"polluted": true}, "title": "T", "slides": []}';
  for (const fn of [C.parseJson, C.extractJson]) {
    const r = fn(text);
    assert.equal(r.ok, true);
    assert.equal(Object.getPrototypeOf(r.value), Object.prototype);
    assert.ok(Object.prototype.hasOwnProperty.call(r.value, "__proto__"), "own __proto__ key");
    assert.deepEqual(Object.getOwnPropertyDescriptor(r.value, "__proto__").value, { polluted: true });
    assert.equal(r.value.polluted, undefined);
    assert.equal(({}).polluted, undefined);
    assert.equal(Object.getPrototypeOf(Object.getOwnPropertyDescriptor(r.value, "__proto__").value), Object.prototype);
  }
});

test("[N-2.6] J21 unicode escapes and surrogate pairs decode", () => {
  const text = '{"t":"\\u00e1\\ud83d\\ude00"}';
  for (const fn of [C.parseJson, C.extractJson]) {
    const r = fn(text);
    assert.equal(r.ok, true);
    assert.equal(r.value.t, "á😀");
  }
});

test("[N-2.5] parseJson: empty and whitespace-only text is unexpected-end at text.length", () => {
  assertSyntaxError(C.parseJson(""), { reason: "unexpected-end", line: 1, column: 1, offset: 0, message: HEAD(1, 1) + TXT.end + "." });
  assertSyntaxError(C.parseJson("  \n "), { reason: "unexpected-end", line: 2, column: 2, offset: 4, message: HEAD(2, 2) + TXT.end + "." });
});

test("[N-2.5] parseJson accepts any top-level JSON value surrounded by JSON whitespace", () => {
  assert.deepEqual(C.parseJson(" \t\r\n[1, 2]\n").value, [1, 2]);
  assert.equal(C.parseJson("true").value, true);
  assert.equal(C.parseJson("null").value, null);
  assert.equal(C.parseJson('"x"').value, "x");
  assert.equal(C.parseJson("-12.5e1").value, -125);
});

test("[N-2.5] a trailing comma before ] or after whitespace points at the comma", () => {
  assertSyntaxError(C.parseJson("[1,]"), { reason: "trailing-comma", line: 1, column: 3, offset: 2, message: HEAD(1, 3) + "vírgula sobrando antes de “]”." });
  const text = '{"a": 1,\n  }';
  assertSyntaxError(C.parseJson(text), { reason: "trailing-comma", line: 1, column: 8, offset: 7, message: HEAD(1, 8) + "vírgula sobrando antes de “}”." });
});

test("[N-2.5] characters outside strings that cannot start a token: U+XXXX notation without curly quotes", () => {
  // after the comma a key is expected; NBSP (U+00A0) is not JSON whitespace
  assertSyntaxError(C.parseJson('{"a":1, "b":2}'), {
    reason: "unexpected-char", line: 1, column: 8, offset: 7, message: HEAD(1, 8) + "caractere inesperado U+00A0.",
  });
  assertSyntaxError(C.parseJson('{"a":1,\u0001}'), {
    reason: "unexpected-char", line: 1, column: 8, offset: 7, message: HEAD(1, 8) + "caractere inesperado U+0001.",
  });
});

test("[N-2.5] number grammar failures are unexpected-char at the first failing character", () => {
  assertSyntaxError(C.parseJson('{"a": -}'), { reason: "unexpected-char", line: 1, column: 8, offset: 7, message: HEAD(1, 8) + "caractere inesperado “}”." });
  assertSyntaxError(C.parseJson('{"a": 1.}'), { reason: "unexpected-char", line: 1, column: 9, offset: 8, message: HEAD(1, 9) + "caractere inesperado “}”." });
  assertSyntaxError(C.parseJson('{"a": .5}'), { reason: "unexpected-char", line: 1, column: 7, offset: 6, message: HEAD(1, 7) + "caractere inesperado “.”." });
});

test("[N-2.5] positions inside extractJson are offsets in the FULL original text (prose before the object)", () => {
  const text = 'Prefácio\ncom duas linhas\n{"a": 1,}';
  const offset = text.indexOf(",}");
  assertSyntaxError(C.extractJson(text), {
    reason: "trailing-comma", line: 3, column: 8, offset, message: HEAD(3, 8) + "vírgula sobrando antes de “}”.",
  });
});

test("[N-2.6] extractJson fence rule: the first fenced region that contains a brace is searched", () => {
  const text = '```\nnada aqui\n```\n```json\n{"b":1}\n```';
  const r = C.extractJson(text);
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { b: 1 });
});

test("[N-2.6] extractJson ignores a second object after the first", () => {
  const r = C.extractJson('{"a":1}{"b":2}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 1 });
  assert.equal(r.end, 7);
});

test("[N-2.6] duplicate keys: the last value wins", () => {
  assert.deepEqual(C.parseJson('{"a":1,"a":2}').value, { a: 2 });
});

test("[N-13.1] core JSON functions never throw on non-string input", () => {
  for (const bad of [undefined, null, 42, {}, []]) {
    assert.equal(C.parseJson(bad).ok, false);
    assert.equal(C.extractJson(bad).ok, false);
  }
});

const VALID_TEXTS = [
  "{}", "[]", "[[],{}]", '{"a":{"b":{"c":[1,2,{"d":null}]}}}', '{"emoji":"😀","accent":"é","esc":"\\n\\t\\"\\\\\\/\\b\\f\\r"}',
  '{"u":"\\u0041\\u00e9\\u20ac"}', '{"n":[0,-1,1.5,-1.5e3,1E2,0.1,123456789012345678901234567890,1e-7]}',
  '{"dup":1,"dup":2}', '{"__proto__":{"x":1},"constructor":{"prototype":{"y":2}}}', '{"t":true,"f":false,"z":null}',
  ' \n\t {"ws" : [ 1 , 2 ] } \r\n', '"just a string"', "12", '{"nested":' + "[".repeat(20) + "]".repeat(20) + "}",
  JSON.stringify({ title: "T", slides: [{ type: "cover" }, { type: "item", title: "é “x” ✓", points: [] }] }, null, 2),
];

test("[N-2.6] for a corpus of valid JSON texts parseJson(t).value deep-equals JSON.parse(t)", () => {
  for (const t of VALID_TEXTS) {
    const r = C.parseJson(t);
    assert.equal(r.ok, true, t);
    assert.deepEqual(r.value, JSON.parse(t), t);
  }
});

test("[N-2.4] readSermonText: more than 1,000,000 characters is too-large; blank text is json-empty", () => {
  const big = C.readSermonText("x".repeat(1000001));
  assert.equal(big.ok, false);
  assert.equal(big.sermon, null);
  assert.deepEqual(big.warnings, []);
  assert.equal(big.errors.length, 1);
  assert.equal(big.errors[0].code, "too-large");
  assert.equal(big.errors[0].message, "O texto é grande demais (1000001 caracteres; máximo 1000000).");

  const blank = C.readSermonText("   ");
  assert.equal(blank.ok, false);
  assert.equal(blank.errors[0].code, "json-empty");
  assert.equal(blank.errors[0].message, "Nada para carregar: cole o JSON gerado pelo chatbot.");
});

test("[N-2.4] readSermonText: exactly 1,000,000 characters is not too-large", () => {
  const r = C.readSermonText(" ".repeat(1000000));
  assert.equal(r.errors[0].code, "json-empty");
});

test("[N-2.5] readSermonText: a non-string is treated as empty text; a syntax error is passed through unchanged", () => {
  assert.equal(C.readSermonText(42).errors[0].code, "json-empty");
  const r = C.readSermonText('{"a": 1,}');
  assert.deepEqual(r, { ok: false, sermon: null, errors: [C.extractJson('{"a": 1,}').error], warnings: [] });
});

test("[N-2.6] readSermonText extracts and validates in one step", () => {
  const r = C.readSermonText('Segue:\n```json\n{"title":"T","slides":[]}\n```');
  assert.equal(r.ok, true);
  assert.equal(r.sermon.title, "T");
  assert.equal(r.sermon.slides.length, 1);
  assert.deepEqual(r.errors, []);
});

// ---------------------------------------------------------------------------
// 14.11 Linear-time extraction
// ---------------------------------------------------------------------------

test("[14.11][N-2.6] a million backticks return the no-JSON result in under 500 ms", () => {
  const text = "`".repeat(1_000_000);
  const started = performance.now();
  const r = C.extractJson(text);
  const elapsed = performance.now() - started;
  assert.equal(r.ok, false);
  assert.equal(r.error.code, "json-not-found");
  assert.ok(elapsed < 500, `took ${Math.round(elapsed)} ms`);
});

test("[14.11][N-2.6] many fences with the object at the very end are also found in under 500 ms", () => {
  const text = "```x\n".repeat(100_000) + '{"a":1}';
  const started = performance.now();
  const r = C.extractJson(text);
  const elapsed = performance.now() - started;
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 1 });
  assert.ok(elapsed < 500, `took ${Math.round(elapsed)} ms`);
});

test("[A-1][N-2.5] readSermonText of a file with an invalid appearance is ok, with the invalid-accent and invalid-font warnings, and no appearance", () => {
  const r = C.readSermonText(fixtureText("appearance-invalid.json"));
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings.map((w) => w.message).sort(), [
    'Campo "appearance.accent": não é uma cor válida (use o formato #rrggbb); foi ignorado.',
    'Campo "appearance.font": não é uma fonte conhecida; foi ignorado.',
  ]);
  assert.ok(!("appearance" in r.sermon));
});
