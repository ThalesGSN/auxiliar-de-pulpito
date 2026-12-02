# Lighthouse app: map of the repository

A sermon presenter (big letters, one part at a time, timers, notes). One web app (`app/`) used two ways: hosted on GitHub
Pages and inside an Electron shell (`desktop/`, "Lighthouse Sermons"). Zero runtime dependencies in the web app; the
only npm dependency is `electron-updater` (desktop). Text in the code is Portuguese (the source language) plus an English file.

**Before searching the code, read the map for the area you are changing:**
- the web app, feature by feature → [app/CLAUDE.md](app/CLAUDE.md) (start here for almost every change)
- pure logic (validation, timers, storage, prompt…) → [app/js/core/CLAUDE.md](app/js/core/CLAUDE.md)
- tests: which spec covers what, how to run → [test/CLAUDE.md](test/CLAUDE.md)

## Top level
| Path | What |
|---|---|
| `app/` | the web app: `index.html`, `css/`, `js/`, `i18n/`, `sw.js`, `manifest.webmanifest`, `fonts/`, `icons/` |
| `index.html` (root) | the landing page (`/`), separate from the app; links to `app/`, `app/#/exemplo`, `app/#/biblioteca` |
| `desktop/` | Electron main process: `main.js` (windows, `app://lighthouse` protocol, IPC), `preload.js` (`window.lighthouseDesktop`), `api.d.ts` (its types), `config.js`, `lib/*` |
| `examples/` | the two example sermons as `.json`; the same data is the `example` in `app/i18n/*.json` (a unit test checks they are equal: **change both**) |
| `test/` | `unit/` (node:test), `e2e/` (Playwright, web), `desktop/` (unit + Electron e2e + `CONTRACT.md`), `fixtures/` |
| `scripts/` | `serve.mjs` (static server for the tests, `npm run serve`), `screenshots.mjs`, `write-drive-config.js` |
| `docs/`, `assets/` | README screenshots, how-to-test notes, icons |
| `PLAN*.md`, `lighthouse-app-requirements.md` | requirement ids (`N-…`, `H-…`, `E-…`, `D-…`) that test names refer to |
| `dist/`, `test-results/` | build/test output, never edit |

## `desktop/lib/` (all CommonJS, Electron injected so they run in plain Node tests)
`library-store.js`/`library-service.js` the folder of `.srm` files (list, read, save, rename, trash) ·
`autosave.js` debounced saves · `open-requests.js` files the OS asks to open · `dialogs.js` native open/save/confirm ·
`drive-oauth.js` Google sign-in for the desktop (loopback) · `updates.js` electron-updater / release-page link ·
`presentation.js` do-not-disturb while presenting · `prefs.js` · `migrate.js` browser library → folder · `paths.js` (incl. `resolveAppAsset`,
which decides what `app://` may serve) · `quit.js` flush-then-quit · `crash.js` · `csp.js` the page's CSP (the page has no inline scripts,
so it is the meta policy as a header). The page talks to all this only through `window.lighthouseDesktop`
(`app/js/features/desktop.js` is the page side). Contracts: `test/desktop/CONTRACT.md`.

## Commands
`npm run test:unit` · `npm run test:e2e` (starts `scripts/serve.mjs` itself) · `npm run test:desktop:unit` · `npm run test:desktop:e2e`
· `npm run test:all` · `npm run serve` (http://127.0.0.1:4173/app/) · `npm run desktop:dev` · `npm run desktop:dist`.
There is no build step for the web app: edit `app/` and reload.

## Conventions
- No `file://` support for `app/` (ES modules). Always serve over http(s) (or the desktop `app://`).
- No new runtime dependency, no network call besides Google Drive (opt-in) and the app's own files.
- A new user-facing text: write it in Portuguese through `t()`, add the English in `app/i18n/en.json`.
- New file under `app/js/`: update `app/sw.js` (SHELL + `CACHE`), `CHUNKS` in `app/js/lazy.js` or the modulepreload list in `index.html`.
