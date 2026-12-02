# app/js/core: pure logic (the former `PulpitCore`)

No DOM, no `window`, no `localStorage`, no timers, no `fetch`: everything takes plain values (storage and the clock are
injected) and returns plain values. A unit test scans these files for browser globals. Every exported constant is deep-frozen
(`deepFreeze` in `helpers.js`).

| Module | What is in it |
|---|---|
| `constants.js` | limits, storage keys, defaults, themes, accent presets, fonts, timer options, `DRIVE`, example ids |
| `locale.js` | `t()`, `setLocale/getLocale`, `chooseLocale`, `setMessages(messages, language)` (the language file's messages are put here by `js/i18n.js`; `t(key)` looks the key up in the current language) |
| `helpers.js` | `deepFreeze`, `clone`, issue builders |
| `json.js` | strict `parseJson`, tolerant `extractJson` (JSON inside chatbot text) |
| `validate.js` | any input → canonical sermon (`validateSermon`), with errors/warnings |
| `serialize.js` | `readSermonText`, `serializeSermon`, `exportFilename`, `sermonsEqual` |
| `ids.js` | slugs, collisions, `createEmptySermon`, `forkSermon` |
| `markup.js` | `tokenizeInline` (`*italic*`, `**bold**`), verses parse/format |
| `time.js` | clock/minutes formatting, timer colour states, cover label line |
| `timers.js` | timer options (`resolveTimers`, `changeTimers`) and the session (slide index + timers, `session*` functions) |
| `storage.js` | working copy, library, settings, session, reading override (all over an injected Storage, never throws) |
| `appearance.js` | colour/contrast maths, theme resolution, `resolveAppearance` |
| `history.js` | undo/redo history (used by `state.js`, so eager) |
| `prompt.js` | **lazy** the chatbot prompt (`buildPrompt`, example sermon for the prompt, Portuguese and English) |
| `editor-ops.js` | **lazy** editor operations on data (`moveSlide`, `splitEntry`, `changeAppearance`, …) |
| `drive.js` | **lazy** Google Drive URLs, queries, request bodies (pure) |
| `index.js` | the whole API in one frozen `core` object. **For tests and tools only**: the app imports modules directly so lazy ones stay lazy |

Eager modules must not import `prompt.js`, `editor-ops.js` or `drive.js` (`app-files.test.js` checks the eager graph).
New pure function: put it in the module of its topic, `export` it, add it to `index.js` (the tests reach it as `loadCore().name`).
