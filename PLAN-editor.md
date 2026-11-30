# Auxiliar de púlpito: WYSIWYG editor and per-sermon appearance (strict TDD plan)

Branch `feature/wysiwyg-editor`. This plan extends `PLAN.md` (v2). **Where the two disagree, this file wins**; everything this file does not mention keeps the `PLAN.md` contract (ids, strings, storage, security, a11y rules, the 7.2 oracle). The pipeline rules of `PLAN.md` §0 apply unchanged: the test-writer writes tests from this file only, the implementer makes them pass without editing tests, and names written in `code` are contracts. pt-BR strings are copied character for character, including `·` (U+00B7), `…` (U+2026), `−` (U+2212), `⋯` (U+22EF), `↶` (U+21B6), `↷` (U+21B7), `▾` (U+25BE) and `✕` (U+2715).

Requirement ids used in test names (new in this file): `E-x` (editor) and `A-x` (appearance). Existing `R-x`/`N-x` ids keep their meaning; tests that re-check an old requirement in the new UI cite both (e.g. `[E-6.3][N-9.3]`).

| Id | Requirement |
|---|---|
| E-1.1 | Desktop layout: top bar, thumbnail rail on the left, slide canvas in the center, notes below the canvas. |
| E-1.2 | Below 760 px the rail is a horizontal strip above the canvas; the canvas fills the width; the notes start collapsed; nothing scrolls horizontally except the strip. |
| E-1.3 | The editor does not look like a form: no stacked labeled inputs, no textarea, no select; text is edited where it appears on the slide. |
| E-2.1 | In-place editing with `contenteditable="plaintext-only"` (fallback `true` with plain-text-only handling); values are read with `textContent` and written with `textContent`/`renderInline`; never markup strings. |
| E-2.2 | A focused editable shows raw text (`*itálico*` visible); a blurred one shows the rendered inline markup. |
| E-2.3 | Empty editables show a placeholder; hover and focus show subtle affordances in the accent color. |
| E-2.4 | Enter and Backspace behave like a slide editor (next point, split, join, delete empty). |
| E-2.5 | Every editable enforces its `LIMITS.len` maximum. |
| E-2.6 | Paste and drop insert plain text only; an HTML payload never becomes markup. |
| E-2.7 | The cover (sermon title, passage) and reading slides (reference, version, verses) are edited in place on the canvas. |
| E-3.1 | Planned minutes are edited with a −/+ stepper (0.5 steps) and by typing (`2,5` and `2.5`); empty means no countdown. |
| E-3.2 | The total time is shown live in the top bar and on the cover canvas. |
| E-4.1 | Notes (details blocks) are edited in place below the canvas, rendered like the side panel; add, delete (with Undo), reorder and change format (Lista / Texto / Parágrafos). |
| E-5.1 | Thumbnails show the real slide, number, title and time; the selected one is highlighted. |
| E-5.2 | Add creates a blank item slide after the selected one, selects it and focuses its title. |
| E-5.3 | Duplicate, delete (no confirm, toast with Desfazer), move up/down and layout switch from the thumbnail menu, the slide bar and the keyboard. The cover cannot be moved, deleted or duplicated. Limits disable the controls. |
| E-6.1 | Mouse drag-and-drop on thumbnails (4 px threshold), drop indicator, FLIP animation, autoscroll, Esc cancels. |
| E-6.2 | Touch/pen drag after a 300 ms long-press; a quick swipe scrolls the rail instead. |
| E-6.3 | Keyboard reorder (Alt+↑/↓) with focus kept and the move announced. |
| E-6.4 | `prefers-reduced-motion` removes the animations. |
| E-7.1 | Undo/redo with Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y and the `↶`/`↷` buttons; typing in one field coalesces. |
| E-7.2 | History resets when another sermon becomes the working copy; undo after a fork stays on the fork. |
| E-8.1 | Roles, names, focus management, live announcements and a complete keyboard path. |
| E-9.1 | Every change goes through `edit()`: fork-on-first-edit, dirty flag, immediate `saveWorking`, storage-failure status, reading override sync. Mode switches and reloads lose nothing. |
| A-1 | Optional `appearance` (`accent`, `font`) in the sermon, schema v1 additive, validated, canonical, exported. |
| A-2 | Resolution: sermon value, then the legacy stored settings, then the defaults; applied before the first paint and on every working-copy change. |
| A-3 | The editor's **Design** popover edits this sermon's accent and font (undoable, forks the example) and the device-wide theme. |
| A-4 | `#/aparencia`, `#view-appearance` and the cover's `Aparência` link are removed. |

---

## 1. UX structure

### 1.1 Desktop (viewport width ≥ 760 px)

```
┌ top bar ─────────────────────────────────────────────────────────────────────────────┐
│ ← Voltar à apresentação  [Título do sermão........]  Tempo total: 20 min  ↶ ↷  Design │
│                                         Apresentar  Salvar na biblioteca  Salvar JSON │
├ notices: #editorExampleNotice · #editorStatus · #editorStorageUnavailable ───────────┤
├ rail (220 px) ┬ main column (scrolls) ───────────────────────────────────────────────┤
│  [thumb Capa] │ slide bar: Slide 2 de 10 · Layout: Item do sermão ▾ · Tempo − 3,5 + min│
│  [thumb 1]    │            · Duplicar · Excluir                                       │
│  [thumb 2] ◀  │ ┌ canvas (16:10, the real slide, edited in place) ──────────────────┐ │
│  …            │ │ INTRODUÇÃO · 3,5 MIN                                               │ │
│  + Novo slide │ │ A régua do coração                                                 │ │
│               │ │ — Pedir para abrir em Tg 2.1-13                                    │ │
│               │ └────────────────────────────────────────────────────────────────────┘ │
│               │ Notas (3) ▾   (the side panel's look: heading + blocks)                │
│               │ footer: #editorStorageNotice                                           │
└───────────────┴───────────────────────────────────────────────────────────────────────┘
```

- `#view-editor` fills the viewport and does **not** scroll as a whole on desktop. The rail scrolls vertically inside itself; the main column scrolls vertically inside itself.
- The canvas keeps a 16:10 frame (1280 × 800 design pixels, see 1.4) scaled to the main column width, capped so that its height is at most 62 % of the viewport height.

### 1.2 Narrow (viewport width < 760 px; also the `mobile` Playwright project)

- One column that scrolls vertically as a whole: top bar (wraps onto several rows), notices, the rail as a **horizontal strip** (thumbnails 112 px wide, the strip scrolls horizontally inside itself, `#btnAddSlide` at its end), the slide bar (wraps), the canvas at full width, the notes (collapsed by default), the footer.
- The canvas is **not** scaled on narrow screens: it is the slide as the presenter shows it on this phone (the presenter's own `vw`/portrait type scale), full width, height growing with content (min-height 320 px). This keeps text at its real phone size (≥ 16 px computed), so iOS never zooms on focus.
- The `a.voltar` keeps its full text for assistive tech, but only `←` is visible (the rest is in a `span.ed-narrow-hide` that becomes visually hidden).
- Below 768 px every visible `button` and non-radio `input` in `#view-editor` is at least 44 px tall (PLAN 10 / layout test). The between-thumbnail `button.ed-insert` controls are `display: none` below 768 px (no hover on touch). The thumbnail `⋯` buttons are always visible there.

### 1.3 It must not look like a form (E-1.3)

- No `textarea`, no `select`, no `label` and no `fieldset` in `#view-editor` outside `#edDesign`. The only `input` elements outside `#edDesign` are `#edTitle` (styled as a borderless document title, like a document editor's name field) and `#edMinutes` (a small numeric field inside the time chip).
- Editable text looks exactly like the slide/panel text it produces. Affordances: `[data-field]:hover` → `outline: 1px dashed var(--muted); outline-offset: 4px`; `[data-field]:focus` → `outline: 2px solid var(--accent); outline-offset: 4px` (overrides `.view :focus-visible` for these elements; `outline: none` is never used on them). A focused editable also gets `cursor: text`.
- Controls that are not text (stepper, menus, add buttons) are small, quiet, `--muted` until hovered or focused.

### 1.4 The canvas

- `#edCanvas` contains `div.ed-stage` (the visible box: `background: var(--bg)`, `border: 1px solid var(--faint)`, `border-radius: 12px`, `overflow: hidden`) which contains `div.ed-frame`.
- Wide (≥ 760 px): `.ed-frame` is 1280 × 800 px, laid out like `.stage` (`display: flex; align-items: center; justify-content: center; padding: 90px 76.8px 70px; font-family: var(--font-sermon); overflow-y: auto`), and scaled with `transform: scale(var(--ed-scale)); transform-origin: 0 0`, where JS sets `--ed-scale = stage.clientWidth / 1280` from a `ResizeObserver`. Inside the frame, the presenter's `vw`-based sizes are replaced by the values the presenter computes on a 1280 × 800 landscape viewport: `.rotulo` 20.48px, item `.titulo` 94.72px, `.capa .titulo` 89.6px, `.topicos li` 30.72px, `.leitura .titulo` 56.32px, `.texto` 29.44px. Every other property (color, weight, letter-spacing, line-height, text-transform, margins in `em`, bullets) is the presenter's.
- Narrow (< 760 px): `.ed-frame` has no fixed size and no transform; the presenter rules apply as they are (portrait clamps included).
- Thumbnails always use the 1280 × 800 frame, scaled to the thumbnail width (160 px wide → 0.125; 112 px → 0.0875), `pointer-events: none`.
- The canvas and thumbnails use the presenter's **classes** (`section.slide`, `.capa`, `.leitura`, `.rotulo`, `.titulo`, `.topicos`, `.texto`, `sup`, `.versao`, `p.exemplo`) but **never its ids** (`#stage`, `#exampleBadge`, `#btnStart`, `#texto`, `#btnEdit`, `#txtIn`, `#colar`, `#btnOk`, `#btnCancel`, `#pasteError`, `#panelTitle`, `#panelBody`) and **never `h1`**: the title element is `div.titulo` (the view keeps exactly one visible `h1`, `#editorHeading`). The `.view` base rules (`.view h3`, `.view p`, `.view ul`, …) must not leak into the canvas, thumbnails or notes: scope overrides under `#edCanvas`, `.ed-thumb-view` and `#edNotesBody` so the computed styles listed in 6.3 match the presenter.
- `.ed-frame .slide { animation: none; }` (no fade on every re-render).
- Presenter-only content is never shown in the canvas: no Start button, reset link, cover nav, keyboard hint, paste box or "substituir texto".

### 1.5 Canvas content per slide type

Cover (`slides[0]`):
1. `p.exemplo` `Sermão de exemplo` (no id), only while the working copy is the example.
2. `div.rotulo`: `span#edPassage` (editable, passage) + `span.ed-cover-estimate` (not editable). The estimate's text is ` · Tempo estimado: <formatMinutes(estimatedMinutes)>` when the passage is non-empty, and `Tempo estimado: <…>` when it is empty, so the `.rotulo` textContent always equals `coverLabelLine(sermon)`.
3. `div.titulo#edCoverTitle` (editable, sermon title, rendered **without** inline markup, like the presenter's cover).

Item:
1. `div.rotulo`: `span#edLabel` (editable) + `span.ed-label-time` (not editable): ` · <formatMinutes(minutes)>` when label and minutes are both set, `<formatMinutes(minutes)>` when only minutes are set, `""` otherwise. When neither is set, the line still renders (with the label placeholder) in the editor.
2. `div.titulo#edSlideTitle` (editable, inline markup).
3. `ul.topicos#edPoints`: one `li.ed-point[data-point="<j>"]` (editable, inline markup) per point, `j` 0-based. When `points` is empty, a single ghost `li.ed-point.ed-ghost[data-ghost="true"]` (editable, no `data-point`) holds the placeholder; typing in it creates `points[0]`. After the list, `button#edAddPoint` (text `+`, `aria-label="Adicionar lembrete"`, quiet).

Reading:
1. `div.rotulo`: `span#edLabel` + `span.ed-label-time` as on items.
2. `div.titulo`: `span#edReadingRef` (editable, `reading.reference`) + `span.versao#edReadingVersion` (editable, `reading.version`). This mirrors the presenter, which shows the reference (not the slide title) in the reading `h1`.
3. `div.texto#edVerses` (editable, multi-line). Blurred: `sup` + text per verse exactly like the presenter's `verseText`. Focused: `formatVerseLines(verses)` raw (`n text` per line, `white-space: pre-wrap`). Input is parsed with `parseVerseLines`; changes call `syncReadingOverride`.
- Reference, version and verses belong to the sermon: every reading slide shows and edits the same values.

### 1.6 Editable fields

| Element | `data-field` | Model | `data-maxlength` | `data-placeholder` | `aria-label` | Inline markup when blurred | Multi-line |
|---|---|---|---|---|---|---|---|
| `#edCoverTitle` | `title` | `sermon.title` | 300 | `Clique para adicionar o título do sermão` | `Título do sermão na capa` | no | no |
| `#edPassage` | `passage` | `sermon.passage` | 200 | `Clique para adicionar a passagem` | `Passagem bíblica` | no | no |
| `#edLabel` | `label` | `slide.label` | 200 | `Clique para adicionar rótulo` | `Rótulo` | no | no |
| `#edSlideTitle` | `slideTitle` | `slide.title` | 300 | `Clique para adicionar título` | `Título do slide` | yes | no |
| `li.ed-point` | `point` | `slide.points[j]` | 500 | `Clique para adicionar lembrete` | `Lembrete <j+1>` | yes | no |
| `#edReadingRef` | `reference` | `reading.reference` | 200 | `Clique para adicionar a referência` | `Referência da leitura` | no | no |
| `#edReadingVersion` | `version` | `reading.version` | 50 | `versão` | `Versão da Bíblia` | no | no |
| `#edVerses` | `verses` | `reading.verses` | — | `Clique para digitar ou colar o texto, um versículo por linha, começando pelo número` | `Texto da leitura` | sup rendering | yes |
| `#edPanelTitle` (reading only) | `panelTitle` | `slide.title` | 300 | `Clique para adicionar título` | `Título do slide no painel` | no | no |
| `h3.ed-note-label` | `noteLabel` | `details[b].label` | 200 | `Clique para adicionar título da nota` | `Título da nota <b+1>` | no | no |
| `li.ed-note-entry` (Lista) | `noteEntry` | `details[b].items[e]` | 10000 | `Clique para adicionar item` | `Item <e+1> da nota <b+1>` | yes | no |
| `p.ed-note-entry` (Parágrafos) | `noteEntry` | `details[b].paragraphs[e]` | 10000 | `Clique para adicionar parágrafo` | `Parágrafo <e+1> da nota <b+1>` | yes | no |
| `p.ed-note-text` (Texto) | `noteText` | `details[b].text` | 10000 | `Clique para adicionar texto` | `Texto da nota <b+1>` | yes | yes |

- Every editable has `role="textbox"`, the `aria-label` above, `aria-multiline="true"` when multi-line, `spellcheck="true"`, and `contenteditable="plaintext-only"` when the browser supports it (feature test: an element whose `contentEditable` reads back `"plaintext-only"` after setting it), otherwise `contenteditable="true"`.
- Placeholders: CSS `[data-placeholder]:empty::before { content: attr(data-placeholder); color: var(--muted); pointer-events: none; }`. Editables never contain element children while focused, so `:empty` works.
- Raw and rendered: on `focus`, the element's children are replaced by one text node with the raw value. On `blur`, inline-markup fields are re-rendered with `renderInline`; `#edVerses` with the sup rendering; others with `textContent`. The model is read from `textContent` on every `input` event.
- Single-line fields never contain `\n`: Enter is handled (1.7), and pasted or inserted newlines become a single space (`/\s*\n\s*/g` → `" "`).
- `#edTitle` (top bar) and `#edCoverTitle` both edit `sermon.title` with the same coalescing key; each updates the other (unless it has focus).
- `#edPanelTitle` sits in the notes header (1.9). On reading slides it is editable (the reading slide's `title`, shown as the side-panel title in the presenter). On item slides it is a non-editable mirror of the slide title; on the cover, of the sermon title.

### 1.7 Keys inside editables

| Where | Key | Effect |
|---|---|---|
| any single-line editable | Enter | Never inserts a newline. `#edLabel` → focus `#edSlideTitle` (item) or `#edReadingRef` (reading), caret at end. `#edSlideTitle` → focus the first point (or the ghost), caret at start. `#edPassage` → focus `#edCoverTitle`. `#edCoverTitle` → nothing. `#edReadingRef`/`#edReadingVersion` → focus `#edVerses`. `#edPanelTitle`, note labels → focus the note's first entry/text. |
| point / note entry `j` | Enter | `splitEntry(list, j, caretOffset, max)` (4.2): the text after the caret moves to a new entry `j+1`, which gets focus with the caret at 0. At the limit (20 points, 100 entries) nothing happens. Enter in an empty ghost does nothing. |
| point / note entry `j ≥ 1`, collapsed caret at 0 | Backspace | `joinEntry(list, j, maxLength)`: entry `j` is appended to `j-1`, focus goes to `j-1` with the caret at the join. If the joined text would exceed the max length, nothing happens. An empty entry is thereby deleted. |
| point / note entry `0`, empty, caret at 0 | Backspace | The entry is removed; focus goes to the end of `#edSlideTitle` (points) or of the note label (notes). |
| note label, empty, with the note's body empty | Backspace | The note is deleted (no toast, since it was empty); focus goes to the end of the previous note's last editable, else `#edAddNote`. |
| `p.ed-note-text`, `#edVerses` | Enter / Shift+Enter | Inserts `\n` (handled by the app, also in the fallback mode). |
| point, note label, note entry | Alt+↑ / Alt+↓ | Moves the point (or the whole note) one position with `moveItem`; focus and caret stay in the moved element. |
| any editable | Esc | Blurs and focuses the selected thumbnail. |
| any editable | Ctrl/Cmd+B, I, U | Ignored (no formatting; `beforeinput` `format*` is cancelled). Inline markup is typed as `*…*` / `**…**`. |

- Leaving an entry (focus moves out of it) whose text is exactly `""` removes it from its list (a history `merge`, 3.3), unless it is the ghost.
- `#edMinutes`: digits, `,` and `.`; `input` → `parseMinutesInput`; ArrowUp/ArrowDown = the stepper; Enter and blur normalize the display to `String(minutes).replace(".", ",")` or `""`.

### 1.8 Time (E-3)

- The time chip lives in the slide bar, directly above the canvas (not inside the scaled frame, so its controls stay full size): `div.ed-time` = `span.ed-time-label` `Tempo`, `button#edMinutesDec` (`−`, `aria-label="Menos meio minuto"`), `input#edMinutes` (`type="text" inputmode="decimal" autocomplete="off" size="4" placeholder="—" aria-label="Minutos previstos"`), `span` `min`, `button#edMinutesInc` (`+`, `aria-label="Mais meio minuto"`). Hidden (`hidden`) on the cover.
- The stepper uses `stepMinutes(minutes, ±1)` (4.2); `null` deletes `minutes`. `#edMinutesDec` is disabled when there are no minutes; `#edMinutesInc` when minutes are 600.
- The slide's label line in the canvas and the thumbnail caption update live (`formatMinutes`, so 0.5 shows `30 s`).
- `#edTotal` in the top bar: `Tempo total: <formatMinutes(estimatedMinutes(sermon))>` (e.g. `Tempo total: 20 min`, `Tempo total: 0 s`), updated on every edit, undo and redo. The cover canvas estimate updates too.

### 1.9 Notes (E-4)

- `section#edNotes.ed-notes`:
  - `h2.ed-notes-head` containing `button#edNotesToggle` (`aria-expanded`, `aria-controls="edNotesBody"`), text `Notas` + `span.ed-notes-count` `(<n>)` (`(0)` when none).
  - `div#edNotesBody` (`hidden` while collapsed), styled like `.panel-body` (same font, size, line-height and `--panel-fg`; headings like `.panel-body h3`), background `var(--panel)`, border-radius 12px:
    - `div#edPanelTitle` (1.6), styled like `.panel-head h2`.
    - one `article.ed-note[data-block="<b>"]` per block (0-based), with `h3.ed-note-label` (editable), `button.ed-note-menu` (text = the format name `Lista`, `Texto` or `Parágrafos`, followed by ` ▾`; `aria-label="<format> · opções da nota <b+1>"`; `aria-haspopup="menu"`) and the body:
      - Lista: `ol.ed-note-items` with `li.ed-note-entry[data-entry="<e>"]` (a ghost `li.ed-note-entry.ed-ghost` when empty);
      - Texto: one `p.ed-note-text`;
      - Parágrafos: `p.ed-note-entry[data-entry="<e>"]` each (a ghost when empty).
    - `p.nada#edNotesEmpty` when there are no blocks: `Sem detalhes para este item.` (item and cover) or `Ler o texto em voz alta.` (reading), the presenter's placeholders.
    - `button#edAddNote` (text `+ Adicionar nota`, `aria-label="Adicionar nota"`) appends `{label: "", text: ""}` and focuses its label. Disabled at 50 blocks.
- Expanded by default on wide screens, collapsed by default on narrow screens. The state is kept in memory for the page session (not stored).
- The note menu (`#edMenu`, 1.11) offers `Lista`, `Texto`, `Parágrafos` (`menuitemradio`, the current one `aria-checked="true"`), `Mover para cima`, `Mover para baixo`, `Excluir nota`. A format change uses `changeBlockKind` (4.2). Deleting a note with content shows the toast `Nota excluída.` with `Desfazer`; an empty note goes without a toast.

### 1.10 Slide bar, layout switch

- `div#edSlideBar` above the canvas: `span#edSlideName` (`Capa`, or `Slide <k> de <n>` where `n = slides.length - 1`), `button#edLayout` (text `Layout: Item do sermão` or `Layout: Leitura bíblica`, `aria-haspopup="menu"`; hidden on the cover), the time chip (1.8), `button#edDuplicate` `Duplicar` and `button#edDelete` `Excluir` (both hidden on the cover; `#edDuplicate` disabled at 200 slides).
- `#edLayout` opens `#edMenu` with `Item do sermão` and `Leitura bíblica` (`menuitemradio`). The switch uses `core.changeSlideType`, never `confirm()`. When it drops non-empty points, the toast shows `Os lembretes deste slide foram removidos.` with `Desfazer`. `#editorLive` announces `Layout alterado para <Item do sermão|Leitura bíblica>.`

### 1.11 Thumbnail rail and menu (E-5)

- `nav#edRail` (`aria-label="Slides"`) is the scroll container. It holds `ol#edThumbs` (`role="listbox"`, `aria-label="Slides"`, `aria-orientation="vertical"` on wide screens and `"horizontal"` on narrow ones), then `p#edEmpty` (`Este sermão ainda não tem slides.`, only when there is no slide besides the cover), then `button#btnAddSlide` (text `+ Novo slide`, `aria-label="Adicionar slide"`), and `div#edDropIndicator` (1.12).
- One `li.ed-thumb` per slide, in order: `role="option"`, `data-index="<k>"`, `data-type="cover|item|reading"`, `aria-selected="true|false"`, class `ed-selected` on the selected one, roving `tabindex` (`0` on the selected one, `-1` on the others), `aria-label`:
  - cover: `Capa: <sermon title>`;
  - others: `Slide <k>: <title, or Sem título>` plus `, <formatMinutes(minutes)>` when minutes are set.
- Content of a thumbnail: `span.ed-thumb-num` (`aria-hidden="true"`; empty on the cover, `<k>` otherwise), `div.ed-thumb-view` (`aria-hidden="true"`, the scaled non-editable slide), `span.ed-thumb-caption` with `span.ed-thumb-title` (`Capa`, the slide title, or `Sem título`) and `span.ed-thumb-time` (`formatMinutes` or `""`), and on non-cover slides `button.ed-thumb-menu` (`⋯`, `tabindex="-1"`, `aria-haspopup="menu"`, `aria-label="Opções do slide <k>"`).
- Between thumbnails (and after the last), `button.ed-insert[data-after="<k>"]` (`+`, `tabindex="-1"`, `aria-label="Adicionar slide depois do slide <k>"`, or `… depois da capa` for k = 0) appears on hover of the gap; `display: none` below 768 px.
- Click/tap on a thumbnail selects it and focuses it. The canvas, slide bar and notes switch to that slide.
- `#edMenu` is one shared `div.ed-menu` (`role="menu"`, `hidden` when closed) positioned next to its invoker. Items are `button[role=menuitem|menuitemradio][data-action]`. The thumbnail menu (from `⋯`, right-click with a mouse, Shift+F10 or the ContextMenu key on a focused thumbnail; never on the cover):

  | Text | `data-action` | Disabled when |
  |---|---|---|
  | `Duplicar` | `duplicate` | 200 slides |
  | `Mover para cima` | `up` | k = 1 |
  | `Mover para baixo` | `down` | k = last |
  | `Item do sermão` (`menuitemradio`) | `layout-item` | — |
  | `Leitura bíblica` (`menuitemradio`) | `layout-reading` | — |
  | `Excluir slide` | `delete` | — |

  The note menu uses `kind-items` (`Lista`), `kind-text` (`Texto`), `kind-paragraphs` (`Parágrafos`), `up`, `down`, `delete` (`Excluir nota`); the layout menu uses `layout-item`, `layout-reading`. Disabled items carry `disabled` and `aria-disabled="true"`. Opening focuses the first enabled item; ↑/↓ cycle, Home/End, Enter/Space activate, Esc or Tab closes and returns focus to the invoker; a click outside closes.

### 1.12 Drag and drop (E-6)

- Pointer events only (no HTML5 drag and drop). Non-cover thumbnails are draggable; `pointerdown` on `button.ed-thumb-menu` never starts a drag.
- **Mouse:** after `pointerdown` (button 0), a drag starts when the pointer has moved ≥ 4 px (`Math.hypot`). Below that, releasing is a click (select).
- **Touch and pen:** a drag starts after a 300 ms hold with < 8 px of movement. Moving ≥ 8 px before that cancels the pending drag, and the rail scrolls natively (`touch-action: pan-y` on the vertical rail, `pan-x` on the strip). Once a drag has started, a non-passive `touchmove` listener on the rail calls `preventDefault()` so the page does not scroll and the pointer stream is not cancelled. Thumbnails have `-webkit-touch-callout: none; user-select: none`. A `contextmenu` event that follows a touch is cancelled and does not open the menu.
- On drag start: `setPointerCapture`; the thumbnail gets class `ed-dragging` (lifted look, follows the pointer with `transform` on the rail's axis); `#edRail` gets `data-dragging="true"`.
- The target position `to` = `1 +` the number of other non-cover thumbnails whose midpoint (y on the vertical rail, x on the strip) is before the pointer. `#edDropIndicator` (a 3 px `var(--accent)` line, `hidden` when not dragging) is placed before the thumbnail currently at `to` (or after the last one), and carries `data-position="<to>"`.
- Autoscroll: while the pointer is within 40 px of the rail's start or end edge, the rail scrolls by up to 12 px per animation frame (proportional to depth into the edge), and `to` is recomputed.
- Esc (keydown while dragging), `pointercancel` and `lostpointercapture` cancel: everything returns to rest, nothing changes, no edit happens (the example is not forked).
- `pointerup`: if `to !== from`, `edit()` with `moveSlide(slides, from, to)`; the moved slide stays selected and focused; `#editorLive` announces `Slide movido para a posição <to>.` The `click` that follows a drag is suppressed.
- **FLIP:** reorders (drag, Alt+↑/↓, menu) move the existing thumbnail nodes in the DOM instead of re-rendering the rail, then refresh each thumbnail's `data-index`, number and `aria-label`. Before the move every thumbnail's rect is measured; after it, each gets an inverted `transform`, then transitions to none over 180 ms (`var(--ease)`). Under `prefers-reduced-motion: reduce` no transform transition is applied (and the global 0.01 ms rule holds).

### 1.13 Keyboard map (E-6.3, E-8.1)

Editor-wide (only while `body[data-view="editor"]`, handled by its own `keydown` listener; the presenter's scoping in PLAN 6.5 is unchanged):

| Keys | Effect |
|---|---|
| Ctrl/Cmd+Z | Undo (also inside editables and inputs; `preventDefault`). A `beforeinput` with `inputType` `historyUndo` does the same. |
| Ctrl/Cmd+Shift+Z, Ctrl+Y | Redo (`historyRedo` inputType too). |
| Ctrl/Cmd+D | Duplicate the selected slide (not the cover); `preventDefault`. |
| Esc | Closes the open menu, then the Design popover, then cancels a drag; inside an editable, see 1.7. |

On a focused thumbnail (`li.ed-thumb`):

| Keys | Effect |
|---|---|
| ↑/↓ (also ←/→) | Select and focus the previous/next thumbnail. |
| Home / End | First / last. |
| Enter or F2 | Focus the canvas's first editable (cover: `#edCoverTitle`; item: `#edSlideTitle`; reading: `#edReadingRef`), caret at end. |
| Delete or Backspace | Delete the slide (not the cover). |
| Alt+↑ / Alt+↓ (also Alt+← / Alt+→) | Move the slide one position (not past the cover; no-op at the ends). |
| Shift+F10 or ContextMenu | Open the thumbnail menu. |

Plain letter keys never do anything outside editables (the old presenter shortcut test presses `d t f ArrowRight End Space Escape` on the editor with the `h1` focused: nothing may change).

### 1.14 Slide management (E-5)

- **Add** (`#btnAddSlide`, `button.ed-insert`): `insertSlideAfter(slides, selected, createEmptySlide("item"))` (an `.ed-insert` uses its `data-after`), selects the new slide, focuses `#edSlideTitle`, announces `Slide <k> adicionado.` Disabled at 200 slides.
- **Duplicate**: `duplicateSlide(slides, k)`, selects and focuses the copy's thumbnail, announces `Cópia do slide adicionada na posição <k+1>.`
- **Delete**: `deleteSlide(slides, k)`, never asks. The selection becomes `min(k, slides.length - 1)` of the new list (the next slide, or the previous one when the last was deleted, or the cover). Focus goes to the newly selected thumbnail. The toast shows `Slide excluído.` with `Desfazer`.
- **Toast** (`#edToast`, `role="status"`, `aria-live="polite"`, always rendered; empty and zero-size while idle; `data-state="shown"` while shown): contains `div.ed-toast-box` with `span.ed-toast-text` and `button.ed-toast-undo` `Desfazer`. It hides after 6000 ms (paused while hovered or focused, restarting the full 6000 ms when left), on the next edit, undo, redo, activation or route change. `Desfazer` runs the same undo as Ctrl+Z and hides the toast.
- **Empty states**: cover-only sermon → `#edEmpty` and `#btnAddSlide` in the rail, the cover in the canvas, `#edNotesEmpty` in the notes. Empty fields → placeholders.

### 1.15 Selection and focus

- `selected` is UI state: 0 at boot and after every activation; otherwise kept across route changes (Apresentar and back) and clamped to the slide count on every render.
- Entering `#/editar` focuses `#editorHeading` (PLAN 6.1, unchanged).
- After undo/redo: focus stays on its element if that element still exists (e.g. `#btnUndo`); if it was inside the canvas or notes, it moves to the selected thumbnail.
- Menus return focus to their invoker. The Design popover returns focus to `#btnDesign`.
- `#editorLive` (polite, `sr-only`) announcements, exact: `Slide movido para a posição <k>.` · `Slide <k> adicionado.` · `Cópia do slide adicionada na posição <k>.` · `Layout alterado para <name>.` · `Alteração desfeita.` · `Alteração refeita.` Deletions are announced by the toast only.

### 1.16 Design popover (A-3)

- `button#btnDesign` (text `Design`, `aria-haspopup="dialog"`, `aria-expanded`, `aria-controls="edDesign"`) toggles `div#edDesign` (`role="dialog"`, `aria-labelledby="edDesignHeading"`, non-modal, `hidden` when closed), anchored under the button (a bottom sheet below 760 px).
- Content, in order:
  - `h2#edDesignHeading` `Design` and `button#btnDesignClose` (`✕`, `aria-label="Fechar"`);
  - `fieldset#accentGroup`, legend `Cor de destaque`: `div#accentChoices` with one `label.choice` per preset (radio `name="accent"`, value = preset `id`, a `span.swatch` in the preset's hex, and the preset `label` as visible text), then `Personalizada` (value `custom`), then `input#accentCustom` (`type="color"`, `aria-label="Escolher a cor personalizada"`), then `p#accentNote` (`aria-live="polite"`, PLAN 6.3 text, computed from the resolved accent and the effective theme);
  - `fieldset#fontGroup`, legend `Fonte do sermão`: one radio `name="font"` per `FONTS` entry, label = `label`, set in its own `sermon` stack;
  - `button#btnAppearanceReset` `Usar padrão` (disabled when the sermon has no `appearance`) and `p.hint` `A cor e a fonte ficam salvas neste sermão, inclusive no arquivo JSON.`;
  - `fieldset#themeGroup`, legend `Tema neste aparelho`: radios `name="theme"` `system` (`Seguir o sistema`), `light` (`Claro`), `dark` (`Escuro`), then `p.hint` `O tema vale para todos os sermões neste aparelho.`
- Checked radios: accent = `accentPresetId(resolved accent)`; `#accentCustom.value` = resolved accent; font = resolved font; theme = `settings.theme`.
- Choosing an accent or font is an `edit()` (forks the example, undoable, dirty): `changeAppearance(sermon, { accent })` / `{ font }`. `#accentCustom` `input` events coalesce under one key; checking `Personalizada` stores `#accentCustom.value`. `Usar padrão` = `changeAppearance(sermon, { accent: null, font: null })`. The canvas and thumbnails are the live preview.
- The theme is **not** an edit: `settings = normalizeSettings({ ...settings, theme })`, `writeSettings` (silent failure), re-apply. It keeps the stored legacy `accent`/`font` untouched.
- Esc, `✕`, a click outside, or focus leaving the popover closes it.

---

## 2. DOM contract (exact)

Kept from PLAN (same id, same text/role): `#view-editor` (`aria-labelledby="editorHeading"`, classes `view view-editor`, no `view-wide`), `a.voltar` (`href="#/"`, textContent `← Voltar à apresentação`, first link of the section), `#editorHeading` (`h1`, `tabindex="-1"`, `Editar sermão`, class `sr-only`), `#editorExampleNotice` (text unchanged), `#editorStatus` (`role="status"`), `#editorStorageNotice` (text unchanged, in `footer.ed-foot`), `#editorStorageUnavailable` (`role="alert"`), `#editorLive` (`aria-live="polite"`, `sr-only`), `#btnEditorPresent` `Apresentar` (class `primary`), `#btnEditorSave` `Salvar na biblioteca`, `#btnEditorExport` `Salvar JSON`, `#btnAddSlide` (now in the rail, accessible name `Adicionar slide`), `#edTitle`, `#edPassage`, `#edReadingRef`, `#edReadingVersion`, `#edVerses` (same ids, now contenteditable elements on the canvas, present only while the cover or a reading slide is selected), `#themeGroup`, `#accentGroup`, `#accentChoices`, `#accentCustom`, `#accentNote`, `#fontGroup` (now inside `#edDesign`).

New, in DOM order:

| Selector | Element | Notes |
|---|---|---|
| `header.ed-top` | top bar | contains, in DOM order, `a.voltar`, `#editorHeading`, `#edTitle`, `#edTotal`, `#btnUndo`, `#btnRedo`, `#btnDesign`, `#edDesign`, `#btnEditorPresent`, `#btnEditorSave`, `#btnEditorExport` |
| `#edTitle` | `input type="text"` | `aria-label="Título do sermão"`, `maxlength="300"`, `autocomplete="off"`, `placeholder="Sermão sem título"`; Enter focuses the selected thumbnail |
| `#edTotal` | `span` | `Tempo total: <…>` |
| `#btnUndo` / `#btnRedo` | `button` | text `↶` / `↷`; `aria-label="Desfazer"` / `"Refazer"`; `title` `Desfazer (Ctrl+Z)` / `Refazer (Ctrl+Shift+Z)` (`⌘Z` / `⇧⌘Z` on Apple platforms); `disabled` when `!canUndo` / `!canRedo` |
| `#btnDesign`, `#edDesign`, `#edDesignHeading`, `#btnDesignClose`, `#btnAppearanceReset` | 1.16 | |
| `div.ed-notices` | | `#editorExampleNotice`, `#editorStatus`, `#editorStorageUnavailable` |
| `nav#edRail`, `ol#edThumbs`, `li.ed-thumb`, `.ed-thumb-num`, `.ed-thumb-view`, `.ed-thumb-caption`, `.ed-thumb-title`, `.ed-thumb-time`, `button.ed-thumb-menu`, `button.ed-insert`, `#edEmpty`, `#btnAddSlide`, `#edDropIndicator` | 1.11, 1.12 | |
| `main.ed-main` | main column | `#edSlideBar`, `#edCanvas`, `#edNotes`, `footer.ed-foot` |
| `#edSlideBar`, `#edSlideName`, `#edLayout`, `.ed-time`, `#edMinutesDec`, `#edMinutes`, `#edMinutesInc`, `#edDuplicate`, `#edDelete` | 1.8, 1.10 | |
| `#edCanvas` | `div` | `role="group"`, `aria-label="Slide em edição"`, `data-index="<selected>"`, `data-type`; contains `.ed-stage > .ed-frame > section.slide…` |
| `#edCoverTitle`, `#edPassage`, `#edLabel`, `#edSlideTitle`, `#edPoints`, `li.ed-point`, `li.ed-ghost`, `#edAddPoint`, `#edReadingRef`, `#edReadingVersion`, `#edVerses`, `.ed-cover-estimate`, `.ed-label-time` | 1.5, 1.6 | |
| `#edNotes`, `#edNotesToggle`, `.ed-notes-count`, `#edNotesBody`, `#edPanelTitle`, `article.ed-note`, `h3.ed-note-label`, `button.ed-note-menu`, `ol.ed-note-items`, `.ed-note-entry`, `p.ed-note-text`, `#edNotesEmpty`, `#edAddNote` | 1.9 | |
| `#edMenu` | `div role="menu"` | 1.11 |
| `#edToast`, `.ed-toast-box`, `.ed-toast-text`, `button.ed-toast-undo` | 1.14 | |

How tests find things:
- Slide order: `#edThumbs > li.ed-thumb` in DOM order; titles via `.ed-thumb-title` (`Capa` first). Selected: `li.ed-thumb[aria-selected="true"]` (exactly one). A thumbnail by index: `li.ed-thumb[data-index="<k>"]`; by name: `getByRole("option", { name: /^Slide 2:/ })`.
- Canvas fields by id (1.6); points by `#edPoints li.ed-point[data-point="<j>"]`.
- Drop indicator: `#edDropIndicator` visible with `data-position` during a drag; `hidden` otherwise; `#edRail[data-dragging="true"]` during a drag.
- Toast: `#edToast[data-state="shown"] .ed-toast-text`, `#edToast button.ed-toast-undo`.
- Menu: `#edMenu [data-action="…"]` (also `getByRole("menuitem", { name })`).
- Design controls: `getByRole("radio", { name, exact: true })` scoped to `#edDesign`, `#accentCustom`, `#btnAppearanceReset`.

---

## 3. State design

### 3.1 Single source of truth

- `working.sermon` stays the only model. The editor never keeps a second copy except history snapshots.
- `edit(change, { key = null, verses = false, merge = false } = {})` in the UI:
  1. If the working copy is the example: `forkExample()` (3.4).
  2. `before = selected`; `change(working.sermon)`; `working.dirty = true`; `saveWorking()` (storage failure → `#editorStatus` warning, PLAN 14.5); if `verses`, `syncReadingOverride`.
  3. `history = core.historyRecord(history, { sermon: working.sermon, selected }, { key, now: Date.now(), merge, selectedBefore: before })`.
  4. Refresh dependents without touching the focused element: the affected thumbnail(s), `#edTotal`, cover estimate, label-line time text, the title mirrors, `#btnUndo`/`#btnRedo`, appearance (when it changed), and hide the toast (unless this edit shows one).
- Coalescing keys: `title`, `passage`, `reading:reference`, `reading:version`, `reading:verses`, `slide:<k>:label`, `slide:<k>:title`, `slide:<k>:minutes`, `slide:<k>:point:<j>`, `slide:<k>:note:<b>:label`, `slide:<k>:note:<b>:entry:<e>`, `slide:<k>:note:<b>:text`, `appearance:accent`. Structural operations (add, duplicate, delete, move, layout, split, join, add/remove note, format change, font choice, reset) use `key: null`. Blur clean-up of an empty entry uses `merge: true`.
- **Undo/redo application**: `history = core.historyUndo(history)` (or redo); `working.sermon = clone(history.present.sermon)`; `selected = clamp(history.present.selected)`; `dirty = true`; `saveWorking()`; `syncReadingOverride`; re-apply appearance; full editor render; focus per 1.15; announce.
- Text input never re-renders the focused element (caret and IME stay intact). Structural changes re-render the canvas and notes and then place focus as specified; rail reorders use the FLIP path (1.12).

### 3.2 History reset rules

- `history = core.createHistory({ sermon: working.sermon, selected: 0 })` at boot, on every activation (new sermon, open from the library, import from paste or file, load the example), and when the example is forked (3.4).
- On entering `#/editar`, if `!core.sermonsEqual(history.present.sermon, working.sermon)` (e.g. a reading paste in the presenter changed the verses), the history is reset to the current state.
- History is in memory only (lost on reload). It survives route changes.

### 3.3 Core: history (pure, in a new core section "16. Editor history")

Constant `EDITOR_HISTORY = { limit: 100, coalesceMs: 800 }` (deep-frozen, exported).

`Snapshot = { sermon: Sermon, selected: integer }`. `History = { past: Snapshot[], present: Snapshot, future: Snapshot[], key: string | null, at: number, limit: integer }` (`past` oldest first, `future` next-redo first). All functions return fresh objects, clone snapshots on the way in (JSON clone), and never mutate their arguments.

- `createHistory(snapshot, limit = 100)` → `{ past: [], present: clone(snapshot), future: [], key: null, at: -Infinity, limit }`. A `limit` that is not an integer ≥ 1 becomes 100.
- `historyRecord(history, snapshot, { key = null, now = 0, merge = false, selectedBefore } = {})`, in this order:
  1. **Same content**: if `sermonsEqual(snapshot.sermon, history.present.sermon)`, return a copy whose `present.selected` is `snapshot.selected`; nothing else changes.
  2. **Merge**: when `history.past.length > 0` and either `merge === true`, or `key !== null && key === history.key && now >= history.at && now - history.at <= 800`: `present = snapshot`; for a key merge `at = now` (a sliding window); for `merge: true`, `key` and `at` are unchanged. Then, if `sermonsEqual(present.sermon, past[past.length - 1].sermon)`, the step became a no-op: pop that entry into `present` (keeping `snapshot.selected`) and set `key = null`. `future` is cleared.
  3. **New step**: push the old `present` onto `past` (with `selected = selectedBefore` when `selectedBefore` is an integer); if `past.length > limit`, drop the oldest; `present = snapshot`; `future = []`; `key = key`; `at = now`.
- `historyUndo(history)`: with an empty `past`, an unchanged copy. Else `future.unshift(present)`, `present = past.pop()`, `key = null`, `at = -Infinity`.
- `historyRedo(history)`: symmetric with `future.shift()`.
- `canUndo(history)` = `past.length > 0`; `canRedo(history)` = `future.length > 0`.

Vectors (S(n) is a sermon whose title is `"n"`; `t` is `now`):
- `h0 = createHistory({sermon: S(0), selected: 0})`: `canUndo` false, `canRedo` false.
- `h1 = record(h0, {S(1),1}, {key:"title", now:1000})`: `past.length` 1, `present.sermon.title` `"1"`.
- `record(h1, {S(2),1}, {key:"title", now:1800})`: merged (`past.length` 1, title `"2"`). With `now:1801`: a new step (`past.length` 2). With `key:"label"`, `now:1100`: a new step. With `key:null`: a new step.
- `record(h1, {S(1), 4})`: same content → `past.length` 1, `present.selected` 4.
- Typing back: `h1` then `record(…, {S(0),1}, {key:"title", now:1200})` → no-op step dropped: `past.length` 0, `canUndo` false, `present.sermon.title` `"0"`.
- `merge: true` on `h0` (empty past) behaves as a new step.
- `selectedBefore`: `record(h0, {S(1),3}, {selectedBefore: 5})` then `undo` → `present.selected` 5; `redo` → `present.selected` 3.
- 101 records with distinct content and `key:null` → `past.length` 100, and 100 undos reach `S(1)`, never `S(0)`.
- `undo` then `record` clears `future` (`canRedo` false).

### 3.4 Fork interaction

`forkExample()` is unchanged (new id, `removeSermonData`, session reload, notice hidden, fork status), and additionally resets `history = createHistory({ sermon: <the fork, before the change>, selected })`. The edit is then recorded on top, so undo returns to the fork's original content **with the fork id**: the example badge and notice do not come back, and the working copy is not the example.

### 3.5 Core: editor operations (pure, new section "16. Editor operations", next to the history)

All return fresh values and never mutate inputs. `max` arguments are the `LIMITS` values the UI passes.

- `insertSlideAfter(slides, k, slide)` → a copy with `clone(slide)` inserted at `clamp(k, 0, len-1) + 1` (`k` not an integer → at the end). Unchanged copy when `slides.length >= 200` or `slide.type === "cover"`. Vectors: `[C,a,b]` `(0,x)` → `[C,x,a,b]`; `(2,x)` → `[C,a,b,x]`; `(9,x)` → `[C,a,b,x]`; `(-3,x)` → `[C,x,a,b]`; `(1.5,x)` → `[C,a,b,x]`.
- `duplicateSlide(slides, k)` → a copy with `clone(slides[k])` at `k+1`. Unchanged copy when `k` is not an integer in `[1, len-1]` or `len >= 200`. The copy is deep (changing it never changes the original).
- `deleteSlide(slides, k)` → a copy without index `k`; unchanged copy when `k` is not an integer in `[1, len-1]`.
- `moveSlide` (existing, PLAN 4.12) for every reorder.
- `splitEntry(list, j, offset, max)` → `{ list, index, offset }`. `offset` is clamped to `[0, list[j].length]`. Split: `list[j]` keeps the text before the offset; the rest is inserted at `j+1`; `index: j+1, offset: 0`. At `list.length >= max`: unchanged copy, `index: j`, the clamped offset. `j` not an integer in range: unchanged copy, `index: -1, offset: 0`. Vectors: `(["ab","c"],0,1,20)` → `{list:["a","b","c"], index:1, offset:0}`; `(["ab"],0,2,20)` → `["ab",""]`, 1, 0; `(["ab"],0,0,20)` → `["","ab"]`, 1, 0; `(["ab"],0,99,20)` → `["ab",""]`; a 20-entry list with max 20 → unchanged, `index: 0`.
- `joinEntry(list, j, maxLength)` → `{ list, index, offset }`. For `j` an integer in `[1, len-1]` and `list[j-1].length + list[j].length <= maxLength`: `list[j-1] += list[j]`, entry `j` removed, `index: j-1`, `offset` = the old `list[j-1].length`. Otherwise an unchanged copy with `index: j` (or `-1` when `j` is out of range) and `offset: 0`. Vectors: `(["a","b"],1,500)` → `{list:["ab"], index:0, offset:1}`; `(["a",""],1,500)` → `["a"]`, 0, 1; `(["a","b"],0,500)` → unchanged, `index:0`; `(["aaa","bb"],1,4)` → unchanged, `index:1`.
- `stepMinutes(minutes, direction)` → a number or `null`. `m = minutes > 0 ? minutes : 0`. `direction > 0`: `Math.floor(m * 2) / 2 + 0.5`, capped at 600. `direction < 0`: `Math.ceil(m * 2) / 2 - 0.5`; `<= 0` gives `null`. Vectors: `(undefined,1)` 0.5; `(null,-1)` null; `(2,1)` 2.5; `(2.25,1)` 2.5; `(2.25,-1)` 2; `(0.5,-1)` null; `(0.3,-1)` null; `(600,1)` 600; `(599.75,1)` 600.
- `changeBlockKind(block, kind)` = `editorToBlock({ ...blockToEditor(block), kind })`. Vectors: `{label:"L",items:["a","b"]}` → `text` → `{label:"L",text:"a\nb"}`; `{label:"",text:"p1\n\np2"}` → `paragraphs` → `{label:"",paragraphs:["p1","p2"]}`; same kind → deep-equal copy (for canonical blocks).

### 3.6 Appearance schema (A-1)

Canonical structure (amends PLAN 2.1):

```
Sermon     { "schemaVersion": 1, "id", "title", "passage", "reading", "appearance"?: Appearance, "slides" }
Appearance { "accent"?: "#rrggbb", "font"?: "padrao" | "charter" | "georgia" | "humanista" | "verdana" }
```
- `appearance` comes after `reading` and before `slides`; inside it, `accent` before `font`. It is present only when at least one key is valid; each key only when valid.
- Input rules (amends PLAN 2.2): `appearance` absent, `null` or `{}` → no field, silently. `accent`/`font` absent, `null` or `""` → absent, silently. `accent` goes through `normalizeHex` (so `"#ABC"` becomes `"#aabbcc"`, silently). `font` must be a `FONTS` id (exact, case-sensitive).
- Known keys (amends PLAN 2.3 rule 5): root gains `appearance`; new object `appearance`: `accent`, `font`. Other keys → `unknown-field` (e.g. `appearance.theme`).
- Never an error. New warning codes (PLAN 2.4 style, `Campo "<path>": ` prefix):

| Code (level, path) | Description | Example message |
|---|---|---|
| `invalid-appearance` (W, `appearance`) | `deve ser um objeto; foi ignorado.` | `Campo "appearance": deve ser um objeto; foi ignorado.` |
| `invalid-accent` (W, `appearance.accent`) | `não é uma cor válida (use o formato #rrggbb); foi ignorado.` | `Campo "appearance.accent": não é uma cor válida (use o formato #rrggbb); foi ignorado.` |
| `invalid-font` (W, `appearance.font`) | `não é uma fonte conhecida; foi ignorado.` | `Campo "appearance.font": não é uma fonte conhecida; foi ignorado.` |

- `invalid-appearance` applies to any non-object (string, number, boolean, array). `invalid-accent` to any non-empty value `normalizeHex` rejects (including numbers); `invalid-font` likewise.
- `canonicalSermon` (hence `serializeSermon`, `sermonsEqual`, `exportFilename` unaffected) emits `appearance` by the same rules, filtering with `normalizeHex` and the `FONTS` ids, so a hand-built sermon with a bad value serializes without it.
- Idempotence and round trip (PLAN 2.1) hold with `appearance`. `sermonsEqual` distinguishes sermons that differ only by appearance (so `resolveIdCollision` renames such an import).
- `forkSermon` keeps `appearance` (it clones). `createEmptySermon` has no `appearance` (a new sermon shows the device default). `buildPrompt` and `PROMPT_EXAMPLE` are unchanged. `readWorkingCopy`, the library functions and `writeWorkingCopy` carry it through validation.

### 3.7 Appearance resolution (A-2)

- `resolveAppearance(sermon, legacySettings)` → `{ accent, font }`, never throws on any input:
  - `accent = normalizeHex(sermon?.appearance?.accent) || normalizeHex(legacySettings?.accent) || DEFAULT_SETTINGS.accent`;
  - `font` = the first of `sermon?.appearance?.font`, `legacySettings?.font` that is a `FONTS` id, else `"padrao"`.
  - Vectors: `({appearance:{accent:"#5cc08a",font:"georgia"}}, {accent:"#6ea8fe",font:"verdana"})` → `{accent:"#5cc08a",font:"georgia"}`; `({appearance:{accent:"#5CC08A"}}, {font:"verdana"})` → `{accent:"#5cc08a",font:"verdana"}`; `({}, {accent:"#6ea8fe",font:"charter"})` → those; `(null, null)` → `{accent:"#e3b35b",font:"padrao"}`; `({appearance:{accent:"red",font:"x"}}, {accent:"url(x)",font:"y"})` → defaults; `("x", 5)` → defaults.
- `changeAppearance(sermon, patch)` → a copy of the sermon. For each of `accent`, `font` present in `patch`: `null` deletes the key; a valid value (after `normalizeHex` / `FONTS` check) sets it; an invalid value is ignored. If `appearance` ends up empty, the field is deleted. The input is not mutated.
- `PulpitBoot.applyAppearance(look)` takes `look = { theme, accent, font }` (theme is the **setting** `system|light|dark`), and does exactly what it does today with `settings` (data attributes, `--accent` via `adjustAccent(look.accent, theme)`, `--font-*`, `theme-color`). `effectiveAccent` is unchanged.
- Pre-style boot (`pulpit-boot`, before `<style>`): `look = { theme: readSettings(localStorage).theme, ...resolveAppearance(readWorkingCopy(localStorage)?.sermon, readSettings(localStorage)) }`; any throw → the defaults. So a seeded working copy with an appearance is applied by `DOMContentLoaded` (no flash). The example (no appearance) uses the legacy settings, then the defaults.
- The UI computes the same look from `working.sermon` and `settings`, and re-applies it after boot, on every activation, after every edit that touches `appearance`, on undo/redo, on a theme change, and on the `matchMedia` change while the setting is `system`. `#accentNote` is recomputed with it.
- **Legacy settings are read-only**: nothing writes `accent`/`font` any more; a theme change writes `{ theme, accent, font }` with the stored values unchanged (`normalizeSettings` is unchanged). `Usar padrão` returns the sermon to whatever the device shows for sermons without their own appearance (the legacy choice, else gold/Padrão).

### 3.8 Export list (amends PLAN 4.13)

Add, in this order after `blockHasContent`: constant `EDITOR_HISTORY`; functions `insertSlideAfter, duplicateSlide, deleteSlide, splitEntry, joinEntry, stepMinutes, changeBlockKind, createHistory, historyRecord, historyUndo, historyRedo, canUndo, canRedo, resolveAppearance, changeAppearance`. `test/unit/core-api.test.js` adds `EDITOR_HISTORY` to `CONSTANT_NAMES` (deep-frozen check included) and the functions to `FUNCTION_NAMES`, and asserts `C.EDITOR_HISTORY` deep-equals `{ limit: 100, coalesceMs: 800 }`. Every existing export stays (including `slideHasContent`, `blockHasContent`, `normalizeSettings`, `readSettings`, `writeSettings`, `effectiveAccent`, `accentPresetId`). The core stays free of browser globals (`Date.now()` is passed in as `now`).

---

## 4. Removals, things that stay, routes

### 4.1 Remove

- **UI §14** (old editor): `BLOCK_KINDS`, `SERMON_FIELDS`, `focusMover`, `textField`, `minutesField`, `typeField`, the UI `changeSlideType` wrapper, `pointRow`, `pointsFieldset`, `movePoint`, `removePoint`, `blockItem`, `detailsFieldset`, `moveBlock`, `removeBlock`, `slideCard`, `coverCard`, `renderSlides`, `relocateSlide`, `removeSlide`, `addSlide`, the whole 14.4 drag code (`AUTOSCROLL_EDGE`, `drag`, `dropPosition`, `dragTargets`, `clearDropPoint`, `markDropPoint`, `dragTo`, `autoScroll`, `startDrag`, `endDrag`, `bindDrag`), the old `refreshEditor`/`bindEditor` bodies. `edit`, `editSlide` (if still useful), `forkExample`, `announce` are rewritten, not dropped.
- **UI §13** (Aparência view): `buildAppearanceChoices`, `refreshAppearanceView`, `changeSettings` and `bindAppearance` as they are (their logic moves into the Design popover code; `radioChoice`, `checkRadio` and `updateAccentNote` may be reused).
- **MSG**: `removeSlide`, `removeBlock`, `typeToReading`. (PLAN 6.6 `MSG_REMOVE_SLIDE`, `MSG_REMOVE_BLOCK`, `MSG_TYPE_TO_READING` no longer exist; no editor action uses `confirm()` any more.)
- **Routes/cover**: the `"#/aparencia"` entry of `ROUTES`; `["linkAppearance", "Aparência", "#/aparencia"]` from `COVER_LINKS`.
- **Markup**: `section#view-appearance` entirely (including `#fontPreview`, `#appearanceHeading`); in `#view-editor`: `fieldset#edSermon`, `h2#edSlidesHeading`, `ol#edSlides`, the old toolbar and field markup.
- **CSS**: the "editor" block (`#edSlides`, `.field`, `.ed-slide*`, `.ed-handle`, `.ed-slide-heading`, `.ed-points`, `.ed-blocks`, `.ed-block`, `.ed-actions`, `.ed-icon`, `.ed-add-point`, `.ed-add-block`) and their rules in the `max-width: 767px` block; `.preview*` from the "aparência" block (keep `.choices`, `label.choice`, `.swatch` if the popover reuses them); `.view-wide` if unused. Update the comment "Telas novas (prompt, editor, novo, biblioteca, aparência)".

### 4.2 Must stay exactly (behavior and look)

The presenter (§4–§7: renderers, timers, panel, pinning, swipe, keyboard scoping, paste box and `#pasteError`), the import pipeline and result component (§8), `saveToLibrary` and `exportWorking` (§9, reused by the editor buttons), the prompt view (§10), the library view (§11), the new-sermon view (§12, still lands on `#/editar`), the remaining routes and `route()` focus behavior, `MSG.noSlides` (`Use “Editar” para adicioná-los.`), storage warnings, the theme handling before `<style>`, the `theme-color` meta, the `matchMedia` live update while `system`, the `.view` base styles for the other views, every core function. The PLAN 7.2 computed-style oracle still holds in the dark theme with default settings and the example (which has no `appearance`).

### 4.3 `#/aparencia`

Decision: **treated like any unknown route** (PLAN 6.1 first row): it shows the presenter with `document.title` `Auxiliar de púlpito`. No redirect, no special case. Rationale: no dead code; the cover no longer links to it; old bookmarks land on the presentation, from which `Editar` → `Design` is one step.

### 4.4 Amendments to PLAN rules

- PLAN 6.2 cover nav: four links, in order `#linkEdit`, `#linkNew`, `#linkPrompt`, `#linkLibrary`.
- PLAN 6.1 table: the `#/aparencia` row is gone.
- PLAN 10 live regions: add `#edToast` (status). `#accentNote` stays polite, now inside `#edDesign`.
- PLAN 14.12: `#accentNote` is exempt while `#edDesign` is closed (`hidden`); with the popover open it must be rendered. `#edToast` is always rendered and has zero height and no margin/padding/border while empty.
- PLAN 8.5 is replaced by this file. PLAN 8.4: the theme toggle lives in the Design popover. PLAN 8.9: accent and font are per sermon (3.6–3.7), with the legacy fallback.
- PLAN 9.2 forbidden tokens gain `insertHTML`, `text/html`, `DOMParser`, `createContextualFragment` (the paste handler reads only `text/plain`; text is inserted with `Range`/`Selection` and text nodes, or `textContent`).

---

## 5. Test list

Conventions (PLAN 12): `node:test` + `node:assert/strict` for unit; Playwright for e2e; untagged e2e tests run on desktop only; `@mobile` runs on both projects; `@mobile-only` only on the `mobile` project (Pixel 5). Names start with requirement ids in brackets. Use `toHaveText`/`textContent`, never `innerText` (`.rotulo` is uppercased by CSS). Dialog counting (`countDialogs`) proves "no confirm". Fake clock (`page.clock.install` before the first `goto`) for coalescing and the toast timeout.

### 5.1 Unit

**New `test/unit/editor-ops.test.js`**
1. `[E-5.2]` `insertSlideAfter` vectors (3.5), clamping, non-integer k, cover refused, 200-slide limit, the inserted slide is a clone, input not mutated.
2. `[E-5.3]` `duplicateSlide`: deep copy at k+1; k = 0, out of range and non-integer unchanged; limit; mutating the copy leaves the original.
3. `[E-5.3]` `deleteSlide`: removes k ≥ 1; k = 0, out of range, non-integer unchanged.
4. `[E-2.4]` `splitEntry` vectors, offset clamp, limit, invalid j.
5. `[E-2.4]` `joinEntry` vectors, j = 0, maxLength refusal, invalid j.
6. `[E-3.1]` `stepMinutes` vectors.
7. `[E-4.1]` `changeBlockKind` vectors; the result always validates (wrap in a sermon and `validateSermon` ok with 0 warnings).
8. `[E-7.1]` `createHistory` initial state; invalid limits fall back to 100.
9. `[E-7.1]` `historyRecord`: new step, key coalescing at 800 (merge) and 801 (new step), sliding window across three records 700 ms apart, different key, null key, `now` going backwards, same-content selection update, typing-back no-op drop, `merge: true` (and on an empty past), `selectedBefore`.
10. `[E-7.1]` `historyUndo`/`historyRedo`/`canUndo`/`canRedo`: round trip restores sermons and selections; undo at empty past and redo at empty future return unchanged copies; a record after undo clears the future.
11. `[E-7.1]` limit: 101 steps keep 100; the oldest is unreachable.
12. `[E-7.1]` purity: no input is mutated; returned snapshots are not the inputs (mutating a returned `present.sermon` does not change a later undo result).

**New `test/unit/appearance.test.js`**
13. `[A-1]` a valid appearance is kept; `Object.keys(sermon)` is `["schemaVersion","id","title","passage","reading","appearance","slides"]`; `Object.keys(sermon.appearance)` is `["accent","font"]`; `"#ABC"` → `"#aabbcc"` with no warning.
14. `[A-1]` absent, `null`, `{}`, and keys `null`/`""` → no `appearance` key and no warning.
15. `[A-1]` invalid accent (`"red"`, `42`, `"#12345"`, `"url(x)"`) → `invalid-accent` with the exact message; the valid font is kept.
16. `[A-1]` invalid font (`"comic"`, `3`, `"Georgia"`) → `invalid-font`, exact message.
17. `[A-1]` non-object appearance (`"azul"`, `[]`, `5`, `true`) → `invalid-appearance`, exact message; `ok` stays true.
18. `[A-1]` unknown key: `appearance.theme` → `Campo "appearance.theme": desconhecido; foi ignorado.`
19. `[A-1]` idempotence and `readSermonText(serializeSermon(x))` round trip with appearance; the serialized text has `"appearance"` between `"reading"` and `"slides"`; `serializeSermon` of a hand-built sermon with `appearance: {accent: "bad", font: "georgia"}` emits only the font.
20. `[A-1]` `sermonsEqual` is false when only the appearance differs; `resolveIdCollision` renames such a sermon; `forkSermon` keeps the appearance; `createEmptySermon` has none.
21. `[A-2]` `resolveAppearance` vectors (3.7).
22. `[A-3]` `changeAppearance`: set, merge, `null` deletes a key, the last key removed deletes the field, invalid values ignored, input not mutated.
23. `[A-1][N-12.1]` `writeWorkingCopy`/`readWorkingCopy` and `librarySave`/`readLibrary` round trip keep the appearance (may live in `storage.test.js`).

**Updated**
24. `core-api.test.js`: 3.8 names; `EDITOR_HISTORY` value and deep-freeze.
25. `static-security.test.js`: the four new forbidden tokens (4.4).
26. `editor.test.js`: unchanged (every helper it covers stays).
27. `prompt.test.js`, `storage.test.js` settings tests, `color.test.js`, `fonts.test.js`: unchanged and still green.

### 5.2 E2E: rewritten `test/e2e/editor.spec.js`

Structure and look
1. `[E-1.1][E-8.1][N-9.1]` desktop: `#editorHeading` focused on entry (sr-only, text `Editar sermão`); the top bar controls with their names/texts; `#edTotal` `Tempo total: 20 min`; `#btnUndo`/`#btnRedo` disabled; `#editorExampleNotice` text; `#editorStorageNotice` text; rail left of the canvas (bounding boxes), notes below the canvas; 11 thumbnails, the cover selected; `#edThumbs` `aria-orientation="vertical"`.
2. `[E-1.3]` not a form: no `textarea`, `select`, `label` or `fieldset` in `#view-editor` outside `#edDesign`; the ids of `input:not([type=radio])` outside `#edDesign` are exactly `edTitle`, `edMinutes`.
3. `[E-5.1]` thumbnails: `data-index` 0..10, `data-type`, numbers, captions (`Capa`, titles, `2 min`, `3,5 min`), `aria-label`s (`Capa: Sem área VIP na casa do Rei`, `Slide 1: Oração inicial, 2 min`), each holds a `.slide` render with the right title text; `⋯` buttons named `Opções do slide <k>`; the cover has none.
4. `[E-1.1][E-2.7]` canvas per type: cover (`p.exemplo`, `.rotulo` = `Tiago 2.1-13 · Tempo estimado: 20 min`, `#edCoverTitle`), item slide 2 (`.rotulo` textContent `Introdução · 3,5 min`, `#edSlideTitle`, 3 `li.ed-point`), reading slide 3 (`#edReadingRef` `Tiago 2.1-13`, `#edReadingVersion` `BLT`, `#edVerses` with 13 `sup`); no `h1` in the canvas or thumbnails; no presenter ids inside `#view-editor`.
5. `[E-1.1][R-9.1]` computed-style parity: canvas `.rotulo`, `.titulo`, `.topicos li`, `.texto` and notes `h3`/`p` match the presenter's (and `#panelBody`'s) `color`, `font-family`, `font-weight`, `letter-spacing`, `text-transform`, `line-height` ratio (line-height ÷ font-size, 2 decimals), measured on the same slide; the canvas `.slide` has `animation-name: none`.

In-place editing
6. `[E-2.1][E-9.1][N-9.4]` editing `#edSlideTitle`, `#edLabel`, a point, `#edCoverTitle`, `#edPassage`, `#edTitle` updates the working copy immediately; the thumbnail caption and render update live; `#edTitle` and `#edCoverTitle` stay in sync; the contenteditable attribute is `plaintext-only` (Chromium).
7. `[E-2.2]` raw/rendered: a title `*itálico* e **negrito**` shows `em`/`strong` when blurred, no element children and the raw textContent when focused; the same for a point.
8. `[E-2.3]` placeholders: a new slide's `#edSlideTitle` is empty, `data-placeholder` `Clique para adicionar título`, and its `::before` content is that string; the ghost point shows `Clique para adicionar lembrete`; hover gives a dashed outline; focus gives a solid outline whose color equals `--accent`.
9. `[E-2.4]` Enter/Backspace: Enter in the title focuses the first point; typing fills `points[0]`; Enter adds `points[1]` and focuses it; Enter in the middle of a point splits it; Backspace in an empty point removes it and puts the caret at the end of the previous one; Backspace at the start of a non-empty point joins it into the previous; Backspace in an empty first point goes to the title; Enter in `#edLabel` focuses the title; Enter never adds `\n` to single-line fields (working copy).
10. `[E-2.4]` an empty point left by focus is removed from the working copy; one with text stays.
11. `[E-2.5][N-2.4]` max lengths: `data-maxlength` of every field in 1.6; typing/pasting past the limit stops at it (`#edSlideTitle` 300, a point 500, `#edLabel` 200, `#edReadingVersion` 50, `#edTitle` `maxlength` 300); the working copy still reloads.
12. `[E-2.6][N-13.1]` paste: a `ClipboardEvent("paste")` with `text/html` `<b>x</b><img src=x onerror="window.__xss=1">` and `text/plain` `x` into `#edSlideTitle` inserts `x`, no element children appear, `window.__xss` stays undefined; HTML-only payload inserts nothing; multi-line plain text into `#edLabel` becomes one line with spaces; multi-line plain text into a point becomes several points; a drop of HTML inserts nothing.
13. `[E-2.7][N-9.5][N-12.4]` reading slide: editing `#edReadingRef`/`#edReadingVersion` changes the presenter's reading `h1`; typing verses as `n text` lines updates `reading.verses` and the `pulpito:<id>:leitura` override; clearing them removes the override.

Time
14. `[E-3.1]` stepper: on a slide without minutes, `#edMinutesDec` disabled; `+` → 0.5 (`#edMinutes` `0,5`, canvas label `30 s`), `+` → 1, `−` twice → no minutes; ArrowUp/ArrowDown in `#edMinutes`; at 600 `+` is disabled.
15. `[E-3.1][14.10]` typing `2,5` (`pressSequentially`, locales `pt-BR` and `en-US`) stores 2.5 and the presenter label line ends with `· 2,5 min`; `2.5` works; `abc` removes the minutes; blur normalizes the display.
16. `[E-3.2]` `#edTotal` and the cover canvas estimate update live after a minutes change, an add, a delete and an undo.

Notes
17. `[E-4.1]` rendering: `richSermon` slide 1 shows 2 notes with labels, the list entries and the text, `#edNotesToggle` `Notas (2)` expanded; the presenter's `#panelBody` shows the same after editing a note label and an entry.
18. `[E-4.1]` add (`#edAddNote` appends `{label:"",text:""}` and focuses its label), format change via the note menu (Lista → Texto gives `text: "x1\nx2"`; → Parágrafos), Alt+↑ moves a note, delete with content shows the toast `Nota excluída.` and Desfazer restores it; deleting an empty note shows no toast; no dialogs at all.
19. `[E-4.1][E-2.4]` Enter splits list entries and paragraphs; Backspace joins; the empty-label Backspace deletes an empty note; `#edNotesEmpty` texts for item and reading; `#edPanelTitle` is editable on a reading slide and edits that slide's `title` (the presenter's panel title), a mirror elsewhere.

Slide management
20. `[E-5.2][N-9.3]` add after selected: with slide 2 of `numberedSermon(4)` selected, `#btnAddSlide` inserts at index 3, selects it, focuses `#edSlideTitle`, announces `Slide 3 adicionado.`; with the cover selected it inserts at 1; `.ed-insert[data-after="2"]` (hover) inserts at 3.
21. `[E-5.3][N-11.4]` delete: Delete on a focused thumbnail removes it with no dialog; the selection and focus move per 1.14; the toast shows `Slide excluído.`; `Desfazer` restores the slide at the same index with the same content and selects it; Ctrl/Cmd+Z does the same; Delete on the cover does nothing; `#edDelete` deletes too.
22. `[E-5.3]` toast timing (fake clock): hidden after 6000 ms; hovering keeps it; a following edit hides it; `#edToast` has no size while empty.
23. `[E-5.3]` duplicate: Ctrl/Cmd+D, `#edDuplicate` and the menu create a deep copy at k+1, selected; editing the copy leaves the original; the cover cannot be duplicated.
24. `[E-5.3]` thumbnail menu: opens from `⋯`, from right-click and from Shift+F10; items and disabled states (up on slide 1, down on the last); keyboard ↑/↓/Enter/Esc; Esc returns focus to the thumbnail; no menu on the cover.
25. `[E-5.3][N-9.2]` layout switch: `#edLayout` → `Leitura bíblica` turns an item with points into a reading slide with no dialog, the toast `Os lembretes deste slide foram removidos.`, `#editorLive` `Layout alterado para Leitura bíblica.`; undo restores the points; back to item gives `points: []`; an item without points switches without a toast.
26. `[E-5.3][N-2.4]` limits: at 200 slides `#btnAddSlide`, `#edDuplicate` and the menu's Duplicar are disabled and Ctrl+D does nothing; at 20 points Enter adds nothing and `#edAddPoint` is disabled; at 50 notes `#edAddNote` is disabled.
27. `[E-5.1][E-8.1]` keyboard selection: ↑/↓/Home/End on thumbnails move selection and focus with roving tabindex; Enter focuses the canvas's first editable; Esc in an editable returns to the thumbnail.
28. `[N-9.6][N-9.8]` deleting slides during a started session keeps the presenter in range; with only the cover left, the editor shows `#edEmpty` and the presenter the no-slides state.

Reorder
29. `[E-6.1][N-9.3]` mouse drag (`numberedSermon(5)`): down on thumb 2, a 3 px move shows no indicator, moving past the middle of thumb 4 shows `#edDropIndicator` with `data-position="4"` and `#edRail[data-dragging="true"]`; up gives `S1,S3,S4,S2,S5`, slide 4 selected and focused, `#editorLive` `Slide movido para a posição 4.`
30. `[E-6.1]` a press with a < 4 px move is a click (selects, no reorder, never forked on the example); dropping where it started changes nothing; Esc during a drag cancels (indicator hidden, order and working copy unchanged); the cover never drags and nothing drops before it.
31. `[E-6.1]` autoscroll: with `numberedSermon(30)` holding the pointer near the rail's bottom edge increases `#edRail.scrollTop`; dropping there moves the slide past position 10.
32. `[E-6.2][N-9.3]` touch long-press drag on the mobile strip (CDP `Input.dispatchTouchEvent`: touchStart, wait 400 ms, horizontal touchMoves, touchEnd) reorders; a quick swipe on the strip without the hold scrolls it (`scrollLeft` changes) and does not reorder. `@mobile-only`.
33. `[E-6.3][N-14.2]` keyboard: Alt+↓ on thumb 2 moves it to 3, focus stays on it (now `data-index="3"`, selected), `#editorLive` announces; Alt+↑ on slide 1 and Alt+↓ on the last do nothing; the thumbnail menu's Mover para cima/baixo move too.
34. `[E-6.4][14.15]` with `reducedMotion: "reduce"`, after a keyboard move no element in `#view-editor` has a transition or animation over 0.01 ms (same scan as layout.spec).

Undo/redo
35. `[E-7.1]` typing in `#edSlideTitle` then Ctrl/Cmd+Z restores it, Ctrl/Cmd+Shift+Z re-applies, Ctrl+Y too; `#btnUndo`/`#btnRedo` enable/disable and work by click; undo after a structural change restores structure and selection.
36. `[E-7.1]` coalescing (fake clock): `abc` typed quickly is one step; `ab`, `runFor(1000)`, `cd` is two steps; two different fields are two steps.
37. `[E-7.2][N-3.4]` undo after a fork stays on the fork: first edit on the example forks (`#editorStatus` fork message, notice hidden); undo restores the original title but the working copy id stays `sem-area-vip-na-casa-do-rei`, and `#exampleBadge` is absent in the presenter.
38. `[E-7.2]` reset: after edits, opening another sermon from the library (dirty confirm accepted) leaves `#btnUndo` disabled; undo survives Apresentar and back.

Integration
39. `[E-9.1][N-3.2][N-3.4]` opening and leaving the editor, selecting thumbnails, opening the Design popover and changing the theme never fork the example; the first text edit does; a fork never inherits old session data under the new id.
40. `[E-9.1][N-12.3][14.5]` failed working-copy writes show `MSG_WORKING_SAVE_FAILED` in `#editorStatus`, kept through an add, a move, a delete and an undo, cleared by the next successful write.
41. `[E-9.1][N-9.4][N-12.1]` mode switching without loss: edit title, a point, minutes, a note and the appearance; Apresentar shows them; back to the editor keeps the selection; reload keeps everything. `@mobile`.
42. `[E-9.1][N-10.1][A-1]` JSON round trip: edit + set an accent and font in Design; Salvar JSON downloads canonical text with `appearance` between `reading` and `slides` and clears dirty; loading the example and then opening that file in Sermões salvos restores the content, the accent (`--accent`) and the font (`data-font`).
43. `[N-9.4][N-3.5]` Salvar na biblioteca from the editor saves and clears the unsaved mark; on the example it is refused with the existing message.
44. `[E-8.1][R-6.1]` no console or page errors through a full session: every slide type selected, edits, paste, add, duplicate, delete + undo, drag, layout switch, notes, Design, undo/redo, Apresentar.

Narrow
45. `[E-1.2][N-15.6]` phone: `#edThumbs` `aria-orientation="horizontal"`, the strip above the canvas, thumbnails in a row (x increasing), the strip scrolls horizontally while `#view-editor` does not (`scrollWidth <= clientWidth`), the canvas spans the width minus the gutters, `#edNotesToggle` `aria-expanded="false"` and `#edNotesBody` hidden until toggled; add and edit a title work. `@mobile`.
46. `[E-1.2][N-15.6]` phone, both themes: every visible button and non-radio input in `#view-editor` (Design popover open too) is ≥ 44 px tall. `@mobile-only`.

Themes and accent
47. `[E-2.3][A-2][N-14.4]` light and dark, with a seeded sermon whose appearance accent is `#000000`: `--accent` is `#000000` (light) / `#808080` (dark); the canvas `.rotulo`, a thumbnail `.rotulo` and the focus outline of an editable use it; all text in `#view-editor` (Design open too) meets 4.5:1 (3:1 large) using the `colorInfo` check of a11y.spec.

### 5.3 E2E: rewritten `test/e2e/appearance.spec.js`

Keep (unchanged expectations): the dark oracle (PLAN 7.2) and the default-gold test; the light-theme defaults test (note text checked in `#edDesign` instead of `#/aparencia`); the per-preset contrast loop (seeded once through legacy settings and once through a sermon `appearance`); hostile stored settings; settings that are not JSON; `localStorage` getter throws (light and dark; "Seguir o sistema" checked in `#edDesign`); the font does not reach the top bar, timers or paste textarea; every font applies its stack on the presenter.

New or changed:
1. `[A-3][N-6.2]` choosing Escuro under a light system in `#edDesign` applies at once, persists across a reload, writes only `theme` (stored `accent`/`font` untouched), does not mark the sermon dirty and does not fork the example.
2. `[A-3][N-6.2][N-6.3]` Seguir o sistema follows the system live; an explicit choice ignores it (driven from `#edDesign`).
3. `[A-2][N-6.3]` no flash: at `DOMContentLoaded` `data-font` and `--accent` come from a seeded working copy's `appearance`; without one, from legacy settings; with neither, the defaults (light and dark).
4. `[A-3][N-7.1]` choosing a preset in `#edDesign` sets `--accent`, writes `working.sermon.appearance.accent`, forks the example (status), and leaves `pulpito-app:settings` unchanged; the radio state follows.
5. `[A-3][N-7.1][N-7.2]` custom `#000000` in the dark theme shows `#808080` with the `#accentNote` text; checking Personalizada stores `#accentCustom.value`.
6. `[A-3][N-8.1][N-8.2]` the font group: five radios with exact labels, each label in its own font; choosing Georgia changes the canvas, thumbnails, presenter cover title, reading text and panel; stored in the sermon.
7. `[A-2]` per sermon: sermon A with a green accent and sermon B without; switching between them via the library changes `--accent` and `data-font`; B shows the legacy settings when present, else gold.
8. `[A-3][E-7.1]` undo reverts an accent change (`--accent` and the working copy); redo re-applies.
9. `[A-3]` `Usar padrão` is disabled without an appearance, removes it when clicked, and the look falls back.
10. `[A-1][A-2]` importing a JSON with `appearance` (paste and file) applies it; an invalid one shows the `invalid-accent`/`invalid-font` warnings in `#jsonResult` and falls back.
11. `[A-3][E-8.1]` popover behavior: `#btnDesign` `aria-expanded` toggles; Esc, `✕` and a click outside close it and return focus to `#btnDesign`; groups are fieldsets with legends; `#accentNote` polite.

### 5.4 New `test/e2e/regression.spec.js`

1. `[R-9.1][N-6.1]` presenter structure snapshot: for every slide index of the example (cover, all items, reading) and with the panel open, a structural tree of `#stage` and `#panel` (tag, id, class, `role`/`aria-*`/`data-*`/`href`/`disabled`, own text) deep-equals `test/fixtures/presenter-snapshot.json`. The fixture is **recorded by the test-writer from the current HEAD (before any implementation)** with a helper `domTree(locator)` in `test/e2e/helpers/snapshot.js`, then edited by hand only to drop the `#linkAppearance` node. A recorder test (skipped unless `RECORD=1`) documents how it was produced.
2. `[R-9.1][N-6.1]` presenter computed styles in dark and light (default settings, the example) for the PLAN 7.2 elements deep-equal `test/fixtures/presenter-styles.json`, recorded the same way.
3. `[A-2]` a sermon with an appearance accent: the presenter's `.rotulo`, `#bar`, `.panel-body h3` and `.texto sup` use it; the default sermon still matches the 7.2 oracle.
4. `[N-15.1][A-4]` the cover nav has exactly `Editar`, `Novo sermão`, `Gerar com IA`, `Sermões salvos`; `#linkAppearance`, `#view-appearance` and `#appearanceHeading` do not exist.
5. `[A-4][N-1.5]` `#/aparencia` (opened directly and by hash change) shows the presenter with `document.title` `Auxiliar de púlpito`.

### 5.5 Existing specs to update (what each must assert now)

- `files.spec.js`: "Salvar JSON from the editor" stays as is (`#edTitle` is still an input; the example has no appearance, so the 6 root keys hold). "#editorStatus keeps the warning through editor re-renders": `#edSlides > li` → `#edThumbs > li.ed-thumb` (count 4 after `#btnAddSlide`); `Mover slide 2 para cima` → Alt+ArrowUp on the focused thumbnail `data-index="2"`; `Adicionar lembrete` → select slide 1 and click `#edAddPoint`.
- `new.spec.js`: `#edSlides > li` count 1 → `#edThumbs > li.ed-thumb` count 1; also `#edEmpty` visible with `Este sermão ainda não tem slides.`; `#btnAddSlide` visible; `#edTitle` values unchanged.
- `reading.spec.js` (verses test): after `go("#/editar")`, select the reading thumbnail; focusing `#edVerses` shows the raw lines (textContent `1 …\n2 …`); `fill` with two lines updates the override key; blurred `#edVerses` has `sup`s; clearing removes the key; presenter expectations unchanged.
- `a11y.spec.js`: `VIEWS` without `#/aparencia`; cover links length 4; the fieldset test opens `#btnDesign` and checks `#themeGroup`, `#accentGroup`, `#fontGroup` are fieldsets with one legend (drop `#edSermon`); live regions: polite adds `#accentNote` checked in the editor with Design open, status adds `#edToast`; `LIVE_REGIONS` editor row `#editorStatus`, `#editorLive`, `#edToast` (appearance row removed; `#accentNote` checked with Design open); the editor Tab test: from `#editorHeading`, Tab reaches in order `#edTitle`, `#btnUndo`/`#btnRedo` only when enabled, `#btnDesign`, `#btnEditorPresent`, `#btnEditorSave`, `#btnEditorExport`, the selected thumbnail, `#btnAddSlide`, then the slide bar and the canvas editables, every focused element with an outline other than `none` (replaces the "> 20 distinct" count with "≥ 10 distinct and these ids present"); the light-theme contrast test for every view still includes the editor (now with canvas and thumbnails) and adds a pass with `#edDesign` open.
- `session.spec.js`: unchanged (only ids that are kept).
- `touch.spec.js` (swipe on another view): also asserts the working copy's slide order is unchanged and the example is not forked.
- `cover.spec.js`: `NAV` with 4 links; the keyboard test focuses `#linkEdit` instead of `#linkAppearance` and expects `data-view="editor"`; `views` = `editor, new, prompt, library`.
- `routes.spec.js`: `ROUTES` without appearance; the unknown-hash list adds `#/aparencia`; "a link back" uses `#/editar` and `#view-editor a.voltar`.
- `layout.spec.js`: `VIEWS` and the reduced-motion hash list without `#/aparencia` (the editor scan also opens `#edDesign` and shows a toast); the phone-fit and 44 px tests keep covering the editor (with a 10-slide sermon so the strip overflows inside itself).
- `privacy.spec.js`: the view loop without `#/aparencia`; the appearance step goes to `#/editar`, clicks `#btnDesign`, then `Escuro` in `#themeGroup`, `Azul` in `#accentGroup`, `Georgia (serifada)` in `#fontGroup`; the final assertions are unchanged.
- `slides.spec.js` (shortcuts ignored on non-presenter views): hash list without `#/aparencia`; also asserts nothing changed in the editor (selection still the cover, working copy not forked).
- Others (`smoke`, `panel`, `timers`, `prompt`, `library`, `import`): unchanged and green.

### 5.6 Manually verified (reason: timing/visual)

FLIP smoothness, autoscroll feel, the touch long-press on a real iPhone/iPad, caret behavior with IME (pt-BR accents via dead keys), the popover position, overall "does not feel like a form". The orchestrator checks these in the browser pane at desktop and 375 px, light and dark, with a custom accent.

### 5.7 Red phase

The test-writer runs the suite against the current `index.html`: every new unit and e2e test fails because functions/elements are missing (not because of syntax errors in tests); every test outside 5.2–5.5 still passes. The two regression fixtures are recorded before anything else.

---

## 6. Commit slicing (implementer)

Each commit leaves `npm run test:unit` green for its slice and never edits tests. Report any test believed wrong instead of changing it.

1. `feat(core): optional appearance in the sermon schema` — validation, canonical order, warnings, `resolveAppearance`, `changeAppearance` (unit 13–23).
2. `feat(core): editor operations and history` — 3.3, 3.5, exports (unit 1–12, 24).
3. `feat: per-sermon appearance and removal of the Aparência screen` — `applyAppearance(look)`, pre-style resolution, re-apply on activation, remove `#/aparencia`, `#view-appearance`, the cover link (regression 3–5, cover/routes updates).
4. `feat(editor): layout, rail, canvas and notes rendering` — new markup, CSS skeleton, selection, thumbnails, canvas per type, remove the old editor.
5. `feat(editor): in-place editing` — editables, raw/rendered, placeholders, maxlength, paste/drop, Enter/Backspace, time chip, total.
6. `feat(editor): slide management and toast` — add after, duplicate, delete, menus, layout switch, keyboard map, limits.
7. `feat(editor): undo and redo` — `edit()` recording, buttons, shortcuts, fork/reset rules.
8. `feat(editor): drag and drop` — pointer drag, long-press, indicator, autoscroll, Esc, FLIP, keyboard moves through the same path.
9. `feat(editor): notes editing` — blocks, formats, menus, entries.
10. `feat(editor): Design popover` — accent, font, reset, theme.
11. `style(editor): responsive strip, affordances, themes, reduced motion, a11y polish`.
12. `refactor: remove dead editor and appearance code` — MSG, CSS, functions (static-security green), then the full `npm test`.

Out of scope for the implementer (the orchestrator does it): README (schema table `appearance`, "Making it yours"), `scripts/screenshots.mjs` (it still opens `#/aparencia`) and the screenshots.
