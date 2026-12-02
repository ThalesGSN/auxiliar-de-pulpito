"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore, readCoreSource } = require("./helpers/load-core");
const { EXPECTED, fixtureJson } = require("./helpers/fixtures");

const C = loadCore();

// PLAN.md 4.13: the complete export list.
const CONSTANT_NAMES = [
  "SCHEMA_VERSION", "EXAMPLE_ID", "LIMITS", "STORAGE_KEYS", "DEFAULT_SETTINGS", "THEME_COLORS",
  "MIN_CONTRAST", "ACCENT_PRESETS", "FONTS", "PROMPT_EXAMPLE", "EDITOR_HISTORY", "SERMON_FILE_EXT", "DRIVE",
  // Timer options
  "DEFAULT_TIMERS", "TIMER_LIMITS",
];
const FUNCTION_NAMES = [
  "parseJson", "extractJson", "readSermonText", "validateSermon", "serializeSermon", "exportFilename",
  "sermonsEqual", "isExampleSermon", "slugify", "uniqueId", "resolveIdCollision", "createEmptySermon",
  "forkSermon", "tokenizeInline", "parseVerses", "normalizeStoredVerses", "parseVerseLines",
  "formatVerseLines", "formatClock", "formatMinutes", "estimatedMinutes", "slideLabelLine",
  "coverLabelLine", "itemTimerState", "parseMinutesInput", "parseDurationInput", "formatDateTimeBR",
  "createSession", "normalizeSession", "sessionStart", "sessionGo", "sessionTogglePause", "sessionReset",
  "sessionElapsed", "sessionSlideElapsed", "presentationLength", "fitSession", "createMemoryStorage", "sessionKey", "readingKey",
  "readSession", "writeSession", "readReadingOverride", "hasReadingOverride", "writeReadingOverride",
  "removeReadingOverride", "applyReadingOverride", "syncReadingOverride", "removeSermonData",
  "normalizeSettings", "readSettings", "writeSettings", "readWorkingCopy", "writeWorkingCopy",
  "readLibrary", "libraryIds", "libraryGet", "librarySave", "libraryRename", "libraryDelete",
  "normalizeHex", "relativeLuminance", "contrastRatio", "adjustAccent", "effectiveAccent",
  "resolveTheme", "accentPresetId", "fontById", "buildPrompt", "moveItem", "moveSlide",
  "createEmptySlide", "changeSlideType", "blockToEditor", "editorToBlock", "slideHasContent",
  "blockHasContent",
  // PLAN-editor 3.8
  "insertSlideAfter", "duplicateSlide", "deleteSlide", "splitEntry", "joinEntry", "stepMinutes",
  "changeBlockKind", "createHistory", "historyRecord", "historyUndo", "historyRedo", "canUndo", "canRedo",
  "resolveAppearance", "changeAppearance",
  // Timer options
  "resolveTimers", "changeTimers", "timerVisibility", "totalTimerState",
  // Google Drive
  "buildOAuthUrl", "parseOAuthRedirect", "driveFolderQuery", "driveFilesQuery", "buildMultipartBody", "driveErrorKind", "driveAppProperties", "driveFileSummary",
];

function isDeepFrozen(value) {
  if (value === null || typeof value !== "object") return true;
  if (!Object.isFrozen(value)) return false;
  return Object.values(value).every(isDeepFrozen);
}

test("[N-1.2] every public name from PLAN 4.13 is defined (constants and functions)", () => {
  const missing = CONSTANT_NAMES.filter((n) => C[n] === undefined);
  const notFunctions = FUNCTION_NAMES.filter((n) => typeof C[n] !== "function");
  assert.deepEqual(missing, [], "missing constants");
  assert.deepEqual(notFunctions, [], "missing functions");
});

test("[N-1.2][N-7.1][N-8.1][N-12.2] constants equal PLAN 4.1", () => {
  assert.equal(C.SCHEMA_VERSION, 1);
  assert.equal(C.EXAMPLE_ID, "sermao-exemplo");
  assert.equal(C.MIN_CONTRAST, 4.5);
  assert.deepEqual(C.LIMITS, EXPECTED.LIMITS);
  assert.equal(C.LIMITS.maxSlides, 200);
  assert.deepEqual(C.STORAGE_KEYS, EXPECTED.STORAGE_KEYS);
  assert.deepEqual(C.DEFAULT_SETTINGS, EXPECTED.DEFAULT_SETTINGS);
  assert.deepEqual(C.THEME_COLORS, EXPECTED.THEME_COLORS);
  assert.deepEqual(C.ACCENT_PRESETS.map((p) => ({ ...p, label: C.t(p.label) })), EXPECTED.ACCENT_PRESETS); // a label is an i18n key; the fixture has it in Portuguese
  assert.deepEqual(C.FONTS.map((f) => f.id), ["padrao", "charter", "georgia", "humanista", "verdana", "opendyslexic"]);
});

test("[E-7.1] EDITOR_HISTORY equals PLAN-editor 3.3 and is deep-frozen", () => {
  assert.deepEqual(C.EDITOR_HISTORY, { limit: 100, coalesceMs: 800 });
  assert.ok(isDeepFrozen(C.EDITOR_HISTORY));
});

test("[N-4.1] PROMPT_EXAMPLE is exactly the object from PLAN 11.2 (same key order)", () => {
  const expected = fixtureJson("prompt-example.json");
  assert.deepEqual(C.PROMPT_EXAMPLE, expected);
  assert.equal(JSON.stringify(C.PROMPT_EXAMPLE), JSON.stringify(expected));
});

test("[N-13.1] PulpitCore and every exported constant are deep-frozen", () => {
  assert.ok(Object.isFrozen(C), "PulpitCore itself is frozen (Object.freeze)");
  for (const name of CONSTANT_NAMES) {
    assert.ok(isDeepFrozen(C[name]), `${name} must be deep-frozen`);
  }
});

test("[N-1.2][N-13.2] the core modules have no browser globals (PLAN 3.1 list, matched with \\b)", () => {
  const code = readCoreSource();
  assert.notEqual(code.trim(), "", "the core source must not be empty");
  const forbidden = [
    "window", "document", "navigator", "localStorage", "sessionStorage", "location",
    "fetch", "XMLHttpRequest", "setTimeout", "setInterval",
  ];
  const found = forbidden.filter((id) => new RegExp("\\b" + id + "\\b").test(code));
  assert.deepEqual(found, [], "forbidden identifiers inside the core");
});
