# Pulpit Assistant — Requirements

This document describes what the Pulpit Assistant (`app/index.html`) must do. It is based on the current implementation.

## 1. Purpose

The Pulpit Assistant is a full-screen presenter view that a preacher uses while preaching a sermon from a laptop or tablet. It shows one sermon section at a time in large type, with short reminders. It times the sermon overall and section by section. Full notes are available in a side panel on demand.

## 2. Scope and constraints

- **R-2.1** The app is plain static files: one HTML page, one stylesheet, ES modules and two language JSON files. It has no external dependencies, no build step and no server.
  - *Note (v3):* The former single file was split: `app/index.html` (markup), `app/css/index.css`, `app/i18n/{pt-BR,en}.json` and `app/js/**` (ES modules, loaded lazily where possible; see `app/CLAUDE.md`). The repository's other files (the example JSON, tests, a local test server) are never loaded at runtime. "No server" means no backend: GitHub Pages only serves static files (N-1.1).
- **R-2.2** It works offline once loaded (service worker, N-1.7). *Note (v3):* it no longer opens from disk (`file://`): ES modules and `fetch()` of the language file need http(s) (GitHub Pages, `npm run serve`, or the desktop app's `app://`).
  - *Note (v2):* The hosted copy also works offline once it has been opened, through its service worker (N-1.7).
- **R-2.3** All sermon content lives in one configuration object (`SERMON`) at the top of the file. Preparing a new sermon means editing only that object.
  - *Note (v2):* Sermon content is now data in the JSON format of N-2. It comes from the current sermon, the library, a pasted or opened file, or the editor. The embedded example has its own JSON block. Preparing a sermon no longer requires editing the file.
- **R-2.4** The user interface language is Brazilian Portuguese (`pt-BR`). Configuration field names are in English; the sermon content itself is in Portuguese.
  - *Note (v2):* Sermon content may be in any language. The prompt asks chatbots to keep the sermon's original language (N-4.2). The UI stays in pt-BR.
- **R-2.5** It must work on desktop browsers (keyboard) and on touch devices such as iPad and phones (touch and swipe).

## 3. Content model

### 3.1 Sermon

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique key. Used to namespace saved state. |
| `title` | string | Sermon title, shown on the cover. |
| `passage` | string | Scripture reference, shown on the cover (e.g. "Tiago 2.1-13"). |
| `reading` | object | Scripture reading (see 3.3). |
| `slides` | array | Ordered list of slides (see 3.2). |

### 3.2 Slides

Each slide has a `type` of `"cover"`, `"item"` (sermon section) or `"reading"` (scripture reading).

| Field | Applies to | Description |
|---|---|---|
| `minutes` | item, reading | Planned minutes; decimals allowed (e.g. `4.5`). Optional. |
| `label` | item, reading | Small label above the title (e.g. "Introdução", "I · vv. 1-7"). May be empty. |
| `title` | item | Large headline, readable at a glance. |
| `points` | item | Up to 3 short reminders shown under the title. |
| `details` | item | Full notes for the side panel: a list of blocks (see below). |

Each `details` block has a `label` (block heading) and one of:
- `items`: array of strings, rendered as an ordered list lettered a), b), c);
- `text`: a single paragraph;
- `paragraphs`: an array of paragraphs.

- **R-3.1** Text fields support lightweight markup: `*italic*` and `**bold**`. All other content is HTML-escaped.
  - *Note (v2):* Markup is turned into DOM nodes and all text is set with `textContent`, so nothing is ever interpreted as HTML (N-13.2).
- **R-3.2** The first slide is the cover. It is excluded from the slide count and the progress bar.
  - *Note (v2):* When imported content has no cover, the app adds one, and it removes extra covers (N-2.2).

### 3.3 Reading

| Field | Description |
|---|---|
| `reference` | Passage reference (e.g. "Tiago 2.1-13"). |
| `version` | Bible version abbreviation (e.g. "NAA"). |
| `verses` | Array of `{ n, text }` (verse number, verse text). May be empty, so the text can be pasted in at runtime. |

## 4. Screens

### 4.1 Cover

- **R-4.1.1** Shows the reference and the **estimated time** ("Tempo estimado"), which is the sum of `minutes` across all slides, rounded to two decimals.
- **R-4.1.2** Durations under 1 minute are shown in seconds (e.g. "30 s"). Longer ones are shown in minutes with a decimal comma (e.g. "19,5 min").
- **R-4.1.3** Shows the sermon title and a primary button. The button reads "Start" before the sermon begins and "Continuar" (Continue) when a session is in progress past the cover.
- **R-4.1.4** When a session has started, the cover also offers "Reiniciar do zero" (Reset), which clears progress and timers.
- **R-4.1.5** Shows a hint line listing the keyboard shortcuts and touch gestures.
- **R-4.1.6** The top bar, progress bar and tap zones are hidden on the cover.

### 4.2 Item slide

- **R-4.2.1** Shows the label, followed by the planned time if one is set (e.g. "INTRODUÇÃO · 2 min"). The label line is omitted when both are empty.
- **R-4.2.2** Shows the title in very large type and the reminders as an accent-marked list.

### 4.3 Reading slide

- **R-4.3.1** Shows the label line, the passage reference and the version.
- **R-4.3.2** Shows the verses as continuous text in a serif font, with superscript verse numbers. The text area scrolls on its own and the text can be selected.
- **R-4.3.3** If no verses are available, it shows a message and a "Colar texto <version>" (Paste text) button.
- **R-4.3.4** When verses exist, a small "substituir texto" (Replace text) link lets the user paste a new version.
- **R-4.3.5** Pasting opens a textarea with Save and Cancel buttons. Saved text is parsed into verses (see R-4.3.6), stored in local storage and takes precedence over `verses` from the configuration. Text saved by older versions in the `{ n, t }` format is still read.
  - *Note (v2):* Saved text is also written into the current sermon, so it is exported and shown in the editor. Editing the verses in the editor updates or removes the stored text, so it never hides newer verses (N-12.4).
- **R-4.3.6** The verse parser must:
  - remove footnote markers such as `#1Co 1.26`;
  - collapse all whitespace, including line breaks;
  - split the text on verse numbers in sequence (1, 2, 3…). A number counts as a verse number only when it comes at the start of the text or after whitespace or punctuation, and is followed by a letter, quote or parenthesis. Both "1 Text" and "1Text" are accepted.
  - If no verse "1" is found, the whole text becomes verse 1. Empty input is ignored.
- **R-4.3.7** Tap zones are disabled on the reading slide, so scrolling and selecting text don't change the slide.

## 5. Timers

- **R-5.1** **Total timer** (top right): elapsed time since Start. Clicking it, or pressing `T`, pauses and resumes it. When paused, it is dimmed and shows a pause symbol.
- **R-5.2** **Item timer** (top left, labelled "item"): a countdown of the current slide's `minutes`. It is hidden when the slide has no `minutes`.
  - **R-5.2.1** It turns **yellow** during the last 20% of the planned time.
  - **R-5.2.2** It turns **red** when the time runs out, and then counts up the overrun with a `+` prefix (e.g. `+00:42`).
  - **R-5.2.3** The countdown rounds up to the next second, so it shows `00:00` only when the time has actually run out.
- **R-5.3** Time spent on each slide is accumulated: going back to a slide resumes its countdown from where it was left.
- **R-5.4** Pausing stops both the total and the item timers. The item timer is dimmed while paused.
- **R-5.5** Time format is `mm:ss`, or `h:mm:ss` from one hour on. The display updates at least 4 times per second.

## 6. Navigation

- **R-6.1** A slide counter (`n / total`) and a thin progress bar along the bottom edge show the current position.
- **R-6.2** Keyboard shortcuts (ignored while typing in the paste textarea):

| Keys | Action |
|---|---|
| `→`, `PageDown`, `Space`, `Enter` | Next slide (on the cover: Start) |
| `←`, `PageUp`, `Backspace` | Previous slide |
| `Home` / `End` | First / last slide |
| `D` | Toggle the details panel |
| `T` | Pause or resume the timers |
| `F` | Pin or unpin the details panel |
| `Esc` | Close the details panel |

*Note (v2) on R-6.2:* Shortcuts are ignored outside the presentation, while typing in any input, textarea or select, and while Ctrl, Cmd or Alt is held. Enter on a focused link follows the link (N-15.4).

- **R-6.3** Touch:
  - *Note (v2):* Swipes are ignored outside the presentation and when they start in any text field (N-15.5).
  - Tapping the left or right edge zone goes to the previous or next slide. Each zone is 18% of the screen width and starts below the top bar.
  - A horizontal swipe changes the slide: left for next, right for previous. To count as a swipe, the movement must be at least 50 px, mostly horizontal (|dx| ≥ 1.3 × |dy|) and shorter than 700 ms.
  - Swiping left from the rightmost 30 px of the screen opens the details panel.
  - Swipes that start inside the panel or the textarea are ignored. Swipes on the cover do nothing.
- **R-6.4** Navigating forward from the cover before the sermon has started triggers Start.

## 7. Details panel

- **R-7.1** A side panel shows the current slide's title and its `details` blocks. Block headings are in the accent color.
- **R-7.2** If a slide has no details, the panel shows a placeholder. On the reading slide it says "Ler o texto em voz alta." (Read the text aloud); on other slides, "Sem detalhes para este item." (No details for this item).
- **R-7.3** The panel opens over the slide with a dimmed backdrop. It closes with the ✕ button, `Esc` or a tap on the backdrop.
- **R-7.4** **Pinning** is available only on screens at least 1100 px wide. A pinned panel docks beside the slide: the slide area and top bar shrink to make room, the backdrop is removed and the "Detalhes" button is hidden. Titles shrink slightly to fit.
- **R-7.5** The panel content follows the current slide and scrolls back to the top on every slide change.
- **R-7.6** The pinned state is saved and restored on reload when a session is in progress.

## 8. Session behavior

- **R-8.1** **Start** begins the timers, moves to the first slide after the cover, requests full screen and keeps the screen awake using the Screen Wake Lock API where available.
- **R-8.2** The wake lock is requested again whenever the page becomes visible again during a session.
- **R-8.3** All session state is saved to `localStorage` under the key `pulpito:<id>`: current slide, started flag, total time, running timestamp, per-slide times and pinned state. The pasted reading text is saved separately under `pulpito:<id>:leitura`.
  - *Note (v2):* These keys and shapes are unchanged. App-level data uses separate `pulpito-app:` keys (N-12).
- **R-8.4** After a reload or a crash, the session resumes exactly where it was. A running timer keeps counting through the reload, because it is based on wall-clock time.
- **R-8.5** Reset clears all progress and timers but keeps the pinned preference and any pasted reading text.
- **R-8.6** Unsupported browser features, such as full screen, wake lock or storage, must fail silently without breaking the app.
  - *Note (v2):* Automatic saves (session, settings) still fail silently. Explicit user actions report the failure (N-12.3).

## 9. Presentation

- **R-9.1** The app uses a dark theme: near-black background, warm off-white text and a gold accent for labels, bullets and the progress bar.
  - *Note (v2):* This dark theme is unchanged. A light theme and accent color choices are added (N-6, N-7).
- **R-9.2** Typography scales with the viewport. Titles have very large fluid sizes, with separate sizing for portrait orientation.
- **R-9.3** Slide changes use a short fade-and-rise animation (about 0.3 s).
- **R-9.4** The layout respects device safe areas (notches). The page does not scroll or bounce, cannot be zoomed and suppresses tap highlights.
  - *Note (v2):* The new pages scroll inside their own container. The page itself still does not scroll.
- **R-9.5** Text selection is disabled everywhere except in the reading text and the details panel.
  - *Note (v2):* The new pages (editor, import, library, appearance) allow text selection, so text can be edited and copied.
- **R-9.6** Meta tags allow the app to be added to the iOS and Android home screen and run full screen with a dark status bar.
  - *Note (v2):* The status bar color follows the active theme (N-6.3).

---

# Version 2: new requirements (N-x)

The sections below add the features of version 2. Each `N-x` id is stable and is referenced by `PLAN.md` and the tests. Version 1 requirements above still apply.

## 10. (N-1) Distribution, privacy and navigation

- **N-1.1** The app is published as `app/index.html` in the repository `ThalesGSN/lighthouse-app` and served by GitHub Pages (https://thalesgsn.github.io/lighthouse-app/app/). The root `index.html` is a landing page that links to the app, to the example sermon (`app/#/exemplo`) and to **Sermões salvos** (`app/#/biblioteca`). It also works offline and when opened from disk (`file://`).
- **N-1.2** The page has one script element, `<script type="module" src="js/boot.js">`, and one stylesheet; no inline script or style. `boot.js` applies the stored theme, loads the language file and imports `main.js`. Code that is not needed at start is a lazy chunk (`js/lazy.js`): library/import/save/Drive, desktop, editor, prompt view, new-sermon view, the desktop-app note. There is no build step.
- **N-1.3** There is no backend, no account and no analytics. The page requests only its own files (modules, stylesheet, one language file, fonts) and, when the user opts in, Google Drive; there is no CDN and there are no web fonts. It declares a Content Security Policy (`script-src 'self'; style-src 'self'`) that blocks everything else.
- **N-1.4** All user data stays in the browser (localStorage) or in JSON files the user saves explicitly.
- **N-1.5** Navigation uses hash routes:
  - `#/` (presentation);
  - `#/prompt` (generate with AI and paste JSON);
  - `#/editar` (editor);
  - `#/novo` (new sermon);
  - `#/biblioteca` (saved sermons and files);
  - `#/aparencia` (appearance);
  - `#/exemplo` (a deep link, used by the landing page: makes the example sermon current, asking first when there are unsaved changes, then replaces itself with `#/`).

  The browser back button works and routes can be deep-linked. An unknown route shows the presentation. Each page has its own document title.
- **N-1.6** All new UI strings are in Brazilian Portuguese. JSON and settings field names are in English.
- **N-1.7** The hosted app is an installable Progressive Web App. Next to `index.html` it has `manifest.webmanifest` (name, `start_url` and `scope` `./`, `display: standalone`, dark background and theme colours), PNG icons in `icons/` (192 and 512 pixels, plus a 512 maskable icon) and a service worker, `sw.js`. The worker caches the app on install and answers same-origin GETs in its scope network first, falling back to the cache when offline. It never touches Google Drive or sign-in requests. A copy opened from disk (`file://`) does not register the worker and works as before.

## 11. (N-2) Sermon file format (schema v1)

- **N-2.1** A sermon is a JSON document with `"schemaVersion": 1` and the structure of section 3 (`id`, `title`, `passage`, `reading`, `slides`). The app turns every accepted document into one canonical form:
  - fixed key order;
  - `minutes` only when greater than 0;
  - `details` only when non-empty;
  - `points` always present on items;
  - exactly one cover, in first position.
- **N-2.2** The importer is tolerant:
  - missing optional fields get defaults, and `null` counts as absent;
  - a missing cover is added and extra covers are removed;
  - a missing `schemaVersion` is treated as 1;
  - minutes given as numeric text (also with a decimal comma, such as `"2,5"`) are converted;
  - a missing or unknown slide type is treated as `item`;
  - a missing or invalid `id` is generated from the title;
  - a details block with several kinds of content is split into several blocks.

  Each adjustment is reported as a warning.
- **N-2.3** Unknown fields are ignored, reported as warnings and dropped on export. A document with a `schemaVersion` greater than 1 is refused with a clear message.
- **N-2.4** These limits protect the app:
  - at most 1,000,000 characters of pasted text and 1 MB per file;
  - nesting depth of at most 32;
  - at most 200 slides, 20 points per slide, 50 details blocks per slide, 100 entries per block and 1000 verses;
  - 0 to 600 minutes per slide;
  - a maximum length for each text field.
- **N-2.5** Errors are human-readable, in pt-BR, and say which field and which slide they concern. Slides are numbered in the order of the `slides` list, starting at 1. Example: `Slide 4 (“Contexto”), campo "points[1]": deve ser um texto (recebido: número).` JSON syntax errors give the line and column. The app computes them itself, so they are the same in every browser.
- **N-2.6** Text copied from a chatbot is accepted even with prose around it or inside a code block marked with three backticks. The app reads the first JSON object, preferring the first code block that contains one.
- **N-2.7** Round trip:
  - exporting a sermon and importing the file gives an identical sermon;
  - normalizing an already normalized sermon changes nothing;
  - the previous version's `SERMON` object, with `"schemaVersion": 1` added, is valid and produces no warnings.

## 12. (N-3) Example sermon

- **N-3.1** The app ships with a neutral example sermon (`examples/sermao-exemplo.json`, embedded identically in `index.html`). It is derived from the original sermon, without personal content. Its reading is Tiago 2.1-13 in the openly licensed Bíblia Livre Para Todos (BLT, CC BY-SA 4.0), credited in the reading slide's notes (PLAN §15); it contains no other Bible translation's text. The paste feature appears for any sermon whose `verses` are empty. It demonstrates every slide type, every kind of details block and the italic and bold markup.
- **N-3.2** The example has the fixed id `sermao-exemplo`. It is labeled "Sermão de exemplo" on the cover, on the saved-sermons page and in the editor.
- **N-3.3** The example is loaded on the first visit, so the app is never empty. It can always be loaded again from "Sermões salvos".
- **N-3.4** Editing the example creates the user's own copy, with a new id and without the example label. The example itself never changes. Pasting the reading text does not count as editing.
- **N-3.5** The example id is reserved. An imported sermon that uses it but differs from the example gets a new id. The example cannot be saved to the library, since it is always available.

## 13. (N-4) Prompt generator

- **N-4.1** The page "Gerar slides com IA" (`#/prompt`) shows a ready-to-copy prompt that works with any chatbot. It is plain text, uses no tool-specific syntax and assumes nothing about file uploads. The user gives the chatbot the prompt together with the sermon text, pasted or attached, and gets back JSON that the app can load.
- **N-4.2** The prompt explains:
  - the exact schema: every field, its type and whether it is required;
  - how to choose the slides: cover, prayers, introduction, reading, context, thesis, one slide per main point, conclusion…;
  - short titles that can be read at a glance, and at most 3 points per slide;
  - full notes in `details`, in the preacher's own words;
  - how to estimate the minutes;
  - that content keeps the sermon's original language, while field names stay in English;
  - never to invent Bible text: `verses` is filled only when the passage text is in the material provided, and is `[]` otherwise;
  - that only `*italic*` and `**bold**` markup is allowed;
  - to output exactly one JSON object, with no commentary and no code fences;
  - a short valid example;
  - when no sermon text was provided, to reply only with a short request for it.
- **N-4.3** An optional total duration field (whole minutes, 1–240) changes the prompt: the chatbot must distribute that total so that the `minutes` values add up to it exactly. Without it, the chatbot estimates the minutes from the spoken length (about 130 words per minute).
- **N-4.4** A "Copiar prompt" button copies the prompt, with a fallback when the Clipboard API is unavailable. It shows visible feedback that is also announced to screen readers. If copying fails, the prompt is selected so the user can copy it by hand.

## 14. (N-5) Loading slides from pasted JSON

- **N-5.1** On the same page, the user pastes the chatbot's answer and presses "Gerar slides". On success, the sermon becomes the current sermon. The page shows a summary (title and number of slides), any warnings, and a button that goes to the presentation.
- **N-5.2** On failure nothing changes, and the page lists every error in human-readable form (N-2.5).
- **N-5.3** Chatbots often repeat ids. If a different sermon already uses the same id, the loaded sermon gets a new id (for example with `-2` appended), and a warning says so. Sessions and saved copies of different sermons never mix.
- **N-5.4** If the current sermon has unsaved edits, the app asks for confirmation before replacing it.

## 15. (N-6) Light and dark themes

- **N-6.1** The app has a dark theme, identical to the previous version, and a light theme with readable contrast.
- **N-6.2** By default the theme follows the system setting (`prefers-color-scheme`). On "Aparência", the user can choose "Seguir o sistema", "Claro" or "Escuro", and the choice is saved.
- **N-6.3** The theme is applied before the first paint, so there is no flash. When it is set to follow the system, it follows live system changes. The browser theme color (status bar) follows the active theme.

## 16. (N-7) Accent color

- **N-7.1** The user can pick the accent color from presets (default: the current gold, `#e3b35b`) or choose a custom color. The choice is saved.
- **N-7.2** The color actually shown is adjusted automatically for each theme to reach a contrast of at least 4.5:1 against the page and panel backgrounds. The saved value stays the user's choice. The page says when the color was adjusted.
- **N-7.3** Only valid hex colors are ever applied. An invalid saved value falls back to the default.

## 17. (N-8) Sermon font

- **N-8.1** The user can choose between exactly 5 fonts suited to reading from the pulpit. All of them are installed with the system, so nothing is downloaded, the app works offline and no requests are sent. Each has a fallback stack. The default reproduces the current look exactly: the system sans-serif for slides and panel, and the Iowan/Palatino serif for the reading text.
- **N-8.2** The choice applies to the slides, the details panel and the reading text. It is shown in a live preview and is saved.

## 18. (N-9) Editor

- **N-9.1** The editor ("Editar sermão", `#/editar`) edits the sermon title, passage, reading reference, Bible version and reading text (one verse per line, starting with the verse number).
- **N-9.2** For each slide, the editor edits:
  - the type (item or reading);
  - the label;
  - the title;
  - the planned minutes;
  - the reminders: add, remove, reorder;
  - the details blocks: add, remove, reorder, and choose between list, paragraph or paragraphs.
- **N-9.3** Slides can be added, removed and reordered:
  - removing a slide that has content asks for confirmation;
  - reordering works by drag and drop, with mouse or touch, and with keyboard-accessible "move up" and "move down" buttons;
  - the cover always stays first.
- **N-9.4** Every change is saved immediately as the current sermon. Switching between editing and presenting, or reloading the page, never loses data.
- **N-9.5** Verses edited in the editor and text pasted on the reading slide always show the same, latest text.
- **N-9.6** Editing during a presentation session never breaks it: the current slide is kept within range.
- **N-9.7** "Novo sermão" (`#/novo`) creates a sermon from scratch. The title comes first. Then the editor opens with only the cover.
- **N-9.8** A sermon with only the cover shows a disabled Start button and a short message. Nothing crashes.

## 19. (N-10) Files

- **N-10.1** "Salvar arquivo" downloads the current sermon as a `.srm` file (JSON content), in schema v1 canonical form, named after the title.
- **N-10.2** "Abrir arquivo" opens a `.srm` file, or an older `.json` file, from the computer (up to 1 MB). It uses exactly the same validation and messages as pasted JSON.
- **N-10.3** Google Drive (opt-in, hidden until `DRIVE.clientId` is set): "Salvar no Google Drive" saves the current sermon as `<slug>.srm` in the app's Drive folder, replacing a file of the same name. "Abrir do Google Drive" lists the app's `.srm` files there and opens one with the same limits and validation as a local file. Sign-in is Google's OAuth token flow by page redirect, with the `drive.file` scope only and a `state` nonce that is checked. The token is kept in `sessionStorage` only and removed from the address bar. No request reaches Google until a Drive button is clicked, and `connect-src` allows only `https://www.googleapis.com`.

## 20. (N-11) Saved sermons (library)

- **N-11.1** "Sermões salvos" (`#/biblioteca`) lists the sermons saved in this browser, with name, passage and date. The user can save the current sermon, and open, rename (the entry name only) and delete saved ones.
- **N-11.2** The page always shows a clear notice that this storage is not permanent: clearing browsing data, using a private window, or changing browser or device can erase it. The notice recommends saving JSON files in a folder that is easy to find.
- **N-11.3** Opening another sermon while the current one has unsaved edits asks for confirmation. Deleting the saved copy of the current sermon marks the current sermon as unsaved again.
- **N-11.4** Destructive actions ask for confirmation: deleting an entry, removing a slide or block that has content, and discarding unsaved edits.

## 21. (N-12) Persistence

- **N-12.1** The current sermon (the working copy) is stored in the browser and restored on reload. The session keys `pulpito:<id>` and `pulpito:<id>:leitura` keep their previous shapes.
- **N-12.2** New app keys use the `pulpito-app:` prefix, so they can never collide with session keys. Before an id is used in any key, it is reduced to a lowercase slug: letters, digits and hyphens, up to 64 characters. A newly created id never inherits old session data.
- **N-12.3** If storage is unavailable or full, the app keeps working. Explicit actions, such as saving to the library or saving edits, report the problem and suggest "Salvar arquivo". When storage is unavailable altogether, the library and editor pages show a warning.
- **N-12.4** Pasted reading text is written into the current sermon and is also kept under `pulpito:<id>:leitura`. When the verses are edited, that key is updated or removed, so an old paste never hides newer text. Loading a sermon whose verses are empty restores the text pasted for that id.

## 22. (N-13) Security

- **N-13.1** Imported JSON is untrusted. The app's own strict parser reads it, it is validated against the schema and the limits, and only known fields are copied, which makes it safe against prototype pollution.
- **N-13.2** All content is rendered as text, through DOM nodes and `textContent`. HTML inside sermon content is shown literally and never executed. `index.html`, the CSS and every module contain none of `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval` or `new Function`, and no inline event-handler attributes.
- **N-13.3** Colors and fonts read from storage are validated before they reach CSS: only hex colors, and only fonts from the built-in list.
- **N-13.4** A Content Security Policy forbids external scripts, styles, fonts and images, and any network connection.
  - *Note (N-1.7):* The policy also allows the app's own manifest (`manifest-src 'self'`), service worker (`worker-src 'self'`) and same-origin images (`img-src data: 'self'`) for the manifest icons. Images from other origins stay blocked.

## 23. (N-14) Accessibility

- **N-14.1** Every new control has a visible label or an accessible name. Groups of options use fieldsets with legends.
- **N-14.2** Every new feature works with the keyboard, including reordering slides. Focus moves sensibly when a page opens and when items are added, moved or removed, and focus is always visible.
- **N-14.3** Feedback and errors are announced through live regions: the copy result, the import result, the save status and slide moves.
- **N-14.4** New UI text and the light theme meet a contrast of at least 4.5:1 (3:1 for large text).

## 24. (N-15) Presentation adjustments

- **N-15.1** The cover offers a discreet row of links, styled like "Reiniciar do zero": "Editar", "Novo sermão", "Gerar com IA", "Sermões salvos" and "Aparência". The top bar, slides and panel are unchanged.
- **N-15.2** When the passage is empty, the cover label shows only "Tempo estimado: …".
- **N-15.3** When the Bible version is empty, the reading slide says "O texto ainda não foi inserido." and the button reads "Colar texto".
- **N-15.4** Keyboard shortcuts work only on the presentation. They never fire while the user is typing in a field, or while Ctrl, Cmd or Alt is held. Enter on a focused link follows the link.
- **N-15.5** Swipes work only on the presentation. A swipe that starts in the panel or in any text field is ignored.
- **N-15.6** On a phone-width screen (about 390 px), every page fits without horizontal scrolling, in both themes, and new buttons are easy to tap (at least 44 px tall).
