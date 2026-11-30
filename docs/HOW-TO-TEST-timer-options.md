# How to test: timer options

Branch `feature/timer-options`.

## Automated

```bash
npm test
```

- Unit: `test/unit/timer-options.test.js` covers defaults, validation and warning codes, the colour and percentage logic (abrupt and gradual), the countdown total, and the `.srm` round trip, including old files without `timers`.
- E2E: `test/e2e/timer-options.spec.js` covers the editor section in PT and EN, persistence, undo and redo, live presenter behaviour, `.srm` download and open, mobile, and both themes.

## Manual checklist

Start the app with `npm run serve`, then open http://127.0.0.1:4173/app/.

**Editor (Editar → Design → Cronômetro / Timer)**
- [ ] The section sits below the font choice and looks like the rest of the popover in the **dark** theme.
- [ ] Same in the **light** theme.
- [ ] Switch to **EN** with 🌐: every label and option is in English. Switch back to **PT**: every label is in Portuguese.
- [ ] Check **Transição gradual**: the % field is disabled and the note "No modo gradual, o limite de amarelo não se aplica." appears. Uncheck it: the field is enabled again and the note goes away.
- [ ] Type `80` in the % field and leave the field: it becomes `50`. Type `1`: it becomes `5`.
- [ ] `Ctrl/Cmd+Z` undoes each change and the controls follow.
- [ ] On a phone, or with the browser's device toolbar at about 390 px wide, the section fits the screen and every control can be tapped.

**Presentation (Apresentar → Start)**
- [ ] **Mostrar = Nenhum**: no timers on screen. `T` still pauses and resumes; check by switching back to "Geral e do item".
- [ ] **Só o do item** on a phone or tablet: tapping the item timer pauses it (dimmed), and tapping again resumes.
- [ ] **Só o geral**: only the total timer is shown.
- [ ] **Só o do item**: only the item timer is shown.
- [ ] **Regressivo**: the general timer starts at the sermon's estimated total and counts down. It turns yellow in the last X%, then red with `+mm:ss` once time is over.
- [ ] **% = 50** on a 1-minute item: the item timer turns yellow at 00:30.
- [ ] **Gradual** on a 1-minute item: the timer gets steadily more yellow (about half-yellow at 00:30, fully yellow at 00:00), then turns red once time is over. In the **dark** theme the digits stay readable the whole way, switching from light to dark ink at about half-yellow.
- [ ] Change an option in the editor, then go back to the presentation: it applies at once, without a reload.

**Files**
- [ ] With non-default options, **☰ → Salvar arquivo**: the `.srm` contains a `"timers": {…}` block just before `"slides"`.
- [ ] With all options at their defaults, the saved file has no `timers` key.
- [ ] Open an older `.srm` or `.json` without `timers`: it opens without warnings, and the controls show the defaults (both timers, Progressivo, 20%, gradual off).
- [ ] Open a file with `"warnPercent": 99`: the import shows a warning and the value falls back to 20.
- [ ] Save the sermon to **Sermões salvos**, reload, and open it: the options are kept.
