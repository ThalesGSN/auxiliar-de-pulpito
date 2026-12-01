# How to test: timer options

Branches `feature/timer-options` and `feature/timer-colours`.

## Automated

```bash
npm test
```

- Unit: `test/unit/timer-options.test.js` covers:
  - defaults, validation and warning codes;
  - colour and percentage logic (abrupt, gradual, countdown and count-up) and the warn/late toggles;
  - the countdown total;
  - `hideCounter`;
  - the `.srm` round trip, including old files.
- E2E: `test/e2e/timer-options.spec.js` covers:
  - the Timer dialog in PT and EN;
  - the master switch, checkboxes, modes and disabled states;
  - persistence and undo/redo;
  - the cover preview;
  - the slide counter option;
  - live presenter behaviour;
  - `.srm` download and open;
  - mobile, both themes, and contrast.

## Manual checklist

Start the app with `npm run serve`, then open http://127.0.0.1:4173/app/ → **Editar**.

**Timer dialog (stopwatch button next to Design; hover shows "Cronômetro")**
- [ ] It opens as its own dialog, styled like Design. Opening it closes Design, and opening Design closes it.
- [ ] It closes with ✕, with Esc, and with a click outside.
- [ ] With slide 2 selected, opening it switches the canvas to the **cover**, which shows the preview bar: item timer, `1 / N`, general timer.
- [ ] The dialog has the same preview at its top, so it stays visible at any width and on a phone. Closing the dialog returns to slide 2.
- [ ] Switch **Usar cronômetros** off: both timers disappear from the preview, every other control greys out, only the "timers off" note shows, and `T` in the presentation does nothing. Switch it back on: the earlier choices come back.
- [ ] Uncheck **Cronômetro geral**: the general timer disappears from the preview and its mode select greys out. Do the same with **Cronômetro do item**.
- [ ] **Cores** grid: four checkboxes (general/item × **Aviso (amarelo)** / **Atraso (vermelho)**), all checked. Hiding a timer greys out its mode select and its two colour checkboxes; they keep their values.
- [ ] Uncheck the warn checkbox of every visible timer (or hide the ones that still have it): the % field and gradual checkbox grey out, and the "no visible timer uses the warn colour" note appears. The late checkboxes do not matter here.
- [ ] Check **Transição gradual para a cor de aviso**: the % field greys out and its note appears.
- [ ] The labels say "Aviso" / "warn" and "Atraso" / "late"; no "amarelo" wording is left in the field labels (the column headings name the colours on purpose). On a phone the grid fits and each checkbox is a 44 px tap target.
- [ ] Type `80` in % and leave the field: it becomes `50`.
- [ ] Type `1`: it becomes `5`.
- [ ] `Ctrl/Cmd+Z` and redo: the controls and the preview follow.
- [ ] The reset icon appears once something differs from the defaults, and resets everything.
- [ ] Switch to **EN** with 🌐: every label is in English. Check the dark and light themes.
- [ ] On a phone, or about 390 px wide, the dialog fits the screen and every control can be tapped.

**Design → Mostrar o contador de slides**
- [ ] Unchecking it hides `1 / N` in the cover preview at once (it switches to the cover), and hides the counter in the presentation.
- [ ] Design's reset icon restores it.

**Presentation (Apresentar → Start)**
- [ ] With the slide counter hidden (Design), the item timer stays at the top left and the general timer at the top right, in the preview and in the presentation.
- [ ] Switch off: no timers on screen.
- [ ] General timer only, or item timer only: the presentation follows the checkboxes. With only the item timer shown, a tap or click on it pauses and resumes.
- [ ] **Item Progressivo**: the item timer counts up from 00:00 on every slide, including slides without minutes. On a 1-minute slide it turns yellow at 00:48 and red after 01:00 (text stays `01:01`, no `+`); on a slide without minutes it has no colour.
- [ ] **General Progressivo** (the default): with a 2-minute estimate it turns yellow at 01:36 and red after 02:00.
- [ ] Uncheck a timer's **Aviso**: it never turns yellow. Uncheck its **Atraso**: it is never red (a countdown still shows `+mm:ss`, and stays yellow if warn is on).
- [ ] **General Regressivo**: it counts down from the estimated total, turns yellow in the last X%, then red with `+mm:ss`.
- [ ] **% = 50** on a 1-minute item: it turns yellow at 00:30.
- [ ] **Gradual** on a 1-minute item: it gets steadily more yellow. In the dark theme the digits stay readable the whole way, switching to dark ink at about half-yellow.
- [ ] Change any option in the editor and go back: it applies at once, without a reload.

**Files**
- [ ] With non-default options, **☰ → Salvar arquivo**: the `.srm` has an 11-key `"timers"` block before `"slides"`, and `"hideCounter": true` in `appearance` if the counter is hidden.
- [ ] With the defaults, there is no `timers` key and no `hideCounter`.
- [ ] Open an older `.srm` or `.json`, including one with the 7-key `timers` block: no warnings, and the four colour checkboxes checked.
- [ ] Open a file with `"warnPercent": 99`, `"itemMode": "sideways"` or `"itemLate": "no"`: a warning appears and that field falls back to its default.
- [ ] Save to **Sermões salvos**, reload, and reopen: the options are kept.
