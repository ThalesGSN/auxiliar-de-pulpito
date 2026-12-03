// Timer options (timer-spec.md, changed by timer-spec-v2.md and timer-spec-v3.md): the dedicated "Cronômetro" dialog in
// the editor (#btnTimers / #edTimers) with its per-timer warn / late colour toggles, its persistence in the sermon
// (working copy and .srm file), its live effect on the presenter (count-up colours included), the presenter-bar preview
// on the cover and in the dialogs, and the slide counter option in Design.
const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const { openApp, go, workingCopy, readKey, trackErrors, KEYS, clickMore, reload } = require("./helpers/app");
const { fixtureText, fixtureJson } = require("./helpers/fixtures");
const { sermon, cover, item } = require("./helpers/sermons");
const { openEditor, openDesign, design, selectSlide, canvas, thumb , saveVia } = require("./helpers/editor");
const { contrast } = require("./helpers/style");

// A control that does not exist yet should fail fast, not after the whole test timeout.
test.use({ actionTimeout: 10_000 });

const DEFAULTS = {
  enabled: true, showTotal: true, showItem: true, totalMode: "up", itemMode: "down",
  totalWarn: true, totalLate: true, itemWarn: true, itemLate: true, warnPercent: 20, colorMode: "abrupt",
};
const TIMER_KEYS = ["enabled", "showTotal", "showItem", "totalMode", "itemMode", "totalWarn", "totalLate", "itemWarn", "itemLate", "warnPercent", "colorMode"];
/** The colour toggles: key, checkbox id, PT and EN accessible names. */
const TOGGLES = [
  { key: "totalWarn", id: "timerTotalWarn", pt: "Cor de aviso no cronômetro geral", en: "Warn colour on the general timer" },
  { key: "totalLate", id: "timerTotalLate", pt: "Cor de atraso no cronômetro geral", en: "Late colour on the general timer" },
  { key: "itemWarn", id: "timerItemWarn", pt: "Cor de aviso no cronômetro do item", en: "Warn colour on the item timer" },
  { key: "itemLate", id: "timerItemLate", pt: "Cor de atraso no cronômetro do item", en: "Late colour on the item timer" },
];
const LABELS = {
  pt: {
    lang: "pt",
    button: "Cronômetro",
    heading: "Cronômetro",
    close: "Fechar",
    reset: "Usar padrão",
    enabled: "Usar cronômetros",
    showLegend: "Mostrar",
    showTotal: "Cronômetro geral",
    showItem: "Cronômetro do item",
    totalMode: "Modo do cronômetro geral",
    itemMode: "Modo do cronômetro do item",
    modeOptions: ["Progressivo", "Regressivo"],
    colorsLegend: "Cores",
    colorRows: ["Cronômetro geral", "Cronômetro do item"],
    colorCols: ["Aviso (amarelo)", "Atraso (vermelho)"],
    warnPercent: "Aviso nos últimos (%)",
    gradual: "Transição gradual para a cor de aviso",
    warnNote: "No modo gradual, o limite do aviso não se aplica.",
    offNote: "Os cronômetros não aparecem na apresentação.",
    colorNote: "Nenhum cronômetro visível usa a cor de aviso.",
    counter: "Mostrar o contador de slides",
    preview: "Prévia da barra da apresentação",
  },
  en: {
    lang: "en",
    button: "Timer",
    heading: "Timer",
    close: "Close",
    reset: "Use default",
    enabled: "Use timers",
    showLegend: "Show",
    showTotal: "General timer",
    showItem: "Item timer",
    totalMode: "General timer mode",
    itemMode: "Item timer mode",
    modeOptions: ["Count up", "Countdown"],
    colorsLegend: "Colours",
    colorRows: ["General timer", "Item timer"],
    colorCols: ["Warn (yellow)", "Late (red)"],
    warnPercent: "Warn in the last (%)",
    gradual: "Gradual fade to the warn colour",
    warnNote: "In gradual mode the warn threshold does not apply.",
    offNote: "Timers do not appear in the presentation.",
    colorNote: "No visible timer uses the warn colour.",
    counter: "Show the slide counter",
    preview: "Presentation bar preview",
  },
};

const dialog = (page) => page.locator("#edTimers");
const btnTimers = (page) => page.locator("#btnTimers");
const enabled = (page) => page.locator("#timersEnabled");
const showTotal = (page) => page.locator("#timerShowTotal");
const showItem = (page) => page.locator("#timerShowItem");
const totalMode = (page) => page.locator("#timerTotalMode");
const itemMode = (page) => page.locator("#timerItemMode");
const warnPercent = (page) => page.locator("#timerWarnPercent");
const gradual = (page) => page.locator("#timerGradual");
const warnNote = (page) => page.locator("#timerWarnNote");
const offNote = (page) => page.locator("#timersOffNote");
const colorNote = (page) => page.locator("#timerColorNote");
const colorsGroup = (page) => page.locator("#timerColorsGroup");
const totalWarn = (page) => page.locator("#timerTotalWarn");
const totalLate = (page) => page.locator("#timerTotalLate");
const itemWarn = (page) => page.locator("#timerItemWarn");
const itemLate = (page) => page.locator("#timerItemLate");
const toggle = (page, key) => page.locator(`#${TOGGLES.find((t) => t.key === key).id}`);
const resetBtn = (page) => page.locator("#btnTimersReset");
const closeBtn = (page) => page.locator("#btnTimersClose");
const showCounter = (page) => page.locator("#showCounter");
const preview = (page) => page.locator("#edBarPreview");
const pv = (page, name) => page.locator(`#edBarPreview [data-preview="${name}"]`);
const total = (page) => page.locator("#timer");
const box = (page) => page.locator("#slideTimerBox");
const itemText = (page) => page.locator("#slideTimer");
const count = (page) => page.locator("#count");

/** Every control in the dialog except the master switch. */
const dependents = (page) => [
  showTotal(page), showItem(page), totalMode(page), itemMode(page),
  totalWarn(page), totalLate(page), itemWarn(page), itemLate(page), warnPercent(page), gradual(page),
];

/** Two one-minute items: the total estimate is 2 minutes. */
function timed(timers, id = "cronometro-e2e") {
  const s = sermon({ id, title: "Cronômetro configurável", slides: [cover(), item("A", { minutes: 1 }), item("B", { minutes: 1 })] });
  if (timers) s.timers = timers;
  return s;
}

/** First item 3 min, second 2.5 min: countdown samples "03:00" (item) and "05:30" (total). */
function sampled(timers, id = "amostra-e2e") {
  const s = sermon({ id, title: "Prévia da barra", slides: [cover(), item("A", { minutes: 3 }), item("B", { minutes: 2.5 }), item("C")] });
  if (timers) s.timers = timers;
  return s;
}

const storedTimers = async (page) => (await workingCopy(page))?.sermon.timers;
const hasTimersKey = async (page) => "timers" in ((await workingCopy(page))?.sermon ?? {});
const storedAppearance = async (page) => (await workingCopy(page))?.sermon.appearance;

/** True when a hint says nothing: hidden, or empty. */
async function isSilent(locator) {
  await expect(locator).toBeAttached();
  return locator.evaluate((el) => el.hidden || getComputedStyle(el).display === "none" || el.textContent.trim() === "");
}

const warnMix = (locator) => locator.evaluate((el) => el.style.getPropertyValue("--warn-mix").trim());

async function setWarnPercent(page, value) {
  await warnPercent(page).fill(String(value));
  await warnPercent(page).press("Tab");
}

/** Opens the Timer dialog (#btnTimers toggles it). */
async function openTimers(page) {
  await expect(btnTimers(page), "the toolbar has the Timer button").toBeVisible();
  if (await dialog(page).isHidden()) await btnTimers(page).click();
  await expect(dialog(page)).toBeVisible();
  return dialog(page);
}

async function openTimerDialog(page, options = {}) {
  await openEditor(page, options);
  await openTimers(page);
}

async function openCounterDesign(page, options = {}) {
  await openEditor(page, options);
  await openDesign(page);
  await expect(showCounter(page), "#showCounter is in Design").toBeAttached();
}

// The timers tick every 250 ms; pause, let a tick run, read, then resume (see timers.spec.js).
async function hold(page) {
  await page.keyboard.press("t");
  await page.clock.runFor(300);
}
const release = (page) => page.keyboard.press("t");

async function startPresentation(page, s, n = 2) {
  await openApp(page, { sermon: s, clock: true });
  await page.keyboard.press("ArrowRight");
  await expect(count(page)).toHaveText(`1 / ${n}`);
}

async function expectDialogLabels(page, L) {
  const d = dialog(page);
  await expect(btnTimers(page)).toHaveText(L.button);
  await expect(d.locator("h2#edTimersHeading")).toHaveText(L.heading);
  await expect(closeBtn(page)).toHaveAttribute("aria-label", L.close);
  await expect(resetBtn(page)).toHaveAttribute("aria-label", L.reset);
  await expect(d.getByRole("switch", { name: L.enabled, exact: true })).toHaveAttribute("id", "timersEnabled");
  await expect(d.getByLabel(L.enabled, { exact: true })).toHaveAttribute("id", "timersEnabled");
  await expect(d.locator("#timerShowGroup > legend")).toHaveText(L.showLegend);
  await expect(d.getByLabel(L.showTotal, { exact: true })).toHaveAttribute("id", "timerShowTotal");
  await expect(d.getByLabel(L.showItem, { exact: true })).toHaveAttribute("id", "timerShowItem");
  await expect(d.getByLabel(L.totalMode, { exact: true })).toHaveAttribute("id", "timerTotalMode");
  await expect(d.getByLabel(L.itemMode, { exact: true })).toHaveAttribute("id", "timerItemMode");
  await expect(d.getByLabel(L.warnPercent, { exact: true })).toHaveAttribute("id", "timerWarnPercent");
  await expect(d.getByLabel(L.gradual, { exact: true })).toHaveAttribute("id", "timerGradual");
  await expect(totalMode(page).locator("option")).toHaveText(L.modeOptions);
  await expect(itemMode(page).locator("option")).toHaveText(L.modeOptions);
  await expect(d.locator("#timerColorsGroup > legend")).toHaveText(L.colorsLegend);
  for (const text of [...L.colorRows, ...L.colorCols]) await expect(colorsGroup(page), `the colour grid shows "${text}"`).toContainText(text);
  for (const t of TOGGLES) {
    const name = t[L.lang];
    await expect(page.locator(`#${t.id}`)).toHaveAttribute("aria-label", name);
    await expect(d.getByRole("checkbox", { name, exact: true }), `the checkbox named "${name}"`).toHaveAttribute("id", t.id);
    await expect(d.getByLabel(name, { exact: true })).toHaveAttribute("id", t.id);
  }
}

async function expectControls(page, timers) {
  const checked = async (loc, on) => (on ? expect(loc).toBeChecked() : expect(loc).not.toBeChecked());
  await checked(enabled(page), timers.enabled);
  await checked(showTotal(page), timers.showTotal);
  await checked(showItem(page), timers.showItem);
  await expect(totalMode(page)).toHaveValue(timers.totalMode);
  await expect(itemMode(page)).toHaveValue(timers.itemMode);
  await expect(warnPercent(page)).toHaveValue(String(timers.warnPercent));
  await checked(gradual(page), timers.colorMode === "gradual");
  for (const t of TOGGLES) await checked(page.locator(`#${t.id}`), timers[t.key]);
}

// ---------------------------------------------------------------------------
// Editor: the Timer dialog
// ---------------------------------------------------------------------------

test("[v2-dialog] #btnTimers sits right after the Design button in .ed-timers-wrap; the dialog markup; #timerGroup is gone from Design", async ({ page }) => {
  const errors = trackErrors(page);
  await openEditor(page, { sermon: timed() });
  const btn = btnTimers(page);
  await expect(btn).toBeVisible();
  await expect(btn).toHaveText("Cronômetro");
  await expect(btn).toHaveAttribute("aria-haspopup", "dialog");
  await expect(btn).toHaveAttribute("aria-controls", "edTimers");
  await expect(btn).toHaveAttribute("aria-expanded", "false");
  const placed = await page.evaluate(() => {
    const wrap = document.querySelector(".ed-design-wrap");
    const next = wrap && wrap.nextElementSibling;
    return { next: next ? next.className : null, holds: !!(next && next.contains(document.getElementById("btnTimers")) && next.contains(document.getElementById("edTimers"))) };
  });
  expect(placed.next, ".ed-timers-wrap follows .ed-design-wrap").toMatch(/\bed-timers-wrap\b/);
  expect(placed.holds, ".ed-timers-wrap holds #btnTimers and #edTimers").toBe(true);

  await expect(dialog(page)).toBeHidden();
  await expect(dialog(page)).toHaveAttribute("role", "dialog");
  await expect(dialog(page)).toHaveAttribute("aria-labelledby", "edTimersHeading");
  await expect(dialog(page)).toHaveClass(/\bed-design\b/);
  await expect(dialog(page)).toHaveClass(/\bed-timers\b/);

  await expect(page.locator("#timerGroup")).toHaveCount(0);
  await expect(design(page).locator("#timerTotalMode, #timerWarnPercent, #timerGradual, #timerShow")).toHaveCount(0);
  await expect(page.locator("#timerShow")).toHaveCount(0);

  await openTimers(page);
  await expect(btn).toHaveAttribute("aria-expanded", "true");
  await expect(closeBtn(page)).toBeVisible();
  const order = await page.evaluate(() =>
    ["timersEnabled", "timerShowGroup", "timerTotalMode", "timerItemMode", "timerColorsGroup", "timerWarnPercent", "timerGradual"].map((id) => {
      const el = document.getElementById(id);
      return el ? [...document.querySelectorAll("#edTimers *")].indexOf(el) : -1;
    }),
  );
  expect(order.every((i) => i >= 0), "every control is inside #edTimers").toBe(true);
  expect([...order].sort((a, b) => a - b), "controls in the spec order").toEqual(order);
  await expect(page.locator("#timerShowGroup")).toHaveJSProperty("tagName", "FIELDSET");
  await expect(enabled(page)).toHaveAttribute("type", "checkbox");
  await expect(enabled(page)).toHaveAttribute("role", "switch");
  await expect(showTotal(page)).toHaveAttribute("type", "checkbox");
  await expect(showItem(page)).toHaveAttribute("type", "checkbox");
  expect(await totalMode(page).locator("option").evaluateAll((os) => os.map((o) => o.value))).toEqual(["up", "down"]);
  expect(await itemMode(page).locator("option").evaluateAll((os) => os.map((o) => o.value))).toEqual(["up", "down"]);
  await expect(warnPercent(page)).toHaveAttribute("type", "number");
  await expect(warnPercent(page)).toHaveAttribute("min", "5");
  await expect(warnPercent(page)).toHaveAttribute("max", "50");
  await expect(warnPercent(page)).toHaveAttribute("step", "1");
  await expect(gradual(page)).toHaveAttribute("type", "checkbox");
  await expect(colorsGroup(page)).toHaveJSProperty("tagName", "FIELDSET");
  for (const t of TOGGLES) await expect(colorsGroup(page).locator(`#${t.id}`)).toHaveAttribute("type", "checkbox");
  for (const note of [warnNote(page), offNote(page), colorNote(page)]) await expect(note).toBeAttached();

  await expectControls(page, DEFAULTS);
  for (const c of [enabled(page), ...dependents(page)]) await expect(c).toBeEnabled();
  expect(await isSilent(warnNote(page))).toBe(true);
  expect(await isSilent(offNote(page))).toBe(true);
  expect(await isSilent(colorNote(page))).toBe(true);
  await expect(resetBtn(page)).toBeHidden();
  expect(await hasTimersKey(page), "opening the dialog changes nothing").toBe(false);
  errors.assertNone();
});

test("[v2-dialog] the button toggles the dialog; ✕, Esc and a click outside close it and return focus", async ({ page }) => {
  await openEditor(page, { sermon: timed() });
  const btn = btnTimers(page);
  await expect(btn).toBeVisible();
  await btn.click();
  await expect(dialog(page)).toBeVisible();
  await expect(btn).toHaveAttribute("aria-expanded", "true");
  await btn.click();
  await expect(dialog(page)).toBeHidden();
  await expect(btn).toHaveAttribute("aria-expanded", "false");

  await btn.click();
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect(btn).toHaveAttribute("aria-expanded", "false");
  await expect(btn).toBeFocused();

  await btn.click();
  await closeBtn(page).click();
  await expect(dialog(page)).toBeHidden();
  await expect(btn).toBeFocused();

  await btn.click();
  await expect(dialog(page)).toBeVisible();
  await page.locator("#edSlideName").click();
  await expect(dialog(page)).toBeHidden();
  await expect(btn).toHaveAttribute("aria-expanded", "false");
});

test("[v2-dialog] only one of Design and Timer is open at a time", async ({ page }) => {
  await openEditor(page, { sermon: timed() });
  await openDesign(page);
  await expect(btnTimers(page)).toBeVisible();
  await btnTimers(page).click();
  await expect(dialog(page)).toBeVisible();
  await expect(design(page)).toBeHidden();
  await expect(page.locator("#btnDesign")).toHaveAttribute("aria-expanded", "false");

  await page.locator("#btnDesign").click();
  await expect(design(page)).toBeVisible();
  await expect(dialog(page)).toBeHidden();
  await expect(btnTimers(page)).toHaveAttribute("aria-expanded", "false");
});

test("[v2-dialog] the exact Portuguese labels", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await expectDialogLabels(page, LABELS.pt);
});

test("[v2-dialog] in English the dialog has the exact English labels and notes", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed(), seed: { "pulpito-app:lang": "en" } });
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expectDialogLabels(page, LABELS.en);
  await gradual(page).check();
  await expect(warnNote(page)).toHaveText(LABELS.en.warnNote);
  await gradual(page).uncheck();
  await itemWarn(page).uncheck();
  await totalWarn(page).uncheck();
  await expect(colorNote(page)).toHaveText(LABELS.en.colorNote);
  await enabled(page).uncheck();
  await expect(offNote(page)).toHaveText(LABELS.en.offNote);
});

test("[v2-dialog] switching the language translates the dialog in place", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await expectDialogLabels(page, LABELS.pt);
  await page.keyboard.press("Escape");
  await page.locator("#edMore").click();
  await clickMore(page, "#edLang");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await openTimers(page);
  await expectDialogLabels(page, LABELS.en);
});

test("[v2-switch][v3] the master switch disables every other control (the colour toggles too) and shows the off note; values are kept when re-enabled", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await totalMode(page).selectOption("down");
  await setWarnPercent(page, 35);
  await showItem(page).uncheck();
  const before = { ...DEFAULTS, totalMode: "down", warnPercent: 35, showItem: false };
  await expect.poll(() => storedTimers(page)).toEqual(before);

  await enabled(page).uncheck();
  await expect.poll(() => storedTimers(page)).toEqual({ ...before, enabled: false });
  for (const c of dependents(page)) await expect(c).toBeDisabled();
  await expect(enabled(page)).toBeEnabled();
  await expect(offNote(page)).toBeVisible();
  await expect(offNote(page)).toHaveText(LABELS.pt.offNote);
  await expectControls(page, { ...before, enabled: false });

  await enabled(page).check();
  await expect.poll(() => storedTimers(page)).toEqual(before);
  await expect.poll(() => isSilent(offNote(page))).toBe(true);
  await expectControls(page, before);
  for (const c of [showTotal(page), showItem(page), totalMode(page), totalWarn(page), totalLate(page), warnPercent(page), gradual(page)]) await expect(c).toBeEnabled();
  await expect(itemMode(page), "showItem is still off").toBeDisabled();
  await expect(itemWarn(page), "showItem is still off").toBeDisabled();
  await expect(itemLate(page), "showItem is still off").toBeDisabled();
});

test("[v2-show][v3] a show checkbox off disables its mode select and its two colour checkboxes, which keep their values", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await totalLate(page).uncheck();
  await itemWarn(page).uncheck();
  const start = { ...DEFAULTS, totalLate: false, itemWarn: false };
  await expect.poll(() => storedTimers(page)).toEqual(start);

  await showTotal(page).uncheck();
  for (const c of [totalMode(page), totalWarn(page), totalLate(page)]) await expect(c).toBeDisabled();
  for (const c of [itemMode(page), itemWarn(page), itemLate(page)]) await expect(c).toBeEnabled();
  await expect.poll(() => storedTimers(page)).toEqual({ ...start, showTotal: false });
  await expect(totalWarn(page), "keeps its value").toBeChecked();
  await expect(totalLate(page), "keeps its value").not.toBeChecked();

  await showItem(page).uncheck();
  for (const c of [itemMode(page), itemWarn(page), itemLate(page)]) await expect(c).toBeDisabled();
  await expect.poll(() => storedTimers(page)).toEqual({ ...start, showTotal: false, showItem: false });
  await expect(itemWarn(page), "keeps its value").not.toBeChecked();
  await expect(itemLate(page), "keeps its value").toBeChecked();

  await showTotal(page).check();
  for (const c of [totalMode(page), totalWarn(page), totalLate(page)]) await expect(c).toBeEnabled();
  for (const c of [itemMode(page), itemWarn(page), itemLate(page)]) await expect(c).toBeDisabled();
  await showItem(page).check();
  for (const c of [itemMode(page), itemWarn(page), itemLate(page)]) await expect(c).toBeEnabled();
  await expect.poll(() => storedTimers(page)).toEqual(start);
  await expectControls(page, start);
});

test("[v3-rules] both modes count-up no longer disables the threshold or gradual: colours apply to count-up too", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await itemMode(page).selectOption("up");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, itemMode: "up" });
  await expect(totalMode(page)).toHaveValue("up");
  await expect(warnPercent(page)).toBeEnabled();
  await expect(gradual(page)).toBeEnabled();
  for (const t of TOGGLES) await expect(page.locator(`#${t.id}`)).toBeEnabled();
  expect(await isSilent(colorNote(page))).toBe(true);
});

test("[T-4] the gradual checkbox disables the percentage and shows the note; unchecking restores both", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await expect(warnPercent(page)).toBeEnabled();
  await gradual(page).check();
  await expect(warnPercent(page)).toBeDisabled();
  await expect(warnNote(page)).toBeVisible();
  await expect(warnNote(page)).toHaveText(LABELS.pt.warnNote);
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, colorMode: "gradual" });

  await gradual(page).uncheck();
  await expect(warnPercent(page)).toBeEnabled();
  await expect.poll(() => isSilent(warnNote(page))).toBe(true);
  await expect.poll(() => hasTimersKey(page), "back to every default: no timers key").toBe(false);
});

test("[T-4] an out-of-range percentage is never stored: clamped to 5..50 or ignored", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  for (const value of ["80", "2", "0"]) {
    await setWarnPercent(page, value);
    // A later, valid edit on another control proves the percentage edit was processed first.
    const next = (await totalMode(page).inputValue()) === "down" ? "up" : "down";
    await totalMode(page).selectOption(next);
    await expect.poll(async () => (await storedTimers(page))?.totalMode ?? "up").toBe(next);
    const stored = (await storedTimers(page))?.warnPercent ?? 20;
    expect(Number.isInteger(stored), `stored after typing ${value}`).toBe(true);
    expect([20, 50, 5], `clamped or ignored after typing ${value}`).toContain(stored);
  }
});

test("[v2-dialog][T-1] every control is stored in the working copy's sermon.timers and survives a reload", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  // the colour controls first (once gradual is on, the percentage is disabled)
  await setWarnPercent(page, 35);
  await gradual(page).check();
  await totalMode(page).selectOption("down");
  await showTotal(page).uncheck();
  await itemMode(page).selectOption("up");
  const all = { ...DEFAULTS, showTotal: false, totalMode: "down", itemMode: "up", warnPercent: 35, colorMode: "gradual" };
  await expect.poll(() => storedTimers(page)).toEqual(all);
  expect((await workingCopy(page)).dirty).toBe(true);
  const raw = await readKey(page, KEYS.current);
  expect(Object.keys(raw.sermon.timers)).toEqual(TIMER_KEYS);
  const rootKeys = Object.keys(raw.sermon);
  expect(rootKeys.indexOf("timers")).toBeLessThan(rootKeys.indexOf("slides"));

  await reload(page);
  await openTimers(page);
  await expectControls(page, all);
  await expect(totalMode(page)).toBeDisabled();
  await expect(warnPercent(page)).toBeDisabled();
  await expect(warnNote(page)).toHaveText(LABELS.pt.warnNote);
});

test("[v2-dialog] the reset icon shows only with non-default timers and resets them", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await expect(resetBtn(page)).toBeHidden();
  await enabled(page).uncheck();
  await expect(resetBtn(page)).toBeVisible();
  await expect(resetBtn(page)).toHaveAttribute("aria-label", "Usar padrão");
  await resetBtn(page).click();
  await expect.poll(() => hasTimersKey(page)).toBe(false);
  await expect(dialog(page)).toBeVisible();
  await expectControls(page, DEFAULTS);
  for (const c of dependents(page)) await expect(c).toBeEnabled();
  await expect(resetBtn(page)).toBeHidden();

  await reload(page);
  await openTimers(page);
  await expect(resetBtn(page), "still the defaults after the reload").toBeHidden();
  await itemMode(page).selectOption("up");
  await page.keyboard.press("Escape");
  await openTimers(page);
  await expect(resetBtn(page)).toBeVisible();
});

test("[v2-dialog][E-7.1] undo and redo restore the controls and the cover preview", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await expect(canvas(page)).toHaveAttribute("data-type", "cover");
  await showTotal(page).uncheck();
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, showTotal: false });
  await expect(pv(page, "total")).toHaveAttribute("hidden", "");

  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => hasTimersKey(page)).toBe(false);
  await expect(pv(page, "total")).not.toHaveAttribute("hidden", "");
  await openTimers(page);
  await expect(showTotal(page)).toBeChecked();
  await expect(totalMode(page)).toBeEnabled();

  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, showTotal: false });
  await expect(pv(page, "total")).toHaveAttribute("hidden", "");
  await openTimers(page);
  await expect(showTotal(page)).not.toBeChecked();
  await expect(totalMode(page)).toBeDisabled();
});

test("[v2-dialog] undo with the toolbar button reverts a gradual change, re-enabling the percentage", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed({ ...DEFAULTS, warnPercent: 30 }) });
  await expectControls(page, { ...DEFAULTS, warnPercent: 30 });
  await gradual(page).check();
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, warnPercent: 30, colorMode: "gradual" });
  await page.keyboard.press("Escape");
  await page.locator("#btnUndo").click();
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, warnPercent: 30 });
  await openTimers(page);
  await expect(gradual(page)).not.toBeChecked();
  await expect(warnPercent(page)).toBeEnabled();
  await expect(warnPercent(page)).toHaveValue("30");
});

test("[v2-dialog] changing the example forks it, like the appearance controls do", async ({ page }) => {
  await openTimerDialog(page);
  expect((await workingCopy(page)).sermon.id).toBe("sermao-exemplo");
  await totalMode(page).selectOption("down");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, totalMode: "down" });
  expect((await workingCopy(page)).sermon.id).not.toBe("sermao-exemplo");
});

// ---------------------------------------------------------------------------
// Presenter
// ---------------------------------------------------------------------------

test("[v2-switch] timers switched off: both timers hidden, the counter still shows, and T does nothing", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, enabled: false }));
  await page.clock.runFor(300);
  await expect(count(page)).toBeVisible();
  await expect(total(page)).toBeHidden();
  await expect(box(page)).toBeHidden();
  await page.keyboard.press("t");
  await page.clock.runFor(300);
  await expect(total(page)).not.toHaveClass(/paused/);
});

test("[v2-switch] switched off, the show and mode values do not bring a timer back", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, enabled: false, itemMode: "up", totalMode: "down" }));
  await page.clock.runFor(5_000);
  await expect(count(page)).toBeVisible();
  await expect(total(page)).toBeHidden();
  await expect(box(page)).toBeHidden();
});

test("[v2-show] showTotal off keeps only the item timer; showItem off keeps only the general one", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, showTotal: false }));
  await page.clock.runFor(300);
  await expect(total(page)).toBeHidden();
  await expect(box(page)).toBeVisible();
  await expect(itemText(page)).toHaveText("01:00");

  await startPresentation(page, timed({ ...DEFAULTS, showItem: false }, "so-geral"));
  await page.clock.runFor(300);
  await expect(total(page)).toBeVisible();
  await expect(box(page)).toBeHidden();
});

test("[T-3][v3] by default both timers show; the general one counts up and the item one counts down (data-mode)", async ({ page }) => {
  await startPresentation(page, timed());
  await page.clock.runFor(300);
  await expect(total(page)).toBeVisible();
  await expect(box(page)).toBeVisible();
  await expect(total(page)).toHaveAttribute("data-mode", "up");
  await expect(box(page)).toHaveAttribute("data-mode", "down");
  await page.clock.runFor(29_700);
  await hold(page);
  await expect(total(page)).toHaveText("00:30");
  await expect(total(page), "30 s of a 2-minute estimate: no colour yet").not.toHaveClass(/\bwarn\b|\bover\b/);
});

test("[v3-up] the general count-up takes its colours from the estimate: warn from 80%, late past it, no + in the text", async ({ page }) => {
  // two one-minute items: the estimate is 2 minutes, so warn from 96 s and late after 120 s
  await startPresentation(page, timed());
  await page.clock.runFor(95_000);
  await hold(page);
  await expect(total(page)).toHaveAttribute("data-mode", "up");
  await expect(total(page)).toHaveText("01:35");
  await expect(total(page)).not.toHaveClass(/\bwarn\b|\bover\b/);
  await release(page);

  await page.clock.runFor(1_000);
  await hold(page);
  await expect(total(page)).toHaveText("01:36");
  await expect(total(page)).toHaveClass(/\bwarn\b/);
  await expect(total(page)).not.toHaveClass(/\bover\b/);
  await release(page);

  await page.clock.runFor(25_000);
  await hold(page);
  await expect(total(page)).toHaveText("02:01");
  await expect(total(page)).toHaveClass(/\bover\b/);
  await expect(total(page)).not.toHaveClass(/\bwarn\b/);
  await expect(total(page)).toHaveAttribute("data-mode", "up");
});

test("[v3-up] item count-up on a 1-minute slide: warn at 48 s, late past 60 s with the plain elapsed text 01:01", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, itemMode: "up" }));
  await page.clock.runFor(47_000);
  await hold(page);
  await expect(box(page)).toHaveAttribute("data-mode", "up");
  await expect(itemText(page)).toHaveText("00:47");
  await expect(box(page)).not.toHaveClass(/\bwarn\b|\bover\b|\bgradual\b/);
  await release(page);

  await page.clock.runFor(1_000);
  await hold(page);
  await expect(itemText(page)).toHaveText("00:48");
  await expect(box(page)).toHaveClass(/\bwarn\b/);
  await expect(box(page)).not.toHaveClass(/\bover\b/);
  await release(page);

  await page.clock.runFor(13_000);
  await hold(page);
  await expect(itemText(page)).toHaveText("01:01");
  await expect(box(page)).toHaveClass(/\bover\b/);
  await expect(box(page)).not.toHaveClass(/\bwarn\b/);
  await expect(box(page)).toHaveAttribute("data-mode", "up");
});

test("[v3-up] item count-up, gradual: class gradual and --warn-mix follow elapsed / plan; no warn class; late past the plan", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, itemMode: "up", colorMode: "gradual" }));
  await page.clock.runFor(300);
  await expect(box(page)).toHaveClass(/\bgradual\b/);
  await page.clock.runFor(29_700); // 30 s of 60
  await hold(page);
  await expect(itemText(page)).toHaveText("00:30");
  expect(parseFloat(await warnMix(box(page)))).toBeCloseTo(0.5, 2);
  await expect(box(page)).not.toHaveClass(/\bwarn\b/);
  await release(page);

  await page.clock.runFor(18_000); // 48 s: 0.8
  await hold(page);
  expect(parseFloat(await warnMix(box(page)))).toBeCloseTo(0.8, 2);
  await release(page);

  await page.clock.runFor(13_000); // 61 s: late
  await hold(page);
  await expect(itemText(page)).toHaveText("01:01");
  await expect(box(page)).toHaveClass(/\bover\b/);
});

test("[v3-up] the general count-up, gradual: --warn-mix follows elapsed / estimate", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, colorMode: "gradual" }));
  await page.clock.runFor(300);
  await expect(total(page)).toHaveClass(/\bgradual\b/);
  await page.clock.runFor(59_700); // 60 s of 120
  await hold(page);
  await expect(total(page)).toHaveText("01:00");
  expect(parseFloat(await warnMix(total(page)))).toBeCloseTo(0.5, 2);
  await expect(total(page)).not.toHaveClass(/\bwarn\b/);
});

test("[v2-item-up] item count-up shows on a slide without minutes", async ({ page }) => {
  const s = sermon({ id: "sem-minutos-up", slides: [cover(), item("A"), item("B")] });
  s.timers = { ...DEFAULTS, itemMode: "up" };
  await startPresentation(page, s);
  await page.clock.runFor(5_000);
  await hold(page);
  await expect(box(page)).toBeVisible();
  await expect(itemText(page)).toHaveText("00:05");
  await expect(box(page)).toHaveAttribute("data-mode", "up");
});

test("[T-3] countdown: the general timer shows the time left of the estimate, then warn, then over", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, totalMode: "down" }));
  await page.clock.runFor(300);
  await expect(total(page)).toHaveAttribute("data-mode", "down");
  await hold(page);
  await expect(total(page)).toHaveText("02:00");
  await expect(total(page)).not.toHaveClass(/\bwarn\b|\bover\b/);
  await release(page);

  await page.clock.runFor(65_000);
  await hold(page);
  await expect(total(page)).toHaveText("00:55");
  await expect(total(page)).not.toHaveClass(/\bwarn\b/);
  await release(page);

  await page.clock.runFor(31_000); // 96 s: 24 s left, the last 20%
  await hold(page);
  await expect(total(page)).toHaveText("00:24");
  await expect(total(page)).toHaveClass(/\bwarn\b/);
  await expect(total(page)).not.toHaveClass(/\bover\b/);
  await release(page);

  await page.clock.runFor(25_000); // 121 s: over
  await hold(page);
  await expect(total(page)).toHaveText("+00:01");
  await expect(total(page)).toHaveClass(/\bover\b/);
  await expect(total(page)).not.toHaveClass(/\bwarn\b/);
});

test("[T-3] countdown on a sermon without minutes falls back to counting up", async ({ page }) => {
  const s = sermon({ id: "sem-minutos", slides: [cover(), item("A"), item("B")] });
  s.timers = { ...DEFAULTS, totalMode: "down" };
  await startPresentation(page, s);
  await page.clock.runFor(5_000);
  await hold(page);
  await expect(total(page)).toHaveText("00:05");
  await expect(total(page)).toHaveAttribute("data-mode", "up");
});

test("[T-2][T-3] a custom 50% threshold turns the item timer yellow at half time", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, warnPercent: 50 }));
  await page.clock.runFor(29_000);
  await hold(page);
  await expect(itemText(page)).toHaveText("00:31");
  await expect(box(page)).not.toHaveClass(/\bwarn\b/);
  await release(page);

  await page.clock.runFor(1_000);
  await hold(page);
  await expect(itemText(page)).toHaveText("00:30");
  await expect(box(page)).toHaveClass(/\bwarn\b/);
});

test("[T-2][T-3] gradual: class gradual and --warn-mix follow elapsed / plan; no warn class; over still red", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, totalMode: "down", warnPercent: 5, colorMode: "gradual" }));
  await page.clock.runFor(300);
  await expect(box(page)).toHaveClass(/\bgradual\b/);
  await expect(total(page)).toHaveClass(/\bgradual\b/);

  await page.clock.runFor(29_700); // 30 s: half of the item, a quarter of the total
  await hold(page);
  await expect(itemText(page)).toHaveText("00:30");
  expect(parseFloat(await warnMix(box(page)))).toBeCloseTo(0.5, 2);
  expect(parseFloat(await warnMix(total(page)))).toBeCloseTo(0.25, 2);
  await expect(box(page)).not.toHaveClass(/\bwarn\b/);
  await expect(total(page)).not.toHaveClass(/\bwarn\b/);
  await release(page);

  await page.clock.runFor(18_000); // 48 s: 0.8 of the item
  await hold(page);
  expect(parseFloat(await warnMix(box(page)))).toBeCloseTo(0.8, 2);
  await expect(box(page)).not.toHaveClass(/\bwarn\b/);
  await release(page);

  await page.clock.runFor(13_000); // 61 s: the item is over
  await hold(page);
  await expect(box(page)).toHaveClass(/\bover\b/);
  await expect(itemText(page)).toHaveText("+00:01");
});

test("[v2-dialog][T-3] preferences changed in the Timer dialog apply to the presentation without a reload", async ({ page }) => {
  await startPresentation(page, timed());
  await page.clock.runFor(300);
  await expect(total(page)).toHaveAttribute("data-mode", "up");
  await expect(total(page)).toBeVisible();

  await go(page, "#/editar");
  await openTimers(page);
  await totalMode(page).selectOption("down");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, totalMode: "down" });
  await go(page, "#/");
  await page.clock.runFor(300);
  await expect(total(page)).toHaveAttribute("data-mode", "down");

  await go(page, "#/editar");
  await openTimers(page);
  await itemMode(page).selectOption("up");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, totalMode: "down", itemMode: "up" });
  await go(page, "#/");
  await page.clock.runFor(300);
  await expect(box(page)).toHaveAttribute("data-mode", "up");

  await go(page, "#/editar");
  await openTimers(page);
  await showTotal(page).uncheck();
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, totalMode: "down", itemMode: "up", showTotal: false });
  await go(page, "#/");
  await page.clock.runFor(300);
  await expect(count(page)).toBeVisible();
  await expect(total(page)).toBeHidden();
  await expect(box(page)).toBeVisible();

  await go(page, "#/editar");
  await openTimers(page);
  await enabled(page).uncheck();
  await expect.poll(async () => (await storedTimers(page))?.enabled).toBe(false);
  await go(page, "#/");
  await page.clock.runFor(300);
  await expect(count(page)).toBeVisible();
  await expect(total(page)).toBeHidden();
  await expect(box(page)).toBeHidden();
});

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

test("[v2-dialog][T-1] Salvar arquivo downloads a .srm whose timers match the controls, placed before slides", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await showItem(page).uncheck();
  await totalMode(page).selectOption("down");
  await setWarnPercent(page, 40);
  const expected = { ...DEFAULTS, showItem: false, totalMode: "down", warnPercent: 40 };
  await expect.poll(() => storedTimers(page)).toEqual(expected);
  await page.keyboard.press("Escape");
  const [download] = await Promise.all([page.waitForEvent("download"), saveVia(page, "#btnEditorExport")]);
  expect(download.suggestedFilename()).toMatch(/\.srm$/);
  const body = fs.readFileSync(await download.path(), "utf8");
  const parsed = JSON.parse(body);
  expect(parsed.timers).toEqual(expected);
  expect(Object.keys(parsed.timers)).toEqual(TIMER_KEYS);
  expect(Object.keys(parsed)).toEqual(["schemaVersion", "id", "title", "passage", "reading", "timers", "slides"]);
  expect(body).toBe(JSON.stringify(parsed, null, 2) + "\n");
});

test("[T-1] Salvar arquivo with the default timers writes no timers key", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await page.keyboard.press("Escape");
  const [download] = await Promise.all([page.waitForEvent("download"), saveVia(page, "#btnEditorExport")]);
  const parsed = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
  expect("timers" in parsed).toBe(false);
  expect("appearance" in parsed).toBe(false);
});

const file = (name, text) => ({ name, mimeType: "application/json", buffer: Buffer.from(text) });
/** The main fixture's timers (test/fixtures/timer-options.json): eleven keys, some colour toggles off. */
const FIXTURE_TIMERS = {
  enabled: true, showTotal: false, showItem: true, totalMode: "down", itemMode: "up",
  totalWarn: false, totalLate: true, itemWarn: true, itemLate: false, warnPercent: 30, colorMode: "gradual",
};

test("[v2-dialog][T-1] opening a file with timers shows them; opening an old file without timers shows the default controls", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await openApp(page, { sermon: timed(), hash: "#/biblioteca" });
  await expect(page.locator("#libraryPanel")).toBeVisible();

  await page.locator("#fileInput").setInputFiles(file("opcoes.srm", fixtureText("timer-options.json")));
  await expect.poll(async () => (await workingCopy(page))?.sermon.id).toBe("opcoes-cronometro");
  expect(await storedTimers(page)).toEqual(fixtureJson("timer-options.json").timers);
  expect(await storedAppearance(page)).toEqual({ accent: "#5cc08a", hideCounter: true });
  await go(page, "#/editar");
  await openTimers(page);
  await expectControls(page, FIXTURE_TIMERS);
  await expect(totalWarn(page), "the general timer is hidden").toBeDisabled();
  await expect(itemLate(page)).not.toBeChecked();
  await expect(totalMode(page)).toBeDisabled();
  await expect(warnPercent(page)).toBeDisabled();

  await page.keyboard.press("Escape");
  await go(page, "#/biblioteca");
  await expect(page.locator("#libraryPanel")).toBeVisible();
  await page.locator("#fileInput").setInputFiles(file("antigo.srm", fixtureText("timer-sermon.json")));
  await expect.poll(async () => (await workingCopy(page))?.sermon.id).toBe("timer-teste");
  expect(await hasTimersKey(page)).toBe(false);
  await go(page, "#/editar");
  await openTimers(page);
  await expectControls(page, DEFAULTS);
  await expect(warnPercent(page)).toBeEnabled();
});

test("[v2-dialog][T-1] opening a file with invalid timers loads it, warns, and shows the defaults", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await openApp(page, { sermon: timed(), hash: "#/biblioteca" });
  await expect(page.locator("#libraryPanel")).toBeVisible();
  await page.locator("#fileInput").setInputFiles(file("ruim.srm", fixtureText("timer-options-invalid.json")));
  await expect(page.locator("#libraryImportResult")).toHaveAttribute("data-state", "success");
  await expect.poll(async () => (await workingCopy(page))?.sermon.id).toBe("cronometro-invalido");
  expect(await hasTimersKey(page)).toBe(false);
  // eleven bad values plus the unknown keys "show" and "blink"
  await expect(page.locator("#libraryImportResult ul.import-issues.warnings li")).toHaveCount(13);
  await go(page, "#/editar");
  await openTimers(page);
  await expectControls(page, DEFAULTS);
});

// ---------------------------------------------------------------------------
// Cover preview of the presenter bar
// ---------------------------------------------------------------------------

test("[v2-preview] #edBarPreview exists only while the cover is on the canvas", async ({ page }) => {
  await openEditor(page, { sermon: timed() });
  await expect(canvas(page)).toHaveAttribute("data-type", "cover");
  await expect(preview(page)).toHaveCount(1);
  await expect(preview(page)).toBeVisible();
  await expect(preview(page)).toHaveClass(/\bed-bar-preview\b/);
  await expect(preview(page)).toHaveAttribute("aria-label", LABELS.pt.preview);
  expect(await preview(page).evaluate((el) => !!el.closest("#edCanvas .slide.capa")), "inside the cover slide").toBe(true);
  for (const name of ["item", "count", "total"]) await expect(pv(page, name)).toHaveCount(1);

  await selectSlide(page, 1);
  await expect(canvas(page)).toHaveAttribute("data-type", "item");
  await expect(preview(page)).toHaveCount(0);
  await selectSlide(page, 0);
  await expect(preview(page)).toHaveCount(1);
});

test("[v2-preview] the English aria-label", async ({ page }) => {
  await openEditor(page, { sermon: timed(), seed: { "pulpito-app:lang": "en" } });
  await expect(preview(page)).toHaveAttribute("aria-label", LABELS.en.preview);
});

test("[v2-preview] opening the Timer dialog with another slide selected switches the canvas to the cover, without a history entry", async ({ page }) => {
  await openEditor(page, { sermon: timed() });
  await selectSlide(page, 2);
  await expect(page.locator("#btnUndo")).toBeDisabled();
  await openTimers(page);
  await expect(canvas(page)).toHaveAttribute("data-type", "cover");
  await expect(canvas(page)).toHaveAttribute("data-index", "0");
  await expect(thumb(page, 0)).toHaveAttribute("aria-selected", "true");
  await expect(preview(page)).toBeVisible();
  await expect(dialog(page)).toBeVisible();
  await expect(page.locator("#btnUndo"), "selecting the cover is not an edit").toBeDisabled();
  expect(await hasTimersKey(page)).toBe(false);
});

test("[v2-preview] sample values: countdown item = first item's minutes, total = estimate (count-up 00:00), count 1 / N", async ({ page }) => {
  await openEditor(page, { sermon: sampled() });
  await expect(pv(page, "item")).toHaveText(/^\s*item\s*03:00\s*$/);
  await expect(pv(page, "total")).toHaveText("00:00");
  await expect(pv(page, "count")).toHaveText("1 / 3");
  for (const name of ["item", "count", "total"]) await expect(pv(page, name)).toBeVisible();

  await openTimers(page);
  await totalMode(page).selectOption("down");
  await expect(pv(page, "total")).toHaveText("05:30");
  await itemMode(page).selectOption("up");
  await expect(pv(page, "item")).toHaveText(/^\s*item\s*00:00\s*$/);
  await itemMode(page).selectOption("down");
  await expect(pv(page, "item")).toHaveText(/^\s*item\s*03:00\s*$/);
});

test("[v2-preview] a sermon without minutes: the countdown item sample is 00:00", async ({ page }) => {
  await openEditor(page, { sermon: sermon({ id: "sem-minutos-previa", slides: [cover(), item("A"), item("B")] }) });
  await expect(pv(page, "item")).toHaveText(/^\s*item\s*00:00\s*$/);
  await expect(pv(page, "count")).toHaveText("1 / 2");
});

test("[v2-preview] each Timer control hides and shows the matching preview element immediately", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  const hiddenState = () => Promise.all(["item", "count", "total"].map((n) => pv(page, n).evaluate((el) => el.hidden)));
  expect(await hiddenState()).toEqual([false, false, false]);

  await showTotal(page).uncheck();
  await expect(pv(page, "total")).toBeHidden();
  expect(await hiddenState()).toEqual([false, false, true]);
  await showTotal(page).check();
  await expect(pv(page, "total")).toBeVisible();

  await showItem(page).uncheck();
  await expect(pv(page, "item")).toBeHidden();
  expect(await hiddenState()).toEqual([true, false, false]);
  await showItem(page).check();
  await expect(pv(page, "item")).toBeVisible();

  await enabled(page).uncheck();
  expect(await hiddenState()).toEqual([true, false, true]);
  await enabled(page).check();
  expect(await hiddenState()).toEqual([false, false, false]);
  await expect(dialog(page), "the dialog stays open while the preview updates").toBeVisible();
});

test("[v2-preview] the preview follows a stored sermon on load", async ({ page }) => {
  await openEditor(page, { sermon: timed({ ...DEFAULTS, showItem: false, totalMode: "down" }) });
  await expect(pv(page, "item")).toBeHidden();
  await expect(pv(page, "total")).toHaveText("02:00");
  await expect(pv(page, "count")).toBeVisible();
});

/** Text colour and the composited background (element over the page) as opaque rgb strings, via a canvas. */
const paintedColours = (locator) =>
  locator.evaluate((target) => {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 1;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    const read = () => {
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      return `rgb(${r}, ${g}, ${b})`;
    };
    const chain = [];
    for (let n = target; n; n = n.parentElement) chain.unshift(getComputedStyle(n).backgroundColor);
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, 1, 1);
    for (const c of chain) {
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
    }
    const background = read();
    ctx.fillStyle = getComputedStyle(target).color;
    ctx.fillRect(0, 0, 1, 1);
    return { color: read(), background };
  });

for (const theme of ["light", "dark"]) {
  test.describe(`${theme} theme, cover preview`, () => {
    test.use({ colorScheme: theme });

    test(`[v2-preview] ${theme}: the preview texts are readable (>= 4.5:1)`, async ({ page }) => {
      await openEditor(page, { sermon: timed({ ...DEFAULTS, totalMode: "down" }) });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(preview(page)).toBeVisible();
      for (const name of ["item", "count", "total"]) {
        const el = pv(page, name);
        await expect(el).toBeVisible();
        const targets = [el];
        const n = await el.locator("*").count();
        for (let k = 0; k < n; k++) targets.push(el.locator("*").nth(k));
        for (const target of targets) {
          const hasText = await target.evaluate((t) => [...t.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim() !== ""));
          if (!hasText) continue;
          const c = await paintedColours(target);
          expect(contrast(c.color, c.background), `${theme} preview ${name}: ${c.color} on ${c.background}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  });
}

const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test("[v2-preview] on a phone the preview does not overlap the cover title", { tag: ["@mobile-only"] }, async ({ page }) => {
  await openEditor(page, { sermon: timed() });
  await expect(preview(page)).toBeVisible();
  const title = page.locator("#edCoverTitle");
  await expect(title).toBeVisible();
  const p = await preview(page).boundingBox();
  const t = await title.boundingBox();
  expect(p.height).toBeGreaterThan(0);
  expect(overlaps(p, t), `preview ${JSON.stringify(p)} vs title ${JSON.stringify(t)}`).toBe(false);
  for (const name of ["item", "count", "total"]) {
    const b = await pv(page, name).boundingBox();
    expect(overlaps(b, t), `${name} vs title`).toBe(false);
  }
});

test("[v2-dialog] on a phone the Timer dialog fits the viewport and a control can be tapped", { tag: ["@mobile-only"] }, async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  const vp = page.viewportSize();
  const b = await dialog(page).boundingBox();
  expect(b.width).toBeGreaterThan(0);
  expect(b.height).toBeGreaterThan(0);
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 1);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.y + b.height).toBeLessThanOrEqual(vp.height + 1);

  await itemMode(page).scrollIntoViewIfNeeded();
  await itemMode(page).selectOption("up");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, itemMode: "up" });
  await showTotal(page).scrollIntoViewIfNeeded();
  await showTotal(page).tap();
  await expect(showTotal(page)).not.toBeChecked();
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, itemMode: "up", showTotal: false });
  await enabled(page).scrollIntoViewIfNeeded();
  await enabled(page).tap();
  await expect(enabled(page)).not.toBeChecked();
  await expect(offNote(page)).toBeVisible();
});

// ---------------------------------------------------------------------------
// Slide counter option (Design)
// ---------------------------------------------------------------------------

test("[v2-counter] Design has #showCounter after the font group, checked by default, with the exact label", async ({ page }) => {
  await openCounterDesign(page, { sermon: timed() });
  await expect(showCounter(page)).toHaveAttribute("type", "checkbox");
  await expect(showCounter(page)).toBeChecked();
  await expect(design(page).getByLabel(LABELS.pt.counter, { exact: true })).toHaveAttribute("id", "showCounter");
  const after = await page.evaluate(() => {
    const font = document.getElementById("fontGroup");
    const box = document.getElementById("showCounter");
    return !!font && !!box && !!(font.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(after, "#showCounter comes after #fontGroup").toBe(true);
  expect("appearance" in (await workingCopy(page)).sermon).toBe(false);
});

test("[v2-counter] the English label", async ({ page }) => {
  await openCounterDesign(page, { sermon: timed(), seed: { "pulpito-app:lang": "en" } });
  await expect(design(page).getByLabel(LABELS.en.counter, { exact: true })).toHaveAttribute("id", "showCounter");
});

test("[v2-counter] unchecking stores hideCounter, hides the preview count, and selects the cover; checking removes it", async ({ page }) => {
  await openEditor(page, { sermon: timed() });
  await selectSlide(page, 1);
  await openDesign(page);
  await expect(showCounter(page)).toBeChecked();
  await showCounter(page).uncheck();
  await expect.poll(() => storedAppearance(page)).toEqual({ hideCounter: true });
  await expect(canvas(page)).toHaveAttribute("data-type", "cover");
  await expect(pv(page, "count")).toBeHidden();
  await expect(pv(page, "item")).toBeVisible();
  await expect(pv(page, "total")).toBeVisible();

  await showCounter(page).check();
  await expect.poll(async () => "appearance" in (await workingCopy(page)).sermon).toBe(false);
  await expect(pv(page, "count")).toBeVisible();
});

test("[v2-counter] the presentation hides #count live, without a reload", async ({ page }) => {
  await startPresentation(page, timed());
  await expect(count(page)).toBeVisible();
  await go(page, "#/editar");
  await openDesign(page);
  await expect(showCounter(page)).toBeAttached();
  await showCounter(page).uncheck();
  await expect.poll(() => storedAppearance(page)).toEqual({ hideCounter: true });
  await go(page, "#/");
  await page.clock.runFor(300);
  await expect(box(page), "the top bar shows on an item slide").toBeVisible();
  await expect(count(page)).toBeHidden();
  await expect(count(page)).toHaveJSProperty("hidden", true);

  await go(page, "#/editar");
  await openDesign(page);
  await showCounter(page).check();
  await go(page, "#/");
  await page.clock.runFor(300);
  await expect(count(page)).toBeVisible();
  await expect(count(page)).toHaveText("1 / 2");
});

test("[v2-counter] a stored hideCounter hides #count in the presentation", async ({ page }) => {
  const s = timed();
  s.appearance = { hideCounter: true };
  await openApp(page, { sermon: s, clock: true });
  await page.keyboard.press("ArrowRight");
  await page.clock.runFor(300);
  await expect(box(page)).toBeVisible();
  await expect(count(page)).toBeHidden();
});

test("[v2-counter] the appearance reset restores the counter", async ({ page }) => {
  await openCounterDesign(page, { sermon: timed() });
  await showCounter(page).uncheck();
  await expect.poll(() => storedAppearance(page)).toEqual({ hideCounter: true });
  const reset = page.locator("#btnAppearanceReset");
  await expect(reset).toBeVisible();
  await reset.click();
  await expect.poll(async () => "appearance" in (await workingCopy(page)).sermon).toBe(false);
  await expect(showCounter(page)).toBeChecked();
  await expect(pv(page, "count")).toBeVisible();
});

test("[v2-counter] undo restores the counter checkbox and the preview", async ({ page }) => {
  await openCounterDesign(page, { sermon: timed() });
  await showCounter(page).uncheck();
  await expect.poll(() => storedAppearance(page)).toEqual({ hideCounter: true });
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => "appearance" in (await workingCopy(page)).sermon).toBe(false);
  await expect(pv(page, "count")).toBeVisible();
  await openDesign(page);
  await expect(showCounter(page)).toBeChecked();
});

test("[v2-counter] Salvar arquivo writes appearance.hideCounter", async ({ page }) => {
  await openCounterDesign(page, { sermon: timed() });
  await showCounter(page).uncheck();
  await expect.poll(() => storedAppearance(page)).toEqual({ hideCounter: true });
  await page.keyboard.press("Escape");
  const [download] = await Promise.all([page.waitForEvent("download"), saveVia(page, "#btnEditorExport")]);
  const body = fs.readFileSync(await download.path(), "utf8");
  const parsed = JSON.parse(body);
  expect(parsed.appearance).toEqual({ hideCounter: true });
  expect(body).toContain('  "appearance": {\n    "hideCounter": true\n  },\n');
});

// ---------------------------------------------------------------------------
// Themes
// ---------------------------------------------------------------------------

/** Foreground colour and the first opaque background behind an element (a form control: its first label). */
const colours = (locator) =>
  locator.evaluate((target) => {
    const el = target.labels && target.labels.length ? target.labels[0] : target;
    let n = el;
    let background = "rgb(0, 0, 0)";
    while (n) {
      const c = getComputedStyle(n).backgroundColor;
      if (c && c !== "transparent" && !/^rgba\(.*,\s*0\)$/.test(c)) {
        background = c;
        break;
      }
      n = n.parentElement;
    }
    return { color: getComputedStyle(el).color, background };
  });

for (const theme of ["light", "dark"]) {
  test.describe(`${theme} theme`, () => {
    test.use({ colorScheme: theme });

    test(`[v2-dialog] ${theme}: the Timer dialog is visible and its texts are readable`, { tag: ["@mobile"] }, async ({ page }) => {
      await openTimerDialog(page, { sermon: timed() });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const b = await dialog(page).boundingBox();
      expect(b.width).toBeGreaterThan(0);
      expect(b.height).toBeGreaterThan(0);
      const heading = dialog(page).locator("h2#edTimersHeading");
      const legend = page.locator("#timerShowGroup > legend");
      const colorsLegend = page.locator("#timerColorsGroup > legend");
      for (const target of [heading, legend, colorsLegend, enabled(page), showTotal(page), showItem(page), totalMode(page), itemMode(page), warnPercent(page), gradual(page)]) {
        await target.scrollIntoViewIfNeeded();
        const info = await colours(target);
        expect(contrast(info.color, info.background), `${theme}: ${info.color} on ${info.background}`).toBeGreaterThanOrEqual(4.5);
      }
      await gradual(page).check();
      const note = await colours(warnNote(page));
      expect(contrast(note.color, note.background), `${theme} gradual note`).toBeGreaterThanOrEqual(3);
      await enabled(page).uncheck();
      const off = await colours(offNote(page));
      expect(contrast(off.color, off.background), `${theme} off note`).toBeGreaterThanOrEqual(3);
    });
  });
}

// ---------------------------------------------------------------------------
// Review fixes: gradual contrast, pausing by touch, countdown tooltip
// ---------------------------------------------------------------------------

for (const theme of ["light", "dark"]) {
  test.describe(`${theme} theme, gradual`, () => {
    test.use({ colorScheme: theme, bypassCSP: true }); // the test injects a <style> to freeze transitions

    test(`[T-2][review] ${theme}: gradual timers stay readable (>= 4:1) at every step of the fade`, async ({ page }) => {
      await startPresentation(page, timed({ ...DEFAULTS, totalMode: "down", colorMode: "gradual" }));
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      // Colour transitions would be caught mid-flight under the fake clock: read the settled colours.
      await page.addStyleTag({ content: "*, *::before, *::after { transition: none !important; }" });
      for (let s = 0; s <= 60; s += 3) {
        await hold(page);
        for (const [name, target] of [["item digits", itemText(page)], ["item label", box(page).locator("span")], ["total", total(page)]]) {
          const c = await paintedColours(target);
          const mix = await warnMix(name === "total" ? total(page) : box(page));
          expect(contrast(c.color, c.background), `${theme} ${name} at ${s}s (mix ${mix}): ${c.color} on ${c.background}`).toBeGreaterThanOrEqual(4);
        }
        await release(page);
        await page.clock.runFor(3000);
      }
    });
  });
}

test("[T-3][review] with the general timer hidden, a click on the item timer pauses and resumes", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, showTotal: false }));
  await page.clock.runFor(300);
  await expect(total(page)).toBeHidden();
  await box(page).click();
  await page.clock.runFor(300);
  await expect(box(page)).toHaveClass(/\bpaused\b/);
  await box(page).click();
  await page.clock.runFor(300);
  await expect(box(page)).not.toHaveClass(/\bpaused\b/);
});

test("[T-3][review] with the general timer hidden, a tap on the item timer pauses and resumes", { tag: ["@mobile-only"] }, async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, showTotal: false }));
  await page.clock.runFor(300);
  await expect(total(page)).toBeHidden();
  await box(page).tap();
  await page.clock.runFor(300);
  await expect(box(page)).toHaveClass(/\bpaused\b/);
  await box(page).tap();
  await page.clock.runFor(300);
  await expect(box(page)).not.toHaveClass(/\bpaused\b/);
});

test("[T-3][review] the general timer's tooltip says time left in countdown mode and total time when counting up", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, totalMode: "down" }));
  await page.clock.runFor(300);
  await expect(total(page)).toHaveAttribute("title", /^Tempo restante/);
  await openApp(page, { sermon: timed(), clock: false });
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(400);
  await expect(total(page)).toHaveAttribute("title", /^Tempo total/);
});

// ---------------------------------------------------------------------------
// Review round 2
// ---------------------------------------------------------------------------

const dialogPreview = (page, which) => page.locator(`#${which} .ed-bar-preview`);
const dpv = (page, which, name) => page.locator(`#${which} .ed-bar-preview [data-preview="${name}"]`);

/** Text and hidden state of the three preview children inside a preview root. */
const previewState = (root) =>
  root.evaluate((el) =>
    ["item", "count", "total"].map((n) => {
      const c = el.querySelector(`[data-preview="${n}"]`);
      return c ? { name: n, hidden: c.hidden, text: c.textContent.replace(/\s+/g, " ").trim() } : null;
    }),
  );

/** True when the element sits after the dialog head and before the first control, in document order. */
const placedAfterHead = (page, which, firstControl) =>
  page.evaluate(
    ([w, first]) => {
      const dlg = document.getElementById(w);
      const p = dlg && dlg.querySelector(".ed-bar-preview");
      const head = dlg && dlg.querySelector(".ed-design-head");
      const control = document.getElementById(first);
      if (!p || !head || !control) return false;
      return !p.id && !!(head.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING) && !head.contains(p) && !!(p.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING);
    },
    [which, firstControl],
  );

async function expectInViewport(page, locator, what) {
  await expect(locator, `${what} is visible`).toBeVisible();
  const vp = page.viewportSize();
  const b = await locator.boundingBox();
  expect(b.height, `${what} has a height`).toBeGreaterThan(0);
  expect(b.x, `${what} left`).toBeGreaterThanOrEqual(0);
  expect(b.y, `${what} top`).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width, `${what} right`).toBeLessThanOrEqual(vp.width + 1);
  expect(b.y + b.height, `${what} bottom`).toBeLessThanOrEqual(vp.height + 1);
}

test.describe("in-dialog preview, desktop 1366x860", () => {
  test.use({ viewport: { width: 1366, height: 860 } });

  test("[review2-preview] the Timer dialog holds a compact .ed-bar-preview between its head and the switch, matching #edBarPreview", async ({ page }) => {
    await openTimerDialog(page, { sermon: sampled({ ...DEFAULTS, totalMode: "down" }) });
    expect(await placedAfterHead(page, "edTimers", "timersEnabled"), "between the head and #timersEnabled, with no id").toBe(true);
    await expect(dialogPreview(page, "edTimers")).toHaveCount(1);
    await expectInViewport(page, dialogPreview(page, "edTimers"), "Timer dialog preview");
    for (const name of ["item", "count", "total"]) await expect(dpv(page, "edTimers", name)).toHaveCount(1);
    await expect(dpv(page, "edTimers", "item")).toHaveText(/^\s*item\s*03:00\s*$/);
    await expect(dpv(page, "edTimers", "total")).toHaveText("05:30");
    await expect(dpv(page, "edTimers", "count")).toHaveText("1 / 3");
    expect(await previewState(dialogPreview(page, "edTimers"))).toEqual(await previewState(preview(page)));
    await expect(preview(page), "#edBarPreview on the cover stays").toHaveCount(1);
  });

  test("[review2-preview] the Design dialog holds a compact .ed-bar-preview between its head and the accent group, matching #edBarPreview", async ({ page }) => {
    await openEditor(page, { sermon: sampled() });
    await openDesign(page);
    expect(await placedAfterHead(page, "edDesign", "accentGroup"), "between the head and #accentGroup, with no id").toBe(true);
    await expectInViewport(page, dialogPreview(page, "edDesign"), "Design dialog preview");
    expect(await previewState(dialogPreview(page, "edDesign"))).toEqual(await previewState(preview(page)));
    await expect(dpv(page, "edDesign", "count")).toHaveText("1 / 3");
  });
});

test("[review2-preview] toggling a Timer control hides and shows the matching element in the dialog's copy immediately; undo and redo too", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  const copy = (n) => dpv(page, "edTimers", n);
  await expect(copy("total")).toBeVisible();
  await showTotal(page).uncheck();
  await expect(copy("total")).toBeHidden();
  await expect(copy("item")).toBeVisible();
  await showItem(page).uncheck();
  await expect(copy("item")).toBeHidden();
  await showItem(page).check();
  await expect(copy("item")).toBeVisible();
  await enabled(page).uncheck();
  await expect(copy("item")).toBeHidden();
  await expect(copy("total")).toBeHidden();
  await expect(copy("count")).toBeVisible();
  await enabled(page).check();
  await expect(copy("item")).toBeVisible();
  await expect(copy("total")).toBeHidden();
  await showTotal(page).check();
  await totalMode(page).selectOption("down");
  await expect(copy("total")).toHaveText("02:00");
  await itemMode(page).selectOption("up");
  await expect(copy("item")).toHaveText(/^\s*item\s*00:00\s*$/);
  expect(await previewState(dialogPreview(page, "edTimers"))).toEqual(await previewState(preview(page)));

  // undo / redo with the dialog open (focus on a button, not a field)
  await closeBtn(page).focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(dialog(page)).toBeVisible();
  await expect(copy("item")).toHaveText(/^\s*item\s*01:00\s*$/);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(copy("total")).toHaveText("00:00");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(copy("total")).toHaveText("02:00");
  expect(await previewState(dialogPreview(page, "edTimers"))).toEqual(await previewState(preview(page)));
});

test("[review2-preview] the counter checkbox hides the count in the Design dialog's copy immediately", async ({ page }) => {
  await openCounterDesign(page, { sermon: timed() });
  await expect(dpv(page, "edDesign", "count")).toBeVisible();
  await showCounter(page).uncheck();
  await expect(dpv(page, "edDesign", "count")).toBeHidden();
  await expect(dpv(page, "edDesign", "item")).toBeVisible();
  await showCounter(page).check();
  await expect(dpv(page, "edDesign", "count")).toBeVisible();
});

test("[review2-preview] on a phone the dialogs' preview copies are visible and inside the viewport", { tag: ["@mobile-only"] }, async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await expectInViewport(page, dialogPreview(page, "edTimers"), "Timer dialog preview");
  await showTotal(page).scrollIntoViewIfNeeded();
  await showTotal(page).tap();
  await expect(dpv(page, "edTimers", "total")).toBeHidden();
  await closeBtn(page).tap();
  await expect(dialog(page)).toBeHidden();
  await openDesign(page);
  await expectInViewport(page, dialogPreview(page, "edDesign"), "Design dialog preview");
});

test("[review2-titles] #btnDesign and #btnTimers have titles in Portuguese and English", async ({ page }) => {
  await openEditor(page, { sermon: timed() });
  await expect(page.locator("#btnDesign")).toHaveAttribute("title", "Design");
  await expect(btnTimers(page)).toHaveAttribute("title", "Cronômetro");
  await page.locator("#edMore").click();
  await clickMore(page, "#edLang");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("#btnDesign")).toHaveAttribute("title", "Design");
  await expect(btnTimers(page)).toHaveAttribute("title", "Timer");
});

const ITEM_TIPS = {
  pt: { down: "Tempo restante neste item", up: "Tempo neste item", pause: " · pausar / retomar (T)" },
  en: { down: "Time left on this item", up: "Time on this item", pause: " · pause / resume (T)" },
};

for (const lang of ["pt", "en"]) {
  test(`[review2-tooltip] ${lang}: the item timer tooltip follows the mode and says when it pauses`, async ({ page }) => {
    const L = ITEM_TIPS[lang];
    const seed = lang === "en" ? { "pulpito-app:lang": "en" } : undefined;
    const run = async (timers, id) => {
      await openApp(page, { sermon: timed(timers, id), seed, clock: true });
      await page.keyboard.press("ArrowRight");
      await page.clock.runFor(300);
    };
    await run({ ...DEFAULTS }, "tip-down");
    await expect(box(page)).toHaveAttribute("title", L.down);
    await run({ ...DEFAULTS, itemMode: "up" }, "tip-up");
    await expect(box(page)).toHaveAttribute("title", L.up);
    await run({ ...DEFAULTS, showTotal: false }, "tip-down-pause");
    await expect(box(page)).toHaveAttribute("title", L.down + L.pause);
    await run({ ...DEFAULTS, showTotal: false, itemMode: "up" }, "tip-up-pause");
    await expect(box(page)).toHaveAttribute("title", L.up + L.pause);
  });
}

test("[review2-tooltip] switching the item mode in the editor updates the tooltip live", async ({ page }) => {
  await startPresentation(page, timed());
  await page.clock.runFor(300);
  await expect(box(page)).toHaveAttribute("title", ITEM_TIPS.pt.down);
  await go(page, "#/editar");
  await openTimers(page);
  await itemMode(page).selectOption("up");
  await expect.poll(async () => (await storedTimers(page))?.itemMode).toBe("up");
  await go(page, "#/");
  await page.clock.runFor(300);
  await expect(box(page)).toHaveAttribute("title", ITEM_TIPS.pt.up);
  await go(page, "#/editar");
  await openTimers(page);
  await showTotal(page).uncheck();
  await expect.poll(async () => (await storedTimers(page))?.showTotal).toBe(false);
  await go(page, "#/");
  await page.clock.runFor(300);
  await expect(box(page)).toHaveAttribute("title", ITEM_TIPS.pt.up + ITEM_TIPS.pt.pause);
});

test("[review2-t-key] with timers disabled, T does nothing: the session keeps running", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, enabled: false }));
  await page.clock.runFor(10_000);
  await page.keyboard.press("t");
  await page.clock.runFor(20_000);
  await go(page, "#/editar");
  await openTimers(page);
  await enabled(page).check();
  await expect.poll(async () => "timers" in ((await workingCopy(page))?.sermon ?? {})).toBe(false);
  await go(page, "#/");
  await page.clock.runFor(300);
  await expect(total(page)).toBeVisible();
  await expect(total(page)).not.toHaveClass(/\bpaused\b/);
  await expect(box(page)).not.toHaveClass(/\bpaused\b/);
  await expect(total(page), "about 30 s ran: T did not pause at 10 s").toHaveText("00:30");
});

test("[review2-t-key] enabled with both timers hidden, T still pauses and resumes", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, showTotal: false, showItem: false }));
  await page.clock.runFor(300);
  await expect(total(page)).toBeHidden();
  await expect(box(page)).toBeHidden();
  await page.keyboard.press("t");
  await page.clock.runFor(300);
  await expect(total(page)).toHaveClass(/\bpaused\b/);
  await page.keyboard.press("t");
  await page.clock.runFor(300);
  await expect(total(page)).not.toHaveClass(/\bpaused\b/);
});

test("[v3-rules] the percentage and gradual follow the visible timers that use the warn colour", async ({ page }) => {
  const expectColours = async (on, why) => {
    if (on) {
      await expect(warnPercent(page), why).toBeEnabled();
      await expect(gradual(page), why).toBeEnabled();
      await expect.poll(() => isSilent(colorNote(page)), why).toBe(true);
    } else {
      await expect(warnPercent(page), why).toBeDisabled();
      await expect(gradual(page), why).toBeDisabled();
      await expect(colorNote(page), why).toBeVisible();
      await expect(colorNote(page)).toHaveText(LABELS.pt.colorNote);
    }
  };
  await openTimerDialog(page, { sermon: timed() });
  await expectColours(true, "default: both timers shown with warn");
  await itemWarn(page).uncheck();
  await expectColours(true, "the general timer still uses warn");
  await totalWarn(page).uncheck();
  await expectColours(false, "no timer uses warn");
  await totalLate(page).uncheck();
  await itemLate(page).uncheck();
  await expectColours(false, "the late toggles do not matter");
  await totalLate(page).check();
  await itemLate(page).check();
  await totalWarn(page).check();
  await expectColours(true, "the general timer uses warn again");
  await showTotal(page).uncheck();
  await expectColours(false, "the general timer uses warn but is hidden; the item one is shown without warn");
  await itemWarn(page).check();
  await expectColours(true, "the item timer uses warn");
  await showItem(page).uncheck();
  await expectColours(false, "nothing shown");
  await showItem(page).check();
  await itemMode(page).selectOption("up");
  await expectColours(true, "an item count-up with warn counts too");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, showTotal: false, itemMode: "up" });
});

test("[v3-rules] gradual on disables the percentage and shows the gradual note, whatever the warn toggles", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await gradual(page).check();
  await expect(warnPercent(page)).toBeDisabled();
  await expect(warnNote(page)).toHaveText(LABELS.pt.warnNote);
  await itemWarn(page).uncheck();
  await expect(warnPercent(page)).toBeDisabled();
  await expect(gradual(page)).toBeEnabled();
});

test("[v3-rules] with the switch off only the off note is shown, and every colour control is disabled", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await gradual(page).check();
  await expect(warnNote(page)).toBeVisible();
  await itemWarn(page).uncheck();
  await totalWarn(page).uncheck();
  await expect(colorNote(page)).toBeVisible();
  await enabled(page).uncheck();
  await expect(offNote(page)).toBeVisible();
  await expect(offNote(page)).toHaveText(LABELS.pt.offNote);
  await expect.poll(() => isSilent(warnNote(page)), "the gradual note is hidden").toBe(true);
  await expect.poll(() => isSilent(colorNote(page)), "the colour note is hidden").toBe(true);
  for (const c of dependents(page)) await expect(c).toBeDisabled();
  await expectControls(page, { ...DEFAULTS, enabled: false, colorMode: "gradual", itemWarn: false, totalWarn: false });
  await enabled(page).check();
  await expect.poll(() => isSilent(offNote(page))).toBe(true);
  await expect(colorNote(page)).toBeVisible();
  for (const t of TOGGLES) await expect(page.locator(`#${t.id}`)).toBeEnabled();
});

for (const [how, close] of [
  ["✕", (page) => closeBtn(page).click()],
  ["Esc", (page) => page.keyboard.press("Escape")],
  ["a click outside", (page) => page.locator("#edSlideName").click()],
]) {
  test(`[review2-restore] closing the Timer dialog with ${how} restores the slide that was selected`, async ({ page }) => {
    await openEditor(page, { sermon: timed() });
    await selectSlide(page, 2);
    await openTimers(page);
    await expect(canvas(page)).toHaveAttribute("data-type", "cover");
    await close(page);
    await expect(dialog(page)).toBeHidden();
    await expect(canvas(page)).toHaveAttribute("data-index", "2");
    await expect(thumb(page, 2)).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#btnUndo"), "no history entry").toBeDisabled();
  });
}

test("[review2-restore] opening with the cover selected keeps the cover after closing", async ({ page }) => {
  await openEditor(page, { sermon: timed() });
  await expect(canvas(page)).toHaveAttribute("data-index", "0");
  await openTimers(page);
  await closeBtn(page).click();
  await expect(canvas(page)).toHaveAttribute("data-index", "0");
  await expect(canvas(page)).toHaveAttribute("data-type", "cover");
});

test("[review2-restore] restoring after an edit made in the dialog still returns to the slide", async ({ page }) => {
  await openEditor(page, { sermon: timed() });
  await selectSlide(page, 1);
  await openTimers(page);
  await showTotal(page).uncheck();
  await expect.poll(async () => (await storedTimers(page))?.showTotal).toBe(false);
  await page.keyboard.press("Escape");
  await expect(canvas(page)).toHaveAttribute("data-index", "1");
});

test("[review2-restore] the cover thumbnail is scrolled into view while the dialog is open", async ({ page }) => {
  const s = sermon({ id: "muitos-slides", title: "Muitos slides", slides: [cover(), ...Array.from({ length: 30 }, (_, k) => item(`S${k + 1}`, { minutes: 1 }))] });
  await openEditor(page, { sermon: s });
  await selectSlide(page, 1);
  await thumb(page, 30).scrollIntoViewIfNeeded();
  await selectSlide(page, 30);
  await expect(thumb(page, 0)).not.toBeInViewport();
  await openTimers(page);
  await expect(thumb(page, 0)).toBeInViewport();
  await expect(thumb(page, 0)).toHaveAttribute("aria-selected", "true");
  await closeBtn(page).click();
  await expect(canvas(page)).toHaveAttribute("data-index", "30");
});

// ---------------------------------------------------------------------------
// v3: the bar preview layout with the slide counter hidden (timer-spec-v3.md §1)
// ---------------------------------------------------------------------------

/** Right edge of a preview's content box, and the item and total boxes (null when hidden). */
const previewGeometry = (root) =>
  root.evaluate((el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const box = (name) => {
      const c = el.querySelector(`[data-preview="${name}"]`);
      if (!c || c.hidden) return null;
      const b = c.getBoundingClientRect();
      return { left: b.left, right: b.right, top: b.top, bottom: b.bottom };
    };
    return {
      contentLeft: r.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft),
      contentRight: r.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight),
      item: box("item"),
      total: box("total"),
    };
  });

/** The three previews: the cover's #edBarPreview and the copies in the Timer and Design dialogs. */
const PREVIEWS = [
  ["the cover preview #edBarPreview", async (page) => preview(page)],
  ["the Timer dialog copy", async (page) => (await openTimers(page), dialogPreview(page, "edTimers"))],
  ["the Design dialog copy", async (page) => (await openDesign(page), dialogPreview(page, "edDesign"))],
];

const hiddenCounter = (timers, id) => {
  const s = timed(timers, id);
  s.appearance = { hideCounter: true };
  return s;
};

for (const [where, open] of PREVIEWS) {
  test(`[v3-layout] hideCounter on, both timers shown: in ${where} the total sits at the right edge, well apart from the item`, async ({ page }) => {
    await openEditor(page, { sermon: hiddenCounter(undefined, "layout-both") });
    const root = await open(page);
    await expect(root).toBeVisible();
    await expect(root.locator('[data-preview="count"]')).toBeHidden();
    await expect(root.locator('[data-preview="item"]')).toBeVisible();
    await expect(root.locator('[data-preview="total"]')).toBeVisible();
    const g = await previewGeometry(root);
    expect(Math.abs(g.total.right - g.contentRight), `total right ${g.total.right} vs preview right ${g.contentRight}`).toBeLessThanOrEqual(2);
    expect(g.total.left - g.item.right, `gap between the item (right ${g.item.right}) and the total (left ${g.total.left})`).toBeGreaterThan(40);
    expect(Math.abs(g.item.left - g.contentLeft), "the item stays at the left").toBeLessThanOrEqual(2);
  });

  test(`[v3-layout] hideCounter on, only the total shown: in ${where} it still sits at the right edge`, async ({ page }) => {
    await openEditor(page, { sermon: hiddenCounter({ ...DEFAULTS, showItem: false }, "layout-total") });
    const root = await open(page);
    await expect(root.locator('[data-preview="item"]')).toBeHidden();
    await expect(root.locator('[data-preview="count"]')).toBeHidden();
    await expect(root.locator('[data-preview="total"]')).toBeVisible();
    const g = await previewGeometry(root);
    expect(Math.abs(g.total.right - g.contentRight), `total right ${g.total.right} vs preview right ${g.contentRight}`).toBeLessThanOrEqual(2);
  });
}

test("[v3-layout] unchecking the counter in Design keeps the total at the right edge of every preview, live", async ({ page }) => {
  await openCounterDesign(page, { sermon: timed() });
  await showCounter(page).uncheck();
  await expect.poll(() => storedAppearance(page)).toEqual({ hideCounter: true });
  for (const root of [preview(page), dialogPreview(page, "edDesign")]) {
    await expect(root.locator('[data-preview="count"]')).toBeHidden();
    const g = await previewGeometry(root);
    expect(Math.abs(g.total.right - g.contentRight)).toBeLessThanOrEqual(2);
    expect(g.total.left - g.item.right).toBeGreaterThan(40);
  }
});

test("[v3-layout] presenter regression: with hideCounter the item timer stays at the top left and #timer at the top right", { tag: ["@mobile"] }, async ({ page }) => {
  await openApp(page, { sermon: hiddenCounter(undefined, "layout-presenter"), clock: true });
  await page.keyboard.press("ArrowRight");
  await page.clock.runFor(300);
  await expect(count(page)).toBeHidden();
  await expect(box(page)).toBeVisible();
  await expect(total(page)).toBeVisible();
  const vp = page.viewportSize();
  const b = await box(page).boundingBox();
  const t = await total(page).boundingBox();
  expect(b.x, "item timer at the left").toBeLessThanOrEqual(48);
  expect(t.x + t.width, "#timer at the right").toBeGreaterThanOrEqual(vp.width - 48);
  expect(b.x + b.width, "the item ends before #timer starts").toBeLessThan(t.x);
  expect(b.y, "item timer at the top").toBeLessThan(120);
  expect(t.y, "#timer at the top").toBeLessThan(120);
});

// ---------------------------------------------------------------------------
// v3: the warn / late colour toggles (timer-spec-v3.md §3 and §4)
// ---------------------------------------------------------------------------

test("[v3-colours] #timerColorsGroup sits after the mode selects and before the percentage; its checkboxes in row order, all checked by default", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await expect(colorsGroup(page)).toBeVisible();
  const pos = await page.evaluate(() => {
    const all = [...document.querySelectorAll("#edTimers *")];
    const at = (id) => all.indexOf(document.getElementById(id));
    return {
      group: at("timerColorsGroup"), totalMode: at("timerTotalMode"), itemMode: at("timerItemMode"), warnPercent: at("timerWarnPercent"),
      boxes: ["timerTotalWarn", "timerTotalLate", "timerItemWarn", "timerItemLate"].map(at),
    };
  });
  expect(pos.group).toBeGreaterThan(pos.itemMode);
  expect(pos.group).toBeGreaterThan(pos.totalMode);
  expect(pos.group).toBeLessThan(pos.warnPercent);
  expect(pos.boxes.every((i) => i > pos.group && i < pos.warnPercent), "the four checkboxes are inside the group").toBe(true);
  expect([...pos.boxes].sort((a, b) => a - b), "general warn, general late, item warn, item late").toEqual(pos.boxes);
  for (const t of TOGGLES) {
    await expect(page.locator(`#${t.id}`)).toBeChecked();
    await expect(page.locator(`#${t.id}`)).toBeEnabled();
  }
  expect(await hasTimersKey(page)).toBe(false);
});

for (const t of TOGGLES) {
  test(`[v3-colours] #${t.id} is stored as ${t.key}, survives a reload and is written to the .srm download`, async ({ page }) => {
    await openTimerDialog(page, { sermon: timed() });
    await page.locator(`#${t.id}`).uncheck();
    const expected = { ...DEFAULTS, [t.key]: false };
    await expect.poll(() => storedTimers(page)).toEqual(expected);
    expect(Object.keys((await readKey(page, KEYS.current)).sermon.timers)).toEqual(TIMER_KEYS);
    await expect(resetBtn(page)).toBeVisible();

    await reload(page);
    await openTimers(page);
    await expectControls(page, expected);

    await page.keyboard.press("Escape");
    const [download] = await Promise.all([page.waitForEvent("download"), saveVia(page, "#btnEditorExport")]);
    const body = fs.readFileSync(await download.path(), "utf8");
    const parsed = JSON.parse(body);
    expect(parsed.timers).toEqual(expected);
    expect(Object.keys(parsed.timers)).toEqual(TIMER_KEYS);
    expect(body).toBe(JSON.stringify(parsed, null, 2) + "\n");

    await openTimers(page);
    await page.locator(`#${t.id}`).check();
    await expect.poll(() => hasTimersKey(page), "back to every default: no timers key").toBe(false);
  });
}

test("[v3-colours] the English accessible names and labels", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed(), seed: { "pulpito-app:lang": "en" } });
  for (const t of TOGGLES) await expect(page.getByRole("checkbox", { name: t.en, exact: true })).toHaveAttribute("id", t.id);
  await expect(dialog(page).getByLabel(LABELS.en.warnPercent, { exact: true })).toHaveAttribute("id", "timerWarnPercent");
  await expect(dialog(page).getByLabel(LABELS.en.gradual, { exact: true })).toHaveAttribute("id", "timerGradual");
});

test("[v3-colours] the old yellow-only wording and the countdown-only note are gone", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  // gradual first: once no visible timer uses warn, the gradual checkbox is disabled
  await gradual(page).check();
  await itemWarn(page).uncheck();
  await totalWarn(page).uncheck();
  const text = await dialog(page).evaluate((el) => el.textContent);
  for (const old of ["Amarelo nos últimos", "Transição gradual para o amarelo", "o limite de amarelo", "As cores só valem para cronômetros regressivos."]) {
    expect(text, `"${old}" is gone`).not.toContain(old);
  }
});

test("[v3-colours] undo and redo restore a colour toggle", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await itemLate(page).uncheck();
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, itemLate: false });
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => hasTimersKey(page)).toBe(false);
  await openTimers(page);
  await expect(itemLate(page)).toBeChecked();

  await closeBtn(page).focus();
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, itemLate: false });
  await expect(itemLate(page), "the open dialog refreshes after redo").not.toBeChecked();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(itemLate(page), "and after undo").toBeChecked();
});

test("[v3-colours] the reset icon resets the colour toggles too", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  for (const t of TOGGLES) await page.locator(`#${t.id}`).uncheck();
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, totalWarn: false, totalLate: false, itemWarn: false, itemLate: false });
  await expect(warnPercent(page)).toBeDisabled();
  await resetBtn(page).click();
  await expect.poll(() => hasTimersKey(page)).toBe(false);
  await expectControls(page, DEFAULTS);
  for (const c of dependents(page)) await expect(c).toBeEnabled();
  expect(await isSilent(colorNote(page))).toBe(true);
});

test("[v3-colours] a toggle changed on the example forks it", async ({ page }) => {
  await openTimerDialog(page);
  expect((await workingCopy(page)).sermon.id).toBe("sermao-exemplo");
  await totalWarn(page).uncheck();
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, totalWarn: false });
  expect((await workingCopy(page)).sermon.id).not.toBe("sermao-exemplo");
});

test("[v3-compat] opening a v2 file (seven timers keys) shows its values with every colour toggle checked", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await openApp(page, { sermon: timed(), hash: "#/biblioteca" });
  await expect(page.locator("#libraryPanel")).toBeVisible();
  await page.locator("#fileInput").setInputFiles(file("v2.srm", fixtureText("timer-options-v2.json")));
  await expect(page.locator("#libraryImportResult")).toHaveAttribute("data-state", "success");
  await expect.poll(async () => (await workingCopy(page))?.sermon.id).toBe("opcoes-cronometro-v2");
  await expect(page.locator("#libraryImportResult ul.import-issues.warnings li")).toHaveCount(0);
  const v2 = { ...DEFAULTS, totalMode: "down", itemMode: "up", warnPercent: 30 };
  expect(await storedTimers(page)).toEqual(v2);
  await go(page, "#/editar");
  await openTimers(page);
  await expectControls(page, v2);
});

// The presenter with colours turned off. Two one-minute items: the item warns from 48 s (20%) and is late after 60 s;
// the 2-minute estimate warns from 96 s and is late after 120 s.

test("[v3-presenter] itemWarn off: the item countdown never turns yellow but still turns red", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, itemWarn: false }));
  await page.clock.runFor(50_000);
  await hold(page);
  await expect(itemText(page)).toHaveText("00:10");
  await expect(box(page)).not.toHaveClass(/\bwarn\b|\bover\b/);
  await release(page);
  await page.clock.runFor(11_000);
  await hold(page);
  await expect(itemText(page)).toHaveText("+00:01");
  await expect(box(page)).toHaveClass(/\bover\b/);
  await expect(box(page)).not.toHaveClass(/\bwarn\b/);
});

test("[v3-presenter] itemWarn off in gradual mode: no warn class and no gradual intensity", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, itemWarn: false, colorMode: "gradual" }));
  for (const [advance, text] of [[30_000, "00:30"], [18_000, "00:12"], [11_000, "00:01"]]) {
    await page.clock.runFor(advance);
    await hold(page);
    await expect(itemText(page)).toHaveText(text);
    await expect(box(page)).not.toHaveClass(/\bwarn\b|\bover\b|\bink-dark\b/);
    const mix = await warnMix(box(page));
    expect(mix === "" || parseFloat(mix) === 0, `no --warn-mix at ${text} (got "${mix}")`).toBe(true);
    await release(page);
  }
});

test("[v3-presenter] itemLate off: past the plan the countdown shows +00:01, stays yellow, and is not red", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, itemLate: false }));
  await page.clock.runFor(50_000);
  await hold(page);
  await expect(box(page)).toHaveClass(/\bwarn\b/);
  await release(page);
  await page.clock.runFor(11_000);
  await hold(page);
  await expect(itemText(page)).toHaveText("+00:01");
  await expect(box(page)).not.toHaveClass(/\bover\b/);
  await expect(box(page), "warn on, late off: stays yellow").toHaveClass(/\bwarn\b/);
});

test("[v3-presenter] itemLate off on an item count-up: past the plan it is not red", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, itemMode: "up", itemLate: false }));
  await page.clock.runFor(61_000);
  await hold(page);
  await expect(itemText(page)).toHaveText("01:01");
  await expect(box(page)).not.toHaveClass(/\bover\b/);
});

test("[v3-presenter] both item toggles off: no colour at any point", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, itemWarn: false, itemLate: false }));
  for (const [advance, text] of [[50_000, "00:10"], [11_000, "+00:01"], [30_000, "+00:31"]]) {
    await page.clock.runFor(advance);
    await hold(page);
    await expect(itemText(page)).toHaveText(text);
    await expect(box(page)).not.toHaveClass(/\bwarn\b|\bover\b/);
    await release(page);
  }
});

test("[v3-presenter] totalWarn off: the general countdown never turns yellow but still turns red; the item keeps its colours", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, totalMode: "down", totalWarn: false }));
  await page.clock.runFor(50_000);
  await hold(page);
  await expect(box(page), "the item still warns").toHaveClass(/\bwarn\b/);
  await release(page);
  await page.clock.runFor(50_000); // 100 s: 20 s left of 120
  await hold(page);
  await expect(total(page)).toHaveText("00:20");
  await expect(total(page)).not.toHaveClass(/\bwarn\b|\bover\b/);
  await release(page);
  await page.clock.runFor(21_000);
  await hold(page);
  await expect(total(page)).toHaveText("+00:01");
  await expect(total(page)).toHaveClass(/\bover\b/);
});

test("[v3-presenter] totalLate off: the general countdown shows +00:01, stays yellow and is not red; the general count-up is not red either", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, totalMode: "down", totalLate: false }));
  await page.clock.runFor(121_000);
  await hold(page);
  await expect(total(page)).toHaveText("+00:01");
  await expect(total(page)).not.toHaveClass(/\bover\b/);
  await expect(total(page)).toHaveClass(/\bwarn\b/);
  await expect(box(page), "the item keeps its late colour").toHaveClass(/\bover\b/);

  await startPresentation(page, timed({ ...DEFAULTS, totalLate: false }, "total-up-late-off"));
  await page.clock.runFor(121_000);
  await hold(page);
  await expect(total(page)).toHaveText("02:01");
  await expect(total(page)).toHaveAttribute("data-mode", "up");
  await expect(total(page)).not.toHaveClass(/\bover\b/);
});

test("[v3-presenter] totalWarn off on the general count-up in gradual mode: no gradual intensity", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, totalWarn: false, colorMode: "gradual" }));
  await page.clock.runFor(90_000);
  await hold(page);
  await expect(total(page)).toHaveText("01:30");
  await expect(total(page)).not.toHaveClass(/\bwarn\b|\bover\b/);
  const mix = await warnMix(total(page));
  expect(mix === "" || parseFloat(mix) === 0, `no --warn-mix (got "${mix}")`).toBe(true);
});

test("[v3-presenter] a toggle changed in the Timer dialog applies to the presentation without a reload", async ({ page }) => {
  await startPresentation(page, timed());
  await page.clock.runFor(50_000);
  await hold(page);
  await expect(box(page)).toHaveClass(/\bwarn\b/);
  await release(page);
  await go(page, "#/editar");
  await openTimers(page);
  await itemWarn(page).uncheck();
  await expect.poll(async () => (await storedTimers(page))?.itemWarn).toBe(false);
  await go(page, "#/");
  await page.clock.runFor(300);
  await expect(box(page)).not.toHaveClass(/\bwarn\b/);
});

test.describe("dark theme, gradual count-up", () => {
  test.use({ colorScheme: "dark", bypassCSP: true }); // the test injects a <style> to freeze transitions

  test("[v3-up] dark: gradual count-up timers stay readable (>= 4:1) at every step of the fade", async ({ page }) => {
    await startPresentation(page, timed({ ...DEFAULTS, itemMode: "up", colorMode: "gradual" }));
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.addStyleTag({ content: "*, *::before, *::after { transition: none !important; }" });
    for (let s = 0; s <= 60; s += 3) {
      await hold(page);
      for (const [name, target] of [["item digits", itemText(page)], ["item label", box(page).locator("span")], ["total", total(page)]]) {
        const c = await paintedColours(target);
        const mix = await warnMix(name === "total" ? total(page) : box(page));
        expect(contrast(c.color, c.background), `dark ${name} at ${s}s (mix ${mix}): ${c.color} on ${c.background}`).toBeGreaterThanOrEqual(4);
      }
      await release(page);
      await page.clock.runFor(3000);
    }
    await hold(page);
    expect(parseFloat(await warnMix(box(page))), "the item fade reached the end").toBeGreaterThan(0.9);
  });
});

test("[v3-colours] on a phone the Timer dialog with the colour grid fits the viewport, and a colour checkbox can be tapped", { tag: ["@mobile-only"] }, async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  const vp = page.viewportSize();
  const b = await dialog(page).boundingBox();
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 1);
  expect(b.y + b.height).toBeLessThanOrEqual(vp.height + 1);
  const g = await colorsGroup(page).boundingBox();
  expect(g.x + g.width, "the grid does not overflow the dialog").toBeLessThanOrEqual(b.x + b.width + 1);

  for (const t of TOGGLES) {
    const box44 = await page.locator(`#${t.id}`).boundingBox();
    expect(box44.width, `${t.id} tap target width`).toBeGreaterThanOrEqual(43.5);
    expect(box44.height, `${t.id} tap target height`).toBeGreaterThanOrEqual(43.5);
  }
  await itemLate(page).scrollIntoViewIfNeeded();
  await itemLate(page).tap();
  await expect(itemLate(page)).not.toBeChecked();
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, itemLate: false });
  await totalWarn(page).scrollIntoViewIfNeeded();
  await totalWarn(page).tap();
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, itemLate: false, totalWarn: false });
});

test("[v3-review] gradual: an item count-up on a slide without minutes gets no gradual styling (it has no colours)", async ({ page }) => {
  const s = sermon({ id: "sem-minutos-gradual", slides: [cover(), item("A"), item("B")] });
  s.timers = { ...DEFAULTS, itemMode: "up", colorMode: "gradual" };
  await startPresentation(page, s);
  await page.clock.runFor(5_000);
  await hold(page);
  await expect(box(page)).toBeVisible();
  await expect(box(page)).not.toHaveClass(/\bgradual\b/);
  expect(await warnMix(box(page))).toBe("");
});
