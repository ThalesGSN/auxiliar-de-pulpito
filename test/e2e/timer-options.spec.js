// Timer options (timer-spec.md, changed by timer-spec-v2.md): the dedicated "Cronômetro" dialog in the editor
// (#btnTimers / #edTimers), its persistence in the sermon (working copy and .srm file), its live effect on the
// presenter, the presenter-bar preview on the cover, and the slide counter option in Design.
const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const { openApp, go, workingCopy, readKey, trackErrors, KEYS } = require("./helpers/app");
const { fixtureText, fixtureJson } = require("./helpers/fixtures");
const { sermon, cover, item } = require("./helpers/sermons");
const { openEditor, openDesign, design, selectSlide, canvas, thumb } = require("./helpers/editor");
const { contrast } = require("./helpers/style");

const DEFAULTS = { enabled: true, showTotal: true, showItem: true, totalMode: "up", itemMode: "down", warnPercent: 20, colorMode: "abrupt" };
const TIMER_KEYS = ["enabled", "showTotal", "showItem", "totalMode", "itemMode", "warnPercent", "colorMode"];
const LABELS = {
  pt: {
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
    warnPercent: "Amarelo nos últimos (%)",
    gradual: "Transição gradual para o amarelo",
    warnNote: "No modo gradual, o limite de amarelo não se aplica.",
    offNote: "Os cronômetros não aparecem na apresentação.",
    colorNote: "As cores só valem para cronômetros regressivos.",
    counter: "Mostrar o contador de slides",
    preview: "Prévia da barra da apresentação",
  },
  en: {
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
    warnPercent: "Yellow in the last (%)",
    gradual: "Gradual fade to yellow",
    warnNote: "In gradual mode the yellow threshold does not apply.",
    offNote: "Timers do not appear in the presentation.",
    colorNote: "Colours only apply to countdown timers.",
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
const dependents = (page) => [showTotal(page), showItem(page), totalMode(page), itemMode(page), warnPercent(page), gradual(page)];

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
    ["timersEnabled", "timerShowGroup", "timerTotalMode", "timerItemMode", "timerWarnPercent", "timerGradual"].map((id) => {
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
  await itemMode(page).selectOption("up");
  await expect(colorNote(page)).toHaveText(LABELS.en.colorNote);
  await enabled(page).uncheck();
  await expect(offNote(page)).toHaveText(LABELS.en.offNote);
});

test("[v2-dialog] switching the language translates the dialog in place", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await expectDialogLabels(page, LABELS.pt);
  await page.keyboard.press("Escape");
  await page.locator("#edLang").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await openTimers(page);
  await expectDialogLabels(page, LABELS.en);
});

test("[v2-switch] the master switch disables every other control and shows the off note; values are kept when re-enabled", async ({ page }) => {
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
  for (const c of [showTotal(page), showItem(page), totalMode(page), warnPercent(page), gradual(page)]) await expect(c).toBeEnabled();
  await expect(itemMode(page), "showItem is still off").toBeDisabled();
});

test("[v2-show] the show checkboxes disable the matching mode select and are stored", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await showTotal(page).uncheck();
  await expect(totalMode(page)).toBeDisabled();
  await expect(itemMode(page)).toBeEnabled();
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, showTotal: false });

  await showItem(page).uncheck();
  await expect(itemMode(page)).toBeDisabled();
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, showTotal: false, showItem: false });

  await showTotal(page).check();
  await expect(totalMode(page)).toBeEnabled();
  await expect(itemMode(page)).toBeDisabled();
  await showItem(page).check();
  await expect(itemMode(page)).toBeEnabled();
  await expect.poll(() => hasTimersKey(page), "back to every default: no timers key").toBe(false);
});

test("[v2-modes] both modes count-up disables the threshold and gradual and shows the colour note", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await expect(totalMode(page)).toHaveValue("up");
  await expect(itemMode(page)).toHaveValue("down");
  await expect(warnPercent(page)).toBeEnabled();
  await expect(gradual(page)).toBeEnabled();
  expect(await isSilent(colorNote(page))).toBe(true);

  await itemMode(page).selectOption("up");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, itemMode: "up" });
  await expect(warnPercent(page)).toBeDisabled();
  await expect(gradual(page)).toBeDisabled();
  await expect(colorNote(page)).toBeVisible();
  await expect(colorNote(page)).toHaveText(LABELS.pt.colorNote);

  await totalMode(page).selectOption("down");
  await expect(warnPercent(page)).toBeEnabled();
  await expect(gradual(page)).toBeEnabled();
  await expect.poll(() => isSilent(colorNote(page))).toBe(true);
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
  await totalMode(page).selectOption("down");
  await showTotal(page).uncheck();
  await itemMode(page).selectOption("up");
  await setWarnPercent(page, 35);
  await gradual(page).check();
  const all = { ...DEFAULTS, showTotal: false, totalMode: "down", itemMode: "up", warnPercent: 35, colorMode: "gradual" };
  await expect.poll(() => storedTimers(page)).toEqual(all);
  expect((await workingCopy(page)).dirty).toBe(true);
  const raw = await readKey(page, KEYS.current);
  expect(Object.keys(raw.sermon.timers)).toEqual(TIMER_KEYS);
  const rootKeys = Object.keys(raw.sermon);
  expect(rootKeys.indexOf("timers")).toBeLessThan(rootKeys.indexOf("slides"));

  await page.reload();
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

  await page.reload();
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

test("[v2-switch] timers switched off: both timers hidden, the counter still shows, and T still pauses", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, enabled: false }));
  await page.clock.runFor(300);
  await expect(count(page)).toBeVisible();
  await expect(total(page)).toBeHidden();
  await expect(box(page)).toBeHidden();
  await page.keyboard.press("t");
  await page.clock.runFor(300);
  await expect(total(page)).toHaveClass(/paused/);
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

test("[T-3] by default both timers show; the general one counts up and the item one counts down (data-mode)", async ({ page }) => {
  await startPresentation(page, timed());
  await page.clock.runFor(300);
  await expect(total(page)).toBeVisible();
  await expect(box(page)).toBeVisible();
  await expect(total(page)).toHaveAttribute("data-mode", "up");
  await expect(box(page)).toHaveAttribute("data-mode", "down");
  await page.clock.runFor(100_000);
  await hold(page);
  await expect(total(page)).toHaveText("01:40");
  await expect(total(page)).not.toHaveClass(/\bwarn\b|\bover\b/);
});

test("[v2-item-up] item count-up shows the elapsed time and never turns yellow, red or gradual", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, itemMode: "up", warnPercent: 50, colorMode: "gradual" }));
  await page.clock.runFor(300);
  await expect(box(page)).toHaveAttribute("data-mode", "up");
  for (const [advance, text] of [[29_700, "00:30"], [18_000, "00:48"], [13_000, "01:01"], [60_000, "02:01"]]) {
    await page.clock.runFor(advance);
    await hold(page);
    await expect(itemText(page)).toHaveText(text);
    await expect(box(page)).not.toHaveClass(/\bwarn\b|\bover\b|\bgradual\b/);
    const mix = await warnMix(box(page));
    expect(mix === "" || parseFloat(mix) === 0, `no --warn-mix at ${text} (got "${mix}")`).toBe(true);
    await release(page);
  }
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
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#btnEditorExport").click()]);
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
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#btnEditorExport").click()]);
  const parsed = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
  expect("timers" in parsed).toBe(false);
  expect("appearance" in parsed).toBe(false);
});

const file = (name, text) => ({ name, mimeType: "application/json", buffer: Buffer.from(text) });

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
  await expectControls(page, { enabled: true, showTotal: false, showItem: true, totalMode: "down", itemMode: "up", warnPercent: 30, colorMode: "gradual" });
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
  // seven bad values plus the unknown keys "show" and "blink"
  await expect(page.locator("#libraryImportResult ul.import-issues.warnings li")).toHaveCount(9);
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
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#btnEditorExport").click()]);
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
      for (const target of [heading, legend, enabled(page), showTotal(page), showItem(page), totalMode(page), itemMode(page), warnPercent(page), gradual(page)]) {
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
    test.use({ colorScheme: theme });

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
  await page.locator("#edLang").click();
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

test("[review2-colours] the colour controls follow the visible countdowns", async ({ page }) => {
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
  await expectColours(true, "default: the item counts down and shows");
  await showItem(page).uncheck();
  await expectColours(false, "total up, item down but hidden");
  await showItem(page).check();
  await expectColours(true, "item down shown again");

  await totalMode(page).selectOption("down");
  await itemMode(page).selectOption("up");
  await expectColours(true, "total down and shown");
  await showTotal(page).uncheck();
  await expectColours(false, "total down but hidden, item up");
  await showItem(page).uncheck();
  await expectColours(false, "nothing shown");
  await showTotal(page).check();
  await expectColours(true, "total down shown again");
});

test("[review2-colours] with the switch off only the off note is shown", async ({ page }) => {
  await openTimerDialog(page, { sermon: timed() });
  await gradual(page).check();
  await expect(warnNote(page)).toBeVisible();
  await itemMode(page).selectOption("up");
  await expect(colorNote(page)).toBeVisible();
  await enabled(page).uncheck();
  await expect(offNote(page)).toBeVisible();
  await expect.poll(() => isSilent(warnNote(page)), "the gradual note is hidden").toBe(true);
  await expect.poll(() => isSilent(colorNote(page)), "the colour note is hidden").toBe(true);
  await enabled(page).check();
  await expect.poll(() => isSilent(offNote(page))).toBe(true);
  await expect(colorNote(page)).toBeVisible();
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
