# test/: where the tests are

Test names carry requirement ids (`[N-13.2]`, `[H-3.1]`, `[E-9.1]`, `[D-5]`…) defined in `lighthouse-app-requirements.md` and `PLAN*.md`.

| Suite | Run | What |
|---|---|---|
| `unit/` | `npm run test:unit` | `node --test`. Core logic through `unit/helpers/load-core.js` (`loadCore()` = `app/js/core/index.js`, with both language files loaded), plus static checks of the source |
| `e2e/` | `npm run test:e2e` | Playwright against `scripts/serve.mjs` (projects `desktop` and `mobile`; a test tagged `@mobile` runs in both). Helpers in `e2e/helpers/` (`app.js` = `openApp`, `go`, `trackErrors`) |
| `desktop/unit/` | `npm run test:desktop:unit` | `desktop/lib/*` in plain Node, per `desktop/CONTRACT.md` |
| `desktop/e2e/` | `npm run test:desktop:e2e` | the real Electron app (`desktop/e2e/helpers/electron.js` `launch()`) |

## Which spec for which feature (e2e)
presenter/timers: `timers`, `timer-options`, `reading`, `slides`, `session`, `touch`, `layout`, `sidepanel`, `panel` · item context and note links: `item-context` (unit: `item-extras`)
· cover/home bar: `cover`, `home`, `routes`
· library/files/import: `library`, `files`, `import`, `new`, `prompt` · editor: `editor`, `review-fixes`, `review-home` · look: `appearance`, `a11y`
· language: `language`, `landing`, `landing-download` · Drive: `drive` · desktop seam on the web: `desktop-seam`, `download-hint`
· privacy/CSP/offline: `privacy`, `pwa` · lazy loading of chunks: `lazy-loading` · smoke: `smoke`, `regression`.

## Static unit tests that guard the architecture
`static-security.test.js` (CSP, forbidden tokens, one script element, fonts) · `app-files.test.js` (sw.js file list, chunks vs eager graph,
modulepreload) · `i18n.test.js` (both language files have the same keys and placeholders, every key used exists, no orphan keys) · `core-api.test.js` (core is frozen, no browser globals,
the API list) · `example.test.js` (the example sermons in `app/assets/examples/` are valid, canonical and in sync).

## Notes
- In-page access to the core from a Playwright test: `await import(new URL("js/core/index.js", document.baseURI).href)` (there is no global).
- A test that edits the app's client id for Drive intercepts `**/app/js/core/constants.js` (see `e2e/drive.spec.js`).
- In the Electron tests the page boots in modules after `domcontentloaded`; `launch()` waits for `data-booting` to go before it reloads.
