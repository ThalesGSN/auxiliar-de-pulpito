"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");

const C = loadCore();
const v = (n, text) => ({ n, text });

const PARSE = [
  ["V1", "1 Primeira frase de teste. 2 Segunda frase aqui. 3 Terceira frase por fim.",
    [v(1, "Primeira frase de teste."), v(2, "Segunda frase aqui."), v(3, "Terceira frase por fim.")]],
  ["V2", "1Primeira frase de teste.2Segunda frase aqui.3Terceira frase",
    [v(1, "Primeira frase de teste."), v(2, "Segunda frase aqui."), v(3, "Terceira frase")]],
  ["V3", "1 Primeiro\n\n  versículo   aqui.\n2 Segundo.", [v(1, "Primeiro versículo aqui."), v(2, "Segundo.")]],
  ["V4", "1 Texto #1Co 1.26 com nota. 2 Outro #Mt 5.3 trecho.", [v(1, "Texto com nota."), v(2, "Outro trecho.")]],
  ["V5", "Texto sem números de versículo.", [v(1, "Texto sem números de versículo.")]],
  ["V6a", "", []],
  ["V6b", "   \n  ", []],
  ["V7", "1 Ele disse: “Venham.” 2 “Fiquem atentos.” 3 (E saíram.)",
    [v(1, "Ele disse: “Venham.”"), v(2, "“Fiquem atentos.”"), v(3, "(E saíram.)")]],
  ["V8", "11 Texto do versículo onze. 12 Texto do doze.", [v(1, "11 Texto do versículo onze. 12 Texto do doze.")]],
  ["V9", "1 Foram 2 mil homens. 2 E voltaram 3 dias depois.",
    [v(1, "Foram"), v(2, "mil homens. 2 E voltaram"), v(3, "dias depois.")]],
  ["V10", "1 Um. 3 Três. 2 Dois.", [v(1, "Um. 3 Três."), v(2, "Dois.")]],
  ["V11", "1 Ênfase. 2 árvore. 3 Último", [v(1, "Ênfase."), v(2, "árvore."), v(3, "Último")]],
  ["V12", "1 abc 2 3 def", [v(1, "abc 2 3 def")]],
];

for (const [id, input, expected] of PARSE) {
  test(`[R-4.3.6] parseVerses ${id}`, () => {
    assert.deepEqual(C.parseVerses(input), expected);
  });
}

test("[14.3][R-4.3.6] parseVerses never cuts: 6,000 characters with no verse number give one verse with the whole trimmed text", () => {
  const body = ("palavra ".repeat(800)).trim().slice(0, 6000).trim();
  assert.ok(body.length > 5000);
  assert.deepEqual(C.parseVerses("  " + body + "  \n"), [v(1, body)]);
});

test("[14.3][R-4.3.6] parseVerses never cuts: 1,200 verses and a 150,000-character verse come back whole", () => {
  const many = C.parseVerses(Array.from({ length: 1200 }, (_, k) => `${k + 1} v${k + 1}`).join(" "));
  assert.equal(many.length, 1200);
  assert.deepEqual(many[1199], v(1200, "v1200"));
  const huge = "a".repeat(150000);
  assert.deepEqual(C.parseVerses("1 " + huge), [v(1, huge)]);
});

test("[R-4.3.5][R-4.3.6] parseVerses results validate as reading verses", () => {
  for (const [, input] of PARSE) {
    const verses = C.parseVerses(input);
    if (verses.length === 0) continue;
    const r = C.validateSermon({ schemaVersion: 1, id: "t", title: "T", reading: { reference: "R", verses }, slides: [] });
    assert.equal(r.ok, true, input);
  }
});

test("[R-4.3.5][N-12.4] normalizeStoredVerses reads the legacy {n,t} shape and skips invalid elements", () => {
  assert.deepEqual(C.normalizeStoredVerses([{ n: 1, t: "A" }, { n: "2", text: "B" }, { x: 1 }]), [v(1, "A"), v(2, "B")]);
  for (const bad of [null, undefined, "x", 5, {}, { n: 1, text: "A" }]) {
    assert.deepEqual(C.normalizeStoredVerses(bad), [], JSON.stringify(bad));
  }
  assert.deepEqual(C.normalizeStoredVerses([{ n: 0, text: "a" }, { n: 1000, text: "b" }, { n: 1.5, text: "c" }, { n: 1, text: 5 }, null, 7]), []);
  assert.deepEqual(C.normalizeStoredVerses([{ n: 3, text: "ok", t: "legacy" }]), [v(3, "ok")], "text wins over t");
});

test("[N-9.5][R-4.3.5] parseVerseLines: one verse per line, any numbering; continuation lines join with a space", () => {
  assert.deepEqual(
    C.parseVerseLines("11 Texto do\nversículo onze.\n12 Texto do doze"),
    [v(11, "Texto do versículo onze."), v(12, "Texto do doze")]
  );
  assert.deepEqual(C.parseVerseLines("3Texto"), [v(3, "Texto")]);
  assert.deepEqual(C.parseVerseLines(""), []);
  assert.deepEqual(C.parseVerseLines("\n  \n"), []);
});

test("[N-9.5] parseVerseLines: CRLF and CR line breaks, blank lines, a line starting with 0, text before any number", () => {
  assert.deepEqual(C.parseVerseLines("1 a\r\n\r\n2 b\r3 c"), [v(1, "a"), v(2, "b"), v(3, "c")]);
  assert.deepEqual(C.parseVerseLines("1 a\n0 b"), [v(1, "a 0 b")]);
  assert.deepEqual(C.parseVerseLines("texto solto\n2 b"), [v(1, "texto solto"), v(2, "b")]);
  assert.deepEqual(C.parseVerseLines("  7   com espaços  "), [v(7, "com espaços")]);
});

test("[N-9.5][N-2.4][14.3] parseVerseLines keeps at most 999 verses and cuts each text to 100000 characters", () => {
  const many = C.parseVerseLines(Array(1500).fill("5 x").join("\n"));
  assert.equal(many.length, 999);
  const exactly = C.parseVerseLines(Array(999).fill("5 x").join("\n"));
  assert.equal(exactly.length, 999);
  const longVerse = C.parseVerseLines("1 " + "a".repeat(100001));
  assert.equal(longVerse.length, 1);
  assert.equal(longVerse[0].text.length, 100000);
  assert.equal(C.parseVerseLines("1 " + "a".repeat(6000))[0].text.length, 6000, "5000 is no longer a limit");
  const r = C.validateSermon({ schemaVersion: 1, id: "t", title: "T", reading: { reference: "R", verses: many }, slides: [] });
  assert.equal(r.ok, true, "the output always validates");
});

test("[N-9.5] formatVerseLines and the round trip with parseVerseLines", () => {
  const verses = [v(11, "Texto do versículo onze."), v(12, "Texto do doze"), v(13, "Outro.")];
  assert.equal(C.formatVerseLines(verses), "11 Texto do versículo onze.\n12 Texto do doze\n13 Outro.");
  assert.deepEqual(C.parseVerseLines(C.formatVerseLines(verses)), verses);
  assert.equal(C.formatVerseLines([]), "");
});
