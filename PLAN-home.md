# Lighthouse app: home action bar, saved-sermons side panel, bilingual polish (strict TDD plan)

Branch `feature/home-redesign`. This plan extends `PLAN.md` and `PLAN-editor.md`. **Where they disagree, this file wins**; everything this file does not mention keeps its earlier contract (ids, strings, storage, security, a11y rules, the 7.2 oracle, the presenter regression fixtures). The pipeline rules of `PLAN.md` §0 apply unchanged: the test-writer writes tests from this file only, the implementer makes them pass without editing tests, and names written in `code` are contracts. pt-BR strings are copied character for character (`·` U+00B7, `…` U+2026, `✕` U+2715, `“ ”` curly quotes).

Requirement ids used in test names (new in this file): `H-1.x` (home action bar), `H-2.x` (saved-sermons side panel), `H-3.x` (languages). Tests that re-check an old requirement in the new UI cite both (e.g. `[H-2.5][N-11.1]`).

| Id | Requirement |
|---|---|
| H-1.1 | On the cover (presenter view, `body.on-capa`) a fixed action bar `#homeBar` shows the burger `#btnLibrary` at the top left and, at the top right, left to right: language `#btnLang`, theme switch `#btnTheme`, new sermon `#homeNew`. It is hidden on every other slide and every other view, and never overlaps the cover content. |
| H-1.2 | `#btnLang`: globe icon + the current language code (`PT`/`EN`); accessible name and tooltip name the current language and the one it switches to. Clicking switches language exactly as today (stored, reload, `<html lang>`). |
| H-1.3 | `#btnTheme`: a real switch (`role="switch"`, `aria-checked`) with sun and moon icons. It shows the **effective** theme (`aria-checked="true"` = dark) and clicking sets the device theme explicitly to the other one, through the existing `changeTheme` (persists in `pulpito-app:settings`, writes only `theme`, never dirties or forks the sermon). It stays in sync with the editor's `Tema neste aparelho` radios in both directions and follows the OS while the setting is `system`. |
| H-1.4 | `#homeNew`: an icon + text link `+ Novo sermão` to `#/novo`, replacing the old `#linkNew`. |
| H-1.5 | `Editar` stays reachable as the only link of `#coverNav` (below Start, same look). `#linkNew`, `#linkLibrary` and the old text `#btnLang` leave the cover nav. |
| H-1.6 | Phone (< 560 px): `#homeNew` shows only its icon (the text stays as its accessible name), the language code stays visible; every control of the bar is ≥ 44 × 44 px; nothing scrolls horizontally. |
| H-1.7 | Consistency: the editor's top bar (`header.ed-top`, the only other view with a top bar) gets the same language button `#edLang` and theme switch `#edTheme`. The presenter's in-slide bar `.top` gets nothing (it is presentation chrome). Views without a top bar (`#/prompt`, `#/novo`) are unchanged. |
| H-1.8 | Visual language unchanged: the bar uses the existing tokens (`--muted`, `--faint`, `--fg`, `--bg`, `--panel`, `--accent`), the `.btn-det` pill look, the accent focus ring; text meets 4.5:1 in light and dark with any accent. |
| H-1.9 | With the details panel pinned on the cover, the bar ends at the panel's left edge (like `.top`). |
| H-2.1 | `#btnLibrary` has `aria-label`/`title` `Sermões salvos`, `aria-haspopup="dialog"`, `aria-controls="libraryPanel"` and `aria-expanded` that follows the panel. |
| H-2.2 | `#libraryPanel` is a left slide-in modal dialog (`role="dialog"`, `aria-modal="true"`, `aria-labelledby="libraryHeading"`), full height, internally scrollable, `min(420px, 88vw)` wide, with a scrim; closed it is `visibility: hidden` and `inert`. |
| H-2.3 | It closes with `✕`, Esc, a scrim click, and after a sermon is opened from it (Abrir, Carregar sermão de exemplo, "Ir para a apresentação" after a file/Drive import). It stays open when a confirm is cancelled, when the working-copy write failed (to show the warning), and after a file/Drive import (to show the result). |
| H-2.4 | Focus: on open the heading `#libraryHeading` is focused (no ring); Tab and Shift+Tab cycle inside the panel; on close focus returns to the opener (normally `#btnLibrary`) when it is still visible. |
| H-2.5 | The panel replaces `#view-library` entirely: list, open, rename, delete, current sermon, save to library, save file, open file, load example and Google Drive all live in it with their old ids, texts and behavior. Only `#libNew` is dropped (the bar's `#homeNew` does the same). |
| H-2.6 | The non-permanence warning `#storageNotice` is the first thing in the panel body, visible without scrolling, in both languages. |
| H-2.7 | Empty state: `#libraryEmpty` `Nenhum sermão salvo ainda.` / `No saved sermons yet.` |
| H-2.8 | `#/biblioteca` is no longer a view: it is a deep link that replaces itself with `#/` and opens the panel over the presenter (any slide). Landing links, the prompt page hint and the Google Drive sign-in return use it. |
| H-2.9 | Animated open/close (transform .3 s); none with `prefers-reduced-motion`. |
| H-2.10 | Presentation mode does not conflict: while the panel is open no presenter shortcut or swipe acts; Esc closes only the panel; Enter/Space on the bar's controls never start the session; opening the panel closes an unpinned details panel; the panel sits above the details panel. |
| H-3.1 | Every new string has an English entry (the existing parity test). |
| H-3.2 | The English dictionary has no orphan keys (new unit test). |
| H-3.3 | Switching language updates the bar, the panel and `<html lang>`, and persists; detection stays: stored choice, else the first `pt*`/`en*` browser language, else English. |
| H-3.4 | "Fallback to English for missing keys" means here: a text with no EN entry is shown in its Portuguese source (`t()` returns the source); the parity test keeps that from happening. |
| H-3.5 | The English prompt keeps "write in the sermon's own language" and "field names stay in English". |

---

## 1. UX structure

### 1.1 Desktop (viewport ≥ 560 px), cover only

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│ [☰]                                                   [🌐 PT] [☀|◐🌙] [+ Novo sermão] │  ← #homeBar (fixed, top: max(14px, safe-area))
│                                                                                    │
│                              SERMÃO DE EXEMPLO                                     │  ← #stage .capa (unchanged)
│                     Tiago 2.1-13 · Tempo estimado: 20 min                          │
│                        Sem área VIP na casa do Rei                                 │
│                                 ( Start )                                          │
│                                  Editar                                            │  ← #coverNav: only #linkEdit
│               → espaço avançar · ← voltar · D detalhes · …                         │
└──────────────────────────────────────────────────────────────────────────────────┘
```

- Order right group: language, theme, new sermon (the user's suggestion, kept: preferences first, the primary action last, at the right edge where the eye and a phone thumb end).
- The bar has the same paddings as `.top`, so it lines up with the presenter's bar on slides. The stage keeps its `90px` top padding (the 7.2 oracle reads it), which already clears the bar (14 + 44 = 58 px).
- Burger opens the side panel (section 3). `#homeBar` is static markup outside `#stage`, so `render()` never rebuilds it (focus survives).

### 1.2 Phone (< 560 px; the `mobile` Playwright project is Pixel 5, 393 px)

```
┌───────────────────────────────────────┐
│ [☰]                  [🌐 PT] [☀◐] [+] │   all ≥ 44 × 44, side padding 12 px (as .top below 480 px)
```

- `#homeNew .home-label` becomes visually hidden (the `.sr-only` technique), so the accessible name stays `Novo sermão`. The language code stays visible: it is the button's state, it is 2 characters, and the user asked for it (one CSS line hides it if the lead prefers).
- Approximate widths at 393 px: 12 + 44 … 64 + 6 + 64 + 6 + 44 + 12 = fits with > 100 px spare.

### 1.3 Editor top bar (H-1.7)

`header.ed-top` order becomes: `a.voltar`, `#editorHeading`, `#edTitle`, `#edTotal`, `.ed-history`, `.ed-design-wrap`, **`#edLang`**, **`#edTheme`**, `#btnEditorPresent`, `#btnEditorSave`, `#btnEditorExport`. Same markup and classes as the cover's (ids differ). No burger and no new-sermon button in the editor (it has its own save/back). Switching language in the editor reloads on `#/editar` (the working copy is already stored; the undo history is lost, as with any reload).

### 1.4 Side panel

```
┌ #libraryPanel (left, full height) ─────┐░░░░░░░░ #libraryScrim ░░░░░░░░░
│ Sermões salvos                     [✕] │░░ (cover or slide, dimmed) ░░░
├────────────────────────────────────────┤░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░
│ ┌ #storageNotice (role=note) ────────┐ │
│ │ Atenção: os sermões salvos aqui …  │ │
│ └────────────────────────────────────┘ │
│ #storageUnavailable (alert, hidden)    │
│ Sermão atual                           │  h3
│ Sem área VIP …  [Sermão de exemplo]    │  #libCurrent
│ (Salvar na biblioteca) (Salvar arquivo │  .toolbar
│  no computador)                        │
│ #libraryStatus  #libraryImportResult   │
│ Biblioteca                             │  h3
│ (Abrir arquivo) (Carregar sermão de    │  .toolbar
│  exemplo)                              │
│ Nenhum sermão salvo ainda.             │  #libraryEmpty
│ ┌ lib-item: name / meta / (atual) ───┐ │  #libraryList
│ │ (Abrir) (Renomear) (Excluir)       │ │
│ └────────────────────────────────────┘ │
│ Google Drive  (when enabled)           │  h3 #driveHeading
│ …                                      │
└────────────────────────────────────────┘
```

- Width `min(420px, 88vw)`: 420 px on desktop, 88 % on phones ("covers most of the width"); the scrim shows the rest.
- The body (`.lib-body`) scrolls; the head stays.

---

## 2. DOM contract (exact)

### 2.1 Icons (inline SVG, no library)

Every icon is `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">…</svg>` **without** an `xmlns` attribute (static-security forbids `http://`), styled by CSS (`fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; width: 20px; height: 20px`):

| Icon | Paths |
|---|---|
| burger | `<path d="M4 6h16M4 12h16M4 18h16"/>` |
| globe | `<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18Z"/>` |
| sun (`class="ts-sun"`) | `<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>` |
| moon (`class="ts-moon"`) | `<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>` |
| plus | `<path d="M12 5v14M5 12h14"/>` |

### 2.2 `#homeBar` (static markup, placed right after `<div class="top">…</div>`, before `#zPrev`)

```html
<header class="home-bar" id="homeBar">
  <button type="button" id="btnLibrary" class="home-btn home-icon" aria-label="Sermões salvos" title="Sermões salvos"
          aria-haspopup="dialog" aria-expanded="false" aria-controls="libraryPanel"><svg …burger/></button>
  <div class="home-right">
    <button type="button" id="btnLang" class="home-btn lang-btn" data-lang-switch><svg …globe/><span class="lang-code"></span></button>
    <button type="button" id="btnTheme" class="theme-switch" role="switch" aria-checked="false"
            aria-label="Tema escuro" title="Tema claro ou escuro, neste aparelho">
      <span class="ts-track" aria-hidden="true"><span class="ts-thumb"></span><svg class="ts-sun" …/><svg class="ts-moon" …/></span>
    </button>
    <a id="homeNew" class="home-btn home-new" href="#/novo"><svg …plus/><span class="home-label">Novo sermão</span></a>
  </div>
</header>
```

- `#btnLang` has no text or `aria-label` in the markup; JS fills `.lang-code` (`PT`/`EN`) and sets `aria-label` and `title` to the same text (2.5). It no longer has a `lang` attribute.
- `#homeNew` is a link (it navigates); its accessible name is its text.

### 2.3 Editor copies (inside `header.ed-top`, after `.ed-design-wrap`)

```html
<button type="button" id="edLang" class="home-btn lang-btn" data-lang-switch><svg …globe/><span class="lang-code"></span></button>
<button type="button" id="edTheme" class="theme-switch" role="switch" aria-checked="false" aria-label="Tema escuro" title="Tema claro ou escuro, neste aparelho">…same track…</button>
```

### 2.4 Side panel (static markup, placed right after `<div class="progress">…</div>`, before `<!-- Gerar slides com IA -->`)

```html
<div class="lib-scrim" id="libraryScrim"></div>
<aside class="lib-panel" id="libraryPanel" role="dialog" aria-modal="true" aria-labelledby="libraryHeading" inert>
  <div class="lib-head">
    <h2 id="libraryHeading" tabindex="-1">Sermões salvos</h2>
    <button type="button" id="btnLibraryClose" class="lib-close" aria-label="Fechar" title="Fechar (Esc)">✕</button>
  </div>
  <div class="lib-body" id="libraryBody">
    <div id="storageNotice" class="notice" role="note">…unchanged text…</div>
    <p id="storageUnavailable" class="notice" role="alert" hidden></p>

    <h3>Sermão atual</h3>
    <p id="libCurrent">…unchanged spans #libCurrentTitle, #libCurrentExample, #libCurrentDirty…</p>
    <div class="toolbar">
      <button id="btnLibSave" class="primary">Salvar na biblioteca</button>
      <button id="btnLibExport">Salvar arquivo no computador</button>
    </div>
    <div id="libraryStatus" role="status"></div>
    <div class="import-result" id="libraryImportResult" aria-live="polite" data-state=""></div>

    <h3>Biblioteca</h3>
    <div class="toolbar">
      <button id="btnLibOpen">Abrir arquivo</button>
      <button id="btnLoadExample">Carregar sermão de exemplo</button>
    </div>
    <input id="fileInput" type="file" accept=".srm,.json,application/json" hidden>
    <p id="libraryEmpty">Nenhum sermão salvo ainda.</p>
    <ul id="libraryList" class="lib-list"></ul>

    <div id="driveSection" class="drive" hidden>
      <h3 id="driveHeading">Google Drive</h3>
      …the rest of the old #driveSection unchanged (hint, toolbar, #driveStatus, #driveList, <template id="icons">)…
    </div>
  </div>
</aside>
```

- Do **not** reuse the classes `panel`, `panel-head`, `panel-body` or `scrim`: `presenter-styles.json` reads `.panel`, `.panel-head h2`, `.panel-body …` and `.scrim` with `querySelector`, and the details panel must stay the first match.
- `#view-library` (the whole `<section>`, its `a.voltar` and its `h1`) is deleted; nothing named `view-library` remains.

### 2.5 Ids and classes summary

| Id | Element | Notes |
|---|---|---|
| `homeBar` | `header.home-bar` | cover-only bar |
| `btnLibrary` | `button.home-btn.home-icon` | burger |
| `btnLang` | `button.home-btn.lang-btn[data-lang-switch]` | id kept from the old cover button |
| `btnTheme` | `button.theme-switch[role=switch]` | |
| `homeNew` | `a.home-btn.home-new` | `href="#/novo"` |
| `edLang`, `edTheme` | same as `btnLang`, `btnTheme` | in `header.ed-top` |
| `libraryScrim` | `div.lib-scrim` | |
| `libraryPanel` | `aside.lib-panel[role=dialog]` | |
| `libraryHeading` | `h2[tabindex=-1]` | was the view's h1 |
| `btnLibraryClose` | `button.lib-close` | |
| `libraryBody` | `div.lib-body` | the scroller |
| unchanged, moved | `storageNotice`, `storageUnavailable`, `libCurrent*`, `btnLibSave`, `btnLibExport`, `btnLibOpen`, `btnLoadExample`, `fileInput`, `libraryStatus`, `libraryImportResult`, `libraryEmpty`, `libraryList`, `driveSection`, `driveHeading` (now `h3`), `btnDrive*`, `driveStatus`, `driveList`, `icons` | |
| removed | `view-library`, `libNew`, `linkNew`, `linkLibrary` | |

---

## 3. Behavior

### 3.1 Language buttons (H-1.2)

`languageButton()` is replaced by `refreshLanguageButtons()` (called once in `main()` after `translateStatic`) and one click binding per `[data-lang-switch]` to the existing `switchLanguage()` (unchanged: store, else `?lang=`, reload).

```js
const english = core.getLocale() === "en";
const vars = english ? { current: "English", code: "EN", other: "Português" } : { current: "Português", code: "PT", other: "English" };
const label = t("Idioma: {current} ({code}). Mudar para {other}", vars);
// for each [data-lang-switch]: .lang-code textContent = vars.code; aria-label = label; title = label
```

Language names stay in their own language (the old button's rule: whoever needs the other language can read it). The visible code is part of the name (WCAG 2.5.3).

### 3.2 Theme switch (H-1.3)

- State shown: the **effective** theme, `document.documentElement.dataset.theme` (set by `PulpitBoot.applyAppearance`). `aria-checked="true"` ⇔ dark.
- `refreshThemeSwitches()` sets `aria-checked` on `#btnTheme` and `#edTheme`; `applyLook()` calls it right after `refreshDesign()`. Every theme change already goes through `applyLook()` (`changeTheme`, `activate`, the `prefers-color-scheme` listener), so the switches, the radios and the page never disagree.
- Click (and Space/Enter, native): `changeTheme(effective === "dark" ? "light" : "dark")`. The setting becomes explicit (`light`/`dark`); `system` is only chosen from the editor's **Design → Tema neste aparelho → Seguir o sistema** (unchanged). While the setting is `system`, an OS change flips the switch live.
- `changeTheme` already writes only `settings.theme` (accent/font untouched) and never touches the working copy (no dirty, no fork).
- If the settings write fails, the theme still applies for the session (existing behavior).

### 3.3 Side panel state and functions (in `pulpit-ui`, new section "11. Side panel: Sermões salvos", replacing the view's section 11 header)

```js
let libraryOpener = null; // the element to give focus back to
const libraryOpen = () => body.classList.contains("library-open");
const LIBRARY_ROUTE = "#/biblioteca";
const LIBRARY_BACKGROUND = ["homeBar", "stage"]; // plus document.querySelector(".top")
```

`openLibrary({ opener = document.activeElement } = {})`
1. If already open: return (idempotent; status texts are kept).
2. If the details panel is open and not pinned: `setPanel(false)`.
3. `renderLibrary(); refreshDrive();`
4. `body.classList.add("library-open")`; `#libraryPanel.inert = false`; `#btnLibrary` `aria-expanded="true"`; set `inert` on `#homeBar`, `#stage`, `.top`.
5. `document.title = \`${t("Sermões salvos")} · ${APP_TITLE}\``.
6. `libraryOpener = opener`; `#libraryBody.scrollTop = 0`; focus `#libraryHeading` (`preventScroll: true`).

`closeLibrary({ restoreFocus = true } = {})`
1. If not open: return.
2. Remove `library-open`; `#libraryPanel.inert = true`; `aria-expanded="false"`; remove `inert` from the background elements.
3. If the current view is the presenter, `document.title = APP_TITLE`.
4. If `restoreFocus` and `libraryOpener` is connected and `checkVisibility()`: focus it; else, if focus is inside the panel, `document.activeElement.blur()`. `libraryOpener = null`.

Bindings (in `bindViews`):
- `#btnLibrary` click → `openLibrary({ opener: $("btnLibrary") })`.
- `#btnLibraryClose` click and `#libraryScrim` click → `closeLibrary()`.
- `document` `keydown` (registered after `handleKey`), only when `libraryOpen()`:
  - `Escape` → `preventDefault()`, `closeLibrary()`.
  - `Tab` → focus trap: `items = [...#libraryPanel.querySelectorAll('a[href], button:not(:disabled), input:not([type=hidden]):not(:disabled), [tabindex]:not([tabindex="-1"])')].filter(e => e.checkVisibility())`. If focus is not inside the panel, or Shift+Tab on `items[0]`/the heading, or Tab on the last item: `preventDefault()` and focus `items[0]` (Tab) or the last item (Shift+Tab).
- `document` `focusin` while open: a target outside `#libraryPanel` sends focus to `#libraryHeading`.

### 3.4 Changes to existing functions

- `handleKey(e)`: first line `if (libraryOpen()) return;` (the panel's own handler deals with Esc/Tab). The `native` test becomes: Enter on `a[href]`, or Enter/Space whose target is inside `#stage button` **or inside `#homeBar`** (so Enter/Space on the burger, the language button, the switch or the new-sermon link never start or advance the session). `.top` buttons keep today's behavior.
- `handleTouchStart(e)`: also returns (no swipe) when `libraryOpen()` or the target is inside `#homeBar` or `#libraryPanel`.
- `activate(sermon, fresh)`: at the end, `if (inPresenter()) render();` (the panel lives on the presenter, so the cover behind it must show the new working copy at once; before, the hash change did it).
- `openSermon(sermon)`:
  ```js
  const written = activate(sermon);
  if (!written) return;                       // cancelled: the panel stays open
  showStatus($("libraryStatus"), "", written);
  if (!written.ok) return;                    // the warning stays readable in the open panel
  closeLibrary();
  if (!inPresenter()) location.hash = "#/";
  ```
- `showImportResult`, the `Ir para a apresentação` button: `if (inPresenter()) closeLibrary(); else location.hash = "#/";`.
- `libraryActions.rename/delete`: after `renderLibrary()`, focus `#libraryList li[data-id="<id>"] button[data-action="rename"]` when that entry still exists (rename, failed delete), else `#libraryHeading` (successful delete).
- `driveSignIn(action)`: `returnHash` is always `LIBRARY_ROUTE` (the Drive controls only live in the panel). `consumeOAuthReply` keeps `"#/biblioteca"` as its fallback; it now means "open the panel".
- `route()`:
  ```js
  if (location.hash === EXAMPLE_ROUTE) { …unchanged… }
  const library = location.hash === LIBRARY_ROUTE;
  if (library) window.history.replaceState(null, "", location.pathname + location.search + "#/");
  const target = ROUTES[location.hash] || PRESENTER_ROUTE;
  …unchanged (data-view, title, hideToast, closeMenu, setDesign(false), clearEditor, sections, enter)…
  if (!library) closeLibrary({ restoreFocus: false });
  if (target === PRESENTER_ROUTE) { if (library) openLibrary({ opener: $("btnLibrary") }); return; }
  ```
  `ROUTES` loses its `"#/biblioteca"` entry. Opening the panel by the burger does **not** touch history (Back is not a "close panel" gesture; out of scope).
- `main()`: `refreshLanguageButtons()` after `translateStatic(body)`; bindings for the switches (`#btnTheme`, `#edTheme`) and the panel; `applyLook()` already runs and now refreshes the switches. The `for (const id of ["storageUnavailable", "editorStorageUnavailable"])` loop is unchanged.
- `COVER_LINKS` keeps only `["linkEdit", t("Editar"), "#/editar"]`; `coverSlide()` no longer appends a language button to `#coverNav`.

### 3.5 Presentation-mode interplay (H-2.10)

| Situation | Result |
|---|---|
| Panel open (cover or slide): `→`, Space, Enter, `←`, Home, End, `D`, `T`, `F` | nothing (session, details panel, pin, timer unchanged) |
| Panel open: Esc | closes the panel only |
| Panel open: right-edge swipe, any swipe | nothing |
| Focus on a `#homeBar` control: Enter/Space | activates that control only; the session does not start |
| Details panel open (unpinned) when the panel opens | details panel closes first |
| Details panel pinned (≥ 1100 px, started, on the cover) | stays; `#homeBar` ends at its left edge (`body.pinned .home-bar { right: var(--panel-w) }`); the library panel and scrim cover it |
| `#/biblioteca` while on slide k | panel opens over slide k; the session does not move |
| Opening a sermon that resumes on a slide | panel closes, the slide shows, `#homeBar` hides, focus is not left on a hidden element |

### 3.6 Where every old-library feature lands (H-2.5)

| Old `#view-library` feature | New place |
|---|---|
| Heading `Sermões salvos` | `#libraryHeading` (h2) in the panel head |
| `← Voltar à apresentação` | `✕` / Esc / scrim |
| `#storageNotice`, `#storageUnavailable` | top of `.lib-body` |
| Sermão atual + flags | section `Sermão atual` |
| `Salvar na biblioteca`, `Salvar arquivo no computador` | section `Sermão atual` toolbar |
| `Abrir arquivo` (+ `#fileInput`), `Carregar sermão de exemplo` | section `Biblioteca` toolbar |
| `Novo sermão` (`#libNew`) | removed: `#homeNew` in the bar does it |
| status/import result | below `Sermão atual`, above `Biblioteca` |
| list with Abrir / Renomear / Excluir | section `Biblioteca` |
| Google Drive (save, list, open, trash, disconnect) | section `Google Drive`, last |

---

## 4. CSS (in the `<style>` block; existing tokens only)

### 4.1 Make the view styles reach the panel

In the "Telas novas" block, change the selector prefix `.view ` to `:is(.view, .lib-panel) ` (same specificity, so the views do not change) in exactly these rules: `:focus-visible`, `[tabindex="-1"]:focus`, `p`, `a`, `.hint`, `.error`, `.error:empty`, `:is(p, div):empty`, `.notice`, `button, a.button`, the `button:hover…` rule, `button.primary`, `button:disabled`, `.toolbar`, `ul, ol`, `button.icon-btn` and its two hover rules, and in `@media (max-width: 767px)` the `:is(button, select, textarea, input…) { min-height: 44px }` rule. Do **not** change `.view {…}`, `.view h1`, `.view h2`, `.view h3`. Update the block's comment to "(prompt, editor, novo; e o painel Sermões salvos)".

### 4.2 New rules

```css
/* ---------- capa: barra de ações ---------- */
.home-bar {
  position: fixed; inset: 0 0 auto 0; z-index: 22;
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: max(14px, env(safe-area-inset-top)) max(22px, env(safe-area-inset-right)) 0 max(22px, env(safe-area-inset-left));
  pointer-events: none;
}
.home-bar > * { pointer-events: auto; }
body:not(.on-capa) .home-bar { display: none; }
body.pinned .home-bar { right: var(--panel-w); }
.home-right { display: flex; align-items: center; gap: 8px; }
.home-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  min-height: 44px; min-width: 44px; padding: 0 14px; border: 1px solid var(--faint); border-radius: 999px;
  color: var(--muted); font-size: 15px; text-decoration: none; background: none;
  transition: color .2s, border-color .2s;
}
.home-btn:hover { color: var(--fg); border-color: var(--muted); }
.home-btn.home-icon { padding: 0; width: 44px; }
.home-new { color: var(--fg); }
.lang-code { font-variant-numeric: tabular-nums; letter-spacing: .04em; font-weight: 600; }
:is(.home-btn, .theme-switch, .lib-close) svg { width: 20px; height: 20px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.theme-switch { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; min-width: 64px; padding: 0; border: 0; background: none; }
.ts-track {
  position: relative; display: flex; align-items: center; justify-content: space-between;
  width: 60px; height: 32px; padding: 0 7px; border: 1px solid var(--faint); border-radius: 999px; background: var(--panel);
  transition: border-color .2s;
}
.theme-switch:hover .ts-track { border-color: var(--muted); }
.ts-thumb { position: absolute; top: 2px; left: 2px; width: 26px; height: 26px; border-radius: 50%; background: var(--accent); transition: transform .2s var(--ease); }
.theme-switch[aria-checked="true"] .ts-thumb { transform: translateX(28px); }
.ts-track svg { position: relative; width: 16px; height: 16px; color: var(--muted); }
.theme-switch[aria-checked="false"] .ts-sun, .theme-switch[aria-checked="true"] .ts-moon { color: var(--bg); }
:is(.home-bar, .ed-top) :is(.home-btn, .theme-switch):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@media (max-width: 559.98px) {
  .home-bar { padding-left: max(12px, env(safe-area-inset-left)); padding-right: max(12px, env(safe-area-inset-right)); }
  .home-new { padding: 0; width: 44px; }
  .home-new .home-label { position: absolute !important; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
  .lang-btn { padding: 0 10px; }
}

/* editor: the same controls without the generic .view / .ed-top button look */
#view-editor .ed-top .home-btn { min-height: var(--ed-tap); padding: 0 12px; border-color: var(--faint); color: var(--muted); font-size: 15px; }
#view-editor .ed-top .home-btn:hover:not(:disabled) { color: var(--fg); border-color: var(--muted); }
#view-editor .ed-top .theme-switch { min-height: var(--ed-tap); min-width: 64px; padding: 0; border: 0; border-radius: 0; }

/* ---------- painel Sermões salvos ---------- */
.lib-scrim { position: fixed; inset: 0; z-index: 35; background: var(--scrim); opacity: 0; pointer-events: none; transition: opacity .3s; }
body.library-open .lib-scrim { opacity: 1; pointer-events: auto; }
.lib-panel {
  --lib-w: min(420px, 88vw);
  position: fixed; top: 0; bottom: 0; left: 0; width: var(--lib-w); z-index: 36;
  display: flex; flex-direction: column;
  background: var(--panel); color: var(--fg); border-right: 1px solid var(--faint);
  padding-top: env(safe-area-inset-top); padding-left: env(safe-area-inset-left);
  font-size: 16px; line-height: 1.5; -webkit-user-select: text; user-select: text; color-scheme: dark;
  transform: translateX(-100%); visibility: hidden;
  transition: transform .3s var(--ease), visibility 0s linear .3s;
}
:root[data-theme="light"] .lib-panel { color-scheme: light; }
body.library-open .lib-panel { transform: none; visibility: visible; transition: transform .3s var(--ease), visibility 0s; }
.lib-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 12px 12px 20px; border-bottom: 1px solid var(--faint); }
.lib-head h2 { margin: 0; font-size: 20px; line-height: 1.3; }
.lib-panel .lib-close { min-height: 44px; min-width: 44px; padding: 0; border: 0; border-radius: 10px; color: var(--muted); font-size: 18px; }
.lib-panel .lib-close:hover { color: var(--fg); background: var(--faint); }
.lib-body { flex: 1; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; padding: 16px 20px max(32px, env(safe-area-inset-bottom)); }
.lib-body h3 { font-size: 17px; margin: 26px 0 10px; }
body:not([data-view="presenter"]) :is(.home-bar, .lib-panel, .lib-scrim) { display: none; }
@media (prefers-reduced-motion: reduce) { .lib-panel, body.library-open .lib-panel, .lib-scrim, .ts-thumb { transition: none; } }
```

Notes
- The details-panel rules, `.top`, `.stage`, `.capa .aux` and every 7.2-oracle property are untouched.
- `.lib-item`, `.lib-*`, `.drive-*`, `.import-*` rules apply unchanged inside the panel.
- The `body:not([data-view="presenter"])` line may instead be merged into the existing one (`:is(.top, .zone, .stage, .scrim, .panel, .progress, .home-bar, .lib-panel, .lib-scrim)`).

### 4.3 Stacking (z-index)

`.zone` 5 < `.progress` 10 < `.top` 20 < **`.home-bar` 22** < `.scrim` 25 < `.panel` (details) 30 < **`.lib-scrim` 35** < **`.lib-panel` 36** < `.view` 40 < editor popovers/menus/toast 60–80. The details scrim dims the bar like the rest of the cover; the library panel and its scrim cover the details panel, pinned or not.

---

## 5. i18n

### 5.1 Mechanism (decided, unchanged)

Portuguese source text is the key, `EN` (core section 18) maps it, `t(text, vars)` looks it up; `translateStatic(body)` translates the static markup at start; `?lang=`, `pulpito-app:lang`, `chooseLocale` (stored, else first `pt*`/`en*` browser language, else `en`), `<html lang>` set by `pulpit-boot`, a switch reloads. Every new string follows it. A text without an EN entry shows its Portuguese source (that is this scheme's "fallback"); the parity test forbids it.

### 5.2 New strings (add to `EN`)

| Portuguese (key) | English |
|---|---|
| `Idioma: {current} ({code}). Mudar para {other}` | `Language: {current} ({code}). Switch to {other}` |
| `Tema escuro` | `Dark theme` |
| `Tema claro ou escuro, neste aparelho` | `Light or dark theme, on this device` |

Reused (already in `EN`, used by new elements): `Sermões salvos` → `Saved sermons`; `Novo sermão` → `New sermon`; `Fechar` → `Close`; `Fechar (Esc)` → `Close (Esc)`; `Editar` → `Edit`; `Mais opções` → `More options`; `Sermão atual`, `Biblioteca`, `Abrir arquivo`, `Carregar sermão de exemplo`, `Nenhum sermão salvo ainda.` (→ `No saved sermons yet.`), the `#storageNotice` text.

Not translated on purpose (passed as `vars`, not through `t()`): `Português`, `English`, `PT`, `EN`.

Removed strings: none leave the dictionary (every string of the old view is still used in the panel or elsewhere; `English`/`Português` were never `t()` keys). The orphan test (5.3) proves it.

### 5.3 Requirements already covered and the gaps

| Requirement | Proof today | Gap / action |
|---|---|---|
| Every source string has an EN entry (key parity) | `test/unit/i18n.test.js` "every literal passed to t() and every text written in the page markup has an English entry" | covers the new strings automatically; add `[H-3.1]` to its title |
| No orphan EN keys | none | **new unit test** (U2) |
| Detection: stored, else `pt*`, else `en` | `i18n.test.js` "localeFromTag, chooseLocale and setLocale…"; e2e `language.spec.js` "an English browser…", "a Portuguese browser…" | add e2e for a non-pt/en browser (`es-ES` → English) (E-H3-2) |
| Persistence, `?lang=`, `<html lang>` | `i18n.test.js` "readLocale and writeLocale…"; `language.spec.js` "a Portuguese browser…", "?lang=en in the address…" | updated for the new button (section 7) |
| Missing key falls back to the source | `i18n.test.js` "in English t() translates … and leaves unknown text alone" | add `[H-3.4]` to its title |
| Prompt in the app language, "preserve the sermon's own language", English JSON keys | `prompt.test.js` asserts the Portuguese instruction "mesmo idioma do sermão original"; `i18n.test.js` "the English prompt has the same structure…" (English example JSON, no Portuguese left); `language.spec.js` checks the EN prompt start | **gap:** nothing asserts the English same-language and field-name sentences → U3 |
| Validation messages | `i18n.test.js` "validation messages, minutes, dates and the cover line in English"; `language.spec.js` (`No JSON object was found`) | none |
| Tooltips | parity test scans `title`/`aria-label`/`placeholder` in markup; `language.spec.js` checks `#btnDet` title `Details (D)` | new tooltips checked in E-H3-1 |
| localStorage warning | parity test (entry exists) | **gap:** no e2e shows it in English → E-H3-1 |
| Example sermon per language | `language.spec.js` "the English example" tests; `example.test.js` | none |

---

## 6. New tests

Conventions as in PLAN-editor §5: `node:test` + `node:assert/strict`; Playwright; untagged e2e = desktop only (1366 × 900); `@mobile` = both projects; `@mobile-only` = Pixel 5 only. Names start with requirement ids. Use `toHaveText`/`textContent`. Add to `test/e2e/helpers/app.js`:

```js
const libraryPanel = (page) => page.locator("#libraryPanel");
async function openLibraryPanel(page) { await page.locator("#btnLibrary").click(); await expect(libraryPanel(page)).toBeVisible(); }
```

### 6.1 Unit (`test/unit/i18n.test.js`, additions)

- **U1** `[H-3.1]` in English: `t("Tema escuro")` = `Dark theme`; `t("Tema claro ou escuro, neste aparelho")` = `Light or dark theme, on this device`; `t("Idioma: {current} ({code}). Mudar para {other}", { current: "English", code: "EN", other: "Português" })` = `Language: English (EN). Switch to Português`; in Portuguese the same call gives `Idioma: English (EN). Mudar para Português`.
- **U2** `[H-3.2]` no orphan keys. Algorithm (proved on today's file: 292 keys, 0 orphans): take the `EN` object source between `const EN = deepFreeze({` and the next `\n});`, evaluate its object literal with `vm.runInNewContext`; remove that slice from the html (`rest`); collect (a) markup texts and `title`/`aria-label`/`placeholder` values exactly as the parity test does, and (b) every JS string literal in `rest` (`"…"` decoded with `JSON.parse`, `'…'` raw, `` `…` `` raw). A key is used when it is in (a) or (b). Assert the list of unused keys is `[]`. (Literal-anywhere is deliberate: labels such as `ACCENT_PRESETS[].label` and `FONTS[].label` reach `t()` through a variable.)
- **U3** `[H-3.5]` the English prompt contains `in the same language as the original sermon` and `The field names always stay in English`; the Portuguese one contains `mesmo idioma do sermão original` and `Os nomes dos campos ficam sempre em inglês`.
- Unchanged and green: `core-api.test.js` (no core export changes), `static-security.test.js` (no `xmlns`, no new tokens; still five scripts), `drive.test.js` (its `"#/biblioteca"` is just a non-reply hash for `parseOAuthRedirect`; no change).

### 6.2 E2E: new `test/e2e/home.spec.js`

1. `[H-1.1]` @mobile: on the cover `#homeBar` is visible and not inside `#stage`; `#btnLibrary` is left of every right-group control; the right group's x order is `#btnLang` < `#btnTheme` < `#homeNew`; `#homeNew`'s right edge ≥ viewport width − 80; every control's bottom ≤ 70 px; `.top` hidden. Start → `#homeBar` hidden on slide 1; Home → visible again; `#/editar`, `#/novo`, `#/prompt` → hidden.
2. `[H-1.1]` @mobile: no bar control's bounding box intersects any `#stage .capa > *` box (example sermon; also a sermon whose title is 120 characters).
3. `[H-1.2][H-3.3]` Portuguese: `#btnLang` text `PT`, `aria-label` and `title` `Idioma: Português (PT). Mudar para English`, has an `svg[aria-hidden=true]`, no `lang` attribute. Click → `<html lang="en">`, `#btnLang` text `EN`, label `Language: English (EN). Switch to Português`, `#linkEdit` `Edit`, `#homeNew` `New sermon`, `#btnTheme` `aria-label` `Dark theme` and `title` `Light or dark theme, on this device`, `#btnLibrary` `aria-label` `Saved sermons`; `pulpito-app:lang` = `en`; reload keeps English; click again → Portuguese and `pt`.
4. `[H-1.3]` light system (`colorScheme: "light"`): `#btnTheme` `role="switch"`, `aria-checked="false"`, `html[data-theme=light][data-theme-setting=system]`. Click → `data-theme="dark"`, `data-theme-setting="dark"`, `aria-checked="true"`, `meta[name=theme-color]` `#0e0f11`; `pulpito-app:settings` equals the previous object with only `theme: "dark"`; the working copy is byte-identical (not dirty, not forked). Reload → still dark, `aria-checked="true"`. Click → `light` stored.
5. `[H-1.3]` sync: click `#btnTheme` (→ dark); `#/editar`, `#btnDesign` → radio `theme=dark` checked, `#edTheme` `aria-checked="true"`; click `#edTheme` with Design open → radio `light` checked live; choose `Seguir o sistema` (emulated light) → `#edTheme` false; `#/` → `#btnTheme` false and `data-theme-setting="system"`; `page.emulateMedia({ colorScheme: "dark" })` → `#btnTheme` `aria-checked="true"` without reload.
6. `[H-1.3][H-2.10]` focus `#btnTheme`, press Space → theme toggles; press Enter → toggles back; `#count` empty, `body.on-capa`, `#btnStart` `Start`. Same with `#btnLang` focused and Enter → reload into English (session still not started).
7. `[H-1.4]` `#homeNew` is an `a` with `href="#/novo"`, text `Novo sermão`, one `svg`; click → `data-view="new"`, `#newHeading` focused; back; focus `#homeNew`, Enter → `new` view, the session not started.
8. `[H-1.5]` `#coverNav` (`nav`, name `Mais opções`) has exactly one link `#linkEdit` `Editar` → `#/editar`; `#linkNew`, `#linkLibrary` count 0; `#coverNav button` count 0; `#homeBar #btnLang` count 1.
9. `[H-1.6]` @mobile-only, light and dark: every visible control in `#homeBar` is ≥ 44 × 44 (bounding box, 43.9 tolerance); `#homeNew .home-label` box width ≤ 1 and `#homeNew` accessible name `Novo sermão` (`toHaveAccessibleName`); `.lang-code` visible; every control inside `[0, viewport width]`; `documentElement.scrollWidth ≤ clientWidth`.
10. `[H-1.6]` desktop: `#homeNew .home-label` visible with text `Novo sermão`.
11. `[H-1.7]` editor: `header.ed-top` contains `#edLang` and `#edTheme` after `#edDesign` and before `#btnEditorPresent` (DOM order); `#edLang` text `PT` and the same label as `#btnLang`; clicking `#edTheme` toggles `data-theme`; clicking `#edLang` → English with the hash still `#/editar` and `#editorHeading` `Edit sermon`. The presenter `.top` children ids are exactly `slideTimerBox`, `count`, `btnDet`, `timer` (by `querySelectorAll(".top [id]")`).
12. `[H-1.7]` @mobile-only: in `#view-editor`, `#edLang` and `#edTheme` are ≥ 44 px tall and the view has no horizontal overflow.
13. `[H-1.8]` light-theme contrast (same `check` helper as a11y.spec): `#homeBar :is(.lang-code, .home-label)` and `#homeNew` ≥ 4.5:1 on their background; dark theme too. Tab from `body` to `#btnLibrary`: outline-style `solid`, outline-color equals `getComputedStyle(html).--accent` as rgb. With a sermon whose `appearance.accent` is `#5cc08a` (dark): `.ts-thumb` background = `rgb(92, 192, 138)`.
14. `[H-1.9]` 1366 px: Start, `f` (pin), Home → on the cover with `body.pinned`; `#homeNew` right edge ≤ viewport width − panel width + 1.
15. `[H-3.3]` `test.use({ locale: "es-ES" })`: the app opens in English (`html[lang=en]`, `#btnLang` `EN`), and nothing is stored under `pulpito-app:lang`.

### 6.3 E2E: new `test/e2e/sidepanel.spec.js`

1. `[H-2.1]` `#btnLibrary`: `aria-haspopup="dialog"`, `aria-controls="libraryPanel"`, `aria-expanded="false"`, name `Sermões salvos`, title `Sermões salvos`. Click → `aria-expanded="true"`, `body.library-open`, panel visible, title `Sermões salvos · Lighthouse app`; `✕` → `false`, title `Lighthouse app`.
2. `[H-2.2]` @mobile: `#libraryPanel` `role="dialog"`, `aria-modal="true"`, `aria-labelledby="libraryHeading"`; `#libraryHeading` is an `h2` with text `Sermões salvos`, `tabindex="-1"`. Closed: `toBeHidden()`, has `inert`. Open: `inert` gone; box `x = 0`, `y = 0`, height = viewport height (±1). Desktop width ≤ 420 (±1); mobile width ≥ 0.85 × viewport and < viewport. `#view-library` count 0.
3. `[H-2.2]` with 30 library entries: `#libraryBody` `overflow-y` `auto`, `scrollHeight > clientHeight`; scrolling it by 400 changes its `scrollTop` and leaves `document.scrollingElement.scrollTop` 0; `#libraryHeading` stays in view.
4. `[H-2.2][N-15.6]` @mobile-only, light and dark: every visible `#libraryPanel :is(button, input:not([type=file]):not([type=hidden]))` ≥ 44 px tall (seed one entry so Abrir/Renomear/Excluir show); html/body `scrollWidth ≤ clientWidth` with the panel open.
5. `[H-2.3]` close paths, each from a fresh open: `#btnLibraryClose`; Escape; click on the scrim at `(viewport width − 20, 300)`. Each time: panel hidden, `aria-expanded="false"`, `#btnLibrary` focused.
6. `[H-2.3][H-2.5][N-11.1]` with two entries: `Abrir Estudo B` → panel hidden, `#stage .capa h1.titulo` `Estudo B`, working copy `estudo-b`; reopen; `Carregar sermão de exemplo` → panel hidden, `#exampleBadge` visible.
7. `[H-2.3]` stays open: dirty working copy, dismiss the confirm on `Abrir …` → panel visible, working copy unchanged; open a valid file through `#fileInput` → panel visible, `#libraryImportResult[data-state=success]`, and the cover behind already shows the new title (`#stage .capa h1.titulo`); click `#libraryImportResult .import-go` → panel hidden, `data-view="presenter"`.
8. `[H-2.4]` open with the burger → `#libraryHeading` focused, outline-style `none`. Tab 40 times: every `document.activeElement` is inside `#libraryPanel`. Shift+Tab from the first control (`#btnLibraryClose`) lands on the last visible control in the panel. Esc → `#btnLibrary` focused.
9. `[H-2.4]` rename `Estudo A` (accept `Estudo Z`) → focus on `#libraryList li[data-id="estudo-a"] button[data-action="rename"]`; delete it (accept) → `#libraryHeading` focused; Tab still stays inside the panel.
10. `[H-2.4][H-2.10]` an entry with a started session at slide 2: `Abrir` → `#count` `2 / 3`, panel hidden, `#homeBar` hidden, and `document.activeElement` is `body` or a visible element (`checkVisibility()`).
11. `[H-2.6][N-11.2]` @mobile: right after opening, `#storageNotice` is visible, its text is the PLAN `NOTICE`, `role="note"`, and its whole box is inside the viewport (no scrolling), and it is the first element child of `#libraryBody`.
12. `[H-2.7]` empty: `#libraryEmpty` visible `Nenhum sermão salvo ainda.`, `#libraryList li` count 0; after `#btnLibSave` on a user sermon, `#libraryEmpty` hidden.
13. `[H-2.5]` every old feature is in the panel: `#libraryPanel h3` texts `["Sermão atual", "Biblioteca", "Google Drive"]` with Drive enabled (`["Sermão atual", "Biblioteca"]` visible with it disabled); `#btnLibSave`, `#btnLibExport`, `#btnLibOpen`, `#btnLoadExample`, `#libCurrentTitle` visible inside `#libraryPanel`; `#fileInput`, `#driveSection`, `#libraryStatus`, `#libraryImportResult` are descendants of `#libraryPanel`; `#libNew` count 0.
14. `[H-2.8]` deep link: `goto("/app/index.html#/biblioteca")` → `data-view="presenter"`, panel visible, `location.hash` `#/`, title `Sermões salvos · Lighthouse app`. From `#/editar`, `go("#/biblioteca")` → presenter + panel. On slide 2, `go("#/biblioteca")` → panel over the slide, `#count` `2 / 10`. `#/prompt`: click the `#promptFileHint a` → panel open. From the open panel, `go("#/novo")` → `new` view and the panel closed (`body` has no `library-open`). History: `#/prompt` → `#/biblioteca` → Back → `data-view="prompt"`, panel closed.
15. `[H-2.9]` `reducedMotion: "no-preference"`: `#libraryPanel` `transition-duration` has a value > 0.01 ms (transform). `reduce`: every duration of `#libraryPanel`, `#libraryScrim`, `.ts-thumb` ≤ 0.01 ms.
16. `[H-2.9][N-14.4]` light and dark: panel `background-color` = `--panel`; contrast ≥ 4.5:1 (3:1 large) for `#libraryPanel :is(p, h2, h3, a, li, button, span.lib-meta, .hint)` with one entry seeded; with a sermon accent `#f08a6c`, Tab to `#btnLibraryClose`: outline color equals the effective `--accent`.
17. `[H-2.10]` panel open on the cover: press `ArrowRight`, `Space`, `PageDown`, `End`, `d`, `t`, `f` → `#count` empty, no `panel-open`, `on-capa`, session key not started. Escape → library closed, no `panel-open`. Then `ArrowRight` → `#count` `1 / 10`.
18. `[H-2.10]` on slide 2 with `#/biblioteca`: the same keys do nothing (`2 / 10`, timer not paused, not pinned); Escape closes; `ArrowRight` → `3 / 10`.
19. `[H-2.10]` 1366 px: `d` on the cover (details open), then `#/biblioteca` → `panel-open` gone, library open. Started + `f` + Home (pinned): open the library → `body.pinned` kept; `document.elementFromPoint` at the library panel's centre is inside `#libraryPanel`; at a point over the pinned panel it is `#libraryScrim`.
20. `[H-2.10]` focus `#btnLibrary`, press Enter → panel open, `#count` empty, `#btnStart` `Start`; close; focus `#btnLibrary`, Space → same.
21. `[H-2.10]` @mobile-only (use `helpers/swipe.js`): with the panel open, a right-edge swipe (`vw−10 → vw−130`) → no `panel-open`, library still open; a swipe inside `#libraryBody` → nothing changes. Closed, on the cover: a left swipe starting on `#homeNew` (its centre) does not open the details panel.
22. `[H-3.3][H-2.6][H-2.7]` `test.use({ locale: "en-US" })`: open → `#libraryHeading` `Saved sermons`, `#storageNotice` the English notice (`Note: the sermons saved here are kept only in this browser…`), `#libraryEmpty` `No saved sermons yet.`, `#btnLibraryClose` `aria-label` `Close`, `title` `Close (Esc)`, `#libraryPanel h3` `["Current sermon", "Library"]` (Drive disabled), `#btnLibOpen` `Open file`.

---

## 7. Existing tests to change (exhaustive)

Searched for `linkEdit|linkNew|linkLibrary|btnLang|coverNav|view-library|biblioteca|"library"|Sermões salvos|libraryHeading|storageNotice|btnLib*|btnLoadExample|libraryList|libraryStatus|fileInput|driveSection|libCurrent|libraryImportResult|storageUnavailable|libNew|libraryEmpty` in `test/` and `scripts/`. A `go(page, "#/biblioteca")` followed by panel actions keeps working unchanged (the route opens the panel), so only the lines below change. Every other test in these files stays as is.

**Shared helper change (three files).** `library.spec.js`, `files.spec.js`, `drive.spec.js` each define `openLibrary`; replace its second line with:
```js
await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
await expect(page.locator("#libraryPanel")).toBeVisible();
```

### `test/e2e/library.spec.js`
- helper `openLibrary` → as above. All tests then run unchanged **except**:
- "[N-11.1][N-3.2] the page for the example: headings, current sermon, labels, buttons and the empty list": `#view-library h2` → `#libraryPanel h3` with `["Sermão atual", "Biblioteca", "Google Drive"]`; delete the two `#libNew` lines and add `await expect(page.locator("#libNew")).toHaveCount(0)`; `#libraryHeading` text unchanged. Add `[H-2.5]` to the title.
- "[N-3.3][N-11.3][N-11.4] loading the example or an entry while unsaved asks MSG_UNSAVED; dismissing changes nothing": both `toHaveAttribute("data-view", "library")` → `toHaveAttribute("data-view", "presenter")` plus `await expect(page.locator("#libraryPanel")).toBeVisible()`; after the accepted third dialog also `await expect(page.locator("#libraryPanel")).toBeHidden()`. Add `[H-2.3]`.
- "[14.16][N-11.1] an entry whose savedAt is not a valid date…": `#view-library` (×2) → `#libraryPanel`.
- Unchanged (helper only): "#storageNotice always shows…", "the notice stays visible with saved sermons too", "a user's own sermon is not labeled…", "saving adds the entry…", "an entry without a passage…", "saving the example is refused…", "the list is ordered by date…", "opening an entry presents it and resumes its own session", "renaming…", "deleting: dismiss keeps it…", "deleting the saved copy of the current sermon…", "Carregar sermão de exemplo goes straight…", "when the browser refuses the library write…", "a saved sermon and an imported one with the same id…", the two `[14.4]` loops, "deleting the current sermon's entry with a failed write…", "the empty-name message…".

### `test/e2e/files.spec.js`
- helper `openLibrary` → as above.
- "[14.6][N-10.2][N-3.2] after opening a file in #/biblioteca, 'Sermão atual'…": `toHaveAttribute("data-view", "library")` → `"presenter"` and `#libraryPanel` visible (the panel stays open after a file import). Add `[H-2.3]`.
- "[14.5][N-3.3][N-12.3] Carregar sermão de exemplo and opening a library entry show the warning in #libraryStatus when the write fails": unchanged; optionally add `await expect(page.locator("#libraryStatus")).toBeVisible()` after each warning (the panel stays open on a failed write, H-2.3).
- All other tests: unchanged (helper only; `#fileInput.setInputFiles` works on the hidden input).

### `test/e2e/drive.spec.js`
- helper `openLibrary` → as above.
- "[D-6] Salvar no Google Drive signs in, creates the folder and the .srm file, then updates it in place": `expect(page.url()).toBe("…/app/index.html#/biblioteca")` → `"…/app/index.html#/"` and add `await expect(page.locator("#libraryPanel")).toBeVisible()`. Add `[H-2.8]`.
- "[D-8] a reply whose state does not match is ignored and its token is not kept": same URL change and panel visible.
- "[D-5] …", "[D-9] a Drive server error…" (its extra `go("#/biblioteca")` is a no-op re-open) and the rest: unchanged.

### `test/e2e/language.spec.js`
- "gets the app in English: markup, cover, views, titles and the prompt": `#coverNav > *` → `["Edit"]`; replace the `#btnLang` `lang` assertion with `#btnLang` text `EN` and `aria-label` `Language: English (EN). Switch to Português`; add `#homeNew` `New sermon`. The `#/biblioteca` part: add `await expect(page.locator("#libraryPanel")).toBeVisible()` before `#libraryHeading` (unchanged text `Saved sermons`).
- "a Portuguese browser gets Portuguese; the cover button switches to English and back…": `#btnLang` `toHaveText("English")` → `toHaveText("PT")`; drop the `lang` attribute assertion and assert `aria-label` `Idioma: Português (PT). Mudar para English`; after the first click add `#btnLang` text `EN`. Add `[H-1.2]`.
- "switching keeps the presentation where it was", "?lang=en in the address…", "editing the English example makes a copy…", "switching language swaps the unedited example…": unchanged (`#btnLang` is still on the cover).
- "an English browser starts on the English example; #/exemplo and Load example sermon open it too": unchanged (the route opens the panel; `#libCurrentExample` is visible in it).

### `test/e2e/cover.spec.js`
- `NAV` → `[["linkEdit", "Editar", "#/editar"]]` (comment: "PLAN-home H-1.5: Novo sermão and Sermões salvos moved to #homeBar").
- "[N-15.1][N-15.4] #coverNav has the four links in order; Enter on a focused link navigates and does not start" → retitle "[N-15.1][N-15.4][H-1.5] #coverNav has only the Editar link; Enter on it navigates and does not start"; body unchanged apart from `NAV`; add `await expect(nav.locator("button")).toHaveCount(0)`.
- "[N-15.4] every cover link reaches its view": `views` → `["editor"]`.
- "[14.8][N-15.4] Enter on a focused cover link still follows the link": `#linkNew` → `#homeNew`; add `[H-1.4]`.

### `test/e2e/regression.spec.js` and its fixture
- `test/fixtures/presenter-snapshot.json`: in both cover entries (`index: 0`, `closed` and `open`), delete the three child nodes of `#coverNav` with ids `linkNew`, `linkLibrary`, `btnLang` (only `linkEdit` remains). Hand edit, not a re-record.
- `presenterTrees`: `dropIds(t.stage, ["linkAppearance"])` → `dropIds(t.stage, ["linkAppearance", "linkNew", "linkLibrary", "btnLang"])`; update the header comment ("The hand edits are dropping #linkAppearance (A-4) and #linkNew, #linkLibrary, #btnLang (PLAN-home H-1.5)").
- `presenter-styles.json`: unchanged (no target selector matches a new element; the new classes avoid `.panel*` and `.scrim`).
- "[N-15.1][A-4] the cover nav has exactly Editar, Novo sermão, Sermões salvos…" → "[N-15.1][A-4][H-1.5] the cover nav has exactly Editar…"; `toHaveText(["Editar"])`.

### `test/e2e/a11y.spec.js`
- `VIEWS`: remove `["#/biblioteca", "library", "libraryHeading"]` (comment: "PLAN-home H-2.8: Sermões salvos is a panel, checked below and in sidepanel.spec.js"). This automatically updates "fieldsets with legends…one h1", "on entering a view the h1 gets focus…" and "[14.14] every view's heading shows no ring".
- "[N-14.1] every visible input, select, textarea and button in each view has an accessible name": after the loop add `go("#/biblioteca")`, panel visible, the same `nameInfo` check on `#libraryPanel :is(input, select, textarea, button)` and on `#homeBar :is(button, a)` (go `#/` first for the bar).
- "[N-14.1] the presenter's own new controls are named too: the cover links and the paste area": `toHaveLength(3)` → `toHaveLength(1)`.
- "[N-14.4] in the light theme the text of every new view meets 4.5:1": after the loop add `go("#/biblioteca")`, panel visible, `check(page, "#libraryPanel :is(p, h2, h3, a, li, button, span.lib-meta, .hint)", "library panel")` > 3.
- "[14.12][N-14.3] every listed region is rendered in its shown view…": the `data-view` expectation becomes `({ "editor-design": "editor", library: "presenter" })[view] || view`, and for `library` also `await expect(page.locator("#libraryPanel")).toBeVisible()`.
- "[N-14.3] live regions: status and polite regions, and alerts for errors": unchanged (same ids and roles).
- "[14.14][N-14.2] opening #/editar with the keyboard…": unchanged (`#linkEdit`).
- "[N-14.2][E-8.1] the editor's keyboard path…": `seen.slice(0, 7)` → `seen.slice(0, 9)` equal to `["edTitle", "btnDesign", "edLang", "edTheme", "btnEditorPresent", "btnEditorSave", "btnEditorExport", "thumb:0", "btnAddSlide"]`; add `[H-1.7]`.

### `test/e2e/layout.spec.js`
- `VIEWS`: remove `["#/biblioteca", "library"]`.
- "[N-15.6][R-2.5][N-14.2] ${theme}: at phone width every view fits without horizontal scrolling": after the view loop add `go("#/biblioteca")`, panel visible, `assertFits(await overflow(page), "library panel")`.
- "[N-15.6][N-14.2] ${theme}: new buttons and inputs are at least 44 px tall on a phone": after the loop add the same 44 px check on `#libraryPanel :is(button, select, textarea, input:not([type=radio]):not([type=checkbox]):not([type=file]):not([type=hidden]))` (visible ones) after `go("#/biblioteca")`.
- "[N-15.6] the cover links wrap on a phone instead of overflowing": unchanged (one link now).
- "[14.15] with reduced motion no element … has a transition or animation over 0.01 ms": unchanged (the `#/biblioteca` step now scans with the panel open; it must still pass).
- "[N-15.6][R-9.2] … the cover, an item slide…": unchanged.

### `test/e2e/routes.spec.js`
- `ROUTES`: remove the `#/biblioteca` row (comment: "PLAN-home H-2.8: #/biblioteca opens the panel, see sidepanel.spec.js").
- "[N-1.5] the browser Back button returns to the previous view": `go("#/biblioteca")` then `data-view` `presenter` + `#libraryPanel` visible (instead of `library`); first `goBack` → `prompt` and `#libraryPanel` hidden; second `goBack` → presenter as now.

### `test/e2e/privacy.spec.js`
- "[N-1.3][N-1.4] a full flow … makes no request outside the page itself": in the view loop, for `#/biblioteca` assert `#libraryPanel` visible instead of `#view-library` (map `"#/biblioteca": "libraryPanel"` and use `#${id}` / `#view-${id}`). The later `go("#/biblioteca")` + `#btnLibExport` / `#btnLibSave` lines are unchanged.

### `test/e2e/slides.spec.js`
- "[R-6.2][N-15.4] shortcuts are ignored on every non-presenter view": remove `#/biblioteca` from the hash list; after the loop, before `go("#/")`, add: `go("#/biblioteca")`, panel visible, press the same keys except `Escape`, then `Escape` → panel hidden. The final assertions stay (`1 / 10`, no panel-open, not pinned, not paused). Add `[H-2.10]`.

### `test/e2e/landing.spec.js`
- "[landing] the three actions point at the app, its example and its saved sermons": unchanged (`app/#/biblioteca` stays the link).
- "[landing] 'Carregar um sermão' opens Sermões salvos, where a file can be opened": `data-view` `library` → `presenter`, plus `#libraryPanel` visible; `#btnLibOpen` visible unchanged.
- "[landing] ?lang=en …": unchanged.

### `test/e2e/session.spec.js`
- "[R-8.6][N-12.3] with a localStorage getter that throws…" and "[N-12.3] with working storage the unavailable warnings are hidden": unchanged (the route opens the panel over the slide; `#storageUnavailable` is visible in it, hidden when storage works; `#/editar` then closes the panel; `#/` shows `2 / 10`).

### `test/e2e/prompt.spec.js`
- The test containing `#promptFileHint` (link `Sermões salvos` → `#/biblioteca`): unchanged (the link keeps its text and href; it now opens the panel, see sidepanel 6.3.14).

### Unchanged although they mention the library
`appearance.spec.js` ("[A-2] switching sermons through the library…", "[A-1][A-2] importing a JSON with an appearance…"), `editor.spec.js` ("[E-7.2] history resets…", "[E-9.1][N-10.1][A-1] Salvar arquivo round trip…", "[N-9.4][N-3.5] Salvar na biblioteca from the editor…", "[E-1.1]…" — optionally add `#edLang`, `#edTheme` to its `want` order list between `#edDesign` and `#btnEditorPresent`), `import.spec.js` ("[N-5.3] a different sermon with a repeated id…", "[N-5.1][N-12.1] an imported sermon is the working copy…", "[N-5.4][N-11.3] with unsaved edits…"), `reading.spec.js` (all four), `new.spec.js` ("[N-9.7]…"), `helpers/editor.js` (`MSG.fork` text unchanged), `test/unit/drive.test.js` (see 6.1), `test/fixtures/expected-constants.json` (storage key only). They pass because `go("#/biblioteca")` opens the panel, every id survives, and opening a sermon still lands on the presenter.

### `scripts/screenshots.mjs` (section 9)

---

## 8. Removals from `app/index.html`

1. The whole `<section class="view" id="view-library" …>` with its `a.voltar` and `h1#libraryHeading`; its content moves into `#libraryPanel` (2.4) with `h2` → `h3` for `Sermão atual`, `Biblioteca`, `Google Drive`.
2. `<a class="button" id="libNew" href="#/novo">Novo sermão</a>`.
3. `ROUTES["#/biblioteca"]`.
4. `COVER_LINKS` rows `linkNew` and `linkLibrary`.
5. `function languageButton()` and its call in `coverSlide()` (replaced by static `#btnLang` + `refreshLanguageButtons()`).
6. The `#/biblioteca` fallback in `driveSignIn` becomes the constant `LIBRARY_ROUTE` (no other `"#/biblioteca"` literal than `LIBRARY_ROUTE` and the prompt-page hint link remain in the app).
7. The section-11 comment "View: Sermões salvos" → "Side panel: Sermões salvos"; the CSS comment "Telas novas (prompt, editor, novo, biblioteca)" updated.

Must stay exactly: the stage, `.top`, the details panel and every rule/value read by `presenter-styles.json` and the 7.2 oracle; `MSG.*` texts; storage keys; `switchLanguage()`; `changeTheme()`; the Design popover.

---

## 9. README and screenshots

### 9.1 `scripts/screenshots.mjs`
- `shot()` gets a `locale` option (default `"pt-BR"`; `"en-US"` for English) passed to `browser.newContext`.
- Remove the `cover-dark` and `library` shots (and delete `docs/screenshots/cover-dark.png`, `docs/screenshots/library.png`).
- Add the matrix: for `lang` in `pt`, `en`; `theme` in `dark`, `light` (via `colorScheme`); `device` in `DESKTOP`, `PHONE`:
  - `home-${lang}-${theme}-${desktop|mobile}.png`: the cover as loaded.
  - `panel-${lang}-${theme}-${desktop|mobile}.png`: seed `pulpito-app:library` (through `addInitScript`) with two entries made from `PulpitCore.PROMPT_EXAMPLE` (pt) / `PROMPT_EXAMPLE_EN` (en) and the example, saved at fixed dates; click `#btnLibrary`; wait 400 ms (the slide-in); no blur needed beyond `shot()`'s.
  16 files. `openView` stays for the other views; nothing uses it with `#/biblioteca`.
- The demo APNG is unchanged (its cover frame shows the new bar on its own).

### 9.2 `README.md`
- Screenshot table: replace `cover-dark.png` ("Cover, dark theme") with `home-en-dark-desktop.png` ("Cover with the action bar, dark theme") and `library.png` ("Saved sermons") with `panel-en-light-desktop.png` ("Saved sermons side panel, light theme"); add a phone pair `home-pt-light-mobile.png` / `panel-pt-dark-mobile.png` (width 260 like the other phone images).
- Line 13 (quick start): "choose **Novo sermão**" → "click **+ Novo sermão** at the top right of the cover".
- Line 17: "**Sermões salvos → Salvar arquivo no computador**" → "open the **☰** menu (**Sermões salvos**) → **Salvar arquivo no computador**".
- Line 38 (languages): "the **English** / **Português** button on the cover" → "the globe button (**🌐 PT** / **🌐 EN**) at the top right of the cover and in the editor's top bar".
- Line 53 (features): saved sermons "in a side panel opened with **☰** on the cover".
- Line 73 (themes): add "The sun/moon switch at the top right of the cover (and in the editor) picks light or dark for this device; **Design → Tema neste aparelho → Seguir o sistema** goes back to following the device."
- Line 98 (Drive): "In **Sermões salvos**" → "In the **Sermões salvos** panel (**☰**)".
- Line 247 (landing): "`app/#/biblioteca`" now "opens the cover with the **Sermões salvos** panel open".
- Line 248: "The interface is in Brazilian Portuguese. The JSON field names are in English." → "The interface is in Portuguese and English. The JSON field names are always in English."
- Portuguese section, line 295: "clique em **Novo sermão**" → "clique em **+ Novo sermão** (no alto, à direita)"; mention "o menu **☰** abre **Sermões salvos**" where the PT text talks about saving.

---

## 10. Manually verified (reason: visual/feel)

Slide-in feel, the scrim tint over the cover in both themes, the switch's thumb travel, the bar against long titles in phone landscape (not covered by tests: the stage may scroll under the bar there exactly as it would under `.top`), and VoiceOver/TalkBack reading the dialog. The orchestrator checks these in the browser pane at 1280 and 375 px, light and dark, with a custom accent, in both languages.

## 11. Red phase

The test-writer runs the suite against the current `index.html`: U1–U3, every `home.spec.js` and `sidepanel.spec.js` test, and the section-7 edits fail because elements/behavior are missing (not syntax errors); U2 already passes (0 orphans today) and must keep passing; every test outside section 7 still passes.

## 12. Commit slicing (implementer)

1. i18n: the three EN entries (U1, U3 tests go green).
2. Markup + CSS of `#homeBar` and the editor copies; `refreshLanguageButtons`, `refreshThemeSwitches`, `COVER_LINKS`, `handleKey`/`handleTouchStart` changes (home.spec).
3. Side panel markup (move the library content), CSS rewrite of `.view` selectors, `openLibrary`/`closeLibrary`, focus trap, `route()`/`ROUTES`, `openSermon`/`activate`/import-go/Drive return changes; remove `#view-library` (sidepanel.spec + section-7 edits).
4. Regression fixture edit, screenshots script, README, new screenshots.
