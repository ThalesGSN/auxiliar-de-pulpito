"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");
const { EXPECTED } = require("./helpers/fixtures");
const {
  createFakeStorage, makeError, quotaByName, quotaByFirefoxName, quotaByCode22, quotaByCode1014, securityError,
} = require("./helpers/fake-storage");

const C = loadCore();

const mk = (id = "x-1", title = "Título", over = {}) => ({
  schemaVersion: 1, id, title, passage: "", reading: { reference: "", version: "", verses: [] },
  slides: [{ type: "cover" }, { type: "item", label: "", title: "A", points: [] }], ...over,
});
const v = (n, text) => ({ n, text });
const ISO = (ms) => new Date(ms).toISOString();

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

test("[N-12.2][R-8.3] key builders", () => {
  assert.equal(C.sessionKey("abc"), "pulpito:abc");
  assert.equal(C.readingKey("abc"), "pulpito:abc:leitura");
});

test("[N-12.2] app keys use the pulpito-app: prefix and can never be a session key", () => {
  const keys = Object.values(C.STORAGE_KEYS);
  assert.deepEqual(keys.sort(), Object.values(EXPECTED.STORAGE_KEYS).sort());
  for (const k of keys) {
    assert.ok(k.startsWith("pulpito-app:"), k);
    assert.ok(!k.startsWith("pulpito:"), k);
    assert.equal(k[7], "-");
  }
  assert.equal(C.sessionKey("x")[7], ":");
});

test("[N-12.2][R-8.3] for 500 random valid slugs, no session or reading key equals an app key or another id's key", () => {
  let seed = 12345;
  const rnd = (n) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789 -:_.ÀÉãç!";
  const ids = new Set();
  for (let k = 0; k < 500; k++) {
    let raw = "";
    const len = 1 + rnd(40);
    for (let c = 0; c < len; c++) raw += alphabet[rnd(alphabet.length)];
    const id = C.slugify(raw);
    if (id !== "") ids.add(id);
  }
  assert.ok(ids.size > 300, "enough distinct ids");
  const appKeys = new Set(Object.values(C.STORAGE_KEYS));
  const seen = new Set();
  for (const id of ids) {
    assert.match(id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(id.length <= 64);
    assert.ok(!id.includes(":"));
    for (const key of [C.sessionKey(id), C.readingKey(id)]) {
      assert.ok(!appKeys.has(key), `${key} collides with an app key`);
      assert.ok(!seen.has(key), `${key} collides with another id's key`);
      seen.add(key);
    }
  }
});

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

test("[R-8.3][R-8.4] writeSession stores the seven-field session JSON; readSession round-trips it", () => {
  const storage = createFakeStorage();
  const st = { i: 2, started: true, acc: 500, runSince: 1000, mark: 1100, sAcc: { "0": 3, "1": 7 }, pinned: true };
  assert.deepEqual(C.writeSession(storage, "x", st), { ok: true });
  const raw = storage.getItem("pulpito:x");
  assert.equal(raw, JSON.stringify(st));
  assert.deepEqual(Object.keys(JSON.parse(raw)).sort(), ["acc", "i", "mark", "pinned", "runSince", "sAcc", "started"]);
  assert.deepEqual(C.readSession(storage, "x", 5), st);
});

test("[R-8.4] readSession: absent gives the defaults, corrupt JSON gives the defaults, i is clamped to the slide count", () => {
  const storage = createFakeStorage();
  assert.deepEqual(C.readSession(storage, "nada", 5), C.createSession());
  storage.setItem("pulpito:quebrado", "{not json");
  assert.deepEqual(C.readSession(storage, "quebrado", 5), C.createSession());
  storage.setItem("pulpito:longe", JSON.stringify({ i: 99, started: true }));
  assert.equal(C.readSession(storage, "longe", 4).i, 3);
  storage.setItem("pulpito:nulo", "null");
  assert.deepEqual(C.readSession(storage, "nulo", 5), C.createSession());
});

// ---------------------------------------------------------------------------
// Reading override
// ---------------------------------------------------------------------------

test("[R-4.3.5][N-12.4] writeReadingOverride stores [{n,text}]; readReadingOverride and hasReadingOverride", () => {
  const storage = createFakeStorage();
  assert.equal(C.hasReadingOverride(storage, "x"), false);
  assert.deepEqual(C.readReadingOverride(storage, "x"), []);
  assert.deepEqual(C.writeReadingOverride(storage, "x", [v(1, "A"), v(2, "B")]), { ok: true });
  assert.equal(storage.getItem("pulpito:x:leitura"), '[{"n":1,"text":"A"},{"n":2,"text":"B"}]');
  assert.equal(C.hasReadingOverride(storage, "x"), true);
  assert.deepEqual(C.readReadingOverride(storage, "x"), [v(1, "A"), v(2, "B")]);
  C.removeReadingOverride(storage, "x");
  assert.equal(storage.getItem("pulpito:x:leitura"), null);
  assert.equal(C.hasReadingOverride(storage, "x"), false);
});

test("[R-4.3.5] readReadingOverride reads the legacy {n,t} format and survives corrupt JSON", () => {
  const storage = createFakeStorage({ initial: { "pulpito:x:leitura": '[{"n":1,"t":"Texto legado"}]', "pulpito:y:leitura": "{oops" } });
  assert.deepEqual(C.readReadingOverride(storage, "x"), [v(1, "Texto legado")]);
  assert.deepEqual(C.readReadingOverride(storage, "y"), []);
});

test("[N-12.4][R-4.3.5] applyReadingOverride fills empty verses only; it returns a copy and never mutates", () => {
  const storage = createFakeStorage({ initial: { "pulpito:x-1:leitura": '[{"n":1,"text":"Do override"}]' } });
  const empty = mk("x-1");
  const filled = C.applyReadingOverride(storage, empty);
  assert.deepEqual(filled.reading.verses, [v(1, "Do override")]);
  assert.deepEqual(empty.reading.verses, [], "input untouched");
  assert.notEqual(filled, empty);

  const own = mk("x-1", "T", { reading: { reference: "", version: "", verses: [v(1, "Do sermão")] } });
  assert.deepEqual(C.applyReadingOverride(storage, own).reading.verses, [v(1, "Do sermão")], "the sermon's own verses win");

  const other = mk("outro");
  const copy = C.applyReadingOverride(storage, other);
  assert.deepEqual(copy, other);
  assert.notEqual(copy, other);
});

test("[N-9.5][N-12.4] syncReadingOverride: null with no key; rewrites with the new verses; removes the key when they are empty", () => {
  const storage = createFakeStorage();
  assert.equal(C.syncReadingOverride(storage, mk("x-1")), null);
  assert.equal(storage.getItem("pulpito:x-1:leitura"), null, "no key is created");

  storage.setItem("pulpito:x-1:leitura", '[{"n":1,"text":"Velho"}]');
  const withVerses = mk("x-1", "T", { reading: { reference: "", version: "", verses: [v(1, "Novo"), v(2, "Outro")] } });
  assert.deepEqual(C.syncReadingOverride(storage, withVerses), { ok: true });
  assert.deepEqual(JSON.parse(storage.getItem("pulpito:x-1:leitura")), [v(1, "Novo"), v(2, "Outro")]);

  assert.deepEqual(C.syncReadingOverride(storage, mk("x-1")), { ok: true });
  assert.equal(storage.getItem("pulpito:x-1:leitura"), null, "empty verses remove the key");
});

test("[N-12.3] syncReadingOverride reports a failed write", () => {
  const storage = createFakeStorage({ initial: { "pulpito:x-1:leitura": "[]" }, failSet: quotaByName() });
  const withVerses = mk("x-1", "T", { reading: { reference: "", version: "", verses: [v(1, "Novo")] } });
  assert.deepEqual(C.syncReadingOverride(storage, withVerses), { ok: false, error: "quota" });
});

test("[N-12.2][N-12.3] removeSermonData removes the session and the reading keys", () => {
  const storage = createFakeStorage({ initial: { "pulpito:x": "{}", "pulpito:x:leitura": "[]", "pulpito:y": "{}", "pulpito-app:settings": "{}" } });
  assert.deepEqual(C.removeSermonData(storage, "x"), { ok: true });
  assert.deepEqual([...storage.data.keys()].sort(), ["pulpito-app:settings", "pulpito:y"]);
  const failing = createFakeStorage({ initial: { "pulpito:x": "{}" }, failRemove: securityError() });
  assert.deepEqual(C.removeSermonData(failing, "x"), { ok: false, error: "unavailable" });
});

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

test("[N-6.2][N-7.3][N-8.2] normalizeSettings keeps valid values, lowercases hex, drops other keys", () => {
  assert.deepEqual(C.normalizeSettings({ theme: "dark", accent: "#ABC", font: "georgia", other: 1 }), { theme: "dark", accent: "#aabbcc", font: "georgia" });
  assert.deepEqual(C.normalizeSettings({}), EXPECTED.DEFAULT_SETTINGS);
  for (const raw of [null, undefined, 5, "x", true]) assert.deepEqual(C.normalizeSettings(raw), EXPECTED.DEFAULT_SETTINGS, String(raw));
});

test("[N-7.3][N-13.3] invalid theme, accent and font fall back to the defaults, one by one", () => {
  assert.equal(C.normalizeSettings({ theme: "neon" }).theme, "system");
  assert.equal(C.normalizeSettings({ accent: "red;}</style><script>" }).accent, "#e3b35b");
  assert.equal(C.normalizeSettings({ accent: "url(x)" }).accent, "#e3b35b");
  assert.equal(C.normalizeSettings({ accent: 42 }).accent, "#e3b35b");
  assert.equal(C.normalizeSettings({ font: 'x"}' }).font, "padrao");
  assert.equal(C.normalizeSettings({ font: "Georgia, serif" }).font, "padrao");
  for (const theme of ["system", "light", "dark"]) assert.equal(C.normalizeSettings({ theme }).theme, theme);
  for (const { id } of EXPECTED.FONTS) assert.equal(C.normalizeSettings({ font: id }).font, id);
});

test("[N-6.2][N-7.3] readSettings / writeSettings use pulpito-app:settings and store the normalized object", () => {
  const storage = createFakeStorage();
  assert.deepEqual(C.readSettings(storage), EXPECTED.DEFAULT_SETTINGS);
  assert.deepEqual(C.writeSettings(storage, { theme: "light", accent: "#6EA8FE", font: "charter", extra: 1 }), { ok: true });
  assert.deepEqual(JSON.parse(storage.getItem("pulpito-app:settings")), { theme: "light", accent: "#6ea8fe", font: "charter" });
  assert.deepEqual(C.readSettings(storage), { theme: "light", accent: "#6ea8fe", font: "charter" });

  storage.setItem("pulpito-app:settings", "{broken");
  assert.deepEqual(C.readSettings(storage), EXPECTED.DEFAULT_SETTINGS);
  storage.setItem("pulpito-app:settings", JSON.stringify({ accent: "red;}</style><script>", font: 'x"}', theme: "neon" }));
  assert.deepEqual(C.readSettings(storage), EXPECTED.DEFAULT_SETTINGS);
});

// ---------------------------------------------------------------------------
// Working copy
// ---------------------------------------------------------------------------

test("[N-12.1] writeWorkingCopy stores {version, dirty, sermon}; readWorkingCopy returns {sermon, dirty}", () => {
  const storage = createFakeStorage();
  const s = mk("meu-id", "Meu");
  assert.deepEqual(C.writeWorkingCopy(storage, { sermon: s, dirty: true }), { ok: true });
  const raw = JSON.parse(storage.getItem("pulpito-app:current"));
  assert.deepEqual(Object.keys(raw), ["version", "dirty", "sermon"]);
  assert.deepEqual(raw, { version: 1, dirty: true, sermon: s });
  assert.deepEqual(C.readWorkingCopy(storage), { sermon: s, dirty: true });
  C.writeWorkingCopy(storage, { sermon: s, dirty: false });
  assert.deepEqual(C.readWorkingCopy(storage), { sermon: s, dirty: false });
});

test("[N-12.1] readWorkingCopy: absent, corrupt, wrong version, wrong shape or invalid sermon give null", () => {
  const storage = createFakeStorage();
  assert.equal(C.readWorkingCopy(storage), null);
  const put = (value) => storage.setItem("pulpito-app:current", typeof value === "string" ? value : JSON.stringify(value));
  put("{oops");
  assert.equal(C.readWorkingCopy(storage), null);
  put({ version: 2, dirty: false, sermon: mk() });
  assert.equal(C.readWorkingCopy(storage), null);
  put({ dirty: false, sermon: mk() });
  assert.equal(C.readWorkingCopy(storage), null);
  put({ version: 1, dirty: false, sermon: { title: 5 } });
  assert.equal(C.readWorkingCopy(storage), null);
  put({ version: 1, dirty: false });
  assert.equal(C.readWorkingCopy(storage), null);
  put([]);
  assert.equal(C.readWorkingCopy(storage), null);
  put("null");
  assert.equal(C.readWorkingCopy(storage), null);
});

test("[N-12.1] readWorkingCopy: only dirty === true counts; a sermon with warnings is returned in canonical form", () => {
  const storage = createFakeStorage();
  storage.setItem("pulpito-app:current", JSON.stringify({ version: 1, dirty: "yes", sermon: mk() }));
  assert.equal(C.readWorkingCopy(storage).dirty, false);
  storage.setItem("pulpito-app:current", JSON.stringify({ version: 1, sermon: mk() }));
  assert.equal(C.readWorkingCopy(storage).dirty, false);
  storage.setItem("pulpito-app:current", JSON.stringify({ version: 1, dirty: true, sermon: { title: "T", slides: [{ type: "item", title: "A" }] } }));
  const wc = C.readWorkingCopy(storage);
  assert.equal(wc.dirty, true);
  assert.equal(wc.sermon.schemaVersion, 1);
  assert.equal(wc.sermon.slides[0].type, "cover");
  assert.equal(wc.sermon.id, "t");
});

// ---------------------------------------------------------------------------
// Library
// ---------------------------------------------------------------------------

test("[N-11.1] librarySave creates an entry (name from the title, ISO savedAt) and persists {version, entries}", () => {
  const storage = createFakeStorage();
  const a = mk("aaa", "  Título A  ");
  const r = C.librarySave(storage, a, 1_700_000_000_000);
  assert.deepEqual(r, { ok: true, created: true, entry: { id: "aaa", name: "Título A", savedAt: ISO(1_700_000_000_000), sermon: a } });
  const raw = JSON.parse(storage.getItem("pulpito-app:library"));
  assert.equal(raw.version, 1);
  assert.equal(raw.entries.length, 1);
  assert.deepEqual(raw.entries[0], { id: "aaa", name: "Título A", savedAt: ISO(1_700_000_000_000), sermon: a });
  assert.deepEqual(C.libraryIds(storage), ["aaa"]);
});

test("[N-11.1] librarySave upserts by id and keeps the entry name; the name falls back to the id and is cut to 200", () => {
  const storage = createFakeStorage();
  C.librarySave(storage, mk("aaa", "Título A"), 1000);
  C.libraryRename(storage, "aaa", "Nome escolhido");
  const again = C.librarySave(storage, mk("aaa", "Outro título", { passage: "Sl 1" }), 5000);
  assert.equal(again.ok, true);
  assert.equal(again.created, false);
  assert.equal(again.entry.name, "Nome escolhido");
  assert.equal(again.entry.savedAt, ISO(5000));
  assert.equal(again.entry.sermon.title, "Outro título");
  assert.equal(C.readLibrary(storage).length, 1);

  assert.equal(C.librarySave(storage, mk("sem-titulo", "   "), 1).entry.name, "sem-titulo");
  assert.equal(C.librarySave(storage, mk("longo", "t".repeat(250)), 1).entry.name.length, 200);
});

test("[N-11.1] readLibrary sorts by savedAt descending, then by name in pt-BR order", () => {
  const storage = createFakeStorage();
  C.librarySave(storage, mk("old", "Antigo"), 1000);
  C.librarySave(storage, mk("new", "Novo"), 3000);
  C.librarySave(storage, mk("mid", "Meio"), 2000);
  assert.deepEqual(C.libraryIds(storage), ["new", "mid", "old"]);

  const ties = createFakeStorage();
  C.librarySave(ties, mk("zeta", "Zeta"), 5000);
  C.librarySave(ties, mk("agata", "Ágata"), 5000);
  C.librarySave(ties, mk("beta", "Beta"), 5000);
  assert.deepEqual(C.readLibrary(ties).map((e) => e.name), ["Ágata", "Beta", "Zeta"]);
  for (const e of C.readLibrary(ties)) assert.deepEqual(Object.keys(e).sort(), ["id", "name", "savedAt", "sermon"]);
});

test("[N-11.1][N-13.1] readLibrary skips invalid entries and survives corrupt data", () => {
  const good = { id: "ok", name: "Ok", savedAt: "2026-01-01T00:00:00.000Z", sermon: mk("ok") };
  const entries = [
    good,
    { ...good, id: 5, sermon: mk("five") },
    { ...good, id: "noname", name: 7, sermon: mk("noname") },
    { ...good, id: "nodate", savedAt: 1234, sermon: mk("nodate") },
    { ...good, id: "invalido", sermon: { title: 5 } },
    { ...good, id: "mismatch", sermon: mk("other") },
    null,
    "x",
  ];
  const storage = createFakeStorage({ initial: { "pulpito-app:library": JSON.stringify({ version: 1, entries }) } });
  assert.deepEqual(C.libraryIds(storage), ["ok"]);
  assert.deepEqual(C.readLibrary(storage), [good]);
  for (const bad of ["{oops", "null", "[]", '{"version":1}', '{"version":1,"entries":5}']) {
    storage.setItem("pulpito-app:library", bad);
    assert.deepEqual(C.readLibrary(storage), [], bad);
  }
  assert.deepEqual(C.readLibrary(createFakeStorage()), []);
});

test("[N-11.1] libraryGet returns the entry or null", () => {
  const storage = createFakeStorage();
  const a = mk("aaa", "Título A");
  C.librarySave(storage, a, 1000);
  assert.deepEqual(C.libraryGet(storage, "aaa"), { id: "aaa", name: "Título A", savedAt: ISO(1000), sermon: a });
  assert.equal(C.libraryGet(storage, "zzz"), null);
});

test("[N-11.1] libraryRename: trims, cuts to 200, rejects an empty name and an unknown id", () => {
  const storage = createFakeStorage();
  C.librarySave(storage, mk("aaa", "Título A"), 1000);
  const ok = C.libraryRename(storage, "aaa", "  Novo nome  ");
  assert.equal(ok.ok, true);
  assert.equal(ok.entry.name, "Novo nome");
  assert.equal(C.libraryGet(storage, "aaa").name, "Novo nome");
  assert.equal(C.libraryGet(storage, "aaa").sermon.title, "Título A", "the sermon title is untouched");
  assert.deepEqual(C.libraryRename(storage, "aaa", "   "), { ok: false, error: "empty-name" });
  assert.deepEqual(C.libraryRename(storage, "aaa", ""), { ok: false, error: "empty-name" });
  assert.equal(C.libraryGet(storage, "aaa").name, "Novo nome");
  assert.deepEqual(C.libraryRename(storage, "zzz", "Nome"), { ok: false, error: "not-found" });
  assert.equal(C.libraryRename(storage, "aaa", "y".repeat(300)).entry.name.length, 200);
});

test("[N-11.1] libraryDelete removes the entry; an unknown id is not-found", () => {
  const storage = createFakeStorage();
  C.librarySave(storage, mk("aaa", "A"), 1000);
  C.librarySave(storage, mk("bbb", "B"), 2000);
  assert.equal(C.libraryDelete(storage, "aaa").ok, true);
  assert.deepEqual(C.libraryIds(storage), ["bbb"]);
  assert.deepEqual(C.libraryDelete(storage, "aaa"), { ok: false, error: "not-found" });
});

// ---------------------------------------------------------------------------
// Failures never throw (R-8.6, N-12.3)
// ---------------------------------------------------------------------------

const QUOTA_CASES = [
  ["QuotaExceededError by name", quotaByName],
  ["NS_ERROR_DOM_QUOTA_REACHED by name", quotaByFirefoxName],
  ["code 22", quotaByCode22],
  ["code 1014", quotaByCode1014],
  ["a real DOMException", () => new DOMException("full", "QuotaExceededError")],
];
const OTHER_CASES = [
  ["a SecurityError", securityError],
  ["a plain Error", () => new Error("boom")],
  ["an error with an unrelated code", () => Object.assign(makeError("Error"), { code: 5 })],
];

test("[N-12.3][R-8.6] write functions report quota when the error is a quota error", () => {
  for (const [label, make] of QUOTA_CASES) {
    const st = () => createFakeStorage({ failSet: make() });
    assert.deepEqual(C.writeSession(st(), "x", C.createSession()), { ok: false, error: "quota" }, `${label}: writeSession`);
    assert.deepEqual(C.writeSettings(st(), C.DEFAULT_SETTINGS), { ok: false, error: "quota" }, `${label}: writeSettings`);
    assert.deepEqual(C.writeWorkingCopy(st(), { sermon: mk(), dirty: false }), { ok: false, error: "quota" }, `${label}: writeWorkingCopy`);
    assert.deepEqual(C.writeReadingOverride(st(), "x", [v(1, "a")]), { ok: false, error: "quota" }, `${label}: writeReadingOverride`);
    assert.deepEqual(C.librarySave(st(), mk(), 1), { ok: false, error: "quota" }, `${label}: librarySave`);
  }
});

test("[N-12.3][R-8.6] any other storage error is reported as unavailable", () => {
  for (const [label, make] of OTHER_CASES) {
    const st = () => createFakeStorage({ failSet: make() });
    assert.deepEqual(C.writeSession(st(), "x", C.createSession()), { ok: false, error: "unavailable" }, `${label}: writeSession`);
    assert.deepEqual(C.writeSettings(st(), C.DEFAULT_SETTINGS), { ok: false, error: "unavailable" }, `${label}: writeSettings`);
    assert.deepEqual(C.writeWorkingCopy(st(), { sermon: mk(), dirty: false }), { ok: false, error: "unavailable" }, `${label}: writeWorkingCopy`);
    assert.deepEqual(C.librarySave(st(), mk(), 1), { ok: false, error: "unavailable" }, `${label}: librarySave`);
  }
});

test("[N-12.3][R-8.6] a throwing getItem reads as absent: nothing throws and the defaults come back", () => {
  const st = () => createFakeStorage({ failGet: securityError() });
  assert.deepEqual(C.readSession(st(), "x", 5), C.createSession());
  assert.deepEqual(C.readReadingOverride(st(), "x"), []);
  assert.deepEqual(C.readSettings(st()), EXPECTED.DEFAULT_SETTINGS);
  assert.equal(C.readWorkingCopy(st()), null);
  assert.deepEqual(C.readLibrary(st()), []);
  assert.deepEqual(C.libraryIds(st()), []);
  assert.equal(C.libraryGet(st(), "x"), null);
  assert.deepEqual(C.applyReadingOverride(st(), mk("x")), mk("x"));
});

test("[N-12.3][R-8.6] no storage function throws when every storage method throws", () => {
  const boom = () => securityError();
  const storage = createFakeStorage({ failGet: boom(), failSet: boom(), failRemove: boom() });
  const calls = {
    readSession: () => C.readSession(storage, "x", 5),
    writeSession: () => C.writeSession(storage, "x", C.createSession()),
    readReadingOverride: () => C.readReadingOverride(storage, "x"),
    hasReadingOverride: () => C.hasReadingOverride(storage, "x"),
    writeReadingOverride: () => C.writeReadingOverride(storage, "x", [v(1, "a")]),
    removeReadingOverride: () => C.removeReadingOverride(storage, "x"),
    applyReadingOverride: () => C.applyReadingOverride(storage, mk()),
    syncReadingOverride: () => C.syncReadingOverride(storage, mk()),
    removeSermonData: () => C.removeSermonData(storage, "x"),
    readSettings: () => C.readSettings(storage),
    writeSettings: () => C.writeSettings(storage, {}),
    readWorkingCopy: () => C.readWorkingCopy(storage),
    writeWorkingCopy: () => C.writeWorkingCopy(storage, { sermon: mk(), dirty: true }),
    readLibrary: () => C.readLibrary(storage),
    libraryIds: () => C.libraryIds(storage),
    libraryGet: () => C.libraryGet(storage, "x"),
    librarySave: () => C.librarySave(storage, mk(), 1),
    libraryRename: () => C.libraryRename(storage, "x", "Nome"),
    libraryDelete: () => C.libraryDelete(storage, "x"),
  };
  for (const [name, fn] of Object.entries(calls)) assert.doesNotThrow(fn, name);
});

// ---------------------------------------------------------------------------
// Memory storage
// ---------------------------------------------------------------------------

test("[N-12.3] createMemoryStorage behaves like a Storage: strings, key(i), length, removeItem, clear, initial map", () => {
  const m = C.createMemoryStorage({ a: "1", b: "2" });
  assert.equal(m.getItem("a"), "1");
  assert.equal(m.getItem("nada"), null);
  assert.equal(m.length, 2);
  m.setItem("c", 3);
  assert.equal(m.getItem("c"), "3", "values are kept as strings");
  assert.equal(m.length, 3);
  assert.deepEqual([0, 1, 2].map((i) => m.key(i)).sort(), ["a", "b", "c"]);
  assert.equal(m.key(9), null);
  m.setItem("a", "novo");
  assert.equal(m.length, 3);
  m.removeItem("a");
  assert.equal(m.getItem("a"), null);
  assert.equal(m.length, 2);
  m.clear();
  assert.equal(m.length, 0);
  assert.equal(C.createMemoryStorage().length, 0);
});

test("[N-12.3] the core storage functions work on a memory storage", () => {
  const m = C.createMemoryStorage();
  assert.deepEqual(C.writeSession(m, "x", { ...C.createSession(), i: 1, started: true }), { ok: true });
  assert.equal(C.readSession(m, "x", 3).i, 1);
  assert.equal(C.librarySave(m, mk(), 1000).ok, true);
  assert.deepEqual(C.libraryIds(m), ["x-1"]);
});

// ---------------------------------------------------------------------------
// 14.2 Library writes keep entries the app cannot read
// ---------------------------------------------------------------------------

const rawEntries = (storage) => JSON.parse(storage.getItem("pulpito-app:library")).entries;
const rawEntry = (storage, id) => rawEntries(storage).find((e) => e && e.id === id);

function libraryWithUnreadable() {
  const readable = { id: "legivel", name: "Legível", savedAt: "2026-01-01T00:00:00.000Z", sermon: mk("legivel", "Legível") };
  const future = {
    id: "futuro",
    name: "De um app novo",
    savedAt: "2026-01-02T00:00:00.000Z",
    sermon: { ...mk("futuro", "Futuro"), schemaVersion: 2, novo: { campo: [1, 2, 3] } },
    extra: { chave: "valor" },
  };
  const broken = { id: "quebrado", name: "Quebrado", savedAt: "2026-01-03T00:00:00.000Z", sermon: { title: 5 }, marca: true };
  const storage = createFakeStorage({ initial: { "pulpito-app:library": JSON.stringify({ version: 1, entries: [readable, future, broken] }) } });
  return { storage, readable, future, broken };
}

test("[14.2][N-11.1] readLibrary still skips the entries it cannot read", () => {
  const { storage } = libraryWithUnreadable();
  assert.deepEqual(C.libraryIds(storage), ["legivel"]);
});

test("[14.2][N-11.1] save, rename and delete keep every other raw entry exactly as stored (schemaVersion 2, invalid, unknown keys)", () => {
  const { storage, future, broken } = libraryWithUnreadable();

  const saved = C.librarySave(storage, mk("novo", "Novo sermão"), 5000);
  assert.equal(saved.ok, true);
  assert.deepEqual(rawEntry(storage, "futuro"), future, "after librarySave");
  assert.deepEqual(rawEntry(storage, "quebrado"), broken, "after librarySave");
  assert.ok(rawEntry(storage, "novo"));
  assert.ok(rawEntry(storage, "legivel"));

  assert.equal(C.libraryRename(storage, "legivel", "Outro nome").ok, true);
  assert.equal(rawEntry(storage, "legivel").name, "Outro nome");
  assert.deepEqual(rawEntry(storage, "futuro"), future, "after libraryRename");
  assert.deepEqual(rawEntry(storage, "quebrado"), broken, "after libraryRename");

  assert.equal(C.libraryDelete(storage, "novo").ok, true);
  assert.equal(rawEntry(storage, "novo"), undefined);
  assert.deepEqual(rawEntry(storage, "futuro"), future, "after libraryDelete");
  assert.deepEqual(rawEntry(storage, "quebrado"), broken, "after libraryDelete");
  assert.deepEqual(rawEntries(storage).map((e) => e.id).sort(), ["futuro", "legivel", "quebrado"]);
  assert.equal(JSON.parse(storage.getItem("pulpito-app:library")).version, 1);
});

test("[14.2] an update of a saved sermon changes only its own raw entry", () => {
  const { storage, future, broken } = libraryWithUnreadable();
  const again = C.librarySave(storage, mk("legivel", "Título novo", { passage: "Sl 9" }), 9000);
  assert.equal(again.created, false);
  assert.equal(rawEntry(storage, "legivel").sermon.passage, "Sl 9");
  assert.equal(rawEntries(storage).length, 3);
  assert.deepEqual(rawEntry(storage, "futuro"), future);
  assert.deepEqual(rawEntry(storage, "quebrado"), broken);
});

test("[14.2] when the stored library is absent or has another shape, writes start from an empty list", () => {
  for (const stored of [undefined, "{oops", "null", "[]", '{"version":2,"entries":[{"id":"a"}]}', '{"version":1,"entries":5}']) {
    const storage = createFakeStorage({ initial: stored === undefined ? {} : { "pulpito-app:library": stored } });
    const r = C.librarySave(storage, mk("novo", "Novo"), 1000);
    assert.equal(r.ok, true, String(stored));
    assert.deepEqual(rawEntries(storage).map((e) => e.id), ["novo"], String(stored));
    assert.equal(JSON.parse(storage.getItem("pulpito-app:library")).version, 1);
  }
});

// ---------------------------------------------------------------------------
// 14.4 Rename and delete report write failures
// ---------------------------------------------------------------------------

function failingLibrary() {
  let failure = null;
  const storage = createFakeStorage({ failSet: () => failure });
  C.librarySave(storage, mk("aaa", "Título A"), 1000);
  C.librarySave(storage, mk("bbb", "Título B"), 2000);
  return { storage, fail: (e) => { failure = e; }, before: storage.getItem("pulpito-app:library") };
}

test("[14.4][N-12.3] libraryRename and libraryDelete return the write error and change nothing when the write fails", () => {
  for (const [label, make, error] of [
    ["quota by name", quotaByName, "quota"],
    ["quota by code 22", quotaByCode22, "quota"],
    ["a security error", securityError, "unavailable"],
    ["a plain error", () => new Error("boom"), "unavailable"],
  ]) {
    const { storage, fail, before } = failingLibrary();
    fail(make());
    assert.deepEqual(C.libraryRename(storage, "aaa", "Novo nome"), { ok: false, error }, `${label}: rename`);
    assert.deepEqual(C.libraryDelete(storage, "aaa"), { ok: false, error }, `${label}: delete`);
    assert.equal(storage.getItem("pulpito-app:library"), before, `${label}: stored value untouched`);
    fail(null);
    assert.equal(C.libraryRename(storage, "aaa", "Novo nome").ok, true, `${label}: works once the storage works`);
  }
});

test("[14.4] the other library results keep their contract: empty-name and not-found are not write errors", () => {
  const { storage, fail } = failingLibrary();
  fail(quotaByName());
  assert.deepEqual(C.libraryRename(storage, "aaa", "   "), { ok: false, error: "empty-name" });
  assert.deepEqual(C.libraryRename(storage, "zzz", "Nome"), { ok: false, error: "not-found" });
  assert.deepEqual(C.libraryDelete(storage, "zzz"), { ok: false, error: "not-found" });
});
