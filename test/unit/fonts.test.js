"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");
const { EXPECTED } = require("./helpers/fixtures");

const C = loadCore();

test("[N-8.1] exactly six fonts, in order, with the documented ids, labels and stacks", () => {
  assert.equal(C.FONTS.length, 6);
  assert.deepEqual(C.FONTS.map((f) => f.id), ["padrao", "charter", "georgia", "humanista", "verdana", "opendyslexic"]);
  assert.deepEqual(C.FONTS.map((f) => ({ ...f, label: C.t(f.label) })), EXPECTED.FONTS); // a label is an i18n key; the fixture has it in Portuguese
  for (const f of C.FONTS) assert.deepEqual(Object.keys(f).sort(), ["id", "label", "reading", "sermon"]);
});

test("[N-8.1] the padrao stacks are exactly today's CSS stacks", () => {
  const padrao = C.FONTS[0];
  assert.equal(padrao.sermon, '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Inter, Roboto, sans-serif');
  assert.equal(padrao.reading, '"Iowan Old Style", "Palatino", Georgia, serif');
});

test("[N-8.1][N-13.3] every stack ends in a generic family and contains no url(", () => {
  for (const f of C.FONTS) {
    for (const key of ["sermon", "reading"]) {
      const stack = f[key];
      const last = stack.split(",").pop().trim();
      assert.ok(last === "serif" || last === "sans-serif", `${f.id}.${key} ends in a generic family`);
      assert.ok(!stack.includes("url("), `${f.id}.${key}`);
      assert.ok(!/[;{}<>]/.test(stack), `${f.id}.${key} has no CSS-breaking characters`);
    }
  }
});

test("[N-8.1] fontById returns the entry, or the first font as the fallback", () => {
  assert.equal(C.fontById("georgia").id, "georgia");
  assert.equal(C.fontById("georgia"), C.FONTS[2]);
  for (const bad of ["nope", "", undefined, null, 'x"}', "Georgia"]) assert.equal(C.fontById(bad), C.FONTS[0], JSON.stringify(bad));
});
