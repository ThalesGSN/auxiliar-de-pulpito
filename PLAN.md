# Auxiliar de púlpito v2: implementation plan (strict TDD)

This plan turns the single-sermon presenter (`private/auxiliar-pulpito.html`, gitignored) into a generic app published on GitHub Pages as `index.html` (repo `ThalesGSN/auxiliar-de-pulpito`, served from the repo root at https://thalesgsn.github.io/auxiliar-de-pulpito/).

Requirement IDs: `R-x` are the existing requirements and `N-x` are the new ones. Both are in `auxiliar-pulpito-requirements.md`. Where the plan and the requirements doc disagree, **this plan wins**, and the reviewer should flag the conflict. Section 14 records the review fixes, and section 15 the example's Bible text; both win over earlier sections.

## 0. Pipeline rules

| Role | Reads | Writes |
|---|---|---|
| Test-writer (blind) | `PLAN.md`, `auxiliar-pulpito-requirements.md`, `examples/sermao-exemplo.json` | `package.json` scripts, `playwright.config.js`, `scripts/serve.mjs`, `test/**` (unit, e2e, helpers, fixtures), and a temporary stub `index.html` (section 12.7) to confirm the tests go red |
| Implementer | everything above, the original app, the tests | `index.html`, `.nojekyll`; nothing in `test/**` except what the reviewer approves |
| Reviewer | everything | review notes |

- The implementer must not change test expectations. If a test contradicts this plan, the plan wins and the test is fixed with the reviewer's agreement.
- Never commit `private/` and never quote the original sermon in committed files. `examples/sermao-exemplo.json` is the only derived content.
- Names that tests depend on are written in `code`. These include ids, function names, keys, exact strings, CSS properties and attribute values. They are contracts.
- pt-BR strings use typographic quotes (“ ”) only where the plan shows them. Otherwise they use straight quotes (`"`). Copy strings character for character, including `·` (U+00B7), `—` (U+2014), `…` (U+2026), `✕` (U+2715), `≡` (U+2261), `←`, `↑` and `↓`.

---

## 1. Phase 0 findings (current app, behavior only)

### 1.1 Data model implied by the `SERMON` object

| Field | Type | Behavior in the current app |
|---|---|---|
| `id` | string | Only used to build storage keys (`pulpito:<id>`). Never shown. The current value is a slug (`[a-z0-9-]`). |
| `title` | string | The cover `h1`, rendered **without** markup (escaped). It is also the panel title while the cover is shown. |
| `passage` | string | The cover label line: `<passage> · Tempo estimado: <fmtMin(total)>`. It is not used anywhere else. |
| `reading.reference` | string | The **reading slide's `h1`**. The reading slide shows this value, not its own `title`. |
| `reading.version` | string | Shown after the reference in a `span.versao`. It also appears in the empty-text message and in the paste button text. |
| `reading.verses` | array of `{n, text}` | Rendered as continuous text. It can be `[]`. Text pasted at runtime replaces it (see 1.4). |
| `slides` | array | **`slides[0]` is the cover by position.** The counter total is `slides.length - 1`, and index 0 is treated as the cover in navigation. Rendering also checks `type === "cover"`. |
| `slides[].type` | `"cover"`, `"item"` or `"reading"` | Any value that is not `cover` or `reading` renders as an item. |
| `slides[].minutes` | number, optional | A falsy value (missing or 0) means no item timer, no time in the label line and 0 added to the total. Decimals are allowed (3.5). |
| `slides[].label` | string, optional | The label line is `[label, minutes ? fmtMin(minutes) : ""]` with empty parts dropped, joined by `" · "`. On **item** slides the label `div` is omitted when that line is empty. On **reading** slides the label `div` is always rendered, even when empty. |
| `slides[].title` | string | **Item:** a large `h1` with markup. **Reading:** not shown on the stage; it is used only as the panel title. **Any slide:** the panel title (`h2`) uses `textContent`, so markup asterisks show literally. |
| `slides[].points` | string[] | Item only, with markup. The `ul.topicos` is rendered only when the array is non-empty. "Up to 3" is a guideline and is not enforced. |
| `slides[].details` | block[] | Rendered in the panel for **any** slide type, including the cover and reading slides. Missing or empty shows a placeholder: `Ler o texto em voz alta.` on reading slides and `Sem detalhes para este item.` on every other slide, including the cover. |
| block `label` | string | An `h3` that is always rendered, even when empty. No markup. |
| block `items` / `text` / `paragraphs` | string[] / string / string[] | Rendered in this fixed order when present: `ol` with `li` (lettered a), b)…), then `p`, then one `p` per paragraph. All of them use markup. An empty `text` renders nothing. The current content has exactly one kind per block. |

Implicit behaviors:
- The estimated total is the sum of `minutes || 0` over **all** slides, cover included, rounded to 2 decimals.
- Markup is applied only to the item title, points and the details `items`, `text` and `paragraphs`. It is **not** applied to the cover title, passage, labels, block labels, panel title, reading reference, version or verse text.
- A reading slide has no points. If points are present, they are ignored.
- `reading` is accessed unconditionally. A missing `reading` would crash the current app, so v2 defaults it.
- Verse numbers `n` are inserted unescaped in the current app. v2 renders them with `textContent`.

### 1.2 Rendering behaviors (exact)

- **Cover** (`section.slide.capa`):
  - `div.rotulo` with `<passage> · Tempo estimado: <X>`.
  - `h1.titulo` with the title.
  - `button.start#btnStart`, whose text is `Continuar` whenever the session has started and `Start` otherwise. (v1 used `started && i > 0`, which can never be true on the cover; see 14.18.)
  - When `started`: `div.aux` containing `button#btnReset` `Reiniciar do zero`.
  - `div.dica` with `kbd` hints. v2 builds exactly these child nodes, in order:
    - `kbd` `→`, text `" "`, `kbd` `espaço`, text `" avançar · "`;
    - `kbd` `←`, text `" voltar · "`, `kbd` `D`, text `" detalhes · "`;
    - `kbd` `T`, text `" pausar cronômetro · "`, `kbd` `F`, text `" fixar painel"`;
    - `br`, then text `" No toque: deslize para os lados ou toque nas bordas da tela."`.

    Its `textContent` is therefore exactly `→ espaço avançar · ← voltar · D detalhes · T pausar cronômetro · F fixar painel No toque: deslize para os lados ou toque nas bordas da tela.` This is the same as today after whitespace collapsing.
- **Item** (`section.slide`): an optional `div.rotulo`, then `h1.titulo`, then an optional `ul.topicos` with `li` children.
- **Reading** (`section.slide.leitura`), in this order:
  - `div.head`, which contains `div.rotulo` and `h1.titulo` (reference, then `span.versao` with the version).
  - Then either:
    - text exists: `div.texto#texto`, holding, for each verse, a `sup` (the number) followed by a text node (the verse text), with verses joined by `" "`; then `button.editar-txt#btnEdit` `substituir texto`; or
    - no text: `div.vazio` containing `O texto da <version> ainda não foi inserido.`, a `br` and `button#btnEdit` `Colar texto <version>`.
  - Then `div.colar#colar` (it gets class `on` when open), containing `textarea#txtIn` with the placeholder `Cole aqui o texto com os números dos versículos (ex.: 1 Meus irmãos... 2 Porque, se...)`, and `div.acoes` with `button.ok#btnOk` `Salvar` and `button#btnCancel` `Cancelar`.
  - `#btnEdit` opens the paste area and focuses the textarea. `#btnCancel` closes it. `#btnOk` parses the text: an empty result does nothing; otherwise it stores the verses and re-renders.
- **Panel:** `h2#panelTitle` gets the sermon title on the cover and `slide.title || ""` on other slides. `#panelBody` gets the blocks or `p.nada`. `#panelBody.scrollTop` is reset to 0 on every render.
- **Counter:** `#count` shows `"<i> / <slides.length-1>"` when `i > 0`, and is empty on the cover. `#bar` width is `i / (slides.length-1) * 100 + "%"`.
- **Body classes:** `on-capa` (cover), `on-leitura` (reading) and `panel-open`. `pinned` is set only when `st.pinned && innerWidth >= 1100 && panel-open`. `#btnDet` gets class `on` while the panel is open. The markup starts with `<body class="on-capa">`.
- The whole stage and panel are re-rendered on every navigation, panel toggle, pin toggle and `resize`.

### 1.3 Session and timer semantics

The session object has these fields: `i` (slide index), `started` (bool), `acc` (ms of total time accumulated while running, excluding the current run), `runSince` (epoch ms when the current run started, or `null` when paused or not started), `mark` (epoch ms of the last per-slide flush), `sAcc` (object mapping slide index to accumulated ms) and `pinned` (bool).

- **Initial:** `{i:0, started:false, acc:0, runSince:null, pinned:false}`, with `sAcc` defaulting to `{}`.
- **flush(now):** only when `runSince` is set: `sAcc[i] += now - (mark || now)`, then `mark = now`.
- **start(now):**
  - If not started: `started=true; acc=0; sAcc={}; runSince=mark=now`.
  - Else if paused: `runSince=mark=now`, so **Continuar also resumes a paused timer**.
  - Then, if `i===0`: flush, then `i=1`. This creates `sAcc["0"]=0`.
  - Then save, request full screen, request the wake lock and render.
- **go(n, now):** clamp `n` to `[0, len-1]`. If `n===i`, do nothing. If `n>0 && !started`, call start (R-6.4). Otherwise flush, set `i=n`, save and render.
- **toggle(now)**, the `T` key or a click on `#timer`: does nothing unless started. While running: flush, `acc += now - runSince`, `runSince=null`. While paused: `runSince=mark=now`.
- **elapsed** = `acc + (runSince ? now - runSince : 0)`. **slideElapsed** = `(sAcc[i]||0) + (runSince ? now - (mark||now) : 0)`.
- **reset:** `{i:0, started:false, acc:0, runSince:null, mark:null, sAcc:{}, pinned:<kept>}`. Pasted reading text is kept because it lives under another key.
- **tick**, every 250 ms and on every render:
  - `#timer` shows `fmt(elapsed)` and toggles `.paused` when `started && !runSince`.
  - The item timer `#slideTimerBox` gets `style.visibility = "hidden"` when the slide has no minutes and `""` otherwise.
  - With `left = plan - slideElapsed`, `#slideTimer` shows `fmt(left + 999)` when `left >= 0` and `"+" + fmt(-left)` otherwise.
  - Classes: `.over` when `left < 0`, `.warn` when `0 <= left <= plan*0.2`, and `.paused` like the total timer.
- `fmt(ms)`: `s=floor(ms/1000)`. The result is `mm:ss`, or `h:mm:ss` when `h>0` (hours are not padded).
- `fmtMin(m)`: when `m < 1`, `round(m*60) + " s"`. Otherwise `String(m)` with the first `.` replaced by `,`, plus `" min"`.
- Boot: when `st.pinned && innerWidth >= 1100 && st.started`, the app adds `panel-open` before the first render, so the pinned panel is restored (R-7.6).
- Wake lock: requested on start, and again on `visibilitychange` to visible while `started`. Full screen: `requestFullscreen` or `webkitRequestFullscreen`, only when nothing is already full screen. All errors are swallowed.

### 1.4 Current localStorage keys and shapes

| Key | Shape | Notes |
|---|---|---|
| `pulpito:<id>` | JSON of the session object from 1.3: `{"i","started","acc","runSince","pinned","sAcc","mark"}` | Written on every state change. On load the stored object is merged over the defaults. Parse errors are ignored. |
| `pulpito:<id>:leitura` | JSON array `[{"n":1,"text":"…"}]` | Written when pasted text is saved. On load, if the value is a non-empty array, it **replaces** the configured verses. Each element is read as `{n: x.n, text: x.text ?? x.t}`, which is the legacy `{n, t}` format. |

### 1.5 DOM inventory tests may rely on (all preserved in v2)

- **Static markup:**
  - `.top`, which contains:
    - `.top-left` with `#slideTimerBox.slide-timer` (title `Tempo restante neste item`; it holds `span` `item` and `b#slideTimer`) and `#count.count`;
    - `.top-right` with `button#btnDet.btn-det` (title `Detalhes (D)`, text `≡ Detalhes`) and `button#timer.timer` (title `Tempo total · pausar / retomar (T)`, initial text `00:00`).
  - `#zPrev.zone.prev` and `#zNext.zone.next`.
  - `main#stage.stage`.
  - `#scrim.scrim`.
  - `aside#panel.panel` (`aria-label="Detalhes"`), which contains `.panel-head` with `h2#panelTitle`, and `.acts` with `button#btnPin.pin-btn` (title `Fixar ao lado (F)`, text `Fixar`) and `button#btnClose` (title `Fechar (Esc)`, text `✕`). After `.panel-head` comes `#panelBody.panel-body`.
  - `.progress` containing `i#bar`.
- **Dynamic markup:** see 1.2.
- **CSS facts that tests can check:**
  - `.pin-btn` is shown only at `min-width: 1100px`.
  - The zones are 18% wide, start at `top: 70px`, and are hidden by `body.on-capa` or `body.on-leitura`.
  - `body.on-capa` hides `.top` and `.progress` with `visibility: hidden`.
  - `body.pinned` sets `.stage` and `.top` to `right: var(--panel-w)`, hides `.btn-det`, and shrinks `.titulo`.
  - The scrim is visible only with `body.panel-open:not(.pinned)`.
  - The slide animation is `fade` over `.28s`.
  - `html, body` have `user-select: none` and `overflow: hidden`. `.texto`, `.panel-body` and the paste textarea have `user-select: text`.

### 1.6 Event inventory

- `keydown` on `window`, ignored when the target is a `TEXTAREA`:
  - `ArrowRight`, `PageDown`, `" "` and `Enter` call `preventDefault`, then Start on the cover or go to the next slide elsewhere.
  - `ArrowLeft`, `PageUp` and `Backspace` call `preventDefault` and go to the previous slide.
  - `Home` goes to 0. `End` goes to the last slide.
  - `d`/`D` toggles the panel. `t`/`T` toggles the timer. `f`/`F` toggles pinning. `Escape` closes the panel.
  - Pinning works by key at any width. It sets `st.pinned` and opens the panel, but `body.pinned` applies only at 1100 px or wider.
- `touchstart` and `touchend` (passive) on `window`:
  - A touch that starts inside `.panel` or a `textarea` is ignored.
  - A swipe needs `|dx| >= 50`, `|dx| >= 1.3*|dy|` and less than 700 ms.
  - A left swipe that starts in the rightmost 30 px opens the panel. This works on any slide, including the cover.
  - Otherwise nothing happens on the cover. A left swipe goes next and a right swipe goes back.
- Clicks:
  - `#timer` toggles the timer. `#btnDet` toggles the panel. `#btnClose` and `#scrim` close it. `#btnPin` toggles pinning.
  - `#zPrev` and `#zNext` go to the previous and next slide.
- `resize` re-renders. `visibilitychange` re-requests the wake lock.

### 1.7 Quirks that v2 deliberately preserves

- The verse parser splits on any in-sequence number that is followed by a letter, so `"1 Foram 2 mil homens. 2 E voltaram 3 dias depois."` gives 3 verses (vector V9 in 4.6).
- A passage starting at verse 11 becomes a single verse 1 (vector V8). The **editor** offers a line-based verse format that supports any numbering (4.6).
- `fmtMin(0)` is `"0 s"`. A sermon without minutes shows `Tempo estimado: 0 s`.
- The panel title shows raw asterisks.
- `Space` and `Enter` advance even when a top-bar button has focus. **v2 exception:** `Enter` on a focused `<a>` link follows the link (N-15.4).

---

## 2. JSON schema v1 (sermon file format)

The **canonical form** is what the validator returns, what the app stores and what it exports. It is listed first, and the tolerance rules that map any accepted input onto it follow.

### 2.1 Canonical structure and key order

```
Sermon   { "schemaVersion": 1, "id": slug, "title": string, "passage": string,
           "reading": Reading, "slides": [Cover, ...Slide] }
Reading  { "reference": string, "version": string, "verses": [Verse] }
Verse    { "n": integer, "text": string }
Cover    { "type": "cover" }                    + "details": [Block] only when non-empty
Item     { "type": "item", "label": string, "title": string, "minutes"?: number,
           "points": [string], "details"?: [Block] }
Reading slide { "type": "reading", "label": string, "title": string, "minutes"?: number,
           "details"?: [Block] }
Block    { "label": string, "items": [string] } | { "label": string, "text": string }
         | { "label": string, "paragraphs": [string] }
```
- Keys appear in exactly the order shown above.
- `minutes` is present only when it is greater than 0.
- `details` is present only when non-empty, on every slide type.
- `points` is always present on items, even when `[]`, and never present on cover or reading slides.
- `slides[0]` is always the cover, and it is the only cover.
- Strings are **never trimmed or otherwise altered**, except `id`. Empty strings inside arrays are kept, so the editor never loses what was typed.
- `validateSermon(validateSermon(x).sermon)` returns a deep-equal sermon with zero warnings (idempotent).
- `serializeSermon` (4.3) of a canonical sermon followed by `readSermonText` returns a deep-equal sermon (round trip).
- `examples/sermao-exemplo.json` is exactly `serializeSermon(<the example>)`, byte for byte.

### 2.2 Fields, types and rules (as accepted on input)

The "Default" column applies when a field is absent or `null`. `null` counts as absent for every **optional** field. For a required field, `null` is a `type` error.

| Path | Type | Req. | Default | Limits | Notes |
|---|---|---|---|---|---|
| (root) | object | yes | — | — | Not an object: error `root-type`. |
| `schemaVersion` | number `1` or string `"1"` | no | `1` + warning `missing-version` | — | An integer of 2 or more is error `unsupported-version`. Any other value is error `type`, with expected `o número 1`. |
| `id` | string (a number is accepted and converted with `String`) | no | `slugify(title)`, or `"sermao"` if empty; warning `id-generated` | 64 | Sanitized with `slugify`. If the slug is empty, the default applies with `id-generated`. If the slug differs from the input string: warning `id-sanitized`. Any other type gets the default and `id-generated`. Never an error. |
| `title` | string | **yes** | — | 300 | Absent: error `required`. `""`: warning `empty-title`. |
| `passage` | string | no | `reading.reference` if that is a string, otherwise `""` | 200 | |
| `reading` | object | no | `{}` (then field defaults apply) | — | |
| `reading.reference` | string | no | `passage` if that is a string, otherwise `""` | 200 | `""` while any reading slide exists: warning `reading-missing`. |
| `reading.version` | string | no | `""` | 50 | |
| `reading.verses` | array | no | `[]` | 1000 items | |
| `reading.verses[k]` | object | yes | — | — | |
| `…verses[k].n` | integer 1–999, or a string of digits | yes | — | 1–999 | A numeric string is converted silently. Anything else is error `type` or `range`. |
| `…verses[k].text` | string (alias `t`, used only when `text` is absent) | yes | — | 5000 | |
| `slides` | array | **yes** | — | 200 items | Absent: error `required`. `[]` is valid (a cover is inserted). |
| `slides[i]` | object | yes | — | — | Not an object: error `type`. |
| `slides[i].type` | string | no | `"item"` + warning `type-assumed` | — | `cover`, `item` or `reading`. An unknown string becomes `item` + warning `unknown-type`. Not a string: error `type`. |
| `slides[i].label` | string | no | `""` | 200 | Item and reading only. |
| `slides[i].title` | string | no | item: `""` + warning `empty-title`; reading: `reading.reference` (after defaults) | 300 | An explicit `""` on an item: warning `empty-title`. |
| `slides[i].minutes` | number, or numeric string | no | absent | 0–600 | Item and reading only. A string is trimmed. `""` counts as absent. Otherwise `,` becomes `.`, and the string must match `^\d+(\.\d+)?$`: it is converted and gets warning `minutes-string`; a non-matching string is error `type`. Then: not finite, below 0 or above 600 is error `range`. The value is rounded to 2 decimals (`Math.round(m*100)/100`), and if the result is 0 the field is dropped silently. |
| `slides[i].points` | string[] | no | `[]` | 20 items, 500 chars each | Item only. More than 3: warning `many-points`. |
| `slides[i].details` | array of blocks | no | absent | 50 blocks | Allowed on every type, including the cover. |
| `…details[k]` | object | yes | — | — | |
| `…details[k].label` | string | no | `""` | 200 | |
| `…details[k].items` | string[] | — | — | 100 items, 10000 chars each | |
| `…details[k].text` | string | — | — | 10000 | |
| `…details[k].paragraphs` | string[] | — | — | 100 items, 10000 chars each | |

### 2.3 Structural tolerance rules (applied in this order)

1. **Slide type.** Defaults are applied per 2.2.
2. **Cover.** Every cover at input index > 0 is removed, with warning `cover-removed` (path `slides[i]`). If the first remaining slide is not a cover, `{"type":"cover"}` is inserted at the front with warning `cover-added` (path `slides`). An empty `slides` array therefore becomes `[{"type":"cover"}]` with `cover-added`.
3. **Fields that do not apply.**
   - On a cover: `label`, `title`, `minutes` and `points`.
   - On a reading slide: `points`.
   - They are dropped. Warning `ignored-field` is given unless the value is `null`, `""` or `[]`.
4. **Block content.**
   - A block with none of `items`, `text` or `paragraphs` becomes `{label, "text": ""}`, silently.
   - A block with more than one is **split**, in the order `items`, `text`, `paragraphs`. The first new block keeps the label and the others get `""`. Warning `block-split` (path `…details[k]`) reports the count.
5. **Unknown keys** are ignored and dropped, with warning `unknown-field` (path = parent path plus `.` plus the key, e.g. `slides[2].detials`).
   - Known keys are, per object:
     - root: `schemaVersion`, `id`, `title`, `passage`, `reading`, `slides`;
     - reading: `reference`, `version`, `verses`;
     - verse: `n`, `text`, `t`;
     - slide: `type`, `label`, `title`, `minutes`, `points`, `details`;
     - block: `label`, `items`, `text`, `paragraphs`.
   - Keys such as `__proto__`, `constructor` and `prototype` are ordinary unknown keys.
6. **Arrays over their limit.** The array gets error `too-many`, and only its first `max` elements are validated further.
7. **Issue cap.** At most 100 errors and 100 warnings are collected. Later ones are discarded, but `ok` stays `false` if any error occurred.

Paths use `.` between keys and `[k]` for array indexes, with indexes taken from the **input** (before a cover is inserted). Examples: `title`, `reading.verses[3].n`, `slides[2].details[0].items[1]`.

**Unknown-field policy:** ignored, warned and not preserved on export. **Future-version policy:** `schemaVersion` of 2 or more is refused (error `unsupported-version`). New optional fields may be added to v1 later only if older apps can safely ignore them.

### 2.4 Issue object and exact messages

```
Issue = { level: "error" | "warning", code: string, path: string,
          slide: number | null,   // input index i when path starts with "slides[i]", otherwise null
          message: string,        // pt-BR, built from the templates below
          line?: number, column?: number, offset?: number, reason?: string }  // JSON syntax issues only
```

**Location prefix** `loc`, derived from `path`:
- `""`: no prefix. The message is the description alone.
- `slides[i]`: `Slide <i+1><t>`.
- `slides[i].<rest>`: `Slide <i+1><t>, campo "<rest>"`.
- anything else, including `slides`: `Campo "<path>"`.

`<t>` is ` (“<title>”)` when the input slide is an object with a non-empty string `title`. The title is cut to 40 UTF-16 units, with `…` appended if it was cut. In all other cases `<t>` is empty. Displayed keys and values are also cut to 40 units plus `…`.

**Message** = `<loc>: <description>`. Descriptions are listed per code. `<x>` is a placeholder.

| Code (level) | Description |
|---|---|
| `root-type` (E, path `""`) | `O conteúdo precisa ser um objeto JSON (entre { e }).` |
| `required` (E) | `é obrigatório.` |
| `type` (E) | `deve ser <expected> (recebido: <got>).` Expected is one of `um texto`, `um número`, `um número inteiro`, `uma lista`, `um objeto` or `o número 1`. Got is one of `texto`, `número`, `lista`, `objeto`, `nulo` or `verdadeiro/falso`. |
| `too-long` (E) | `é longo demais (<len> caracteres; máximo <max>).` |
| `too-many` (E) | `tem itens demais (<count>; máximo <max>).` |
| `range` (E) | `deve estar entre <min> e <max> (recebido: <String(value)>).` |
| `unsupported-version` (E) | `a versão <v> não é suportada; este app lê a versão 1.` |
| `missing-version` (W, path `schemaVersion`) | `ausente; foi considerada a versão 1.` |
| `id-generated` (W, `id`) | `ausente ou inválido; foi usado "<id>".` |
| `id-sanitized` (W, `id`) | `ajustado de "<original>" para "<id>".` |
| `id-renamed` (W, `id`; produced by `resolveIdCollision`) | `já existe outro sermão com o id "<old>"; este foi carregado como "<new>".` |
| `cover-added` (W, `slides`) | `o primeiro slide não era a capa; uma capa foi adicionada no início.` |
| `cover-removed` (W, `slides[i]`) | `capa fora da primeira posição; foi removida.` |
| `type-assumed` (W) | `ausente; foi considerado "item".` |
| `unknown-type` (W) | `"<value>" não é um tipo conhecido; foi considerado "item".` |
| `unknown-field` (W) | `desconhecido; foi ignorado.` |
| `ignored-field` (W) | `não se aplica a este tipo de slide; foi ignorado.` |
| `minutes-string` (W) | `o texto "<original>" foi convertido para o número <String(n)>.` |
| `empty-title` (W) | `está vazio.` |
| `many-points` (W) | `tem <n> lembretes; o recomendado é no máximo 3.` |
| `block-split` (W) | `tinha mais de um tipo de conteúdo e foi dividido em <m> blocos.` |
| `reading-missing` (W, `reading.reference`) | `está vazio, mas há um slide de leitura.` |

Examples (tests should assert these exact strings):
- `Campo "title": é obrigatório.`
- `Slide 4 (“Contexto”), campo "points[1]": deve ser um texto (recebido: número).`
- `Slide 2, campo "type": deve ser um texto (recebido: número).`
- `Campo "schemaVersion": a versão 2 não é suportada; este app lê a versão 1.`
- `Slide 3, campo "minutes": deve estar entre 0 e 600 (recebido: -1).`
- `Campo "slides": o primeiro slide não era a capa; uma capa foi adicionada no início.`
- `Slide 3, campo "detials": desconhecido; foi ignorado.`

**JSON-level issues** have `level` `error`, `path` `""` and `slide` `null`:

| Code | Message |
|---|---|
| `json-empty` | `Nada para carregar: cole o JSON gerado pelo chatbot.` |
| `json-not-found` | `Não encontrei um objeto JSON no texto: ele deve começar com { e terminar com }.` |
| `json-syntax` | `JSON inválido na linha <line>, coluna <column>: <reasonText>.` |
| `json-too-deep` | `JSON inválido na linha <line>, coluna <column>: níveis demais de aninhamento (máximo 32).` |
| `too-large` | `O texto é grande demais (<n> caracteres; máximo 1000000).` |
| `file-too-large` (UI) | `O arquivo é grande demais (máximo 1 MB).` |
| `file-read` (UI) | `Não foi possível ler o arquivo.` |

The `json-syntax` `reason` and its `reasonText`:

| `reason` | `reasonText` |
|---|---|
| `unexpected-end` | `o texto terminou antes do fim do JSON` |
| `unexpected-char` | `caractere inesperado “<c>”` (see below) |
| `trailing-comma` | `vírgula sobrando antes de “<closer>”` |
| `smart-quote` | `aspas tipográficas (“ ” ‘ ’) não são válidas; use aspas retas (")` |
| `single-quote` | `aspas simples (') não são válidas; use aspas duplas (")` |
| `control-char` | `quebra de linha ou caractere de controle dentro de um texto` |
| `invalid-escape` | `sequência de escape inválida` |

- In `unexpected-char`, `<c>` is the character itself. For a code below U+0020, or one of U+00A0, U+FEFF, U+2028 and U+2029, it is written as `U+XXXX` (4 uppercase hex digits), and then the curly quotes are omitted: `caractere inesperado U+00A0`.
- In `trailing-comma`, `<closer>` is `}` or `]`.

---

## 3. Architecture and file layout

### 3.1 `index.html` (the whole app, no build step)

`index.html` follows the recommended default, with one justified deviation: a 4th tiny inline block, `pulpit-boot`, must run in `<head>` so the theme, accent and font are applied **before first paint** (no flash). It cannot live in the UI block, which needs `<body>`.

Exact order:
1. `<!DOCTYPE html>` and `<html lang="pt-BR">`.
2. `<head>`, containing in this order:
   - `<meta charset="utf-8">`;
   - the CSP meta (section 9.1, exact string);
   - the original `viewport`, `apple-mobile-web-app-capable`, `mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style` and `theme-color` metas, unchanged (`theme-color` is updated at runtime);
   - `<title>Auxiliar de púlpito</title>`;
   - `<link rel="icon" href="data:,">`, which prevents a favicon request.
3. `<script type="application/json" id="example-sermon">`, containing the **exact text** of `examples/sermao-exemplo.json`, then `</script>`. Leading and trailing whitespace inside the element is allowed, and the trimmed content must equal the trimmed file.
4. `<script id="pulpit-core">`. This is pure logic: an IIFE `(function () { "use strict"; … globalThis.PulpitCore = Object.freeze({ … }); })();` with **zero DOM or browser access**. The block must not contain these identifiers: `window`, `document`, `navigator`, `localStorage`, `sessionStorage`, `location`, `fetch`, `XMLHttpRequest`, `setTimeout`, `setInterval`.
5. `<script id="pulpit-boot">`. It runs before `<style>` and:
   - reads the settings through `PulpitCore.readSettings` (the storage access itself is wrapped in try/catch);
   - sets on `<html>`: `data-theme` (effective `dark` or `light`), `data-theme-setting` (`system`, `light` or `dark`) and `data-font`;
   - sets the inline style properties `--accent`, `--font-sermon` and `--font-reading`;
   - sets the `theme-color` meta content.
   Any exception leaves the CSS defaults, which are the dark theme exactly as today.
6. `<style>`: the original CSS with colors moved into variables (section 7), the light theme and the new views' styles.
7. `<body class="on-capa" data-view="presenter">`, containing the original markup (unchanged) and then the new view sections (section 6.3).
8. `<script id="pulpit-ui">` at the end of `<body>`. It holds all DOM and event code and uses `PulpitCore` for every rule.

There are no other `<script>` elements, no `src` attributes, no `type="module"`, no `<link rel="stylesheet">`, no fetch or XHR, and no web fonts. The opening tags are exactly `<script type="application/json" id="example-sermon">`, `<script id="pulpit-core">`, `<script id="pulpit-boot">` and `<script id="pulpit-ui">`, with no other attributes, because tests extract the blocks by these literal tags. No script block may contain the text `</script` except its own closing tag.

### 3.2 Repository layout

```
index.html                    app (implementer)
.nojekyll                     empty file; GitHub Pages serves files as-is (implementer)
examples/sermao-exemplo.json  example sermon, schema v1 canonical (planner; do not edit)
auxiliar-pulpito-requirements.md
PLAN.md
README.md                     later step: schema v1 docs, deep link to #/prompt
package.json                  scripts below (test-writer); devDependency @playwright/test
playwright.config.js          (test-writer)
scripts/serve.mjs             zero-dependency static server (test-writer)
test/unit/helpers/load-core.js
test/unit/*.test.js           node:test, CommonJS ("type": "commonjs")
test/e2e/helpers/*.js
test/e2e/*.spec.js            @playwright/test
test/fixtures/*.json          fixtures listed in 12.4
private/                      gitignored, never committed
```

`package.json` scripts:
- `"test:unit": "node --test \"test/unit/**/*.test.js\""` (Node expands the glob)
- `"test:e2e": "playwright test"`
- `"test": "npm run test:unit && npm run test:e2e"`
- `"serve": "node scripts/serve.mjs"`

### 3.3 Unit-test loading of the core

`test/unit/helpers/load-core.js` (CommonJS):
- Reads `index.html` from the repo root.
- Extracts the core block with the regex `/<script id="pulpit-core">([\s\S]*?)<\/script>/`.
- Runs it **once** with `vm.runInThisContext(code, { filename: "index.html#pulpit-core" })`, never in a new context, because cross-realm objects break `assert.deepStrictEqual`.
- Returns `globalThis.PulpitCore ?? {}`. With the stub, tests then fail per test with "x is not a function" rather than one load error.
- Also exports `readBlock(id)`, which returns the raw text of the `<script …id="<id>">` element (used for `example-sermon`).

### 3.4 E2E setup

`scripts/serve.mjs`:
- Uses Node `http`, `fs` and `path` only.
- The root is the repo root.
- It listens on `127.0.0.1`, on port `process.env.PORT`, defaulting to `4173`.
- It handles GET and HEAD. `/` serves `/index.html`.
- The path is decoded and then resolved. A path outside the root gets 403. Paths under `/private/` and `/node_modules/` get 404.
- Content types:
  - `.html`: `text/html; charset=utf-8`
  - `.json`: `application/json; charset=utf-8`
  - `.js` and `.mjs`: `text/javascript; charset=utf-8`
  - `.css`: `text/css; charset=utf-8`
  - `.md`: `text/markdown; charset=utf-8`
  - anything else: `application/octet-stream`
- Every response has `Cache-Control: no-store`.

`playwright.config.js` (CommonJS):
- `testDir: "test/e2e"`, `timeout: 30000`, `expect: { timeout: 5000 }`, `fullyParallel: true`, `reporter: "list"`.
- `use`: `baseURL: "http://127.0.0.1:4173"`, `locale: "pt-BR"`, `timezoneId: "America/Sao_Paulo"`, `trace: "retain-on-failure"`.
- `webServer`: `{ command: "node scripts/serve.mjs", url: "http://127.0.0.1:4173/index.html", reuseExistingServer: !process.env.CI, env: { PORT: "4173" } }`.
- Projects:
  - `desktop`: `devices["Desktop Chrome"]` with `viewport: { width: 1366, height: 900 }` (1100 px or wider, so pinning applies), `grepInvert: /@mobile-only/`.
  - `mobile`: `devices["Pixel 5"]` (Chromium, 393×727, `hasTouch`, `isMobile`), `grep: /@mobile/`.
  - `webkit`, added **only when `process.env.PW_WEBKIT === "1"`**: `devices["iPad (gen 7)"]`, `grep: /@smoke/`. It is optional because WebKit browsers may not be installed.
- Tags use Playwright's `tag` option:
  - `@mobile`: runs on desktop and mobile;
  - `@mobile-only`: runs on mobile only;
  - `@smoke`: also included in the WebKit project;
  - untagged: desktop only.
- The `file://` smoke test opens `pathToFileURL(<repo>/index.html)` directly.

---

## 4. Core API contract (`globalThis.PulpitCore`)

All functions are pure and synchronous unless noted. "Storage" means any object with `getItem(key)` returning a string or `null`, `setItem(key, value)` and `removeItem(key)`. Core functions never throw on bad input: they return the documented failure values. Returned objects are fresh plain objects (`Object.prototype`), never the input, and never mutate their arguments. Exported constants are deep-frozen.

### 4.1 Constants

| Name | Value |
|---|---|
| `SCHEMA_VERSION` | `1` |
| `EXAMPLE_ID` | `"sermao-exemplo"` |
| `LIMITS` | `{ maxTextChars: 1000000, maxFileBytes: 1048576, maxDepth: 32, maxSlides: 200, maxPoints: 20, recommendedPoints: 3, maxBlocks: 50, maxBlockEntries: 100, maxVerses: 1000, maxVerseNumber: 999, maxMinutes: 600, maxIdLength: 64, maxIssues: 100, len: { title: 300, passage: 200, reference: 200, version: 50, label: 200, slideTitle: 300, point: 500, blockLabel: 200, blockText: 10000, verseText: 5000, libraryName: 200 } }` |
| `STORAGE_KEYS` | `{ settings: "pulpito-app:settings", current: "pulpito-app:current", library: "pulpito-app:library" }` |
| `DEFAULT_SETTINGS` | `{ theme: "system", accent: "#e3b35b", font: "padrao" }` |
| `THEME_COLORS` | `{ dark: { bg: "#0e0f11", panel: "#16171a", themeColor: "#0e0f11" }, light: { bg: "#f7f5f0", panel: "#ffffff", themeColor: "#f7f5f0" } }` |
| `MIN_CONTRAST` | `4.5` |
| `ACCENT_PRESETS` | `[{id:"dourado",label:"Dourado",hex:"#e3b35b"}, {id:"azul",label:"Azul",hex:"#6ea8fe"}, {id:"verde",label:"Verde",hex:"#5cc08a"}, {id:"coral",label:"Coral",hex:"#f08a6c"}, {id:"lilas",label:"Lilás",hex:"#b59cf0"}]` |
| `FONTS` | the 5 entries in 4.10, in that order |
| `PROMPT_EXAMPLE` | the object in 11.2 |

### 4.2 JSON text: `parseJson`, `extractJson`, `readSermonText`

- `parseJson(text)` is a strict whole-text parse.
  - Returns `{ ok: true, value }` or `{ ok: false, error: Issue }`.
  - Any JSON value is allowed at the top level. JSON whitespace (space, `\t`, `\n`, `\r`) may surround it.
  - Anything else after the value is `json-syntax`/`unexpected-char` at its offset. An empty or whitespace-only text is `unexpected-end` at offset `text.length`.
- `extractJson(text)` is a tolerant extraction of one object from chatbot output.
  - Returns `{ ok: true, value, start, end }` (`start` is the offset of `{`, `end` is the offset just after the matching `}`) or `{ ok: false, error }`.
  - Steps:
    1. If `text.trim() === ""`, return error `json-empty`.
    2. **Fence rule:** scan the occurrences of three backticks in order. For each opening fence at index `f`, its region is from `f+3` to the next three-backtick occurrence, or to the end of the text. The first region that contains `{` becomes the search region. If no region qualifies, the search region is the whole text.
    3. If there is no `{` in the search region, return error `json-not-found`.
    4. Parse **one** value starting at the first `{`. The end of the search region is the end of input.
    5. Ignore everything after the value, including prose, a second object or stray braces.
- Parser rules, shared by both functions:
  - RFC 8259 grammar.
  - Objects are created as plain `{}`, with every key set through `Object.defineProperty(obj, key, { value, writable: true, enumerable: true, configurable: true })`. A `"__proto__"` key therefore becomes an own property and never changes a prototype.
  - Duplicate keys: the last value wins.
  - For every valid input, `parseJson(t).value` must `deepStrictEqual` `JSON.parse(t)`.
  - The root object or array is depth 1. Opening a container at depth 33 is error `json-too-deep`, at that bracket.
- Error position rules. `offset` is a UTF-16 index into the **full original `text`**. `line = 1 + (number of "\n" before offset)`. `column = offset - (index of the last "\n" before offset, or -1)`, which makes it 1-based.

| Situation | `reason` | Offset |
|---|---|---|
| Input (or search region) ends where more JSON is required | `unexpected-end` | end of region |
| Character that cannot start or continue the expected token | `unexpected-char` | that character |
| The same, and the character is `“` `”` `‘` `’` (outside strings) | `smart-quote` | that character |
| The same, and the character is `'` (outside strings) | `single-quote` | that character |
| `,` followed, after whitespace, by `}` or `]` | `trailing-comma` | **the comma** |
| Raw U+0000–U+001F inside a string | `control-char` | that character |
| A backslash in a string not followed by `" \ / b f n r t`, or `\u` not followed by 4 hex digits | `invalid-escape` | the backslash |
| Literal mismatch (`tru}`), or a number grammar failure (`-}`, `1.}`, `.5`, or `01`, where `0` is complete and `1` is unexpected) | `unexpected-char` | first failing character (or `unexpected-end`) |

- Test vectors. `L:C` means line and column. The strings are JS literals.

| # | Input | Function | Expected |
|---|---|---|---|
| J1 | `'{"a": 1,}'` | both | `trailing-comma` 1:8. Message: `JSON inválido na linha 1, coluna 8: vírgula sobrando antes de “}”.` |
| J2 | `'{\n  "title": "X"\n  "slides": []\n}'` | both | `unexpected-char` 3:3, `caractere inesperado “"”` |
| J3 | `"{'title': 'X'}"` | both | `single-quote` 1:2 |
| J4 | `'{“title”: 1}'` | both | `smart-quote` 1:2 |
| J5 | `'{"title": "a'` | both | `unexpected-end` 1:13 |
| J6 | `'{"a": "x\ny"}'` (raw newline) | both | `control-char` 1:9 |
| J7 | `'{"a": "\\q"}'` (backslash q) | both | `invalid-escape` 1:8 |
| J8 | `'{"a": tru}'` | both | `unexpected-char` 1:10, `caractere inesperado “}”` |
| J9 | `'{"a": 01}'` | both | `unexpected-char` 1:8 |
| J10 | `'{"a":1} fim }'` | extract | ok, value `{a:1}`, `start` 0, `end` 7 |
| J10b | same | parseJson | `unexpected-char` 1:9 |
| J11 | `'{"a":' + "[".repeat(32) + "]".repeat(32) + '}'` | both | `json-too-deep` 1:37. With 31 brackets: ok |
| J12 | `'Aqui está:\n```json\n{"title":"T","slides":[]}\n```\nEspero ter ajudado {'` | extract | ok, `{title:"T",slides:[]}` |
| J13 | `'Use {chaves}. ```json\n{"title":"T","slides":[]}\n```'` | extract | ok (the fence wins over earlier braces) |
| J14 | `'Claro! Aqui está o JSON:\n{"title":"T","slides":[]}\nQualquer dúvida, avise.'` | extract | ok |
| J15 | `'```json\n{"title": "T"'` (unclosed fence) | extract | `unexpected-end` 2:14 (offset 21 = text end) |
| J16 | `'   \n '` | extract | `json-empty` |
| J17 | `'sem json aqui'` | extract | `json-not-found` |
| J18 | `'{"title": "“Olá”", "slides": []}'` | both | ok (smart quotes inside strings are fine) |
| J19 | `'﻿{"title":"T","slides":[]}'` | extract | ok |
| J20 | `'{"__proto__": {"polluted": true}, "title": "T", "slides": []}'` | both | ok. The value has an own `"__proto__"` key, `Object.getPrototypeOf(value) === Object.prototype`, and afterwards `({}).polluted === undefined` |
| J21 | `'{"t":"\\u00e1\\ud83d\\ude00"}'` | both | ok, `t === "á😀"` |

- `readSermonText(text)` returns `{ ok, sermon, errors, warnings }`, the same shape as `validateSermon`.
  - If `text` is not a string, it is treated as `""`.
  - Order of checks:
    1. `text.length > 1000000`: error `too-large`.
    2. `extractJson`. A failure gives `errors: [that error]`, `warnings: []`, `sermon: null`.
    3. `validateSermon(value)`.

### 4.3 Validation and serialization

- `validateSermon(value)` returns `{ ok: boolean, sermon: Sermon | null, errors: Issue[], warnings: Issue[] }`.
  - `ok` is true exactly when `errors.length === 0`.
  - When `ok` is true, `sermon` is the canonical copy (2.1). Otherwise it is `null`.
  - It applies every rule in section 2. Issues appear in document order: depth-first over the input, root fields in canonical key order and then unknown keys in input order. Tests should not depend on the relative order of issues at different paths, except where a vector says so.
- `serializeSermon(sermon)` returns `JSON.stringify(<canonical-ordered copy>, null, 2) + "\n"`. It rebuilds the keys in canonical order and applies the omissions from 2.1. It does not validate.
- `exportFilename(sermon)` returns `(slugify(sermon.title) || sermon.id || "sermao") + ".json"`. The example gives `sem-area-vip-na-casa-do-rei.json`.
- `sermonsEqual(a, b)` returns `serializeSermon(a) === serializeSermon(b)`.
- `isExampleSermon(sermon)` returns `sermon != null && sermon.id === EXAMPLE_ID`.

### 4.4 Ids

- `slugify(text)`, in steps:
  1. `String(text)`, then `.normalize("NFD")`.
  2. Remove U+0300–U+036F.
  3. `.toLowerCase()`.
  4. Replace every run of characters other than `[a-z0-9]` with `-`.
  5. Trim `-` from both ends.
  6. Cut to 64 characters and trim trailing `-` again.
  Vectors:
  - `"Sem área VIP na casa do Rei"` gives `"sem-area-vip-na-casa-do-rei"`.
  - `"  João 3:16!! "` gives `"joao-3-16"`.
  - `"Ação & Graça"` gives `"acao-graca"`.
  - `"Ελληνικά"` gives `""`.
  - `"a".repeat(70)` gives `"a".repeat(64)`.
  - `"x".repeat(63) + " y"` gives `"x".repeat(63)`.
- `uniqueId(base, taken)`. `taken` is any iterable of strings.
  - `b = slugify(base) || "sermao"`. If `b` is not taken, return it.
  - Otherwise, for `k = 2, 3, …`: `suffix = "-" + k`. Cut `b` to `64 - suffix.length`, trim trailing `-`, and append the suffix. Return the first candidate that is not taken.
  - Vectors:
    - `uniqueId("o-bom-pastor", ["o-bom-pastor"])` gives `"o-bom-pastor-2"`.
    - With `["x", "x-2"]`, `uniqueId("x", …)` gives `"x-3"`.
    - `uniqueId("", [])` gives `"sermao"`.
    - A 64-char base that is taken gives the first 62 chars plus `-2`.
- `resolveIdCollision(sermon, holders)`. `holders` is an array of canonical sermons: the built-in example, the working copy and the library sermons.
  - If no holder has `sermon.id`, or any holder with that id is `sermonsEqual` to `sermon`, return `{ sermon, warning: null }`. The `sermon` is a copy.
  - Otherwise return `{ sermon: <copy with id = uniqueId(sermon.id, holders.map(h => h.id))>, warning: <Issue id-renamed> }`. The issue has `level: "warning"`, `code: "id-renamed"`, `path: "id"`, `slide: null` and the 2.4 message.
- `createEmptySermon(title, taken)` returns `{ schemaVersion: 1, id: uniqueId(slugify(title) || "sermao", taken), title, passage: "", reading: { reference: "", version: "", verses: [] }, slides: [{ type: "cover" }] }`. `title` is used as given; the UI trims it first.
- `forkSermon(sermon, taken)` returns a deep copy with `id = uniqueId(slugify(sermon.title) || "sermao", taken)`. It is used when the example is edited. Forking the example with `taken = ["sermao-exemplo"]` gives `"sem-area-vip-na-casa-do-rei"`.

### 4.5 Inline markup: `tokenizeInline(text)`

It returns `Array<{ text: string, bold: boolean, italic: boolean }>` and reproduces the current renderer for well-formed input. It works on UTF-16 indexes:
1. **Bold pass:** apply `/\*\*(.+?)\*\*/g` to the input. Matched inner text is bold and the delimiters are removed. This gives a plain string with a bold flag per unit.
2. **Italic pass:** apply `/\*(.+?)\*/g` to that plain string. Matched inner units become italic and their delimiters are removed. A unit can be both bold and italic.
3. Merge adjacent units with equal flags and drop empty segments. Empty input gives `[]`.

`.` does not match `\n`, so markup never spans lines. The text is never interpreted as HTML: `<b>x</b>` stays literal text.

| Input | Output (`b` means bold, `i` means italic) |
|---|---|
| `"texto simples"` | `[{text:"texto simples"}]` |
| `"*itálico*"` | `[{text:"itálico", i}]` |
| `"**negrito**"` | `[{text:"negrito", b}]` |
| `"a *b* c **d** e"` | `"a "`, `"b"`(i), `" c "`, `"d"`(b), `" e"` |
| `"**a *b* c**"` | `"a "`(b), `"b"`(b,i), `" c"`(b) |
| `"*a **b** c*"` | `"a "`(i), `"b"`(b,i), `" c"`(i) |
| `"2 * 3 * 4"` | `"2 "`, `" 3 "`(i), `" 4"` |
| `"*sem fim"` | `[{text:"*sem fim"}]` |
| `"**"` | `[{text:"**"}]` |
| `"***x***"` | `[{text:"x", b, i}]` |
| `"*a\nb*"` | `[{text:"*a\nb*"}]` |
| `"<b>x</b> & \"y\""` | `[{text:"<b>x</b> & \"y\""}]` |
| `"**a** **b**"` | `"a"`(b), `" "`, `"b"`(b) |
| `""` | `[]` |

Flags that are not listed are `false`. Every segment always has all three properties.

**Rendering contract (UI):** each segment becomes a text node. It is wrapped in `<strong>` when bold and `<em>` when italic, nested as `<strong><em>…</em></strong>` when both. Elements are created with `createElement`, and text is set only with `textContent` or `createTextNode`.

### 4.6 Verses

- `parseVerses(raw)` has the exact current behavior (R-4.3.6):
  1. Remove footnote markers: a `#` followed by non-space characters, optionally followed by one whitespace character and a run of characters from `[0-9.,\-;]`.
  2. Collapse all whitespace runs to one space and trim.
  3. Find verse `1`. A number counts only when it is at the start of the text or preceded by whitespace or one of `. ; : ! ? ” " ’ )`, and when it is followed (after optional spaces) by a letter (`A-Z`, `a-z`, `À-Ú`, `à-ú`) or one of `“ " ‘ (`.
  4. If there is no verse 1, the whole text is `[{n:1,text}]`, or `[]` when the text is empty.
  5. Otherwise, split on 2, 3, … in sequence. Each verse's text is the trimmed text before the next number. Any boundary punctuation stays with the previous verse.

  Vectors:

| # | Input | Output |
|---|---|---|
| V1 | `"1 Primeira frase de teste. 2 Segunda frase aqui. 3 Terceira frase por fim."` | `[{n:1,text:"Primeira frase de teste."},{n:2,text:"Segunda frase aqui."},{n:3,text:"Terceira frase por fim."}]` |
| V2 | `"1Primeira frase de teste.2Segunda frase aqui.3Terceira frase"` | `[{n:1,text:"Primeira frase de teste."},{n:2,text:"Segunda frase aqui."},{n:3,text:"Terceira frase"}]` |
| V3 | `"1 Primeiro\n\n  versículo   aqui.\n2 Segundo."` | `[{n:1,text:"Primeiro versículo aqui."},{n:2,text:"Segundo."}]` |
| V4 | `"1 Texto #1Co 1.26 com nota. 2 Outro #Mt 5.3 trecho."` | `[{n:1,text:"Texto com nota."},{n:2,text:"Outro trecho."}]` |
| V5 | `"Texto sem números de versículo."` | `[{n:1,text:"Texto sem números de versículo."}]` |
| V6 | `""` and `"   \n  "` | `[]` |
| V7 | `"1 Ele disse: “Venham.” 2 “Fiquem atentos.” 3 (E saíram.)"` | `[{n:1,text:"Ele disse: “Venham.”"},{n:2,text:"“Fiquem atentos.”"},{n:3,text:"(E saíram.)"}]` |
| V8 | `"11 Texto do versículo onze. 12 Texto do doze."` | `[{n:1,text:"11 Texto do versículo onze. 12 Texto do doze."}]` |
| V9 | `"1 Foram 2 mil homens. 2 E voltaram 3 dias depois."` | `[{n:1,text:"Foram"},{n:2,text:"mil homens. 2 E voltaram"},{n:3,text:"dias depois."}]` |
| V10 | `"1 Um. 3 Três. 2 Dois."` | `[{n:1,text:"Um. 3 Três."},{n:2,text:"Dois."}]` |
| V11 | `"1 Ênfase. 2 árvore. 3 Último"` | `[{n:1,text:"Ênfase."},{n:2,text:"árvore."},{n:3,text:"Último"}]` |
| V12 | `"1 abc 2 3 def"` | `[{n:1,text:"abc 2 3 def"}]` |

- `normalizeStoredVerses(value)` returns a `Verse[]`.
  - A non-array gives `[]`.
  - Each element must be an object with `n`, either an integer 1–999 or a string of digits, which is converted.
  - The text is `text` when it is a string, otherwise `t` when that is a string. This is the legacy `{n, t}` format.
  - Invalid elements are skipped.
  - Example: `[{n:1,t:"A"},{n:"2",text:"B"},{x:1}]` gives `[{n:1,text:"A"},{n:2,text:"B"}]`.
- `parseVerseLines(text)` is the editor format, one verse per line. It keeps at most 1000 verses and cuts each text to 5000 characters, so its output always validates.
  - Normalize `\r\n` and `\r` to `\n`, and skip blank lines.
  - A line matching `^\s*(\d{1,3})(?:\s+|(?=\D))(.*)$`, with `n` 1–999, starts a verse `{n, text: rest.trim()}`.
  - Any other line, including one starting with `0`, is a continuation: `" " + line.trim()` is appended to the previous verse. If there is no previous verse, the line starts `{n:1, text: line.trim()}`.
  - Vectors:
    - `"11 Texto do\nversículo onze.\n12 Texto do doze"` gives `[{n:11,text:"Texto do versículo onze."},{n:12,text:"Texto do doze"}]`.
    - `"3Texto"` gives `[{n:3,text:"Texto"}]`.
    - `""` gives `[]`.
- `formatVerseLines(verses)` returns `verses.map(v => v.n + " " + v.text).join("\n")`. The round trip `parseVerseLines(formatVerseLines(v))` deep-equals `v` when every text is trimmed and contains no newline.

### 4.7 Time and formatting

- `formatClock(ms)`. Vectors:
  - `0` and `999` give `"00:00"`; `1000` gives `"00:01"`; `59999` gives `"00:59"`; `60000` gives `"01:00"`; `61000` gives `"01:01"`.
  - `3599999` gives `"59:59"`; `3600000` gives `"1:00:00"`; `3661000` gives `"1:01:01"`; `36000000` gives `"10:00:00"`.
- `formatMinutes(min)`. Vectors:
  - `0` gives `"0 s"`; `0.25` gives `"15 s"`; `0.5` gives `"30 s"`; `0.999` gives `"60 s"`.
  - `1` gives `"1 min"`; `1.5` gives `"1,5 min"`; `2` gives `"2 min"`; `3.5` gives `"3,5 min"`; `19.5` gives `"19,5 min"`; `20` gives `"20 min"`; `2.25` gives `"2,25 min"`.
- `estimatedMinutes(sermon)` returns `Math.round(sum(minutes || 0) * 100) / 100` over all slides. The example gives `20`.
- `slideLabelLine(slide)` returns `[label, minutes ? formatMinutes(minutes) : ""].filter(Boolean).join(" · ")`.
  - `{label:"Introdução",minutes:3.5}` gives `"Introdução · 3,5 min"`.
  - `{label:"",minutes:2}` gives `"2 min"`.
  - `{label:""}` gives `""`.
- `coverLabelLine(sermon)` returns `passage + " · Tempo estimado: " + formatMinutes(estimatedMinutes(sermon))`. When `passage === ""` it returns only `"Tempo estimado: " + …`. The example gives `"Tiago 2.1-13 · Tempo estimado: 20 min"`.
- `itemTimerState(planMs, elapsedMs)` returns `{ visible: planMs > 0, text, warn, over }`. With `left = planMs - elapsedMs`:
  - `text` is `formatClock(left + 999)` when `left >= 0`, and `"+" + formatClock(-left)` otherwise. It is `""` when not visible.
  - `over` is `left < 0`.
  - `warn` is `left >= 0 && left <= planMs * 0.2`.
  - When not visible, both `warn` and `over` are false.
  - Vectors with `plan = 60000`:

| elapsed | text | warn | over |
|---|---|---|---|
| 0 and 1 | `01:00` | false | false |
| 1000 | `00:59` | false | false |
| 48000 | `00:12` | true | false |
| 60000 | `00:00` | true | false |
| 60001 | `+00:00` | false | true |
| 102000 and 102999 | `+00:42` | false | true |

- `parseMinutesInput(str)` is the editor minutes field.
  - Trim, then replace `,` with `.`.
  - `""`, an invalid value, or 0 and below give `null`.
  - Values above 600 are clamped to 600, and the result is rounded to 2 decimals.
  - Vectors: `"2"` gives `2`; `"2,5"` gives `2.5`; `"1.333"` gives `1.33`; `"0"` gives `null`; `"-1"` gives `null`; `"abc"` gives `null`; `"900"` gives `600`.
- `parseDurationInput(str)` is the prompt's total duration.
  - Trim. The value must match `^\d+$` and be between 1 and 240, inclusive. It returns a number or `null`.
  - Vectors: `"45"` gives `45`; `" 30 "` gives `30`; `""` gives `null`; `"0"` gives `null`; `"241"` gives `null`; `"45,5"` gives `null`; `"abc"` gives `null`.
- `formatDateTimeBR(date)` returns `"DD/MM/YYYY HH:MM"` in **local** time, zero-padded. For example, `new Date(2026, 10, 29, 14, 3)` gives `"29/11/2026 14:03"`.

### 4.8 Session (pure; `now` is epoch ms)

The session shape is in 1.3 plus `mark`: `{ i, started, acc, runSince, mark, sAcc, pinned }`.

- `createSession()` returns `{ i:0, started:false, acc:0, runSince:null, mark:null, sAcc:{}, pinned:false }`.
- `normalizeSession(raw, slideCount)` starts from `createSession()` and copies valid fields:
  - `i`: an integer, clamped to `[0, max(0, slideCount-1)]`;
  - `started` and `pinned`: must be booleans;
  - `acc`: a finite number of 0 or more;
  - `runSince` and `mark`: finite numbers or `null`;
  - `sAcc`: only keys matching `^\d+$` whose values are finite numbers of 0 or more, collected into a fresh `{}`.
  Anything invalid falls back to the default. A non-object `raw` gives the defaults.
- `sessionStart(st, now, slideCount)` returns an unchanged copy when `slideCount <= 1`. Otherwise it applies the "start" rules from 1.3.
- `sessionGo(st, n, slideCount, now)` applies the "go" rules from 1.3. When moving forward from a session that has not started, it calls `sessionStart`.
- `sessionTogglePause(st, now)` and `sessionReset(st)` follow 1.3.
- `sessionElapsed(st, now)` and `sessionSlideElapsed(st, now)` follow 1.3.
- Vectors, with `t0 = 1_000_000`:
  - `sessionStart(createSession(), t0, 5)` gives `{i:1, started:true, acc:0, runSince:t0, mark:t0, sAcc:{"0":0}, pinned:false}`.
  - Then `sessionGo(…, 2, 5, t0+30000)` gives `i:2, sAcc:{"0":0,"1":30000}, mark:t0+30000`.
  - Then `sessionTogglePause(…, t0+40000)` gives `runSince:null`, `acc:40000`, `sAcc["2"]:10000`.
  - Then `sessionElapsed(…, t0+99999)` gives `40000`.
  - Then `sessionTogglePause(…, t0+50000)` gives `runSince = mark = t0+50000`.
  - `sessionStart(createSession(), t0, 1)` gives a session deep-equal to `createSession()`.
  - `sessionGo(createSession(), 3, 5, t0)` (not started) gives the same as `sessionStart(createSession(), t0, 5)`.

### 4.9 Storage-backed functions (Storage is injected; they never throw)

`WriteResult` is `{ ok: true }` or `{ ok: false, error: "quota" | "unavailable" }`. The error is `quota` when the thrown error's `name` is `QuotaExceededError` or `NS_ERROR_DOM_QUOTA_REACHED`, or its `code` is `22` or `1014`. Any other error is `unavailable`. Read functions treat a throwing `getItem`, or unparsable JSON, as "absent".

| Function | Contract |
|---|---|
| `createMemoryStorage(initial?)` | A Storage-like object (`getItem`, `setItem`, `removeItem`, `key(i)`, `length`, `clear()`) that keeps values as strings. `initial` is an optional `{key: string}` map. The UI uses it as the fallback, and tests may use it or their own fake. |
| `sessionKey(id)` / `readingKey(id)` | `"pulpito:" + id` / `"pulpito:" + id + ":leitura"` |
| `readSession(storage, id, slideCount)` | `normalizeSession(JSON.parse(value), slideCount)`; defaults when the value is absent |
| `writeSession(storage, id, st)` | Stores `JSON.stringify(st)` and returns a `WriteResult` |
| `readReadingOverride(storage, id)` | `normalizeStoredVerses(JSON.parse(value))`, or `[]` |
| `hasReadingOverride(storage, id)` | `getItem(readingKey(id)) !== null` |
| `writeReadingOverride(storage, id, verses)` | Stores `JSON.stringify(verses)` as `[{n,text}]` |
| `removeReadingOverride(storage, id)` | Removes the key |
| `applyReadingOverride(storage, sermon)` | A copy of `sermon`. If its `reading.verses` is empty and `readReadingOverride` is non-empty, the verses are taken from the override. |
| `syncReadingOverride(storage, sermon)` | If `hasReadingOverride(storage, sermon.id)`: writes `sermon.reading.verses` when non-empty, otherwise removes the key, and returns that `WriteResult`. Returns `null` when no key existed. |
| `removeSermonData(storage, id)` | Removes `sessionKey(id)` and `readingKey(id)`, and returns a `WriteResult` |
| `normalizeSettings(raw)` | `theme` must be one of `system`, `light` or `dark`, otherwise `"system"`. `accent` is `normalizeHex(raw.accent)`, otherwise `"#e3b35b"`. `font` must be an id in `FONTS`, otherwise `"padrao"`. Other keys are dropped. A non-object gives `DEFAULT_SETTINGS`. |
| `readSettings(storage)` / `writeSettings(storage, s)` | Key `pulpito-app:settings`. The value is the normalized object. |
| `readWorkingCopy(storage)` | Parses `pulpito-app:current`. It must be `{version: 1, dirty?, sermon}` with `validateSermon(sermon).ok` (warnings allowed). Returns `{ sermon: <canonical>, dirty: raw.dirty === true }`, otherwise `null`. |
| `writeWorkingCopy(storage, {sermon, dirty})` | Stores `{"version":1,"dirty":<bool>,"sermon":<sermon>}` |
| `readLibrary(storage)` | Entries from `pulpito-app:library` (`{version:1, entries:[…]}`). An entry is skipped when its `id` is not a string, its `name` is not a string, its `savedAt` is not a string, its sermon does not validate, or its id differs from `sermon.id`. The rest are sorted by `savedAt` descending, then `name` (`localeCompare(…, "pt-BR")`). Each entry is `{ id, name, savedAt, sermon }`, with a canonical sermon. |
| `libraryIds(storage)` | `readLibrary(storage).map(e => e.id)` |
| `libraryGet(storage, id)` | The entry, or `null` |
| `librarySave(storage, sermon, nowMs)` | Upserts by `sermon.id`, with `savedAt = new Date(nowMs).toISOString()`. An existing entry keeps its `name`. A new entry gets `name = sermon.title.trim() || sermon.id`, cut to 200. Returns `{ ok, created, entry }`, or `{ ok:false, error }`. |
| `libraryRename(storage, id, name)` | Trims `name`. An empty name gives `{ok:false, error:"empty-name"}`. An unknown id gives `{ok:false, error:"not-found"}`. Otherwise it cuts the name to 200, saves, and returns `{ ok:true, entry }`. |
| `libraryDelete(storage, id)` | Removes the entry, or returns `{ok:false, error:"not-found"}`. Session data is removed separately, by the UI (8.7). |

### 4.10 Colors, theme, fonts

- `normalizeHex(v)` accepts only strings matching `/^#([0-9a-f]{3}|[0-9a-f]{6})$/i` and returns lowercase 6-digit hex. Anything else gives `null`.
  - Vectors: `"#E3B35B"` gives `"#e3b35b"`; `"#abc"` gives `"#aabbcc"`; `"e3b35b"`, `"#e3b35"`, `"red"`, `"#e3b35b;"`, `"url(x)"` and `42` give `null`.
- `relativeLuminance(hex)` uses the WCAG 2.0 formula: channel `c/255`; when that is `<= 0.03928` it is `c/12.92`, otherwise `((c+0.055)/1.055)^2.4`; then `0.2126 R + 0.7152 G + 0.0722 B`.
- `contrastRatio(a, b)` is `(Lmax + 0.05) / (Lmin + 0.05)`.
  - Vectors (2 decimals): `#e3b35b` against `#0e0f11` is 9.92; `#55554f` against `#0e0f11` is 2.56; `#000000` against `#ffffff` is 21.00.
- `adjustAccent(hex, theme)`:
  - Uses `base = normalizeHex(hex) || "#e3b35b"` and the backgrounds `THEME_COLORS[theme].bg` and `.panel`.
  - The target is white (255) for `"dark"` and black (0) for `"light"`.
  - For `s = 0…100` with `t = s/100`: each channel is `Math.round(c*(1-t) + target*t)`. Return the first candidate whose `contrastRatio` against **both** backgrounds is at least 4.5. `s = 0` is the color unchanged.
  - Vectors:

| Input | `dark` | `light` |
|---|---|---|
| `#e3b35b` | `#e3b35b` | `#886b37` |
| `#6ea8fe` | `#6ea8fe` | `#4a71aa` |
| `#5cc08a` | `#5cc08a` | `#3c7d5a` |
| `#f08a6c` | `#f08a6c` | `#a35e49` |
| `#b59cf0` | `#b59cf0` | `#77679e` |
| `#000000` | `#808080` | `#000000` |
| `#ffffff` | `#ffffff` | `#707070` |
| `#ffff00` | `#ffff00` | `#737300` |
| `#0000ff` | `#6e6eff` | `#0000ff` |

- `effectiveAccent(settings, theme)` is `adjustAccent(settings.accent, theme)`.
- `resolveTheme(setting, prefersDark)`: `"light"` and `"dark"` map to themselves. Anything else gives `prefersDark ? "dark" : "light"`.
- `accentPresetId(hex)` returns the preset id whose hex equals `normalizeHex(hex)`, otherwise `"custom"`.
- `fontById(id)` returns the `FONTS` entry, or `FONTS[0]`.

The fonts are system-installed families only (no web fonts). Each entry is `{ id, label, sermon, reading }`:

| `id` | `label` | `sermon` stack | `reading` stack |
|---|---|---|---|
| `padrao` | `Padrão (sistema + Iowan)` | `-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Inter, Roboto, sans-serif` | `"Iowan Old Style", "Palatino", Georgia, serif` |
| `charter` | `Charter (serifada)` | `Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif` | same as `sermon` |
| `georgia` | `Georgia (serifada)` | `Georgia, "Times New Roman", Times, "Noto Serif", serif` | same |
| `humanista` | `Humanista (sem serifa)` | `Seravek, "Gill Sans Nova", Ubuntu, Calibri, "DejaVu Sans", "Noto Sans", sans-serif` | same |
| `verdana` | `Verdana (sem serifa, larga)` | `Verdana, Geneva, Tahoma, "DejaVu Sans", "Noto Sans", sans-serif` | same |

The `padrao` strings are exactly the current CSS stacks, so the default is pixel-identical. Every stack ends in a generic family (`serif` or `sans-serif`) and contains no `url(`.

### 4.11 Prompt

- `buildPrompt(options = {})` returns the template from section 11 as a string.
  - `options.totalMinutes` is used only when `Number.isInteger(x) && x >= 1 && x <= 240`. Any other value behaves like no total.
  - The function is deterministic: the same input gives the same output.
- `parseDurationInput(str)`: see 4.7.

### 4.12 Editor helpers

- `moveItem(array, from, to)` returns a moved copy. If either index is not an integer within `[0, len-1]`, it returns an unchanged copy.
  - Vectors with `["a","b","c","d"]`:
    - `(0, 2)` gives `["b","c","a","d"]`;
    - `(3, 0)` gives `["d","a","b","c"]`;
    - `(1, 1)` and `(5, 0)` give an unchanged copy.
- `moveSlide(slides, from, to)` keeps the cover fixed.
  - If `from < 1` or `from >= len`, it returns an unchanged copy.
  - `to` is clamped to `[1, len-1]`, then `moveItem` applies.
  - Vectors: `[C,a,b,c]` with `(3, 0)` gives `[C,c,a,b]`; `(0, 2)` gives an unchanged copy.
- `createEmptySlide(type)`:
  - `"item"` gives `{type:"item", label:"", title:"", points:[]}`;
  - `"reading"` gives `{type:"reading", label:"", title:""}`;
  - anything else gives the item slide.
- `changeSlideType(slide, type)`:
  - From item to reading: `points` is dropped; `label`, `title`, `minutes` and `details` are kept.
  - From reading to item: `points: []` is added.
  - The same type, `"cover"`, a cover input or an unknown type returns an unchanged copy.
- `blockToEditor(block)` returns `{ label, kind, value }`:
  - `items` becomes `items.join("\n")`;
  - `text` becomes `text`;
  - `paragraphs` becomes `paragraphs.join("\n\n")`.
- `editorToBlock({label, kind, value})`:
  - `label` defaults to `""`. In `value`, `\r\n` and `\r` become `\n`.
  - `items`: split on `\n`, trim each line and drop empty lines.
  - `text`: the value as is.
  - `paragraphs`: split on `/\n[ \t]*\n/`, trim each part and drop empty parts.
  - An unknown kind is treated as `text`.
  - Limits: the label is cut to 200 characters, `text` and each entry to 10000, and at most 100 entries are kept, so the result always validates.
  - Vectors:
    - `{label:"L",kind:"items",value:"a\n\n b \r\nc"}` gives `{label:"L",items:["a","b","c"]}`.
    - `{kind:"paragraphs",value:"p1 linha\ncont\n\n\n p2 "}` gives `{label:"",paragraphs:["p1 linha\ncont","p2"]}`.
    - `{label:"X",kind:"text",value:"um\r\ndois"}` gives `{label:"X",text:"um\ndois"}`.
  - The round trip `editorToBlock(blockToEditor(b))` deep-equals `b` for canonical blocks whose entries are trimmed and non-empty, with no `\n` in items and no blank line in paragraphs. The example sermon's blocks all qualify.
- `slideHasContent(slide)` is true when any of these holds: `label.trim()`, `title.trim()`, `minutes > 0`, some `point.trim()`, or a non-empty `details`.
- `blockHasContent(block)` is true when `label.trim()` is non-empty, or `blockToEditor(block).value.trim()` is non-empty.

### 4.13 Complete export list (tests assert that each name is defined)

`SCHEMA_VERSION, EXAMPLE_ID, LIMITS, STORAGE_KEYS, DEFAULT_SETTINGS, THEME_COLORS, MIN_CONTRAST, ACCENT_PRESETS, FONTS, PROMPT_EXAMPLE, parseJson, extractJson, readSermonText, validateSermon, serializeSermon, exportFilename, sermonsEqual, isExampleSermon, slugify, uniqueId, resolveIdCollision, createEmptySermon, forkSermon, tokenizeInline, parseVerses, normalizeStoredVerses, parseVerseLines, formatVerseLines, formatClock, formatMinutes, estimatedMinutes, slideLabelLine, coverLabelLine, itemTimerState, parseMinutesInput, parseDurationInput, formatDateTimeBR, createSession, normalizeSession, sessionStart, sessionGo, sessionTogglePause, sessionReset, sessionElapsed, sessionSlideElapsed, createMemoryStorage, sessionKey, readingKey, readSession, writeSession, readReadingOverride, hasReadingOverride, writeReadingOverride, removeReadingOverride, applyReadingOverride, syncReadingOverride, removeSermonData, normalizeSettings, readSettings, writeSettings, readWorkingCopy, writeWorkingCopy, readLibrary, libraryIds, libraryGet, librarySave, libraryRename, libraryDelete, normalizeHex, relativeLuminance, contrastRatio, adjustAccent, effectiveAccent, resolveTheme, accentPresetId, fontById, buildPrompt, moveItem, moveSlide, createEmptySlide, changeSlideType, blockToEditor, editorToBlock, slideHasContent, blockHasContent`

---

## 5. Persistence contract

### 5.1 Keys

| Key | Value | Written when | Failure handling |
|---|---|---|---|
| `pulpito:<id>` | session `{"i","started","acc","runSince","mark","sAcc","pinned"}` (1.3, 4.8) | every session change, as today | silent (R-8.6) |
| `pulpito:<id>:leitura` | `[{"n":int,"text":string}]`. The legacy `[{"n","t"}]` is still read. | reading paste saved (R-4.3.5), and kept in sync (5.3) | silent |
| `pulpito-app:settings` | `{"theme","accent","font"}` | each appearance change | silent: the change applies for the current page only |
| `pulpito-app:current` | `{"version":1,"dirty":bool,"sermon":Sermon}`, the **working copy** | every editor change, paste save, activation and fork | `#editorStatus` warning (8.5) |
| `pulpito-app:library` | `{"version":1,"entries":[{"id","name","savedAt","sermon"}]}` | save, rename, delete | status message (8.7) |

**No collisions.** Every app-level key starts with `pulpito-app:`, whose 8th character is `-`. Every session key starts with `pulpito:`, whose 8th character is `:`. So no `pulpito:<anything>` key can ever equal an app key. Sermon ids are untrusted: they always pass through `slugify`, so they match `^[a-z0-9]+(-[a-z0-9]+)*$` and are 64 characters or fewer. They contain no `:`, so `pulpito:<a>:leitura` can never equal `pulpito:<b>`.

### 5.2 Working copy (single source of truth for the presented and edited sermon)

- The presenter, the editor and the export all read the working copy. Every editor input updates it in memory and immediately writes `pulpito-app:current`. Switching views therefore never loses data, and a reload restores it (N-12.1).
- `dirty` is `true` after any editor change and after a fork. It becomes `false` after "Salvar na biblioteca", after "Salvar JSON" and on activation of another sermon. A reading paste does **not** set `dirty`, because its text is also kept under `pulpito:<id>:leitura`.
- **Boot sequence:**
  1. Storage is `localStorage` if a `getItem` probe does not throw. Otherwise it is `createMemoryStorage()`, and `storageAvailable` is set to `false`.
  2. The example is `validateSermon(JSON.parse(#example-sermon.textContent)).sermon`.
  3. The working copy is `readWorkingCopy(storage)`.
     - If the key is **absent**, the working copy is `{sermon: example, dirty: false}`, and it is written.
     - If the key is present but invalid, the example is used **without** writing, so a damaged value stays for recovery.
  4. `sermon = applyReadingOverride(storage, sermon)`, then `syncReadingOverride`.
  5. `session = readSession(storage, id, slides.length)`.
  6. The R-7.6 pinned-panel restore rule.
  7. Route.
- **Activation** (load from the library, import, load the example, new sermon):
  1. If `dirty`, ask `confirm(MSG_UNSAVED)` (6.6). If the user cancels, nothing changes.
  2. If the id was just produced by `uniqueId` in this action (new sermon, fork, `id-renamed`), call `removeSermonData(storage, newId)`, so leftover data from an older sermon is never inherited.
  3. `sermon = applyReadingOverride(storage, sermon)`.
  4. Write the working copy with `dirty: false`.
  5. `syncReadingOverride(storage, sermon)`.
  6. `session = readSession(storage, sermon.id, sermon.slides.length)`. The session of a library sermon resumes where it was.
  7. Recompute `panel-open` with the R-7.6 boot rule.
- **Editing during a session:** the session index is re-clamped with `normalizeSession(session, slides.length)` on every render. `sAcc` stays keyed by index (the R-8.3 shape). Reordering slides mid-session does not move their accumulated times (documented limitation).

### 5.3 Reading text: paste and editor stay in sync (no stale override)

1. **Paste save** (R-4.3.5): set `working.sermon.reading.verses = parseVerses(text)` (when non-empty), write the working copy (with `dirty` unchanged), and `writeReadingOverride(storage, id, verses)`.
2. **Editor change to the verses** (the `#edVerses` field): update the working copy, then call `syncReadingOverride`. An existing override is rewritten with the new verses, or removed when they become empty. It can therefore never hide an edit.
3. **Activation** (5.2): if the incoming verses are empty, a stored override fills them in. Examples: the example sermon after a paste, and a migrated `file://` session from the original app with legacy `{n,t}`. If the incoming verses are non-empty, they win, and `syncReadingOverride` rewrites any existing override to match.
4. **Reset** (R-8.5) only rewrites `pulpito:<id>`. The pasted text stays.

### 5.4 What export includes

`serializeSermon(working.sermon)`: the whole canonical working copy, including the verses currently shown on the reading slide. It does **not** include the session, settings, library names or `dirty`. The filename is `exportFilename(sermon)`. The example exports as `sem-area-vip-na-casa-do-rei.json`, and before any paste its content is byte-identical to `examples/sermao-exemplo.json`.

### 5.5 Storage unavailable or full (R-8.6)

- Every storage call goes through the core functions, which never throw. The app never crashes because of storage.
- When `storageAvailable` is `false`, `#storageUnavailable` (library view) and `#editorStorageUnavailable` (editor view) are visible, with the text `MSG_STORAGE_UNAVAILABLE` (6.6). Otherwise they are hidden.
- A failed library write shows `MSG_LIBRARY_SAVE_FAILED`. A failed working-copy write shows `MSG_WORKING_SAVE_FAILED` in `#editorStatus`, and the message stays until the next successful write. Session and settings write failures are silent.

---

## 6. UI/DOM contract

### 6.1 Routes and views (hash routes)

| Hash | `body[data-view]` | Container | `h1` (id, text) | `document.title` |
|---|---|---|---|---|
| `""`, `#`, `#/` or anything unknown | `presenter` | presenter elements | — | `Auxiliar de púlpito` |
| `#/prompt` | `prompt` | `section#view-prompt` | `#promptHeading` `Gerar slides com IA` | `Gerar slides com IA · Auxiliar de púlpito` |
| `#/editar` | `editor` | `section#view-editor` | `#editorHeading` `Editar sermão` | `Editar sermão · Auxiliar de púlpito` |
| `#/novo` | `new` | `section#view-new` | `#newHeading` `Novo sermão` | `Novo sermão · Auxiliar de púlpito` |
| `#/biblioteca` | `library` | `section#view-library` | `#libraryHeading` `Sermões salvos` | `Sermões salvos · Auxiliar de púlpito` |
| `#/aparencia` | `appearance` | `section#view-appearance` | `#appearanceHeading` `Aparência` | `Aparência · Auxiliar de púlpito` |

- Each view is `<section class="view" id="view-…" aria-labelledby="<h1 id>">`, and every view except the active one has the `hidden` attribute.
- On a non-presenter route, the CSS rule `body:not([data-view="presenter"])` hides `.top`, `.zone`, `.stage`, `.scrim`, `.panel` and `.progress` with `display: none`.
- Each `h1` has `tabindex="-1"`. Entering a view scrolls it to the top and focuses its `h1`.
- Each view starts with `a.voltar` (`href="#/"`, text `← Voltar à apresentação`).
- Navigation uses `hashchange`, so the browser back button works. Opening `index.html#/prompt` directly shows that view (README deep link).

### 6.2 Presenter: kept as is, plus these additions

- **Cover**, in order inside `section.slide.capa`:
  1. `p.exemplo#exampleBadge` with text `Sermão de exemplo`. Present only when `isExampleSermon(working.sermon)`.
  2. `div.rotulo` with `coverLabelLine(sermon)`. The passage prefix is dropped when the passage is empty.
  3. `h1.titulo` with the title (`textContent`).
  4. `button.start#btnStart` with `Start` or `Continuar` (R-4.1.3). It has the `disabled` attribute when the sermon has no slides besides the cover. Start does nothing in that case (`sessionStart` with `slideCount <= 1`).
  5. Only in that no-slides case: `p.vazio#noSlidesMsg` with `Este sermão ainda não tem slides. Use “Editar” para adicioná-los.`
  6. `div.aux` containing `#btnReset` (when started). Unchanged.
  7. `nav.aux.nav#coverNav` (`aria-label="Mais opções"`), always present, with these links in order:
     - `a#linkEdit` `Editar` (`#/editar`)
     - `a#linkNew` `Novo sermão` (`#/novo`)
     - `a#linkPrompt` `Gerar com IA` (`#/prompt`)
     - `a#linkLibrary` `Sermões salvos` (`#/biblioteca`)
     - `a#linkAppearance` `Aparência` (`#/aparencia`)
  8. `div.dica`, unchanged.
- **Reading slide with an empty `version`:**
  - The message is `O texto ainda não foi inserido.` and the button is `Colar texto`.
  - With a version, the strings are unchanged: `O texto da <v> ainda não foi inserido.` / `Colar texto <v>`.
  - Everything else is unchanged.
- **Everything else in 1.2, 1.5 and 1.6 is kept exactly**, except that all text comes from `textContent` and DOM nodes, and that the keyboard and touch scoping in 6.5 applies. This covers ids, classes, titles, strings, body classes, the pinning, panel, scrim, zones, counter and bar, the 250 ms tick and the R-5 classes.
- **Counter and bar with only a cover:** `#count` is `""` and `#bar` has width `0%`. Never `NaN` or `Infinity`.

### 6.3 New views: elements, accessible names, exact strings

`<label for>` gives accessible names unless an `aria-label` is listed. Tests should prefer `getByRole(role, { name })` and `getByLabel(text)`. Ids are stable for tests too.

**`#view-prompt`**
- `p#promptIntro`: `Use qualquer chatbot de IA para transformar o seu sermão em slides: copie o prompt abaixo, cole no chatbot e, logo depois, cole o texto do seu sermão (ou anexe o arquivo, se o chatbot permitir). Depois, cole aqui a resposta do chatbot.`
- `p#promptPrivacy`: `Este app não envia o seu sermão para lugar nenhum. O texto só vai para o chatbot que você escolher, quando você mesmo colar lá.`
- `h2` `1. Copie o prompt`
- `input#promptMinutes`:
  - label `Duração total desejada, em minutos (opcional)`;
  - attributes `type="number" min="1" max="240" step="1" inputmode="numeric"`.
- `p#promptMinutesHint` (`aria-live="polite"`) shows one of three texts:
  - empty input: `Deixe em branco para o chatbot estimar o tempo de cada slide.`
  - invalid input: `Use um número inteiro de 1 a 240, ou deixe em branco.`
  - valid input: `O chatbot vai distribuir <N> minutos entre os slides.`
- `textarea#promptText`:
  - label `Prompt`, `readonly`;
  - its value is always `buildPrompt({ totalMinutes: parseDurationInput(#promptMinutes.value) })` and updates on every `input` event.
- `button#btnCopyPrompt` `Copiar prompt`. It writes the textarea value with `navigator.clipboard.writeText`. On rejection or absence it uses `select()` plus `document.execCommand("copy")`.
- `p#promptCopyStatus` (`role="status"`) shows the result:
  - success: `Prompt copiado. Cole no chatbot e, logo depois, o texto do seu sermão (ou anexe o arquivo).`
  - failure: `Não foi possível copiar automaticamente. O prompt foi selecionado: copie-o manualmente.` The textarea is left focused and fully selected.
- `h2` `2. Cole a resposta do chatbot`
- `textarea#jsonInput`: label `Resposta do chatbot (JSON)`, attributes `spellcheck="false" autocapitalize="off" autocomplete="off"`.
- `button#btnLoadJson` `Gerar slides`. It runs the import pipeline (8.3) and renders into `#jsonResult` (6.7). The textarea content is kept.
- `p#promptFileHint`: the text `Também é possível abrir um arquivo .json salvo no computador em `, then the link `Sermões salvos` (`#/biblioteca`), then `.`.

**`#view-editor`**
- `p#editorExampleNotice`, visible only while the working copy is the example: `Este é o sermão de exemplo. Ao alterar qualquer campo, uma cópia sua será criada e o exemplo original continuará disponível.`
- Toolbar:
  - `button#btnEditorPresent` `Apresentar` goes to `#/`.
  - `button#btnEditorSave` `Salvar na biblioteca`.
  - `button#btnEditorExport` `Salvar JSON`.
- `p#editorStatus` (`role="status"`).
- `p#editorStorageNotice`: `Os dados ficam apenas neste navegador. Use “Salvar JSON” para guardar uma cópia segura no seu computador.`
- `p#editorStorageUnavailable` (`role="alert"`, hidden unless storage is unavailable): `MSG_STORAGE_UNAVAILABLE`.
- `fieldset#edSermon`, legend `Sermão`:
  - `input#edTitle`, label `Título do sermão`;
  - `input#edPassage`, label `Passagem bíblica`;
  - `input#edReadingRef`, label `Referência da leitura`;
  - `input#edReadingVersion`, label `Versão da Bíblia`;
  - `textarea#edVerses`, label `Texto da leitura (um versículo por linha, começando pelo número)`. Its value is `formatVerseLines(verses)` when the editor is rendered. It is followed by `p.hint` `Opcional. Se ficar vazio, o texto pode ser colado no próprio slide de leitura.`
- `h2#edSlidesHeading` `Slides`, then `ol#edSlides`.
  - First item: `li.ed-slide.ed-cover[data-index="0"]`, holding `h3` `Capa` and `p` `Mostra o título, a passagem e o tempo estimado.` It has no controls, cannot be moved and cannot be removed.
  - Each slide `k >= 1` is an `li.ed-slide[data-index="k"]` containing:
    - `div.ed-handle` (`aria-hidden="true"`, text `⠿`, CSS `touch-action: none`), the pointer drag handle;
    - `h3.ed-slide-heading` `Slide <k>`;
    - `select` with label `Tipo do slide` and options `item` (`Item do sermão`) and `reading` (`Leitura bíblica`);
    - `input` with label `Rótulo`;
    - `input` with label `Título`;
    - `input` with label `Minutos previstos` (`type="number" min="0" max="600" step="0.5" inputmode="decimal"`); an empty value means no minutes;
    - on items only, `fieldset` with legend `Lembretes (até 3)`, containing:
      - `ul.ed-points`, where each `li` holds an `input` with `aria-label="Lembrete <j>"` and buttons `↑`, `↓` and `✕` with `aria-label`s `Mover lembrete <j> para cima`, `Mover lembrete <j> para baixo` and `Remover lembrete <j>`;
      - `button.ed-add-point` `Adicionar lembrete`, which appends `""` and focuses the new input;
    - `fieldset` with legend `Detalhes (painel lateral)`, containing:
      - `ol.ed-blocks`, where each `li.ed-block` holds an `input` with label `Título do bloco`, a `select` with label `Formato` (options `items` `Lista (um item por linha)`, `text` `Parágrafo` and `paragraphs` `Parágrafos (separe com uma linha em branco)`), a `textarea` with label `Conteúdo`, and buttons `↑`, `↓` and `✕` with `aria-label`s `Mover bloco <j> para cima`, `Mover bloco <j> para baixo` and `Remover bloco <j>`;
      - `button.ed-add-block` `Adicionar bloco`, which appends `{label:"", text:""}` and focuses its label input;
    - slide actions: `button.ed-up` (`↑`, `aria-label="Mover slide <k> para cima"`, disabled for k=1), `button.ed-down` (`↓`, `aria-label="Mover slide <k> para baixo"`, disabled on the last slide) and `button.ed-remove` (`✕`, `aria-label="Remover slide <k>"`).
  - Field ids follow `ed-s<k>-type`, `ed-s<k>-label`, `ed-s<k>-title`, `ed-s<k>-minutes`, `ed-s<k>-p<j>`, `ed-s<k>-b<j>-label`, `ed-s<k>-b<j>-kind` and `ed-s<k>-b<j>-value`, with `j` 1-based. Ids change after a reorder, so tests should scope by the `li` and use labels.
- `button#btnAddSlide` `Adicionar slide` appends `createEmptySlide("item")`, then focuses and scrolls to its `Título` input.
- `div#editorLive` (`aria-live="polite"`, visually hidden with `.sr-only`) receives `Slide movido para a posição <k>.` after every slide move.

**`#view-new`**
- `p` `Comece pelo título. Depois você poderá adicionar os slides no editor.`
- `form#newSermonForm` (`novalidate`), containing:
  - `input#newTitle`, label `Título do sermão`, `maxlength="300"`;
  - `p#newTitleError` (`role="alert"`), empty except on error: `Informe o título do sermão.`;
  - `button#btnCreateSermon` (`type="submit"`) `Criar sermão`;
  - `a` `Cancelar` (`#/`).

**`#view-library`**
- `div#storageNotice` (`role="note"`), always visible: `Atenção: os sermões salvos aqui ficam guardados apenas neste navegador, neste aparelho. Eles não são permanentes: limpar os dados de navegação, usar uma janela privada (anônima) ou trocar de navegador ou de aparelho pode apagá-los. Para não perder nada, use “Salvar JSON no computador” e guarde os arquivos em uma pasta fácil de encontrar.`
- `p#storageUnavailable` (`role="alert"`, hidden unless storage is unavailable): `MSG_STORAGE_UNAVAILABLE`.
- `h2` `Sermão atual`, then `p#libCurrent`, which contains:
  - `span#libCurrentTitle` with the title;
  - `span#libCurrentExample` `Sermão de exemplo`, hidden unless the working copy is the example;
  - `span#libCurrentDirty` `Alterações não salvas`, hidden unless `dirty`.
- Buttons and links:
  - `button#btnLibSave` `Salvar na biblioteca`;
  - `button#btnLibExport` `Salvar JSON no computador`;
  - `button#btnLibOpen` `Abrir arquivo JSON`, which clicks `input#fileInput` (`type="file" accept=".json,application/json"`, `hidden`);
  - `button#btnLoadExample` `Carregar sermão de exemplo`;
  - `a#libNew` `Novo sermão` (`#/novo`).
- `div#libraryStatus` (`role="status"`) and `div#libraryImportResult` (6.7, for opened files).
- `h2` `Biblioteca`, then:
  - `p#libraryEmpty` `Nenhum sermão salvo ainda.`, shown only when the list is empty;
  - `ul#libraryList`, one `li.lib-item[data-id="<id>"]` per entry, in `readLibrary` order. Each item contains:
    - `span.lib-name` with the name;
    - `span.lib-meta`, which is `<passage> · salvo em <formatDateTimeBR(savedAt)>`, or `salvo em …` when the passage is empty;
    - `span.lib-current` `(atual)`, when the id is the working copy's;
    - buttons `Abrir`, `Renomear` and `Excluir`, with `aria-label`s `Abrir <name>`, `Renomear <name>` and `Excluir <name>`.

**`#view-appearance`**
- `fieldset#themeGroup`, legend `Tema`: radios `name="theme"` with values `system` (`Seguir o sistema`), `light` (`Claro`) and `dark` (`Escuro`).
- `fieldset#accentGroup`, legend `Cor de destaque`:
  - one radio `name="accent"` per preset, with value = preset `id` and label = preset `label`, each label holding a `span.swatch` colored with that preset's hex;
  - a radio with value `custom` and label `Personalizada`;
  - `input#accentCustom` (`type="color"`, `aria-label="Escolher a cor personalizada"`).
  - The radio checked is `accentPresetId(settings.accent)`.
  - Choosing a preset stores its hex. Changing `#accentCustom` (`input` event) stores its value and checks `custom`. Checking `custom` stores `#accentCustom.value`.
- `p#accentNote` (`aria-live="polite"`):
  - when the effective accent differs from the stored one: `Para manter a leitura no tema <claro|escuro>, a cor exibida foi ajustada para <effective>.`
  - otherwise empty.
- `fieldset#fontGroup`, legend `Fonte do sermão`: one radio `name="font"` per `FONTS` entry (value = `id`, label = `label`), with each label's `font-family` set to that entry's `sermon` stack.
- `div#fontPreview` (`aria-label="Pré-visualização da fonte"`) uses the live CSS variables. It contains:
  - `div.rotulo` `Exemplo · 3 min`;
  - `p.preview-title` `A misericórdia triunfa sobre o juízo`;
  - `ul.topicos` with `li` `Falar e agir diante do Juiz`;
  - `p.preview-reading`, in `--font-reading`: `sup` `1`, then `Exemplo do texto bíblico na fonte escolhida. `, then `sup` `2`, then `Ajuste até ficar confortável de ler no púlpito.`
- `p` `As escolhas são salvas automaticamente neste navegador.`
- Every change applies immediately (6.4) and is saved immediately.

### 6.4 Attributes and CSS custom properties

- On `<html>`:
  - `data-theme` is `dark` or `light` (effective);
  - `data-theme-setting` is `system`, `light` or `dark`;
  - `data-font` is the font id;
  - the inline style sets `--accent` (effective, lowercase `#rrggbb`), `--font-sermon` and `--font-reading`.
- With `system`, a `matchMedia("(prefers-color-scheme: dark)")` change re-applies the theme live.
- `meta[name="theme-color"]` content is `THEME_COLORS[theme].themeColor`.
- `<body data-view>`: see 6.1.
- CSS variables are declared in `:root` (dark values = today's values) and overridden in `:root[data-theme="light"]`. See section 7.
- Tests may read `getComputedStyle(document.documentElement).getPropertyValue("--accent").trim()`, as well as `--bg`, `--fg`, `--panel`, `--font-sermon` and `--font-reading`.

### 6.5 Keyboard and touch scoping (R-6.2, R-6.3 refinements)

- **The keydown shortcuts run only when all of these hold:**
  - `body.dataset.view === "presenter"`;
  - the event target is not inside `input`, `textarea`, `select` or `[contenteditable]`;
  - neither `ctrlKey`, `metaKey` nor `altKey` is pressed.
  - In addition, `Enter` on an `a[href]` target is ignored by the app, so the link activates natively.
- **The touch swipe** runs only in the presenter view. It also ignores touches that start inside `.panel`, `textarea`, `input` or `select`.

### 6.6 Dialogs and messages (exact strings)

Native `confirm()` and `prompt()` are used because they are accessible, need no new UI and are easy to drive with Playwright `page.on("dialog")`.

| Name | Where | Text |
|---|---|---|
| `MSG_UNSAVED` | `confirm`, before any activation while `dirty` | `O sermão atual (“<title>”) tem alterações que não foram salvas na biblioteca nem exportadas. Se continuar, elas serão perdidas. Continuar?` |
| `MSG_DELETE_ENTRY` | `confirm` | `Excluir “<name>” da biblioteca? Esta ação não pode ser desfeita.` |
| `MSG_RENAME` | `prompt`, defaulting to the current name | `Novo nome para “<name>”:` |
| `MSG_REMOVE_SLIDE` | `confirm`, only if `slideHasContent` | `Remover o slide <k> (“<title>”)? O conteúdo dele será perdido.`, or `Remover o slide <k>? O conteúdo dele será perdido.` when the title is empty |
| `MSG_REMOVE_BLOCK` | `confirm`, only if `blockHasContent` | `Remover o bloco “<label>”?`, or `Remover este bloco?` when the label is empty |
| `MSG_TYPE_TO_READING` | `confirm`, when switching to reading with any non-empty point | `Mudar para leitura bíblica remove os lembretes deste slide. Continuar?` |
| `MSG_STORAGE_UNAVAILABLE` | 5.5 | `O armazenamento deste navegador está indisponível (por exemplo, em uma janela privada). Nada será guardado depois que a página for fechada: use “Salvar JSON” para não perder o trabalho.` |
| `MSG_LIBRARY_SAVE_FAILED` | status | `Não foi possível salvar na biblioteca: o armazenamento do navegador está cheio ou indisponível. Use “Salvar JSON” para guardar um arquivo.` |
| `MSG_WORKING_SAVE_FAILED` | `#editorStatus` | `Atenção: não foi possível guardar as alterações neste navegador. Use “Salvar JSON” para não perder o trabalho.` |
| saved | status | `Sermão salvo na biblioteca.` |
| example not saved | status | `O sermão de exemplo está sempre disponível e não precisa ser salvo. Edite-o para criar a sua cópia.` |
| exported | status | `Arquivo “<filename>” gerado para download.` |
| renamed / empty name | `#libraryStatus` | `Nome alterado.` / `O nome não pode ficar vazio.` |
| deleted | `#libraryStatus` | `“<name>” foi excluído da biblioteca.` |
| fork | `#editorStatus` | `Uma cópia do exemplo foi criada para você editar. O exemplo original continua disponível em “Sermões salvos”.` |

"status" means the status element of the view where the action happened: `#editorStatus` or `#libraryStatus`.

### 6.7 Import result component (`#jsonResult`, `#libraryImportResult`)

- The container has `aria-live="polite"` and `data-state`, which is one of `""`, `error`, `success` or `cancelled`.
- **Error:**
  - `p.import-summary`: `Não foi possível carregar o sermão. Corrija os itens abaixo e tente de novo.`
  - `ul.import-issues.errors`: one `li` per error message, in order. At most 50; then a final `li` `… e mais <n> erros.`
- **Success:**
  - `p.import-summary`: `Sermão “<title>” carregado com <n> slides.`, where `n = slides.length - 1`. Use `1 slide.` for one.
  - If there are warnings: `p.import-warnings-title` `Avisos:` and `ul.import-issues.warnings`, with the same 50 cap and `… e mais <n> avisos.`
  - Then `button.import-go` `Ir para a apresentação` (goes to `#/`).
- **Cancelled** (`MSG_UNSAVED` dismissed): `p.import-summary` `Carregamento cancelado.`
- All text is set with `textContent`. Issue messages are shown verbatim.

---

## 7. Minimal-visual-change policy

The current UI is the reference. **In the dark theme with default settings, the presenter must render exactly as today.**

### 7.1 Every hard-coded color becomes a variable

Each dark value below equals today's literal value.

| Variable | Dark (`:root`) | Light (`:root[data-theme="light"]`) | Used by |
|---|---|---|---|
| `--bg` | `#0e0f11` | `#f7f5f0` | `html, body` background; `.start` text |
| `--fg` | `#f2f0ea` | `#1b1a17` | body text; `.start` and `.ok` background |
| `--muted` | `#8b8a86` | `#63625c` | `.count`, labels, secondary text |
| `--faint` | `#2a2b2f` | `#e2dfd7` | borders, progress track |
| `--accent` | `#e3b35b` | set inline (adjusted, e.g. `#886b37`) | labels, bullets, `h3`, `sup`, bar |
| `--panel` | `#16171a` | `#ffffff` | panel, textareas |
| `--fg-2` | `#c9c7c0` | `#3b3934` | `.topicos li` |
| `--reading-fg` | `#e7e4db` | `#26241f` | `.texto` |
| `--panel-fg` | `#d9d6ce` | `#34322d` | `.panel-body` |
| `--hint` | `#55554f` | `#6b6a63` | `.dica`, `.editar-txt` |
| `--kbd-border` | `#3a3b40` | `#c9c6bd` | `kbd` |
| `--scrim` | `rgba(0,0,0,.35)` | `rgba(0,0,0,.25)` | `.scrim` |
| `--warn-bg` / `--warn-fg` | `#f5c518` / `#111` | same | `.slide-timer.warn` |
| `--over-bg` / `--over-fg` | `#e5383b` / `#fff` | same | `.slide-timer.over` |
| `--font-sermon` | `padrao.sermon` (the current body stack) | — | `.stage`, `.panel` |
| `--font-reading` | `padrao.reading` (the current `.texto` stack) | — | `.texto`, `.preview-reading` |

Kept literally: the `.texto sup` font (`-apple-system, sans-serif`) and the paste textarea font (`17px/1.5 Georgia, serif`).

Light-theme contrast against `--bg` and `--panel`: `--fg` 15.97 and 17.40, `--muted` 5.62 and 6.12, `--fg-2` 10.59 and 11.53, `--reading-fg` 14.23 and 15.50, `--panel-fg` 11.75 and 12.80, `--hint` 4.98 and 5.43. The timer colors keep 11.58:1 (warn) and 4.23:1 (over, large bold text, so the 3:1 large-text target applies).

### 7.2 Computed-style oracle (dark, default settings)

Tests compare these after loading the example. Font lists are compared after splitting on commas, trimming and removing quotes.

| Element | Property | Value |
|---|---|---|
| `body` | `background-color` / `color` | `rgb(14, 15, 17)` / `rgb(242, 240, 234)` |
| `body` | `font-family` | `[-apple-system, BlinkMacSystemFont, SF Pro Display, Segoe UI, Inter, Roboto, sans-serif]` |
| cover `.titulo` | `font-family` / `font-weight` | same list / `700` |
| `.rotulo` | `color` | `rgb(227, 179, 91)` |
| `.topicos li` | `color` | `rgb(201, 199, 192)` |
| `#count` | `color` | `rgb(139, 138, 134)` |
| `.panel` | `background-color` / `border-left-color` | `rgb(22, 23, 26)` / `rgb(42, 43, 47)` |
| `.panel-body` | `color` | `rgb(217, 214, 206)` |
| `.panel-body h3` | `color` | `rgb(227, 179, 91)` |
| `.dica` | `color` | `rgb(85, 85, 79)` |
| `kbd` | `border-top-color` | `rgb(58, 59, 64)` |
| `.texto` | `color` / `font-family` | `rgb(231, 228, 219)` / `[Iowan Old Style, Palatino, Georgia, serif]` |
| `.slide-timer.warn` | `background-color` / `b` color | `rgb(245, 197, 24)` / `rgb(17, 17, 17)` |
| `.slide-timer.over` | `background-color` / `b` color | `rgb(229, 56, 59)` / `rgb(255, 255, 255)` |
| `.scrim` | `background-color` | `rgba(0, 0, 0, 0.35)` |
| `.progress` / `#bar` | `background-color` | `rgb(42, 43, 47)` / `rgb(227, 179, 91)` |
| `.start` | `background-color` / `color` | `rgb(242, 240, 234)` / `rgb(14, 15, 17)` |
| `.editar-txt` | `color` | `rgb(85, 85, 79)` |
| `meta[name=theme-color]` | `content` | `#0e0f11` |

### 7.3 Every change to the existing UI, with its justification

1. **Colors become variables and a light theme is added** (N-6). The dark values are unchanged.
2. **Fonts become variables** (N-8). The default is unchanged.
3. **Cover:**
   - the `#exampleBadge` line (N-3.2);
   - the `#coverNav` row of links, the only entry point to the new features. It is styled with the existing `.capa .aux button` rule extended to `.capa .aux a` (muted, 15px, underlined, `text-underline-offset: 3px`), plus `flex-wrap: wrap` and `row-gap: 10px` so it wraps on phones (N-15.1);
   - `#btnStart` disabled, with the `#noSlidesMsg` line, only for sermons with no slides (crash fix, N-9.8). The disabled style is `opacity: .4; cursor: default`;
   - the label line without the passage prefix when the passage is empty (generic content, N-15.2).
4. **Reading slide:** the empty-`version` wording (N-15.3).
5. **Keyboard:** shortcuts are scoped to the presenter, and Enter on links is not intercepted (N-15.4). Needed because the app now has text inputs and links.
6. **Head:** the CSP meta, the `data:` favicon and the runtime `theme-color` (N-13, N-6). Invisible.
7. **New views** are full-screen sections appended after the presenter markup. They reuse the existing tokens (pill buttons like `.vazio button`, primary buttons like `.colar .acoes .ok`, inputs like `.colar textarea`). They scroll inside themselves (`position: fixed; inset: 0; overflow-y: auto`), so `body` keeps `overflow: hidden`, and they allow text selection.
8. **Nothing else changes:** top bar, timers, item slide, reading layout, panel, pinning, scrim, zones, progress bar, animation and type sizes.

---

## 8. Feature design (decisions settled)

### 8.1 Example sermon

- The fixed id is `sermao-exemplo`. Its content is the embedded block, byte-identical to `examples/sermao-exemplo.json`. The reading text is the Bíblia Livre Para Todos (BLT); see 15.1. (Until v2.0.1 it had version `NAA` and `verses: []`.)
- **Loaded on the first visit**: the app is never empty.
- **Labeled** `Sermão de exemplo` wherever it appears: `#exampleBadge` on the cover, `#libCurrentExample` in the library and `#editorExampleNotice` in the editor.
- **Always reloadable** with `#btnLoadExample`, which goes through activation and then navigates to `#/`.
- **Editing forks it.**
  - The first editor change on the example runs `forkSermon(example, takenIds)`. With nothing taken, the new id is `sem-area-vip-na-casa-do-rei`.
  - Then it calls `removeSermonData(newId)`, applies the change and sets `dirty = true`.
  - The editor status shows the fork message, and the badge and notice disappear.
  - Opening and leaving the editor without changes does not fork.
- **Reserved id:** an import with id `sermao-exemplo` keeps that id only if it is `sermonsEqual` to a holder with that id (the built-in example or the working copy). Otherwise it is renamed (`id-renamed`).
- **Saving the example to the library is refused** with the "example not saved" message. Export is allowed. A reading paste on the example does not fork it: the text goes to `pulpito:sermao-exemplo:leitura` and comes back whenever the example is loaded.

### 8.2 Prompt generator (`#/prompt`)

- It is reached from `#linkPrompt` or a deep link.
- The prompt updates live with the duration field.
- Copy uses the Clipboard API, falling back to `execCommand`, then to manual selection, with visible `role=status` feedback (6.3).
- The page states the privacy model. No network.

### 8.3 Import pipeline (paste in `#/prompt`, file in `#/biblioteca`)

1. **Files only:**
   - `file.size > 1048576` is error `file-too-large`.
   - The file is read with `file.text()`. Failure is error `file-read`.
   - After every attempt, `input.value = ""`, so the same file can be chosen again.
2. `readSermonText(text)`. Errors are rendered (6.7) and nothing changes.
3. `holders = [example, working.sermon, ...readLibrary(storage).map(e => e.sermon)]`. Then `resolveIdCollision`, which may add an `id-renamed` warning. Chatbots often reuse ids, and this guarantees that two different sermons never share a session or library slot.
4. Activation (5.2), with the dirty confirm. Dismissing it renders `cancelled`. A renamed id gets `removeSermonData` first.
5. Render success with all warnings. The new sermon is now the working copy. It is **not** added to the library automatically, but it is safe across reloads as the working copy. The user saves it explicitly.

### 8.4 Theme

- `pulpit-boot` sets `data-theme` before `<style>` is parsed, so there is no flash.
- The default setting is `system`. The manual choice is the `#themeGroup` radios, which are saved.
- The `matchMedia` listener applies only while the setting is `system`.
- The `theme-color` meta follows the active theme.
- The toggle lives in `#/aparencia` (linked from the cover). Nothing is added to the presenter.

### 8.5 Editor (`#/editar`)

- **Model:**
  - Each input event updates the working copy in memory (forking first if it is the example).
  - It sets `dirty = true` and writes `pulpito-app:current`.
  - Changes to the verses also call `syncReadingOverride`.
  - Text inputs never re-render the list, which keeps focus and caret. Structural actions (add, remove, move, type change) re-render `#edSlides`.
- **Fields:** see 6.3.
  - Minutes go through `parseMinutesInput`; `null` deletes `minutes`.
  - A block's label, kind and value go through `editorToBlock`. Changing the kind re-reads the current textarea text with the new kind.
  - A type change uses `changeSlideType`, with `MSG_TYPE_TO_READING` first when points have content.
- **Limits:** the editor must never produce a sermon that fails `validateSermon`, because the working copy has to reload (5.2).
  - Inputs have `maxlength` equal to `LIMITS.len`: `#edTitle` 300, `#edPassage` 200, `#edReadingRef` 200, `#edReadingVersion` 50, slide `Rótulo` 200, slide `Título` 300, each point 500 and `Título do bloco` 200.
  - `editorToBlock`, `parseVerseLines` and `parseMinutesInput` clamp their results.
  - `#btnAddSlide` is disabled at 200 slides (cover included), `Adicionar lembrete` at 20 points and `Adicionar bloco` at 50 blocks.
- **Remove:** a slide or block with content asks `confirm` first. An empty one is removed directly. A point is removed without asking. After a slide is removed, focus goes to the next slide's heading (`h3`, `tabindex="-1"`), or to `#btnAddSlide`.
- **Reorder by keyboard:** the `↑` and `↓` buttons call `moveSlide`. Focus stays on the same kind of button on the moved slide, or on its other move button if that one became disabled. `#editorLive` announces the new position. Points and blocks reorder with their own `↑` and `↓` buttons (`moveItem`).
- **Reorder by drag and drop** (pointer events: mouse, touch and pen alike; no HTML5 drag and drop, which is unreliable on iOS):
  1. On `pointerdown` on `.ed-handle`: `setPointerCapture`, remember `from`, add class `ed-dragging` to the `li`.
  2. On `pointermove`: compute `to = 1 + (number of other non-cover slide cards whose vertical midpoint is above the pointer's clientY)`, and mark the insertion point by adding class `ed-drop-before` or `ed-drop-after` to the neighboring `li`. Auto-scroll the view while the pointer is within 48 px of its top or bottom edge.
  3. On `pointerup`: `moveSlide(from, to)` (a no-op when equal), re-render, announce.
  4. On `pointercancel`: abort.
  - Example: dragging slide 2's handle to just below the vertical middle of slide 4's card gives the order `[cover, 1, 3, 4, 2, 5]`.
- **During a presentation session**, the session index is clamped on render (5.2). If the slide count drops to 1, the cover shows the no-slides state.

### 8.6 New sermon (`#/novo`)

- The title comes first: an empty title shows `#newTitleError` and focuses `#newTitle`.
- Otherwise the app runs activation of `createEmptySermon(title.trim(), takenIds)`, where `takenIds` are the example, working and library ids, with the dirty confirm. Then it calls `removeSermonData(newId)`, resets the form and navigates to `#/editar`.
- The new sermon has only the cover, and the editor shows `Adicionar slide`.

### 8.7 Library (`#/biblioteca`)

- **Save** (`#btnLibSave` or `#btnEditorSave`):
  - The example is refused.
  - Otherwise `librarySave(working.sermon)` runs. This is an upsert by id, so an entry for the same sermon is overwritten and keeps its name. Then `dirty = false`, the saved message shows and the list re-renders.
  - On failure: `MSG_LIBRARY_SAVE_FAILED`, and `dirty` is unchanged.
- **Abrir:** activation of `entry.sermon` (the dirty confirm protects unsaved work), then navigate to `#/`.
- **Renomear:** `prompt(MSG_RENAME)`. Cancel does nothing. Empty gives the empty-name message. Otherwise `libraryRename`, then `Nome alterado.` It changes only the entry name, never the sermon title.
- **Excluir:** `confirm(MSG_DELETE_ENTRY)`, then `libraryDelete`.
  - If the deleted id is not the working copy's, also `removeSermonData(id)`.
  - If it is, set `working.dirty = true`, so the working copy, which is no longer saved anywhere, is protected by the confirm again.
- **Ids:** library slots are keyed by sermon id, and ids are unique across the example, the working copy and the library by construction (8.3, 8.1, 8.6).

### 8.8 Files

- **Save** (`#btnEditorExport` or `#btnLibExport`):
  1. Build `new Blob([serializeSermon(working.sermon)], { type: "application/json" })`.
  2. Create `URL.createObjectURL(blob)`.
  3. Create a temporary `<a download="<exportFilename>">`, click it, remove it, and revoke the URL after 1 s.
  4. Set `dirty = false` and show the exported message.
- **Open:** `#fileInput` (`accept=".json,application/json"`), with the 1 MiB limit and the same pipeline as paste (8.3).

### 8.9 Accent color and font

- **Accent:**
  - Presets plus a custom color. The stored value is always the user's choice. The effective color is `effectiveAccent(settings, theme)`, recomputed whenever the theme or the accent changes.
  - The WCAG target is 4.5:1 against both `--bg` and `--panel` of the active theme.
  - The dark default stays `#e3b35b`, because no adjustment is needed.
- **Font:**
  - Exactly the 5 `FONTS`, all system families with fallback stacks, so the choice works offline and sends no requests.
  - The choice applies to everything inside `#stage` and `#panel`, through `--font-sermon`, and to the reading text, through `--font-reading`. It does not apply to the top bar, timers, verse numbers, the paste textarea or the new views.
  - The live preview is `#fontPreview`, and each radio label is set in its own font.

---

## 9. Security

### 9.1 Content Security Policy (exact `content`)

`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">`

All scripts are inline, so `'unsafe-inline'` is required. There is no `'unsafe-eval'`, so `eval` and `new Function` are blocked at runtime. `default-src 'none'` blocks every fetch, XHR, font, frame and media request.

### 9.2 Rules and how tests enforce them

| Rule | Enforcement |
|---|---|
| Imported JSON is untrusted. Limits apply to text size (1,000,000 chars), file size (1 MiB), depth (32), counts and string lengths (2.2). | Unit tests for every limit. E2E with an oversized file. |
| Prototype-pollution-safe. The parser uses `defineProperty`. The normalizer builds fresh objects with **only known keys** and never uses spread, `Object.assign` or `for…in` copying from input into app objects. | Unit J20, plus validation of `__proto__`/`constructor` payloads; afterwards `({}).polluted === undefined`. |
| Ids are sanitized (`slugify`). Storage keys are built only from sanitized ids. | Unit tests for `slugify` and keys. E2E fixture `malicious.json` with a hostile id. |
| Rendering uses only `textContent`, `createTextNode` and `createElement`. | Static scan. E2E: the `malicious.json` payloads appear as literal text, `window.__xss` stays undefined, and no `img`, `script`, `iframe` or `svg` exists inside `#stage` or `#panelBody`. |
| Forbidden anywhere in `index.html`, **including comments and strings**: `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval(`, `new Function`, `srcdoc`, `javascript:`, `fetch(`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, `EventSource`, `import(`, `http://`, `https://`, `url(`, `@import`, `<iframe`, `<object`, `<embed`, `<link rel="stylesheet"`, `src=`. Also inline handler attributes matching `/<[^>]*\son[a-z]+\s*=/i`. | `test/unit/static-security.test.js` (plain text scan) |
| The core block contains no browser globals (3.1). | Static scan of the extracted block with `\b` word boundaries |
| Colors are validated with `normalizeHex` before any CSS use: `--accent`, swatches and the color input value. Font stacks come only from the `FONTS` constant; storage holds only the font id. | Unit tests for `normalizeHex` and `normalizeSettings`. E2E: settings seeded with `{"accent":"red;}</style><script>","font":"x\"}"}` give the default accent and font. |
| No external requests at all | The CSP above (static check of the exact string), plus the e2e privacy test (12.3) |
| Download filenames come from `slugify` | Unit tests for `exportFilename` |

---

## 10. Accessibility

- **Names:**
  - Every new input, select and textarea has a visible `<label for>`, or the `aria-label` listed in 6.3.
  - Radio groups are `fieldset` elements with a `legend`.
  - Icon buttons (`↑`, `↓`, `✕`) have `aria-label`s.
  - Library row buttons include the entry name in their names.
- **Focus order and visibility:**
  - DOM order is reading order.
  - Entering a view focuses its `h1`. Adding a slide, point or block focuses the new field. Moves and removals follow 8.5.
  - New views use `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }`.
  - `outline: none` is never used. The presenter keeps the browser's default focus ring.
- **Keyboard:**
  - Every new control is a native `button`, `a`, `input`, `select` or `textarea`.
  - Drag and drop has the `↑`/`↓` button alternative.
  - Shortcuts are scoped (6.5), so typing never triggers them.
- **Live regions:**
  - `role="status"` or `aria-live="polite"`: `#promptMinutesHint`, `#promptCopyStatus`, `#jsonResult`, `#libraryImportResult`, `#libraryStatus`, `#editorStatus`, `#editorLive` and `#accentNote`.
  - `role="alert"`: `#newTitleError`, `#storageUnavailable` and `#editorStorageUnavailable`.
- **Contrast:**
  - New UI text in both themes is at least 4.5:1, or 3:1 for text of 24px or more (or bold text of 18.66px or more). The light palette in 7.1 meets this.
  - The accent is adjusted to at least 4.5:1 against both backgrounds of each theme.
  - The existing dark `--hint` (#55554f, 2.56:1) stays as it is, under the minimal-change rule (see 13.2).
- **Touch:** new buttons and inputs are at least 44 px tall on screens narrower than 768 px.
- **Kept as they are, by requirement:** `lang="pt-BR"` and `user-scalable=no` (R-9.4); see 13.2.

---

## 11. The prompt (`buildPrompt`)

### 11.1 Template

It is plain text, with lines separated by `\n`. It contains no three-backtick sequence, no URL and no tool-specific syntax. `{{TEMPO}}`, `{{CONFERIR_TEMPO}}` and `{{EXEMPLO}}` are replaced as described in 11.2, and `{{N}}` is the total in minutes. The text between the `=====` lines below is the template, exactly. The `=====` lines are not part of it. The output ends with the last line followed by a single `\n`.

=====
Você vai transformar um sermão em slides para o app "Auxiliar de púlpito". Durante a pregação, o app mostra um slide por vez, em letras grandes, com até 3 lembretes curtos, e guarda as anotações completas num painel lateral.

MATERIAL
O texto do sermão acompanha esta mensagem: colado logo depois destas instruções ou enviado junto como anexo. Use somente esse material.
Se nenhum texto de sermão tiver sido fornecido, não invente um sermão e não gere JSON: responda apenas com uma frase curta pedindo o texto do sermão.

RESPOSTA
Responda com um único objeto JSON válido e mais nada: sem comentários, sem explicações antes ou depois, sem blocos de código e sem crases. A resposta deve começar com { e terminar com }.
Use aspas retas (") em todas as chaves e textos do JSON; nunca use aspas tipográficas para delimitar chaves ou textos. Não deixe vírgula depois do último item de uma lista ou de um objeto.

IDIOMA
Escreva todo o conteúdo (títulos, rótulos, lembretes e anotações) no mesmo idioma do sermão original, mesmo que estas instruções estejam em português. Os nomes dos campos ficam sempre em inglês, exatamente como abaixo.

FORMATO (versão 1)
Objeto principal:
- "schemaVersion" (número, obrigatório): sempre 1.
- "id" (texto, obrigatório): identificador curto feito a partir do título, só com letras minúsculas sem acento, números e hífens. Exemplo: "o-bom-pastor".
- "title" (texto, obrigatório): título do sermão.
- "passage" (texto, opcional): referência bíblica principal, por exemplo "João 10.11-18". Use "" se não houver.
- "reading" (objeto, opcional): a leitura bíblica, com:
  - "reference" (texto): referência do trecho lido.
  - "version" (texto): sigla da versão da Bíblia, se o material disser qual é; senão "".
  - "verses" (lista): objetos { "n": número inteiro do versículo, "text": texto do versículo }. Veja TEXTO BÍBLICO.
- "slides" (lista, obrigatória): os slides, na ordem da pregação.

Tipos de slide (campo "type", obrigatório em cada slide):
- "cover": a capa. É sempre o primeiro slide e só existe uma. Escreva apenas { "type": "cover" }: a capa mostra sozinha o título e a passagem.
- "item": uma parte do sermão, com os campos:
  - "label" (texto, opcional): rótulo pequeno acima do título, por exemplo "Introdução" ou "I · vv. 11-13". Use "" se não houver.
  - "title" (texto, obrigatório): frase curta, para ler de relance.
  - "minutes" (número, opcional): minutos previstos para este slide.
  - "points" (lista de textos, opcional): no máximo 3 lembretes curtos.
  - "details" (lista, opcional): anotações completas para o painel lateral.
- "reading": o momento da leitura bíblica. O app mostra a referência e o texto de "reading". Campos: "label", "title" (use a referência), "minutes" e, se houver anotações, "details". Não use "points".

Cada item de "details" é um bloco com "label" (texto: o título do bloco, por exemplo "Explicação", "Ilustração" ou "Aplicação") e exatamente um destes campos:
- "items": lista de textos (aparece como lista a, b, c);
- "text": um único parágrafo;
- "paragraphs": lista de parágrafos.

COMO ESCOLHER OS SLIDES
- Comece pela capa.
- Crie um slide para cada momento da pregação, na ordem em que acontecem, quando existirem no sermão: oração inicial, introdução, leitura bíblica (type "reading"), contexto, tese ou proposição, um slide para cada ponto principal, conclusão ou apelo, oração final.
- Títulos curtos (até cerca de 8 palavras), fáceis de ler de longe.
- Lembretes: no máximo 3 por slide, com poucas palavras cada. Eles servem para lembrar, não para ler.
- Em "details", coloque as anotações completas daquela parte, com as palavras do próprio pregador. Não resuma a ponto de perder conteúdo e não acrescente ideias, citações ou ilustrações que não estejam no sermão.
- Organize as anotações em blocos com rótulos claros, como "Explicação", "Ilustração", "Aplicação" e "Transição".

TEMPO
{{TEMPO}}

TEXTO BÍBLICO
Nunca escreva o texto bíblico de memória. Preencha "reading.verses" somente se o texto do trecho estiver no material fornecido, copiado exatamente, com um objeto por versículo. Caso contrário, use "verses": [] (o pregador colará o texto no app).

FORMATAÇÃO
Nos textos, use apenas *itálico* e **negrito**, com asteriscos. Não use outros recursos de Markdown nem HTML.

EXEMPLO
O exemplo abaixo mostra apenas o formato; ele é curto de propósito. A sua resposta deve seguir o conteúdo do sermão fornecido.
--- INÍCIO DO EXEMPLO ---
{{EXEMPLO}}
--- FIM DO EXEMPLO ---

ANTES DE RESPONDER, CONFIRA
- A resposta é um único objeto JSON válido, começando com { e terminando com }, sem nenhum texto fora dele.
- O primeiro slide é { "type": "cover" } e não há outra capa.
- Todo slide "item" tem "title", e nenhum slide tem mais de 3 "points".
{{CONFERIR_TEMPO}}
- Nenhum texto bíblico foi inventado.

TEXTO DO SERMÃO (logo abaixo desta linha ou em anexo):
=====

### 11.2 Placeholders

- **With a total** (`totalMinutes = N`, valid per 4.11):
  - `{{TEMPO}}` = `O sermão inteiro deve durar N minutos. Distribua esse tempo entre os slides, exceto a capa, de acordo com a quantidade de conteúdo falado em cada um; orações curtas costumam levar de 1 a 2 minutos. Use múltiplos de 0.5 (por exemplo 1, 1.5, 2), escritos com ponto decimal. A soma de todos os "minutes" deve ser exatamente N.`
  - `{{CONFERIR_TEMPO}}` = `- A soma de todos os "minutes" é exatamente N.`
- **Without a total:**
  - `{{TEMPO}}` = `Estime os minutos de cada slide, exceto a capa, pelo tamanho do que será falado nele: cerca de 130 palavras por minuto; orações curtas costumam levar de 1 a 2 minutos. Use múltiplos de 0.5 (por exemplo 1, 1.5, 2), escritos com ponto decimal.`
  - `{{CONFERIR_TEMPO}}` = `- Todo slide, exceto a capa, tem "minutes".`
- `N` is written as a plain integer, for example `30`.
- `{{EXEMPLO}}` = `JSON.stringify(PROMPT_EXAMPLE, null, 2)`, with `PROMPT_EXAMPLE` exactly as below. It is canonical: `validateSermon` gives zero errors, zero warnings and a deep-equal result.

```json
{
  "schemaVersion": 1,
  "id": "o-bom-pastor",
  "title": "O Bom Pastor",
  "passage": "João 10.11-18",
  "reading": { "reference": "João 10.11-18", "version": "", "verses": [] },
  "slides": [
    { "type": "cover" },
    { "type": "item", "label": "", "title": "Oração inicial", "minutes": 1, "points": [] },
    { "type": "item", "label": "Introdução", "title": "Quem cuida de você?", "minutes": 3,
      "points": ["Ovelhas dependem do pastor", "Muitas vozes disputam a nossa atenção"],
      "details": [
        { "label": "Abertura", "text": "Nos tempos bíblicos, as ovelhas dependiam do pastor para tudo: alimento, água e proteção." }
      ] },
    { "type": "reading", "label": "Leitura", "title": "João 10.11-18", "minutes": 2 },
    { "type": "item", "label": "I · vv. 11-13", "title": "O Bom Pastor dá a vida", "minutes": 6,
      "points": ["Pastor × mercenário", "*Dar a vida* é a marca do Bom Pastor"],
      "details": [
        { "label": "Explicação", "items": ["O mercenário foge quando vem o lobo.", "O Bom Pastor **dá a vida** pelas ovelhas."] },
        { "label": "Aplicação", "paragraphs": ["Em quem você confia quando o perigo chega?", "Cristo não foge: ele permanece com os seus."] }
      ] }
  ]
}
```

### 11.3 What tests assert about the prompt

- These strings appear in both variants: the two marker lines, `mesmo idioma do sermão original`, `Nunca escreva o texto bíblico de memória`, `Se nenhum texto de sermão tiver sido fornecido`, `Responda com um único objeto JSON válido`, `sem blocos de código e sem crases`, `no máximo 3`, `apenas *itálico* e **negrito**`, and every field name in quotes:
  - `"schemaVersion"`, `"id"`, `"title"`, `"passage"`, `"reading"`, `"reference"`, `"version"`, `"verses"`, `"slides"`, `"type"`;
  - `"cover"`, `"item"`, `"label"`, `"minutes"`, `"points"`, `"details"`, `"items"`, `"text"`, `"paragraphs"`.
- With 30: it contains `O sermão inteiro deve durar 30 minutos.` and `A soma de todos os "minutes" deve ser exatamente 30.`
- Without a total, and for 0, 241, 2.5, `"30"` and `null`: it contains `cerca de 130 palavras por minuto` and does not contain `deve ser exatamente`.
- No variant contains a three-backtick sequence, `http`, `<` or `>`.
- The text between the markers, trimmed, equals `JSON.stringify(PROMPT_EXAMPLE, null, 2)`, and `readSermonText` of it gives `ok` with 0 errors and 0 warnings.
- The output ends with `TEXTO DO SERMÃO (logo abaixo desta linha ou em anexo):\n`.

---

## 12. Test plan

Conventions:
- Unit tests live in `test/unit/<area>.test.js` and use `node:test` and `node:assert/strict`.
- E2E tests live in `test/e2e/<area>.spec.js`. Each test runs in a fresh context, so localStorage starts empty.
- Project tags follow 3.4. Untagged tests run on desktop only.
- Requirement ids in brackets map each test to the requirements doc.

### 12.1 Unit tests

| File › test | Verifies |
|---|---|
| `core-api` › every name in 4.13 is defined; constants equal 4.1 (spot-check `EXAMPLE_ID`, `STORAGE_KEYS`, `DEFAULT_SETTINGS`, `THEME_COLORS`, `ACCENT_PRESETS`, `FONTS` ids, `LIMITS.maxSlides`) | N-1.2, N-7.1, N-8.1, N-12.2 |
| `core-api` › the `pulpit-core` block has no browser globals (3.1 list, matched with `\b`) | N-1.2, N-13.2 |
| `example` › the file validates: ok, 0 errors, 0 warnings; `serializeSermon(sermon)` equals the file bytes; `id === EXAMPLE_ID`; `verses` is `[]`; `version === "NAA"` | N-3.1, N-2.7 |
| `example` › the embedded `example-sermon` block, trimmed, equals the file, trimmed | N-3.1 |
| `example` › the example has item, reading and cover slides; `items`, `text` and `paragraphs` blocks; `*…*` and `**…**`; `estimatedMinutes` is 20; `coverLabelLine` is `Tiago 2.1-13 · Tempo estimado: 20 min` | N-3.1, R-4.1.1 |
| `example` › **private guard**, skipped when `private/auxiliar-pulpito.html` is absent. Read the file and take the object literal after `const SERMON = ` up to the first line equal to `};`. Evaluate `(…)` with `vm.runInNewContext`, then `JSON.parse(JSON.stringify(…))`, which gives a same-realm object (call it `orig`). Assert: (a) with `schemaVersion: 1` added it validates with 0 errors and 0 warnings; (b) no 40-character window of any `orig.reading.verses[].text` appears in `index.html` or the example file; (c) no 40-character window of `orig.slides[2].details[1].paragraphs[0]` (the removed first-person anecdote) appears in either file; (d) neither file contains `orig.id`. Never hard-code any text or id of the original sermon in a test or fixture: everything the guard compares is read from the private file at run time, so nothing personal is committed | N-2.7, N-3.1 |
| `json` › vectors J1–J21, including codes, reasons, line, column and exact messages where given | N-2.5, N-2.6, N-13.1 |
| `json` › for a corpus of valid JSON texts (nested, unicode, escapes, numbers, duplicates), `parseJson(t).value` deep-equals `JSON.parse(t)` | N-2.6 |
| `json` › `readSermonText` of `"x".repeat(1000001)` gives `too-large`; of `"   "` gives `json-empty` | N-2.4 |
| `validate` › `legacy-shape.json` plus `schemaVersion:1` gives 0 warnings; without `schemaVersion` it gives exactly `[missing-version]` | N-2.7, N-2.2, R-2.3 |
| `validate` › canonical key order (`Object.keys` at each level), omissions (2.1), and idempotence for every valid fixture | N-2.1, N-2.7 |
| `validate` › defaults: passage/reference fallback both ways, missing `reading`, missing `label`, `points` and `details`, `null` as absent | N-2.2 |
| `validate` › cover rules: inserted, extra covers removed, `[]` becomes only a cover, cover keeps `details`, cover and reading fields ignored with `ignored-field` | N-2.2, R-3.2 |
| `validate` › type rules: missing, unknown and non-string types | N-2.2, N-2.5 |
| `validate` › minutes: `3.5` kept, `"2,5"` becomes 2.5 with a warning, `""` and `null` are absent, `0` dropped, `1.333` becomes 1.33, `-1`, `601` and `"abc"` are errors | N-2.2 |
| `validate` › verses: `"3"` becomes 3, the `t` alias, `n:0` and `n:1000` are errors | N-2.2 |
| `validate` › block split (3 kinds give 3 blocks and the `block-split` message); an empty block becomes `{label, text:""}` | N-2.2 |
| `validate` › unknown fields are warned and dropped at root, slide, block and verse level | N-2.3 |
| `validate` › `schemaVersion` 2 gives `unsupported-version` with the exact message; `"1"` is accepted; `0` and `"x"` are `type` errors | N-2.3 |
| `validate` › the exact messages of the 2.4 examples; slide numbers are 1-based in input order; title snippets are cut at 40 characters with `…` | N-2.5 |
| `validate` › every limit in `LIMITS` exceeded by one gives `too-long` or `too-many`; an array over its limit is validated only up to `max`; the issue cap is 100 | N-2.4, N-13.1 |
| `validate` › pollution payloads (`__proto__`, `constructor.prototype`) are dropped with `unknown-field`, `({}).polluted` stays undefined, and the result prototypes are `Object.prototype` | N-13.1 |
| `validate` › id: a valid id is kept; `"Meu Sermão!"` gives `meu-sermao` with `id-sanitized`; a missing id gives the title slug with `id-generated`; `""` with an empty title gives `sermao` | N-2.2, N-12.2 |
| `validate` › `empty-title`, `many-points` and `reading-missing` warnings | N-2.2 |
| `serialize` › 2-space indent, trailing `\n`, canonical order; round trip `readSermonText(serializeSermon(x)).sermon` deep-equals x for all valid fixtures; `exportFilename` vectors; `sermonsEqual`; `isExampleSermon` | N-2.7, N-10.1, N-3.2 |
| `ids` › `slugify` and `uniqueId` vectors; `resolveIdCollision` with no holder, an equal holder, a different holder (renamed, exact message), and the reserved example id; `createEmptySermon`; `forkSermon` of the example gives `sem-area-vip-na-casa-do-rei`, or `-2` when taken | N-3.4, N-3.5, N-5.3, N-9.7, N-12.2 |
| `markup` › every row of the 4.5 table | R-3.1 |
| `verses` › V1–V12; `normalizeStoredVerses` (legacy `{n,t}`); `parseVerseLines` and `formatVerseLines` vectors and round trip; `parseVerseLines` caps at 1000 verses and 5000 characters | R-4.3.5, R-4.3.6, N-9.5 |
| `time` › `formatClock`, `formatMinutes`, `estimatedMinutes`, `slideLabelLine` and `coverLabelLine` (including the empty passage), the `itemTimerState` table, `parseMinutesInput`, `parseDurationInput`, `formatDateTimeBR` | R-4.1.1, R-4.1.2, R-4.2.1, R-5.2, R-5.2.1–3, R-5.5, N-15.2, N-9.2, N-4.3, N-11.1 |
| `session` › the 4.8 vectors; `normalizeSession` clamps and repairs; `sessionReset` keeps `pinned`; inputs are never mutated | R-5.1, R-5.3, R-5.4, R-6.4, R-8.5, N-9.6, N-9.8 |
| `storage` › key builders; no app key starts with `pulpito:`; for 500 random valid slugs, no session or reading key equals an app key or another id's key | N-12.2, R-8.3 |
| `storage` › session round trip; corrupt JSON gives the defaults | R-8.3, R-8.4 |
| `storage` › reading override: write, read, legacy read, `apply` only when verses are empty, `sync` rewrites, removes, or returns `null` when there was no key | R-4.3.5, N-12.4, N-9.5 |
| `storage` › settings normalize, read and write; invalid theme, accent and font fall back | N-6.2, N-7.3, N-8.2 |
| `storage` › working copy round trip; an invalid sermon or a wrong `version` gives `null`; the `dirty` flag | N-12.1 |
| `storage` › library: create, update (keeps the name), get, ids, rename (empty, not found, cut to 200), delete (not found), sorting, invalid entries skipped | N-11.1, N-13.1 |
| `storage` › a fake that throws `QuotaExceededError` (by name, and by `code: 22`) gives `quota`; other throws give `unavailable`; a throwing `getItem` reads as absent; nothing throws | N-12.3, R-8.6 |
| `storage` › `createMemoryStorage` semantics; `removeSermonData` removes both keys | N-12.3 |
| `color` › `normalizeHex`, luminance and contrast vectors, the `adjustAccent` table; every preset in both themes has ≥ 4.5:1 against both backgrounds after adjustment; the dark default is unchanged; `resolveTheme`; `accentPresetId` | N-6.2, N-7.1, N-7.2, N-7.3 |
| `fonts` › 5 entries with ids in order; the `padrao` stacks are exact; every stack ends in a generic family and has no `url(`; `fontById` fallback | N-8.1 |
| `prompt` › every assertion in 11.3; the function is deterministic | N-4.1, N-4.2, N-4.3 |
| `editor` › `moveItem` and `moveSlide` vectors; `createEmptySlide`; `changeSlideType`; `blockToEditor` and `editorToBlock` vectors and truncation limits; round trip for every block of the example; `slideHasContent`; `blockHasContent` | N-9.2, N-9.3 |
| `static-security` › the 9.2 forbidden tokens are absent from `index.html`; no inline handlers; the CSP meta is exact and comes before the first `<script`; exactly four script elements with the 3.1 opening tags, in order; `pulpit-boot` comes before the first `<style`; no `@font-face` | N-13.2, N-13.4, N-1.2, N-1.3, N-6.3, N-8.1 |
| `static-security` › the original head metas are present (the viewport content exactly `width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no`, the apple and mobile capable metas, status bar `black-translucent`, `theme-color`); `<html lang="pt-BR">`; `<title>Auxiliar de púlpito</title>` | R-9.4, R-9.6, R-2.4 |

### 12.2 E2E tests

Helpers live in `test/e2e/helpers/`:
- `seedWorkingCopy(page, sermon, { dirty=false })`: go to `/index.html`, set `pulpito-app:current` to `{"version":1,"dirty":…,"sermon":…}`, then reload.
- `seedStorage(page, map)`: the same for any keys.
- `swipe(page, x1, y1, x2, y2)`: dispatches synthetic `TouchEvent`s (`new Touch({identifier, target, clientX, clientY})`) on `document.body` via `page.evaluate`.
- `fontList(css)`: splits a font-family value on commas, trims and removes quotes.
- `contrast(rgb1, rgb2)`.
- `importText(page, text)`: goes to `#/prompt`, fills `#jsonInput` and clicks `#btnLoadJson`.
- Dialogs are handled with `page.once("dialog", d => d.accept() | d.dismiss() | d.accept(value))`, asserting `d.message()`.
- Timers use `page.clock.install({ time })` **before** the first `goto`, then `page.clock.runFor(ms)`.
- Text assertions use `toHaveText` or `textContent`, never `innerText`, because CSS uppercases `.rotulo`. `toHaveText` with a string collapses whitespace, which suits `.dica`.

| File › test | Verifies | Tags |
|---|---|---|
| `smoke` › the example cover loads (badge, title, `Tempo estimado: 20 min`) with no console errors or page errors | N-1.1, N-3.3, R-4.1.1 | @smoke @mobile |
| `smoke` › over `file://`: the cover renders, Start then ArrowRight shows `2 / 10`, and after a reload the session is resumed | N-1.1, R-2.2, R-2.1 | |
| `cover` › the label line, title, `Start`, and the exact `.dica` text; `.top`, `.progress` and the zones are hidden on the cover | R-4.1.1, R-4.1.3, R-4.1.5, R-4.1.6 | @mobile |
| `cover` › `sub-minute.json` shows `Tempo estimado: 30 s` | R-4.1.2 | |
| `cover` › Start then `1 / 10`; Home then `Continuar` and `Reiniciar do zero`; Reset returns to `Start`, the timers read 00:00, and pinned and pasted text are kept | R-4.1.3, R-4.1.4, R-8.5 | |
| `cover` › `#coverNav` has 5 links with the exact texts and hrefs, in order; Enter on a focused link navigates and does not start | N-15.1, N-15.4 | @mobile |
| `cover` › `cover-only.json`: `#btnStart` disabled, `#noSlidesMsg` shown, keys do nothing, `#count` empty, `#bar` width `0%`, no page errors; an empty passage gives the label `Tempo estimado: 0 s` | N-9.8, N-15.2 | |
| `slides` › item label line `Introdução · 3,5 min` (textContent); `Oração inicial` shows `2 min`; the line is omitted when empty (`no-label.json` slide) | R-4.2.1 | |
| `slides` › title and points render `em` and `strong` from markup, and literal HTML shows as text | R-4.2.2, R-3.1 | |
| `slides` › every R-6.2 key; R-6.4 (ArrowRight on the cover starts); counter and bar width per slide | R-6.1, R-6.2, R-6.4, R-3.2 | |
| `slides` › `animation-name` of `.slide` is `fade`; `user-select` is `none` on `.titulo`, and `text` on `.texto` and `.panel-body`; `html` overflow is `hidden` | R-9.3, R-9.5, R-9.4 | |
| `slides` › shortcuts are ignored while typing in `#txtIn`, on every non-presenter view, and with Ctrl or Meta held | R-6.2, N-15.4 | |
| `panel` › D toggles the panel; title and blocks (`h3` in the accent color, `ol` lower-alpha); placeholders on reading and other slides; closes with ✕, Esc and the scrim; follows the slide and scrolls to top | R-7.1, R-7.2, R-7.3, R-7.5 | |
| `panel` › at 1366 px, pin with F or `#btnPin`: `body.pinned`, no scrim, `#btnDet` hidden, `.stage` right edge equals the panel width; reload with `started` restores it | R-7.4, R-7.6 | |
| `panel` › on mobile, `#btnPin` is not visible | R-7.4 | @mobile-only |
| `reading` › the label line, reference and version; the panel title is the slide title; empty verses show `Colar texto NAA`; paste, Cancel and Save; `sup` count; the text is scrollable and selectable; `substituir texto` replaces it; the zones are hidden | R-4.3.1–R-4.3.5, R-4.3.7 | @mobile |
| `reading` › after a save, `pulpito:sermao-exemplo:leitura` equals `[{n,text}]`; the text survives reload and Reset; an empty paste does nothing | R-4.3.5, R-4.3.6, R-8.3, R-8.5 | |
| `reading` › seeded legacy `[{n:1,t:"…"}]` under the key for a seeded sermon with empty verses is shown | R-4.3.5 | |
| `reading` › `no-version.json` gives `O texto ainda não foi inserido.` and `Colar texto` | N-15.3 | |
| `reading` › a paste on the example keeps the badge (no fork); the export contains the pasted verses | N-3.4, N-12.4, N-10.1 | |
| `reading` › after a paste, editing `#edVerses` changes the presenter text, and the override key equals the new verses; clearing `#edVerses` removes the key and shows `Colar texto` | N-9.5, N-12.4 | |
| `timers` (`timer-sermon.json`, clock) › total: runFor(65000) gives `01:05`; T pauses (`.paused`, text frozen) and resumes; a click on `#timer` toggles | R-5.1, R-5.4 | |
| `timers` › item: `01:00` at start; runFor(1000) gives `00:59`; at 48000 `.warn` and `00:12`; at 60000 `00:00`, `.warn` and not `.over`; at 102000 `.over` and `+00:42`; the "Sem tempo" slide has the box hidden | R-5.2, R-5.2.1, R-5.2.2, R-5.2.3 | |
| `timers` › go to the next slide after 20 s and back: the countdown resumes from `00:40` | R-5.3 | |
| `timers` › pause dims the item timer (`.paused`) | R-5.4 | |
| `timers` › the "Longo" slide shows `2:00:00`; the total after runFor(3600000) shows `1:00:…` | R-5.5 | |
| `timers` › runFor(250) across a second boundary changes the text (≥ 4 updates per second) | R-5.5 | |
| `timers` › `Continuar` resumes a paused session | 1.3 | |
| `session` › `pulpito:<id>` holds `i`, `started`, `acc`, `runSince`, `mark`, `sAcc` and `pinned`; reload resumes the same slide | R-8.3, R-8.4 | |
| `session` › seed a session with `runSince = Date.now() - 125000` and `started`: the timer shows ≥ `02:05` and < `02:10` | R-8.4 | |
| `session` › with spies on `Element.prototype.requestFullscreen` and `navigator.wakeLock.request` (installed by `addInitScript`), Start calls both; `visibilitychange` to visible calls the wake lock again; spies that throw do not break navigation | R-8.1, R-8.2, R-8.6 | |
| `session` › with a `localStorage` getter that throws: the app loads, the presenter works, and `#storageUnavailable` and `#editorStorageUnavailable` are visible | R-8.6, N-12.3 | |
| `touch` › tapping `#zNext` and `#zPrev` navigates; the zone width is 18% of the viewport and its top is 70 px | R-6.3 | @mobile-only |
| `touch` › a 120 px left or right swipe navigates; 49 px, a mostly vertical move, or longer than 700 ms (clock) does nothing; a swipe from the rightmost 30 px opens the panel; swipes in the panel or `#txtIn` and swipes on the cover do nothing; a swipe in `#/editar` does nothing | R-6.3, N-15.5 | @mobile-only |
| `routes` › each hash in 6.1 shows its view, `data-view` and `document.title`, and focuses its `h1`; presenter elements are hidden; Back returns; an unknown hash shows the presenter | N-1.5 | @mobile |
| `prompt` › the `#promptText` value equals `buildPrompt()` computed in the page (`PulpitCore`); the 30 and invalid inputs update the text and the hint | N-4.1, N-4.2, N-4.3 | @mobile |
| `prompt` › with clipboard permissions granted, the clipboard equals `#promptText` and the status text matches; with `writeText` stubbed to reject, the fallback path shows a success or the failure text, and on failure the textarea is selected | N-4.4 | |
| `import` › `PROMPT_EXAMPLE` pasted gives the success summary `… “O Bom Pastor” carregado com 4 slides.`; the go button shows the cover | N-5.1 | @mobile |
| `import` › `chatbot-output.txt` (prose and fence) loads | N-2.6 | |
| `import` › `invalid-syntax.txt` gives a single `li` `JSON inválido na linha 3, coluna 3: caractere inesperado “"”.`; the working copy is unchanged | N-5.2, N-2.5 | |
| `import` › `invalid-schema.json` gives the 4 exact messages, in order (12.4) | N-5.2, N-2.5 | |
| `import` › `warnings.json` gives the 9 warning messages (as a set) and 3 slides | N-5.1, N-2.2 | |
| `import` › `malicious.json` (12.4) | N-13.1, N-13.2 | |
| `import` › collisions: save `collision-a` to the library, import `collision-b`; the id becomes `mesmo-id-2` and the `id-renamed` message appears; importing `collision-a` again keeps `mesmo-id` | N-5.3 | |
| `import` › with `dirty` seeded: dismissing the confirm (exact `MSG_UNSAVED`) gives `cancelled` and nothing changes; accepting replaces the working copy | N-5.4, N-11.3 | |
| `files` › opening a valid file loads it; an invalid file shows errors; a 1,048,577-byte buffer shows `O arquivo é grande demais (máximo 1 MB).`; the same file can be opened twice | N-10.2 | |
| `files` › `Salvar JSON` on the example downloads `sem-area-vip-na-casa-do-rei.json`, byte-identical to `examples/sermao-exemplo.json`; opening the downloaded file shows the example again (badge, unchanged) | N-10.1, N-2.7, N-3.1 | |
| `editor` › the fields show the working copy and carry the 8.5 `maxlength` values; `#editorExampleNotice` is shown for the example; opening and leaving the editor does not fork | N-9.1, N-3.2, N-3.4 | |
| `editor` › the first edit on the example forks it: the fork status text, the notice and badge are gone, the export filename follows the new title, and `Carregar sermão de exemplo` brings back the labeled example | N-3.4, N-3.3 | |
| `editor` › editing the title, passage and a slide title changes the presenter; switching views and reloading keep everything | N-9.4, N-12.1 | @mobile |
| `editor` › label, minutes (`2,5`, then the label line shows `2,5 min` and the item timer appears), points add, remove and reorder, blocks add, kind change, reorder and remove (with confirm when there is content) all show in the presenter and panel | N-9.2, N-11.4 | |
| `editor` › add a slide (focus on its title), remove one with content (confirm text, dismiss keeps it, accept removes it), remove an empty one without a dialog | N-9.3, N-11.4 | |
| `editor` › move with `↑`/`↓`: new order, focus kept, `#editorLive` text | N-9.3, N-14.2 | |
| `editor` › mouse drag of slide 2's handle below the middle of slide 4 gives `[1,3,4,2,5]` | N-9.3 | |
| `editor` › touch drag (CDP `Input.dispatchTouchEvent` on Chromium) reorders | N-9.3 | @mobile-only |
| `editor` › changing item to reading with points: the dialog text, dismiss keeps it, accept drops the points | N-9.2 | |
| `editor` › at slide 9 of a started session, delete slides down to 3: the presenter shows `3 / 3` without errors | N-9.6 | |
| `editor` › with `setItem` throwing for `pulpito-app:current`, an edit shows `MSG_WORKING_SAVE_FAILED` | N-12.3 | |
| `new` › an empty title shows the error; `Meu sermão` opens the editor with only the cover; the cover shows Start disabled | N-9.7, N-9.8 | @mobile |
| `new` › a seeded leftover `pulpito:meu-sermao` session is removed when the new sermon takes that id | N-9.7, N-12.2 | |
| `library` › `#storageNotice` has the exact text | N-11.2 | @mobile |
| `library` › save: entry name, meta, `(atual)`, saved message, `#libCurrentDirty` hidden; saving the example shows the refusal text | N-11.1, N-3.5 | |
| `library` › open an entry: its sermon is presented and its own session resumes | N-11.1, R-8.4 | |
| `library` › rename (prompt default, new name, empty name message, cancel); delete (dismiss keeps it, accept removes it and its `pulpito:<id>` keys); deleting the current sermon's entry sets `#libCurrentDirty` | N-11.1, N-11.3, N-11.4 | |
| `library` › `Carregar sermão de exemplo`; loading an entry while dirty asks `MSG_UNSAVED` | N-3.3, N-11.3 | |
| `library` › with `setItem` throwing `QuotaExceededError` on `pulpito-app:library`, saving shows `MSG_LIBRARY_SAVE_FAILED` | N-12.3 | |
| `appearance` › with `colorScheme: "dark"` and default settings, every row of the 7.2 oracle matches | N-6.1, R-9.1, N-8.1 | |
| `appearance` › with `colorScheme: "light"`: `data-theme="light"`, `--bg` `#f7f5f0`, theme-color `#f7f5f0`, `--accent` `#886b37`, and `#accentNote` shown in `#/aparencia` | N-6.2, N-6.3, N-7.2 | @mobile |
| `appearance` › choosing `Escuro` under a light system persists across reload; `Seguir o sistema` follows `page.emulateMedia` changes live | N-6.2, N-6.3 | |
| `appearance` › an init-script listener records `data-theme` at `DOMContentLoaded`, and it is already the final value | N-6.3 | |
| `appearance` › for each preset and each theme, the effective `--accent` has ≥ 4.5:1 against the computed `body` and `.panel` backgrounds; a custom `#000000` in dark gives `#808080`; the choice persists | N-7.1, N-7.2, N-14.4 | |
| `appearance` › seeded `{"accent":"red;}</style><script>","font":"x\"}","theme":"neon"}` gives the default accent, font and theme, with no errors | N-7.3, N-13.3 | |
| `appearance` › 5 font radios with exact labels; each label's font list equals its stack; choosing `georgia` sets `--font-sermon` and `--font-reading` and the computed fonts of `.titulo`, `.texto` and `#fontPreview .preview-title`; the choice persists | N-8.1, N-8.2 | |
| `layout` › at 393 px in both themes, for every view and for the cover, an item slide and the reading slide: `scrollWidth <= clientWidth` for `documentElement` and the active `.view`; new buttons are ≥ 44 px tall; in portrait the `.titulo` font-size follows the portrait rule | N-15.6, R-2.5, R-9.2, N-14.2 | @mobile-only |
| `a11y` › every visible `input`, `select`, `textarea` and `button` in each view has an accessible name (`labels`, `aria-label`, or text); the live-region attributes from 10; Tab from `h1` reaches the first control and its `outline-style` is not `none` | N-14.1, N-14.2, N-14.3 | |
| `a11y` › in the light theme, computed text and background contrast is ≥ 4.5 for `body`, `.count`, `.dica`, `.panel-body`, `.texto`, `.rotulo`, and the paragraphs and labels in views | N-14.4 | |
| `privacy` › record `page.on("request")` through a full flow: load, Start, navigate, panel, paste the reading, every view, import, export, appearance. Every URL starts with `http://127.0.0.1:4173/` or is `data:`, `blob:` or `about:` | N-1.3, N-1.4 | @mobile |
| `privacy` › in the page, `fetch("https://example.com")` rejects (CSP) | N-13.4 | |

### 12.3 Manually verified requirements, and why

- R-8.1 and R-8.2: a real Screen Wake Lock and real full screen. Headless browsers cannot prove the screen stays on; the spies only prove the calls.
- R-9.4: safe areas, notch, no bounce and no zoom on real iOS and Android.
- R-9.6: home-screen install and the status bar.
- R-2.5: touch and swipe feel on a real iPad or phone. The optional `PW_WEBKIT=1` smoke run helps.
- R-9.2: the typographic judgment at many viewport sizes. Automation only checks the portrait rule.
- N-8.1: actual font availability on each OS. Automation checks the stacks only.
- N-6.3: no visible flash on slow devices. Automation checks the attribute timing.
- N-4.4: clipboard behavior on iOS Safari. N-10.x: download and open UX on iOS and Android.
- N-4.2: that real chatbots (several vendors) return valid JSON for a real sermon with this prompt.

### 12.4 Fixtures (`test/fixtures/`, created by the test-writer)

All content is neutral, with invented text and no real Bible text.
- `legacy-shape.json` mirrors the original object structure (1.1) **without** `schemaVersion`:
  - `id` `"legado"`, a title, `passage` `"Sl 23"`;
  - `reading` `{reference:"Sl 23", version:"TST", verses:[{n:1,text:"Texto um."},{n:2,text:"Texto dois."}]}`;
  - slides:
    - the cover;
    - `{type:"item",minutes:2,label:"",title:"Oração inicial",points:[]}`, with no `details` key;
    - an item with `minutes:3.5`, label `Introdução`, three points, one with `*it*`, and details `[{label,text},{label,paragraphs:[2]}]`;
    - `{type:"reading",minutes:2,label:"Leitura",title:"Sl 23"}`;
    - an item with `minutes:1` and details `[{label,items:[3]}]`, with one item containing `**b**`;
    - a final item with `minutes:1.5`, `label:""` and `points:[]`.
  - Expected: `estimatedMinutes` = 10.
- `timer-sermon.json`:
  - `id` `"timer-teste"`, `reading.verses` with 2 neutral verses, version `"TST"`;
  - slides: the cover; `Um minuto` (1); `Meio minuto` (0.5); `Sem tempo` (no minutes); a reading slide (1); `Longo` (120).
- `sub-minute.json`: a cover plus one item with `minutes: 0.5`.
- `cover-only.json`: `{"schemaVersion":1,"id":"so-capa","title":"Só capa","passage":"","slides":[{"type":"cover"}]}`.
- `no-version.json`: a reading slide, `version: ""`, `verses: []`.
- `no-label.json`: an item with `label:""` and no `minutes`.
- `malicious.json`:
  - `id` `"<img src=x onerror=window.__xss=1>"`, which becomes `img-src-x-onerror-window-xss-1` with `id-sanitized`;
  - `title` `"<script>window.__xss=1</script>"`;
  - `passage` `"<img src=x onerror=window.__xss=1>"`;
  - `reading` `{reference:"</h1><svg onload=window.__xss=1>", version:"<b>NAA</b>", verses:[{n:1,text:"<iframe srcdoc=x></iframe>"}]}`;
  - slides:
    - the cover;
    - an item with `label:"<b>x</b>"`, `title:"**<img src=x onerror=window.__xss=1>**"`, `points:["*<script>window.__xss=1</script>*"]`, `details:[{label:"<h1>x</h1>",text:"<a href=javascript:window.__xss=1>link</a>"}]`, and an extra key `"constructor":{"prototype":{"polluted":true}}`;
    - a reading slide;
  - and at the root `"__proto__":{"polluted":true}`.
  - Expected:
    - The import succeeds with warnings.
    - Every string shows literally: the cover `h1` text equals the title string, and the item `h1 strong` text equals `<img src=x onerror=window.__xss=1>`.
    - `window.__xss === undefined` and `({}).polluted === undefined`.
    - `#stage` and `#panelBody` contain no `img`, `script`, `iframe`, `svg`, `a` or `b` elements, and `#stage` has exactly one `h1`.
- `invalid-syntax.txt` is exactly J2's text.
- `invalid-schema.json` is `{"schemaVersion":1,"id":"invalido","slides":[{"type":"cover"},{"type":"item","title":"Ok","points":["a",2]},{"type":5},{"type":"item","title":"Tempo","minutes":-1}]}`. Its errors, **in this order**, are:
  1. `Campo "title": é obrigatório.`
  2. `Slide 2 (“Ok”), campo "points[1]": deve ser um texto (recebido: número).`
  3. `Slide 3, campo "type": deve ser um texto (recebido: número).`
  4. `Slide 4 (“Tempo”), campo "minutes": deve estar entre 0 e 600 (recebido: -1).`
- `warnings.json` is `{"title":"Avisos","slides":[{"type":"item","title":"Sem capa","minutes":"2,5","points":["a","b","c","d"],"detials":[]},{"title":"Sem tipo"},{"type":"cover"},{"type":"secao","title":"Tipo estranho"}]}`.
  - Canonical result: the id is `avisos`, and the slides are the cover plus 3 items. The first item has `minutes` 2.5 and 4 points.
  - The warning set is:
    - `Campo "schemaVersion": ausente; foi considerada a versão 1.`
    - `Campo "id": ausente ou inválido; foi usado "avisos".`
    - `Slide 1 (“Sem capa”), campo "minutes": o texto "2,5" foi convertido para o número 2.5.`
    - `Slide 1 (“Sem capa”), campo "points": tem 4 lembretes; o recomendado é no máximo 3.`
    - `Slide 1 (“Sem capa”), campo "detials": desconhecido; foi ignorado.`
    - `Slide 2 (“Sem tipo”), campo "type": ausente; foi considerado "item".`
    - `Slide 3: capa fora da primeira posição; foi removida.`
    - `Slide 4 (“Tipo estranho”), campo "type": "secao" não é um tipo conhecido; foi considerado "item".`
    - `Campo "slides": o primeiro slide não era a capa; uma capa foi adicionada no início.`
- `chatbot-output.txt`: `Claro! Aqui está o JSON:\n` + three backticks + `json\n` + `JSON.stringify(PROMPT_EXAMPLE, null, 2)` + `\n` + three backticks + `\nSe quiser, posso ajustar {algo}.` Write the literal content into the file.
- `collision-a.json` and `collision-b.json`: both have `id` `"mesmo-id"`, with titles `Sermão A` and `Sermão B` and one item each.
- Oversized inputs (over 1 MiB) are generated in the tests, not stored.

### 12.5 Red phase (stub `index.html`)

Before any implementation, the tests must fail **on assertions, timeouts or missing APIs** (for example `TypeError: C.validateSermon is not a function`), never on syntax, configuration or server errors. To confirm this, the test-writer creates this stub as `index.html`:

```html
<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>Auxiliar de púlpito</title>
<script type="application/json" id="example-sermon">
</script>
<script id="pulpit-core">
</script>
<script id="pulpit-boot">
</script>
</head>
<body class="on-capa" data-view="presenter">
<script id="pulpit-ui">
</script>
</body>
</html>
```

Then run `npm run test:unit` and `npm run test:e2e`. Every failure must be an assertion, a timeout or a missing-API failure. The loader returns `{}` when `PulpitCore` is missing, and module top levels must not call core functions. The implementer replaces this stub.

### 12.6 Coverage notes

- N-1.6 (pt-BR UI) is covered by the exact-string assertions in the `cover`, `prompt`, `import`, `editor`, `library` and `appearance` specs.
- R-2.1 is covered by `static-security` (four inline blocks, no `src`) and the `file://` smoke test. R-2.3 is covered by `validate` (legacy shape) and the `editor` and `import` specs, because content is now data. R-2.4 is covered by `static-security` (`lang`).
- Every other R-x and N-x appears in 12.1 or 12.2. The reviewer should reject a test suite that leaves any id unmapped.

---

## 13. Implementation order, decisions and open points

### 13.1 Order for the implementer

1. Write the `index.html` skeleton:
   - the head metas, the CSP and the `data:` favicon;
   - the `example-sermon` block, with the file content pasted **verbatim**;
   - the empty core, boot and UI blocks;
   - the original body markup.
   Also create `.nojekyll`. The `static-security` and `example` unit tests should now mostly pass.
2. Write the core in this order, running `npm run test:unit` after each group:
   1. constants;
   2. `parseJson` and `extractJson` (J vectors);
   3. `slugify` and `uniqueId`;
   4. `validateSermon` with the exact messages;
   5. serialization, `readSermonText` and `resolveIdCollision`;
   6. `tokenizeInline`;
   7. verses;
   8. time;
   9. session;
   10. storage (memory storage, keys, session, override, settings, working copy, library);
   11. colors and fonts;
   12. `buildPrompt` (copy the 11.1 template verbatim);
   13. editor helpers.
3. CSS: move every color into variables (7.1) and check the 7.2 oracle. Then add the light theme, the font variables and the view styles.
4. The `pulpit-boot` block.
5. The presenter port:
   - re-create every behavior in 1.2–1.6 with `createElement`, `textContent` and core functions;
   - add the cover additions, the empty-version wording and the no-slides state;
   - add keyboard and touch scoping.
   Run the `cover`, `slides`, `panel`, `reading`, `timers`, `session` and `touch` specs.
6. The router, then the views in this order: appearance, prompt and import, library and files, new sermon, editor (fields, then structure, then keyboard moves, then drag and drop).
7. Final pass: privacy, a11y and layout specs, plus a manual check on a phone and an iPad if possible. The README (schema v1 docs, the `#/prompt` deep link) is a later step.

Pitfalls:
- The 9.2 forbidden tokens must not appear **anywhere** in `index.html`, not even in comments.
- Never re-render the editor list on text input.
- Read verse text with `textContent` and never `innerText`.
- Keep `body` `overflow: hidden`. Views scroll inside themselves.
- `vm.runInThisContext` runs the core in Node: no browser globals.
- When copying strings, keep the typographic quotes `“ ”` and the `·` exactly.
- `.view { position: fixed; … }` must not override the `hidden` attribute. Add `[hidden] { display: none !important; }`.
- Timers must use `Date.now()` and `setInterval`, never `performance.now()`, so `page.clock` controls them.

### 13.2 Decisions and assumptions the user should check

1. **Example content:** it keeps the title "Sem área VIP na casa do Rei", the whole outline and exegesis, the public or historical illustrations (the TV series premise, 1 Sm 16, Corrie ten Boom, D. T. Niles) and the short quotes inside the notes. Only the first-person anecdote was removed, and its series premise was rewritten in the third person. The reading is NAA with `verses: []`, so no NAA verse text is included.
2. **Theme default follows the OS.** Users whose OS is in light mode see the new light theme first. The dark theme is identical to today's.
3. **New entry points** are one discreet row of 5 links on the cover. The top bar, slides and panel are untouched.
4. **Imports are not auto-saved to the library.** They become the working copy, which is persisted. "Unsaved" means editor changes that have not been saved to the library or exported. The confirmations and the rename use the browser's native `confirm` and `prompt`.
5. **Rename** changes the library entry's name, not the sermon title.
6. The **export filename** comes from the title slug (the example gives `sem-area-vip-na-casa-do-rei.json`), so the downloaded name follows title edits.
7. **Light palette and accent adjustment:** on light, gold is shown as `#886b37` to reach 4.5:1. The presets are Dourado, Azul, Verde, Coral and Lilás.
8. **Fonts:** Padrão (today's look), Charter, Georgia, Humanista and Verdana. They apply to the slides, the panel and the reading text only.
9. The **verse paste parser is kept exactly as it is**, quirks included: a passage that doesn't start at verse 1 becomes one verse, and "2 mil" is split. The editor's one-verse-per-line field handles any numbering.
10. **Shortcut changes:** Ctrl, Cmd and Alt combinations are now ignored, and Enter on a link follows the link.
11. **Kept for fidelity, but worth revisiting:** `user-scalable=no`, which blocks pinch-zoom (an accessibility trade-off), and the dim dark hint text (2.56:1). The `Start` label also stays in English (R-4.1.3). The paste placeholder keeps its Tiago-based example (`1 Meus irmãos... 2 Porque, se...`).
12. **The prompt is stricter than the importer.** It tells chatbots that `schemaVersion`, `id`, `title`, slide `type` and item `title` are required, while the importer tolerates their absence. It assumes about 130 spoken words per minute and times in multiples of 0.5 minutes, and the total is an integer from 1 to 240.
13. **Per-slide times stay keyed by index** (the R-8.3 shape). Reordering slides during a running session does not move their elapsed times.
14. The **WebKit smoke project is opt-in** (`PW_WEBKIT=1`), because WebKit may not be installed.
15. There is a **CSP meta** with `default-src 'none'`. A future feature that needs network access would have to change it deliberately.

### 13.3 Blocking ambiguities

None.

---

## 14. Review fixes (v2.0.1)

The reviewer's findings on the first implementation, as settled contract. **Where this section conflicts with an earlier one, this section wins.** Tests for every item below are written first (red), then the implementer makes them pass. File names in brackets are where the tests belong.

### 14.1 Limits apply to the canonical output [validate.test.js]

- After the tolerance rules (2.3) build the canonical sermon, the validator also checks the **canonical** `slides` (cover included) against `maxSlides` (200) and every canonical `details` against `maxBlocks` (50). Over the limit, error `too-many` is reported on that array's path (input indexes, as in 2.3), with the canonical count and the normal message, unless rule 6 already reported `too-many` on the same path.
- Vectors:
  - 200 items and no cover: `ok: false`, error `Campo "slides": tem itens demais (201; máximo 200).` (plus the usual `cover-added` warning). 199 items and no cover: `ok: true` with 200 slides.
  - An item with 26 blocks that each have both `text` and `items`: `ok: false`, error `Slide 2 (“X”), campo "details": tem itens demais (52; máximo 50).` (cover at index 0, item titled `X` at index 1). With 25 such blocks: `ok: true` with 50 blocks.
- Invariant, tested on these and on every fixture: whenever `validateSermon(x).ok`, `validateSermon(validateSermon(x).sermon)` is ok with zero warnings.

### 14.2 Library writes keep entries the app cannot read [storage.test.js]

- `readLibrary` is unchanged: it skips entries it cannot read.
- `librarySave`, `libraryRename` and `libraryDelete` start from the **raw** stored `entries` array when the stored value is `{version: 1, entries: [...]}`. They change only the entry whose raw `id` equals the target id, and keep every other raw entry exactly as stored (same JSON value), including entries that fail validation, entries whose sermon has `schemaVersion` 2, and unknown keys. When the stored value is absent or has any other shape, they start from an empty list, as before.
- Vectors: a stored library with one readable entry and one entry whose sermon has `schemaVersion: 2`. After `librarySave` of a new sermon, `libraryRename` of the readable entry and `libraryDelete` of the new one, the raw stored entries still contain the `schemaVersion: 2` entry, deep-equal to how it was stored.

### 14.3 Pasted readings are never cut [verses.test.js, reading.spec.js]

- `LIMITS.len.verseText` becomes **100000** (was 5000). Everything else in `LIMITS` is unchanged.
- `parseVerses(raw)` is exactly the v1 behavior again: it returns every verse, uncut. The implementer's clamp (1000 verses, 5000 characters) is removed. Vectors V1–V12 are unchanged. New vector: a text of 6,000 characters with no verse number gives one verse whose text is the whole trimmed text.
- `parseVerseLines(text)` keeps at most **999** verses and cuts each text to **100000** characters (was 1000 and 5000).
- **Paste box (reading slide, `.colar`):**
  - It gets one new element, `p#pasteError` (`role="alert"`). It is hidden and empty while there is no error.
  - On **Salvar**: if `parseVerses(text)` gives more than 999 verses, or any verse text longer than 100000 characters, nothing is saved, the box stays open with the text intact, and `#pasteError` shows `MSG_READING_TOO_LONG`.
  - Opening or cancelling the box clears the error.
- Test: pasting a 6,000-character text with no verse numbers and saving shows the whole text on the reading slide, and it is still there, whole, after a reload.

### 14.4 Library rename and delete report write failures [library.spec.js, storage.test.js]

- `libraryRename` and `libraryDelete` return `{ ok: false, error: "quota" | "unavailable" }` when the write fails (4.9 `WriteResult` rules). Nothing else changes in their contract.
- In the UI, a failed rename or delete shows `MSG_LIBRARY_WRITE_FAILED` in `#libraryStatus`.
  - The entry stays listed.
  - A delete removes the entry's session and reading data (`removeSermonData`) only after the write succeeded.
  - `O nome não pode ficar vazio.` is shown only for `error: "empty-name"`.

### 14.5 Working-copy write failures are always visible [import.spec.js, files.spec.js]

- Whenever an action writes the working copy and the write fails, the view where the action happened shows `MSG_WORKING_SAVE_FAILED`:
  - in an import result (`#jsonResult` or `#libraryImportResult`), it appears after the success line, in the same element;
  - in the library and editor views, it appears in `#libraryStatus` and `#editorStatus`.
- As in 5.5, `#editorStatus` keeps showing it until the next successful working-copy write. Re-rendering the editor does not clear it.

### 14.6 The library view refreshes after opening a file [files.spec.js]

After a successful import from **Abrir arquivo JSON** in `#/biblioteca`, the view re-renders at once:
- "Sermão atual" shows the new title.
- The example flag and the `(atual)` tag follow the new working copy.

### 14.7 Appearance still applies when storage throws [appearance.spec.js]

When storage cannot be read at all, the boot script and the UI apply `DEFAULT_SETTINGS`. That includes the case where reading the `localStorage` property itself throws. Theme `system` then follows `prefers-color-scheme`.

Test: with the `localStorage` getter throwing and `colorScheme: "light"`:
- `html[data-theme]` resolves to light (as in 4.10 and 8.4);
- **Seguir o sistema** is checked in `#/aparencia`;
- the page has no errors.

### 14.8 Enter and Space on buttons inside the slide [cover.spec.js, reading.spec.js]

This amends 6.5 and 1.7. The shortcuts also ignore `Enter` and `Space` when the event target is a `button` inside `#stage`, so the focused button activates natively. Examples are `#btnStart`, `#btnReset`, the paste button, and the paste box's **Salvar** and **Cancelar**. The arrow keys, PageUp/PageDown, Home/End and the letter shortcuts are unchanged. Top-bar buttons keep the v1 quirk (1.7).

Tests:
- On the cover after a started session, focusing `#btnReset` and pressing `Enter` resets: `#btnStart` reads `Start` and the timers are zero.
- On the reading slide with no text, focusing the paste button and pressing `Enter` opens the box, and the counter does not change.
- Typing a text, pressing `Tab` to **Salvar** and pressing `Enter` saves the verses, and the slide does not change.

### 14.9 The closed panel is inert [a11y.spec.js]

`#panel` has the `inert` attribute whenever `body` does not have `panel-open`. The attribute is removed when the panel opens, including when it is pinned. There is no visual change.

Test: with the panel closed, repeated `Tab` from the top bar never focuses `#btnPin` or `#btnClose`. With the panel open, they are reachable.

### 14.10 Editor minutes accept a decimal comma everywhere [editor.spec.js]

This amends 6.3. The editor's **Minutos previstos** input is `type="text" inputmode="decimal" autocomplete="off"`. It is read with `parseMinutesInput`, unchanged.

Test: typing `2,5` into the field with `pressSequentially` gives the label line `… · 2,5 min`, and the working copy stores `minutes: 2.5`. This must work whatever the browser's locale is.

### 14.11 Linear-time JSON extraction [json.test.js]

`extractJson` must not re-scan the rest of the text from every code fence. A string of 1,000,000 backticks returns the no-JSON result in under 500 ms.

### 14.12 Live regions stay in the accessibility tree [a11y.spec.js]

This amends 10. The live regions listed in §10 are never `display: none`, `hidden` or `visibility: hidden` while their view is shown, even when empty. An empty one takes no visual space (no margin, padding or border).

Test: in each view, every listed region is rendered (`display` is not `none`) and has zero height while empty. Exception: `#pasteError` (14.3) and the §10 `role="alert"` elements may be hidden while empty.

### 14.13 Phone top bar [layout.spec.js]

This amends 7.3. At viewport widths of 480 px and below, the presenter's top bar is rearranged:
- the counter moves under the item timer;
- `.count` and `#btnDet` never wrap;
- the horizontal padding is reduced.

Nothing changes above 480 px. The computed-style oracle in 7.2 still holds at desktop widths.

Test at 360×740 and 393×851, on an item slide of a sermon with 16 or more slides, with the total timer past 1:00:00, and also with the item timer in overrun (`+12:34`):
- `#slideTimerBox`, `#count`, `#btnDet` and `#timer` lie within the viewport and do not overlap;
- `#count` is a single line;
- the `.top` bar is at most 70 px tall, where the tap zones start.

### 14.14 No focus ring on programmatically focused headings [a11y.spec.js]

This is an exception to 10 ("`outline: none` is never used"): `.view [tabindex="-1"]:focus { outline: none; }`. The headings that get focus when a view opens cannot be operated, so they show no ring. Every interactive control keeps its `:focus-visible` ring.

Test: after opening `#/editar` with the keyboard, the `h1` is `document.activeElement` and its computed `outline-style` is `none`. The next `Tab` reaches a control whose `outline-style` is `solid`.

### 14.15 Reduced motion [layout.spec.js]

Under `@media (prefers-reduced-motion: reduce)`, every transition and animation in the app lasts at most 0.01 ms. Without the preference nothing changes.

Test: with `reducedMotion: "reduce"`, the computed `transition-duration` of `#stage`, `#panel`, `.scrim` and `.progress i` is at most 0.01 ms (each comma-separated value).

### 14.16 Invalid saved dates [library.spec.js]

When an entry's `savedAt` is a string that is not a valid date, its meta line omits the `salvo em …` part. `NaN` is never shown.

### 14.17 New messages (exact strings, 6.6)

| Name | Where | Text |
|---|---|---|
| `MSG_READING_TOO_LONG` | `#pasteError` | `Este texto é longo demais para ser guardado: cada versículo pode ter até 100.000 caracteres, e a leitura, até 999 versículos.` |
| `MSG_LIBRARY_WRITE_FAILED` | `#libraryStatus` | `Não foi possível alterar a biblioteca: o armazenamento do navegador está cheio ou indisponível. Nada foi mudado.` |

### 14.18 Other settled points

- **`Continuar`:** `#btnStart` reads `Continuar` whenever the session has started, as 1.2 now states.
- **Source of truth:** `index.html` is the source. There is no build step, and nothing outside the repo is needed to change the app.
- **Known behavior, not changed:** editing the example while presenting it creates the fork with a fresh session, so the presentation restarts from the cover.

---

## 15. Example reading text: Bíblia Livre Para Todos (v2.0.2)

The user chose to show real Bible text in the example sermon, and picked the modern **Bíblia Livre Para Todos (BLT)**, © 2022 Free Bible Ministry, Inc., licensed CC BY-SA 4.0. Where this section conflicts with an earlier one (8.1, the 12.1 `example` rows, the 12.2 `reading` rows and 13.2), **this section wins**.

### 15.1 The example's content

- `test/fixtures/blt-tiago-2.json` is the verbatim reference: verses 1–13 of Tiago 2 from https://ebible.org/porblt/JAS02.htm, with footnote and cross-reference markup removed, plus the source, copyright and license.
- `examples/sermao-exemplo.json` (byte-identical to the embedded `#example-sermon` block, canonical per `serializeSermon`, valid with 0 warnings):
  - `reading.version` is `"BLT"`.
  - `reading.verses` deep-equals the fixture's `verses` (13 verses, `n` 1–13).
  - The reading slide (`Leitura`, `Tiago 2.1-13`, 2 min) has exactly one details block:
    - `label` is `Texto bíblico`;
    - `text` is `Tiago 2.1-13 na Bíblia Livre Para Todos (BLT), © 2022 Free Bible Ministry, Inc., sem alterações. Licença Creative Commons Atribuição-CompartilhaIgual 4.0 Internacional: creativecommons.org/licenses/by-sa/4.0. Fonte: ebible.org/porblt.`
  - The notes that quote the passage use the BLT's wording:
    - `“um lugar de honra”` and `“fique em pé ali”` (v. 3);
    - `Lei real (Lv 19.18)` and `lei real` (v. 8);
    - `“Ame ao seu próximo como a si mesmo”` (v. 8);
    - `“falar e viver”` (v. 12).
  - Everything else is unchanged:
    - the id `sermao-exemplo`, the title and the passage;
    - 10 non-cover slides and the estimated time of 20 min;
    - the point titles (including `A misericórdia triunfa sobre o juízo`) and the Greek glosses.
- On the example's reading slide, the verses are shown at once with their `sup` numbers. The panel title is `Tiago 2.1-13`, and the panel shows the `Texto bíblico` block, so there is no placeholder.

### 15.2 The paste flow is tested on a sermon without text

- The example now has text, so it no longer shows the paste button.
- The paste flow itself (R-4.3.3 to R-4.3.6, 5.3 and 14.3) is unchanged, and so is its coverage. Tests that used the example's empty reading now use an **empty-reading example**, built in the test helpers. It is a deep copy of the example with:
  - `id: "exemplo-sem-texto"`;
  - `reading.version: "NAA"` and `reading.verses: []`;
  - the reading slide's `details` removed.
- Seeded as the working copy, it shows `Colar texto NAA` and the `Ler o texto em voz alta.` placeholder exactly as the example used to. Its reading override key is `pulpito:exemplo-sem-texto:leitura`.
- Tests about the example's own identity stay on the real example. Those are the badge, the fork, the reserved id and the refusal to save it.

### 15.3 Private guard, check (b), amended

The BLT shares one 42-character phrase with the user's private NAA text by coincidence, in verse 12. It is not quoted here, because it is also NAA text. That shared phrase is not a leak. So:

- The guard first asserts that the example's `reading.verses` (from `examples/sermao-exemplo.json`) deep-equals the fixture's `verses`.
- It then removes every fixture verse text from each published file, replacing each with `"\n"`, before checking that no 40-character window of any original verse appears.
- Checks (a), (c) and (d) are unchanged.

### 15.4 Credits (documentation, not tested)

- The README's "About the example sermon" section names the BLT, its copyright holder, the license and the source.
- It states that the Bible text is under CC BY-SA 4.0 while the rest of the repository is MIT.
