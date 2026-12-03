# app/: the Lighthouse app (web + inside the desktop shell)

Plain static files, no build step and no dependencies. Served by GitHub Pages, by `scripts/serve.mjs` (`npm run serve`,
port 4173, the tests' server) and by the Electron shell (`desktop/main.js`, `app://lighthouse`). Opening `index.html` from
disk (`file://`) does **not** work any more: ES modules and `fetch()` need http(s) (decision of the split, see git log).

```
app/
├── index.html              <head> metas + CSP, <link css>, <script type=module src=js/boot.js>, <link modulepreload> list, the body markup
├── css/index.css           all styles (section comments in Portuguese: capa, painel lateral, biblioteca, editor…)
├── i18n/
│   ├── pt-BR.json          { messages: { "<key>": "<Portuguese>" } }   same keys as en.json (a test checks it)
│   └── en.json             { messages: { "<key>": "<English>" } }
├── assets/examples/        pt-BR.json, en.json: the example sermons, fetched only when needed (`i18n.js` loadExample)
├── js/                     the app (this file's map below); js/package.json = { "type": "module" }
├── sw.js                   service worker: network first, offline fallback; SHELL = every file the app can load
├── manifest.webmanifest, icons/, fonts/ (OpenDyslexic)
```

## How it starts and loads (read before moving code)

1. `index.html` is `<html data-booting>` (CSS hides the body) and loads **`js/boot.js`**, which: applies the stored theme/accent/font
   (`look.js`), loads the language file (`i18n.js` → `t()` can translate), then `import("./main.js")`, and finally removes `data-booting`.
   Modules call `t()` while they load, so nothing that calls `t()` at top level may be imported before `loadI18n()` has run.
2. `main.js` is the **eager** app: storage, state, presenter (cover, slides, timers, keys), router, language switch, theme switch.
3. Everything else is a **chunk** (`lazy.js` → `CHUNKS`), loaded on first use. A chunk is a group of modules loaded together.
   Eager code and other chunks never `import` a chunk's modules (a unit test fails if they do). They call through `lazy.js`:
   - `hooks.name?.()`           only if the chunk is already loaded (refreshing/closing a panel nobody opened is a no-op);
   - `callLazy(chunk, name, …)` loads the chunk, then calls (async; returns a promise);
   - `lazyFn(chunk, name)`      the same as a function for `on(el, "click", …)`.
   Each chunk module ends with `Object.assign(hooks, { … })` listing what others may call. **Exception:** `features/desktop.js`
   imports the library chunk directly (the desktop shell needs it at once).
4. `index.html` has a `<link rel="modulepreload">` per eager module (so the module graph downloads in parallel), and `sw.js` lists
   every file for offline use. **Adding, renaming or deleting a file under `js/`: update `sw.js` SHELL (and bump `CACHE`), the
   modulepreload list if it is eager, and `CHUNKS` if it is lazy.** `test/unit/app-files.test.js` checks all of it.
5. Shared mutable state is one object, `S` in `state.js` (`S.working`, `S.session`, `S.settings`, `S.storage`, …). Never keep a
   cross-module `let`; put it in `S`.

## Feature → files

| Feature | Files |
|---|---|
| Cover, slides, reading slide, end slide (what the audience-facing screen shows) | `presenter/render.js` (`render`, `coverSlide`, `itemSlide`, `readingSlide`, `endSlide`, `renderPanel` = the "Detalhes" side panel) |
| Item context popover and item-to-note links (data: a point is a string or `{text, context, note}`; a note gets an `id` when linked, and then the file is `schemaVersion` 2) | `presenter/context.js` (`itemNode`, popover), `presenter/actions.js` (`followNote`), `features/editor/item.js`, `core/editor-ops.js` (`setPointContext`, `linkPoint`, `removeNote`), `core/helpers.js` (`pointText`, `makePoint`) |
| Slide navigation, start/pause/reset, panel open/pin | `presenter/actions.js` (`go`, `togglePause`, `startSession`, `setPanel`, `togglePin`) |
| Clock tick, wake lock, full screen, timer colours | `presenter/clock.js` (`tick`, `paintTimer`, `keepAwake`, `enterFullscreen`) |
| Keyboard and touch in the presenter | `presenter/input.js` (`handleKey`, `handleTouchStart/End`) |
| Pure timer/session rules (elapsed, warn/late states, resolveTimers) | `core/timers.js`, `core/time.js` |
| Routes (`#/`, `#/prompt`, `#/editar`, `#/novo`, `#/biblioteca`, `#/exemplo`) | `router.js` (`route`, lazy view entry, focus after load) |
| Language (choose, load json, `t()`, switch button, translate static markup) | `i18n.js`, `language.js`, `core/locale.js`, `i18n/*.json`; the example sermon: `assets/examples/*.json` |
| Theme / accent / font applied to `<html>`, theme switch | `look.js` (before first paint), `appearance.js` (`applyLook`, `toggleTheme`), `core/appearance.js` (contrast math, presets, fonts) |
| Working sermon, session, settings, library storage glue, `activate()` | `state.js`, `core/storage.js` |
| Sermon JSON: parse, validate, canonical text | `core/json.js`, `core/validate.js`, `core/serialize.js`, `core/ids.js` |
| Inline markup `*italic* **bold**`, verses | `core/markup.js` |
| Saved sermons panel: one list of cover cards (browser library, sermons folder, Google Drive), open/edit/delete with an in-page confirm, the ⋯ menu (open from computer, Drive) | chunk **library**: `features/library.js` (covers are read lazily: `desktopReadSermon`, `fetchDriveSermon`) |
| Paste/import JSON, open a file, import result box | chunk **library**: `features/import.js` |
| Save to library, "Salvar arquivo" download | chunk **library**: `features/save.js` |
| Google Drive (sign-in, save, list for the panel, trash) | chunk **library**: `features/drive.js`; pure helpers `core/drive.js`; client id in `core/constants.js` (`DRIVE`) |
| Desktop shell integration (folder library, autosave, native dialogs, updates, DND tip, mac title bar) | chunk **desktop**: `features/desktop.js` (only when `window.lighthouseDesktop`); main side in `desktop/` |
| "Gerar slides com IA" view and the chatbot prompt | chunk **prompt**: `features/prompt-view.js`; text in `core/prompt.js` |
| "Novo sermão": empty sermon in the editor + a non-dismissable window (blank or AI) | chunk **newview**: `features/new-view.js` (markup `#newDialog`) |
| Web "download the desktop app" dialog | chunk **hint**: `features/download-hint.js` |
| Editor ("Editar sermão") | chunk **editor**: `features/editor/*` (below) |
| Editor operations on data (move/duplicate/delete slide, split/join entry, appearance change) | `core/editor-ops.js` (lazy); undo/redo history `core/history.js` (eager, `state.js` creates it) |
| Messages shown to the user (keys `msg.*`) | `messages.js` (`MSG`), plus `t("…")` calls next to the code |
| DOM helpers (`$`, `el`, `on`, `renderInline`) | `dom.js` |

### The editor chunk (`js/features/editor/`)
`index.js` entry: `refreshEditor` (first call also `bindEditor`), `edit()` (every change goes through it: history, autosave, mirrors),
`clearEditor`, keys · `fields.js` contenteditable fields: caret, paste, Enter/Backspace, `FIELDS` table · `canvas.js` the slide
canvas, minutes control · `thumbs.js` thumbnail rail · `item.js` an item's context and note link · `notes.js` side notes and the entry lists (points, note items) ·
`slide-ops.js` add/duplicate/delete/move slide, layout menu, undo/redo · `drag.js` drag-and-drop reorder · `menu.js` the one
shared popup menu · `toast.js` the "Desfazer" toast · `design.js` the Design and Timers popovers.

## Rules the tests enforce (`test/unit/static-security.test.js`, `app-files.test.js`)
- CSP: `script-src 'self'; style-src 'self'`, so no inline scripts, no inline `<style>`, no `style="…"` attributes (set styles through
  `element.style` / CSS classes). `connect-src 'self' https://www.googleapis.com`.
- Never use `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`eval`/`new Function`/`DOMParser`. Text goes through `textContent`/`createTextNode`.
- Allowed requests: Drive (`driveFetch`), the language file and the example sermon (`i18n.js`), and the two `import()` of `boot.js` and `lazy.js`. Any other `fetch(`/`import(` fails the test.
- Every user-facing text is a key (`area.thing`) passed through `t()` or put in the markup as `data-i18n*`; a new key needs a text in both
  `i18n/pt-BR.json` and `i18n/en.json` (`test/unit/i18n.test.js` fails otherwise, and also for keys nothing uses). `index.html` keeps the English text as fallback.
- `core/` has no DOM or browser globals (see `core/CLAUDE.md`).
