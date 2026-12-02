"use strict";
const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore, readIndexHtml, readSources, readI18n } = require("./helpers/load-core");
const vm = require("node:vm");
const { createFakeStorage } = require("./helpers/fake-storage");

const C = loadCore();
const html = readIndexHtml();
const source = readSources(); // every module under app/js: where the t() calls are

afterEach(() => C.setLocale("pt"));

/** The keys the code asks for: every literal passed to t(), the ternary pairs, and every data-i18n* attribute of the markup. */
function usedKeys() {
  const keys = new Set();
  for (const m of source.matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"/g)) keys.add(JSON.parse(`"${m[1]}"`));
  for (const m of source.matchAll(/\bt\(\s*[^",)]*?\?\s*"((?:[^"\\]|\\.)*)"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) keys.add(m[1]).add(m[2]);
  for (const m of html.matchAll(/\sdata-i18n(?:-[a-z-]+)?="([^"]+)"/g)) keys.add(m[1]);
  return keys;
}

/** Every JS string literal: "…" decoded with JSON.parse, '…' and `…` raw. Each quote kind is scanned on its own. */
function stringLiterals(text) {
  const out = new Set();
  for (const m of text.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)) {
    try {
      out.add(JSON.parse(`"${m[1]}"`));
    } catch {
      out.add(m[1]);
    }
  }
  return out;
}

const KEY = /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)+$/;
const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test("[H-3.1] each language file carries its own texts: the same keys in pt-BR.json and en.json, all short semantic keys, same placeholders", () => {
  const pt = readI18n("pt-BR").messages;
  const en = readI18n("en").messages;
  assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort(), "the same keys in both files");
  assert.ok(Object.keys(pt).length > 250, `found ${Object.keys(pt).length} keys`);
  assert.deepEqual(Object.keys(pt).filter((key) => !KEY.test(key)), [], "keys look like area.thing[.variant]");
  assert.deepEqual(Object.keys(pt).filter((key) => typeof pt[key] !== "string" || typeof en[key] !== "string"), []);
  assert.deepEqual(Object.keys(pt).filter((key) => placeholders(pt[key]).join() !== placeholders(en[key]).join()), [], "same {placeholders}");
});

test("[H-3.1] every key the code or the markup asks for exists in both language files", () => {
  const keys = usedKeys();
  assert.ok(keys.size > 150, `found ${keys.size} keys`);
  const pt = readI18n("pt-BR").messages;
  const en = readI18n("en").messages;
  assert.deepEqual([...keys].filter((key) => !Object.hasOwn(pt, key) || !Object.hasOwn(en, key)), []);
});

// Literal-anywhere is deliberate: labels such as ACCENT_PRESETS[].label reach t() through a variable.
test("[H-3.2] the language files have no orphan keys: every key is used in the markup or as a string literal", () => {
  const used = new Set([...usedKeys(), ...stringLiterals(source)]);
  assert.deepEqual(Object.keys(readI18n("en").messages).filter((key) => !used.has(key)), []);
});

test("[H-3.3] the markup keeps the English text as its fallback: each data-i18n element holds the English text of its key", () => {
  const en = readI18n("en").messages;
  const markup = html.replace(/<template[\s\S]*?<\/template>/g, "");
  const wrong = [];
  for (const m of markup.matchAll(/<(\w+)[^<>]*?\sdata-i18n="([^"]+)"[^<>]*>([^<>]*)</g)) if (m[3].trim() !== en[m[2]].trim()) wrong.push(m[2]);
  for (const m of markup.matchAll(/<[^<>]*?\s(title|aria-label|placeholder)="([^"]*)"[^<>]*?\sdata-i18n-\1="([^"]+)"/g)) if (m[2] !== en[m[3]]) wrong.push(m[3]);
  assert.deepEqual(wrong, []);
});

test("validation messages, minutes, dates and the cover line in English", () => {
  C.setLocale("en");
  const read = C.readSermonText(JSON.stringify({ title: "X", foo: 1, slides: [{ type: "item", title: "A", minutes: "2,5" }] }));
  assert.ok(read.ok);
  assert.deepEqual(read.warnings.map((w) => w.message), [
    'Field "schemaVersion": missing; version 1 was assumed.',
    'Field "id": missing or invalid; "x" was used.',
    'Slide 1 (“A”), field "minutes": the text "2,5" was converted to the number 2.5.',
    'Field "slides": the first slide was not the cover; a cover was added at the start.',
    'Field "foo": unknown; it was ignored.',
  ]);
  assert.equal(C.readSermonText('{"title": 1, "slides": []}').errors[0].message, 'Field "title": must be a text (got: number).');
  assert.equal(C.readSermonText('{ "a": ‘x’ }').errors[0].message, "Invalid JSON at line 1, column 8: curly quotes (“ ” ‘ ’) are not valid; use straight quotes (\").");
  assert.equal(C.formatMinutes(2.5), "2.5 min");
  assert.equal(C.formatMinutes(0.5), "30 s");
  assert.equal(C.formatDateTimeBR(new Date(2026, 10, 29, 14, 3)), "2026-11-29 14:03");
  assert.equal(C.coverLabelLine({ passage: "John 3", slides: [{ minutes: 1.5 }] }), "John 3 · Estimated time: 1.5 min");
});

test("the English prompt has the same structure as the Portuguese one, with the English example and no Portuguese left", () => {
  const pt = C.buildPrompt({ totalMinutes: 30, lang: "pt" });
  const en = C.buildPrompt({ totalMinutes: 30, lang: "en" });
  assert.equal(en.split("\n").length - JSON.stringify(C.PROMPT_EXAMPLE_EN, null, 2).split("\n").length,
    pt.split("\n").length - JSON.stringify(C.PROMPT_EXAMPLE, null, 2).split("\n").length, "same number of instruction lines");
  assert.ok(en.startsWith("You will turn a sermon into slides"));
  assert.ok(en.includes("The whole sermon must last 30 minutes."));
  assert.ok(en.includes('- The sum of all the "minutes" is exactly 30.'));
  assert.ok(en.includes(JSON.stringify(C.PROMPT_EXAMPLE_EN, null, 2)));
  assert.ok(C.buildPrompt({ lang: "en" }).includes("about 130 words per minute"));
  assert.doesNotMatch(en, /[ãçõáéíóúâêô]/);
  assert.equal(C.validateSermon(C.PROMPT_EXAMPLE_EN).ok, true);
  C.setLocale("en");
  assert.equal(C.buildPrompt(), C.buildPrompt({ lang: "en" }), "without lang, the current language");
});

// PLAN-home 6.1 U1: the new strings of the home bar.
test("[H-3.1] the home bar strings: Tema escuro, its tooltip and the language button label, in both languages", () => {
  const vars = { current: "English", code: "EN", other: "Português" };
  assert.equal(C.t("lang.switch", vars), "Idioma: English (EN). Mudar para Português");
  C.setLocale("en");
  assert.equal(C.t("ui.theme.dark"), "Dark theme");
  assert.equal(C.t("ui.theme.tooltip"), "Light or dark theme, on this device");
  assert.equal(C.t("lang.switch", vars), "Language: English (EN). Switch to Português");
});

// PLAN-home 6.1 U3.
test("[H-3.5] the English prompt keeps the sermon's own language and the English field names; so does the Portuguese one", () => {
  for (const totalMinutes of [undefined, 30]) {
    const en = C.buildPrompt({ totalMinutes, lang: "en" });
    assert.ok(en.includes("in the same language as the original sermon"), "EN: same language");
    assert.ok(en.includes("The field names always stay in English"), "EN: field names");
    const pt = C.buildPrompt({ totalMinutes, lang: "pt" });
    assert.ok(pt.includes("mesmo idioma do sermão original"), "PT: same language");
    assert.ok(pt.includes("Os nomes dos campos ficam sempre em inglês"), "PT: field names");
  }
});
