"use strict";
const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore, readIndexHtml } = require("./helpers/load-core");
const vm = require("node:vm");
const { createFakeStorage } = require("./helpers/fake-storage");

const C = loadCore();
const html = readIndexHtml();

afterEach(() => C.setLocale("pt"));

/** Texts that read the same in both languages, so they need no entry. */
const SAME = new Set(["item", "Prompt", "Design", "min", "Google Drive", "Slides", "—", "Start", "Coral", "1 slide", "{n} slides", "Slide {n}{title}: "]);

test("Portuguese is the default and t() returns the source text, with placeholders filled", () => {
  assert.equal(C.getLocale(), "pt");
  assert.equal(C.t("Capa"), "Capa");
  assert.equal(C.t("Slide {k} de {n}", { k: 2, n: 5 }), "Slide 2 de 5");
  assert.equal(C.t("{a} e {missing}", { a: "$&" }), "$& e {missing}");
});

test("[H-3.4] in English t() translates, fills placeholders after the lookup, and leaves unknown text alone", () => {
  C.setLocale("en");
  assert.equal(C.t("Capa"), "Cover");
  assert.equal(C.t("Slide {k} de {n}", { k: 2, n: 5 }), "Slide 2 of 5");
  assert.equal(C.t("Grace and Truth"), "Grace and Truth");
});

test("localeFromTag, chooseLocale and setLocale: stored choice, then the browser's first pt/en, else English", () => {
  assert.equal(C.localeFromTag("pt-BR"), "pt");
  assert.equal(C.localeFromTag("EN_us"), "en");
  assert.equal(C.localeFromTag("es"), null);
  assert.equal(C.localeFromTag(undefined), null);
  assert.equal(C.chooseLocale("en", ["pt-BR"]), "en");
  assert.equal(C.chooseLocale(null, ["es-ES", "pt-PT", "en"]), "pt");
  assert.equal(C.chooseLocale("xx", ["fr"]), "en");
  assert.equal(C.chooseLocale(null, "pt-BR"), "pt");
  assert.equal(C.setLocale("de"), "pt", "an unknown language falls back to Portuguese");
});

test("readLocale and writeLocale use their own key and never throw", () => {
  const storage = createFakeStorage();
  assert.equal(C.readLocale(storage, ["pt-BR"]), "pt");
  assert.deepEqual(C.writeLocale(storage, "en-GB"), { ok: true });
  assert.equal(storage.getItem(C.LOCALE_KEY), "en");
  assert.equal(C.readLocale(storage, ["pt-BR"]), "en");
  const broken = createFakeStorage({ failGet: new Error("x"), failSet: new Error("x") });
  assert.equal(C.readLocale(broken, ["pt-BR"]), "pt");
  assert.equal(C.writeLocale(broken, "en").ok, false);
});

test("[H-3.1] every literal passed to t() and every text written in the page markup has an English entry", () => {
  C.setLocale("en");
  const literals = [];
  for (const m of html.matchAll(/\bt\(\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g)) {
    literals.push(m[1][0] === '"' ? JSON.parse(m[1]) : m[1].slice(1, -1).replace(/\\'/g, "'"));
  }
  for (const m of html.matchAll(/\bt\([^)]*?\?\s*"((?:[^"\\]|\\.)*)"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) literals.push(JSON.parse(`"${m[1]}"`), JSON.parse(`"${m[2]}"`));
  const markup = html.slice(html.indexOf("<body"), html.indexOf('<script id="pulpit-ui">')).replace(/<template[\s\S]*?<\/template>/g, "");
  const texts = [...markup.matchAll(/>([^<>]+)</g)].map((m) => m[1].trim());
  const attributes = [...markup.matchAll(/\s(?:title|aria-label|placeholder)="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(literals.length > 150, `found ${literals.length} t() literals`);
  const missing = [...literals, ...texts, ...attributes].filter((s) => /[a-zà-ú]/i.test(s) && !SAME.has(s) && C.t(s) === s);
  assert.deepEqual([...new Set(missing)], []);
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
  assert.equal(C.t("Idioma: {current} ({code}). Mudar para {other}", vars), "Idioma: English (EN). Mudar para Português");
  C.setLocale("en");
  assert.equal(C.t("Tema escuro"), "Dark theme");
  assert.equal(C.t("Tema claro ou escuro, neste aparelho"), "Light or dark theme, on this device");
  assert.equal(C.t("Idioma: {current} ({code}). Mudar para {other}", vars), "Language: English (EN). Switch to Português");
});

/** Markup texts and title/aria-label/placeholder values, exactly as the parity test collects them. */
function markupStrings(source) {
  const markup = source.slice(source.indexOf("<body"), source.indexOf('<script id="pulpit-ui">')).replace(/<template[\s\S]*?<\/template>/g, "");
  const texts = [...markup.matchAll(/>([^<>]+)</g)].map((m) => m[1].trim());
  const attributes = [...markup.matchAll(/\s(?:title|aria-label|placeholder)="([^"]+)"/g)].map((m) => m[1]);
  return [...texts, ...attributes];
}

/** Every JS string literal: "…" decoded with JSON.parse, '…' and `…` raw. Each quote kind is scanned on its own. */
function stringLiterals(source) {
  const out = new Set();
  for (const m of source.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)) {
    try {
      out.add(JSON.parse(`"${m[1]}"`));
    } catch {
      out.add(m[1]);
    }
  }
  for (const m of source.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) out.add(m[1]);
  for (const m of source.matchAll(/`((?:[^`\\]|\\.)*)`/g)) out.add(m[1]);
  return out;
}

// PLAN-home 6.1 U2. Literal-anywhere is deliberate: labels such as ACCENT_PRESETS[].label reach t() through a variable.
test("[H-3.2] the English dictionary has no orphan keys: every key is used in the markup or as a string literal", () => {
  const OPEN = "const EN = deepFreeze({";
  const start = html.indexOf(OPEN);
  assert.ok(start > 0, "the EN dictionary was found");
  const end = html.indexOf("\n});", start);
  assert.ok(end > start, "the end of the EN dictionary was found");
  const slice = html.slice(start, end + "\n});".length);
  const dict = vm.runInNewContext(`({${html.slice(start + OPEN.length, end)}\n})`);
  const keys = Object.keys(dict);
  assert.ok(keys.length > 250, `found ${keys.length} keys`);
  const rest = html.slice(0, start) + html.slice(start + slice.length);
  const used = new Set([...markupStrings(rest), ...stringLiterals(rest)]);
  const unused = keys.filter((k) => !used.has(k));
  assert.deepEqual(unused, []);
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
