"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");

const C = loadCore();

const seg = (text, b = false, i = false) => ({ text, bold: b, italic: i });

// PLAN.md 4.5, one row per vector.
const TABLE = [
  ["texto simples", [seg("texto simples")]],
  ["*itálico*", [seg("itálico", false, true)]],
  ["**negrito**", [seg("negrito", true)]],
  ["a *b* c **d** e", [seg("a "), seg("b", false, true), seg(" c "), seg("d", true), seg(" e")]],
  ["**a *b* c**", [seg("a ", true), seg("b", true, true), seg(" c", true)]],
  ["*a **b** c*", [seg("a ", false, true), seg("b", true, true), seg(" c", false, true)]],
  ["2 * 3 * 4", [seg("2 "), seg(" 3 ", false, true), seg(" 4")]],
  ["*sem fim", [seg("*sem fim")]],
  ["**", [seg("**")]],
  ["***x***", [seg("x", true, true)]],
  ["*a\nb*", [seg("*a\nb*")]],
  ['<b>x</b> & "y"', [seg('<b>x</b> & "y"')]],
  ["**a** **b**", [seg("a", true), seg(" "), seg("b", true)]],
  ["", []],
];

for (const [input, expected] of TABLE) {
  test(`[R-3.1] tokenizeInline(${JSON.stringify(input)})`, () => {
    assert.deepEqual(C.tokenizeInline(input), expected);
  });
}

test("[R-3.1] every segment always has text, bold and italic; markup is never interpreted as HTML", () => {
  for (const s of C.tokenizeInline('um **negrito** e <i>tag</i> e *it*')) {
    assert.deepEqual(Object.keys(s).sort(), ["bold", "italic", "text"]);
    assert.equal(typeof s.bold, "boolean");
    assert.equal(typeof s.italic, "boolean");
    assert.notEqual(s.text, "");
  }
  assert.ok(C.tokenizeInline("<i>tag</i>").every((s) => s.text.includes("<i>") || s.text.includes("</i>")));
});

test("[R-3.1] the concatenated segment text is the input minus the removed delimiters", () => {
  const joined = (t) => C.tokenizeInline(t).map((s) => s.text).join("");
  assert.equal(joined("a **b** *c* d"), "a b c d");
  assert.equal(joined("sem marcação"), "sem marcação");
});
