// Timer options (timer-spec.md): the compact "Cronômetro" section in the editor's Design popover,
// its persistence in the sermon (working copy and .srm file), and its live effect on the presenter.
const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const { openApp, go, workingCopy, readKey, trackErrors, KEYS } = require("./helpers/app");
const { fixtureText, fixtureJson } = require("./helpers/fixtures");
const { sermon, cover, item } = require("./helpers/sermons");
const { openEditor, openDesign, design } = require("./helpers/editor");
const { contrast } = require("./helpers/style");

const DEFAULTS = { show: "both", totalMode: "up", warnPercent: 20, colorMode: "abrupt" };
const LABELS = {
  pt: {
    legend: "Cronômetro",
    show: "Mostrar",
    showOptions: ["Geral e do item", "Só o geral", "Só o do item", "Nenhum"],
    totalMode: "Cronômetro geral",
    totalModeOptions: ["Progressivo", "Regressivo"],
    warnPercent: "Amarelo nos últimos (%)",
    gradual: "Transição gradual para o amarelo",
    note: "No modo gradual, o limite de amarelo não se aplica.",
  },
  en: {
    legend: "Timer",
    show: "Show",
    showOptions: ["General and item", "General only", "Item only", "None"],
    totalMode: "General timer",
    totalModeOptions: ["Count up", "Countdown"],
    warnPercent: "Yellow in the last (%)",
    gradual: "Gradual fade to yellow",
    note: "In gradual mode the yellow threshold does not apply.",
  },
};

const show = (page) => page.locator("#timerShow");
const totalMode = (page) => page.locator("#timerTotalMode");
const warnPercent = (page) => page.locator("#timerWarnPercent");
const gradual = (page) => page.locator("#timerGradual");
const warnNote = (page) => page.locator("#timerWarnNote");
const group = (page) => page.locator("#edDesign #timerGroup");
const total = (page) => page.locator("#timer");
const box = (page) => page.locator("#slideTimerBox");
const itemText = (page) => page.locator("#slideTimer");
const count = (page) => page.locator("#count");

/** Two one-minute items: the total estimate is 2 minutes. */
function timed(timers, id = "cronometro-e2e") {
  const s = sermon({ id, title: "Cronômetro configurável", slides: [cover(), item("A", { minutes: 1 }), item("B", { minutes: 1 })] });
  if (timers) s.timers = timers;
  return s;
}

const storedTimers = async (page) => (await workingCopy(page))?.sermon.timers;
const hasTimersKey = async (page) => "timers" in ((await workingCopy(page))?.sermon ?? {});

/** True when the note says nothing: hidden, or empty. */
const noteIsSilent = (page) => warnNote(page).evaluate((el) => el.hidden || getComputedStyle(el).display === "none" || el.textContent.trim() === "");

const warnMix = (locator) => locator.evaluate((el) => el.style.getPropertyValue("--warn-mix").trim());

async function setWarnPercent(page, value) {
  await warnPercent(page).fill(String(value));
  await warnPercent(page).press("Tab");
}

async function openTimerDesign(page, options = {}) {
  await openEditor(page, options);
  await openDesign(page);
  await expect(group(page)).toBeVisible();
}

// The timers tick every 250 ms; pause, let a tick run, read, then resume (see timers.spec.js).
async function hold(page) {
  await page.keyboard.press("t");
  await page.clock.runFor(300);
}
const release = (page) => page.keyboard.press("t");

async function startPresentation(page, s) {
  await openApp(page, { sermon: s, clock: true });
  await page.keyboard.press("ArrowRight");
  await expect(count(page)).toHaveText("1 / 2");
}

async function expectSectionLabels(page, L) {
  await expect(group(page).locator("legend").first()).toHaveText(L.legend);
  const d = design(page);
  await expect(d.getByLabel(L.show, { exact: true })).toHaveAttribute("id", "timerShow");
  await expect(d.getByLabel(L.totalMode, { exact: true })).toHaveAttribute("id", "timerTotalMode");
  await expect(d.getByLabel(L.warnPercent, { exact: true })).toHaveAttribute("id", "timerWarnPercent");
  await expect(d.getByLabel(L.gradual, { exact: true })).toHaveAttribute("id", "timerGradual");
  await expect(show(page).locator("option")).toHaveText(L.showOptions);
  await expect(totalMode(page).locator("option")).toHaveText(L.totalModeOptions);
}

async function expectControls(page, timers) {
  await expect(show(page)).toHaveValue(timers.show);
  await expect(totalMode(page)).toHaveValue(timers.totalMode);
  await expect(warnPercent(page)).toHaveValue(String(timers.warnPercent));
  if (timers.colorMode === "gradual") await expect(gradual(page)).toBeChecked();
  else await expect(gradual(page)).not.toBeChecked();
}

// ---------------------------------------------------------------------------
// Editor: the section
// ---------------------------------------------------------------------------

test("[T-4] the Cronômetro section sits after the font group in #edDesign, with the exact Portuguese labels and default values", async ({ page }) => {
  const errors = trackErrors(page);
  await openTimerDesign(page, { sermon: timed() });
  await expect(group(page)).toHaveJSProperty("tagName", "FIELDSET");
  const after = await page.evaluate(() => {
    const font = document.getElementById("fontGroup");
    const timer = document.getElementById("timerGroup");
    return !!font && !!timer && !!(font.compareDocumentPosition(timer) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(after, "#timerGroup comes after #fontGroup").toBe(true);

  await expectSectionLabels(page, LABELS.pt);
  expect(await show(page).locator("option").evaluateAll((os) => os.map((o) => o.value))).toEqual(["both", "total", "item", "none"]);
  expect(await totalMode(page).locator("option").evaluateAll((os) => os.map((o) => o.value))).toEqual(["up", "down"]);
  await expect(warnPercent(page)).toHaveAttribute("type", "number");
  await expect(warnPercent(page)).toHaveAttribute("min", "5");
  await expect(warnPercent(page)).toHaveAttribute("max", "50");
  await expect(warnPercent(page)).toHaveAttribute("step", "1");
  await expect(gradual(page)).toHaveAttribute("type", "checkbox");
  await expect(warnNote(page)).toHaveClass(/\bhint\b/);
  await expect(warnNote(page)).toBeAttached();

  await expectControls(page, DEFAULTS);
  await expect(warnPercent(page)).toBeEnabled();
  expect(await noteIsSilent(page)).toBe(true);
  expect(await hasTimersKey(page), "opening the section changes nothing").toBe(false);
  errors.assertNone();
});

test("[T-4] in English the section has the exact English labels and the gradual note", async ({ page }) => {
  await openTimerDesign(page, { sermon: timed(), seed: { "pulpito-app:lang": "en" } });
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expectSectionLabels(page, LABELS.en);
  await gradual(page).check();
  await expect(warnNote(page)).toHaveText(LABELS.en.note);
  await expect(warnPercent(page)).toBeDisabled();
});

test("[T-4] switching the language with the popover's controls translates the section in place", async ({ page }) => {
  await openTimerDesign(page, { sermon: timed() });
  await expectSectionLabels(page, LABELS.pt);
  await page.keyboard.press("Escape");
  await page.locator("#edLang").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await openDesign(page);
  await expectSectionLabels(page, LABELS.en);
});

test("[T-4][T-1] each control is stored in the working copy's sermon.timers and survives a reload", async ({ page }) => {
  await openTimerDesign(page, { sermon: timed() });

  await show(page).selectOption("item");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, show: "item" });
  expect((await workingCopy(page)).dirty).toBe(true);

  await totalMode(page).selectOption("down");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, show: "item", totalMode: "down" });

  await setWarnPercent(page, 35);
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, show: "item", totalMode: "down", warnPercent: 35 });

  await gradual(page).check();
  const all = { show: "item", totalMode: "down", warnPercent: 35, colorMode: "gradual" };
  await expect.poll(() => storedTimers(page)).toEqual(all);
  const raw = await readKey(page, KEYS.current);
  expect(Object.keys(raw.sermon.timers)).toEqual(["show", "totalMode", "warnPercent", "colorMode"]);
  const rootKeys = Object.keys(raw.sermon);
  expect(rootKeys.indexOf("timers")).toBeLessThan(rootKeys.indexOf("slides"));

  await page.reload();
  await openDesign(page);
  await expectControls(page, all);
  await expect(warnPercent(page)).toBeDisabled();
  await expect(warnNote(page)).toHaveText(LABELS.pt.note);
});

test("[T-4] the gradual checkbox disables the percentage and shows the note; unchecking restores both", async ({ page }) => {
  await openTimerDesign(page, { sermon: timed() });
  await expect(warnPercent(page)).toBeEnabled();
  await gradual(page).check();
  await expect(warnPercent(page)).toBeDisabled();
  await expect(warnNote(page)).toBeVisible();
  await expect(warnNote(page)).toHaveText(LABELS.pt.note);
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, colorMode: "gradual" });

  await gradual(page).uncheck();
  await expect(warnPercent(page)).toBeEnabled();
  await expect.poll(() => noteIsSilent(page)).toBe(true);
  await expect.poll(() => hasTimersKey(page), "back to every default: no timers key").toBe(false);
});

test("[T-4] an out-of-range percentage is never stored: clamped to 5..50 or ignored", async ({ page }) => {
  await openTimerDesign(page, { sermon: timed() });
  for (const value of ["80", "2", "0"]) {
    await setWarnPercent(page, value);
    // A later, valid edit on another control proves the percentage edit was processed first.
    const next = (await show(page).inputValue()) === "item" ? "total" : "item";
    await show(page).selectOption(next);
    await expect.poll(async () => (await storedTimers(page))?.show).toBe(next);
    const stored = (await storedTimers(page)).warnPercent;
    expect(Number.isInteger(stored), `stored after typing ${value}`).toBe(true);
    expect(stored).toBeGreaterThanOrEqual(5);
    expect(stored).toBeLessThanOrEqual(50);
    expect([20, 50, 5], `clamped or ignored after typing ${value}`).toContain(stored);
  }
});

test("[T-4][E-7.1] undo restores the previous timers and the controls; redo re-applies", async ({ page }) => {
  await openTimerDesign(page, { sermon: timed() });
  await show(page).selectOption("none");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, show: "none" });

  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => hasTimersKey(page)).toBe(false);
  await openDesign(page);
  await expect(show(page)).toHaveValue("both");

  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, show: "none" });
  await openDesign(page);
  await expect(show(page)).toHaveValue("none");
});

test("[T-4] undo with the toolbar button reverts a gradual change, re-enabling the percentage", async ({ page }) => {
  await openTimerDesign(page, { sermon: timed({ ...DEFAULTS, warnPercent: 30 }) });
  await expectControls(page, { ...DEFAULTS, warnPercent: 30 });
  await gradual(page).check();
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, warnPercent: 30, colorMode: "gradual" });
  await page.keyboard.press("Escape");
  await page.locator("#btnUndo").click();
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, warnPercent: 30 });
  await openDesign(page);
  await expect(gradual(page)).not.toBeChecked();
  await expect(warnPercent(page)).toBeEnabled();
  await expect(warnPercent(page)).toHaveValue("30");
});

test("[T-4] changing the example forks it, like the appearance controls do", async ({ page }) => {
  await openTimerDesign(page);
  expect((await workingCopy(page)).sermon.id).toBe("sermao-exemplo");
  await totalMode(page).selectOption("down");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, totalMode: "down" });
  expect((await workingCopy(page)).sermon.id).not.toBe("sermao-exemplo");
});

// ---------------------------------------------------------------------------
// Presenter
// ---------------------------------------------------------------------------

test("[T-3] show: none hides both timers, and T still pauses", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, show: "none" }));
  await page.clock.runFor(300);
  await expect(total(page)).toBeHidden();
  await expect(box(page)).toBeHidden();
  await page.keyboard.press("t");
  await page.clock.runFor(300);
  await expect(total(page)).toHaveClass(/paused/);
  await page.keyboard.press("t");
  await page.clock.runFor(300);
  await expect(total(page)).not.toHaveClass(/paused/);
});

test("[T-3] show: total keeps only the general timer; show: item keeps only the item timer", async ({ page }) => {
  await startPresentation(page, timed({ ...DEFAULTS, show: "total" }));
  await page.clock.runFor(300);
  await expect(total(page)).toBeVisible();
  await expect(box(page)).toBeHidden();

  await startPresentation(page, timed({ ...DEFAULTS, show: "item" }, "so-item"));
  await page.clock.runFor(300);
  await expect(total(page)).toBeHidden();
  await expect(box(page)).toBeVisible();
  await expect(itemText(page)).toHaveText("01:00");
});

test("[T-3] by default both timers show and the general one counts up with data-mode=up", async ({ page }) => {
  await startPresentation(page, timed());
  await page.clock.runFor(300);
  await expect(total(page)).toBeVisible();
  await expect(box(page)).toBeVisible();
  await expect(total(page)).toHaveAttribute("data-mode", "up");
  await page.clock.runFor(100_000);
  await hold(page);
  await expect(total(page)).toHaveText("01:40");
  await expect(total(page)).not.toHaveClass(/\bwarn\b|\bover\b/);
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

test("[T-3] preferences changed in the editor apply to the presentation without a reload", async ({ page }) => {
  await startPresentation(page, timed());
  await page.clock.runFor(300);
  await expect(total(page)).toHaveAttribute("data-mode", "up");
  await expect(total(page)).toBeVisible();

  await go(page, "#/editar");
  await openDesign(page);
  await totalMode(page).selectOption("down");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, totalMode: "down" });
  await go(page, "#/");
  await page.clock.runFor(300);
  await expect(total(page)).toHaveAttribute("data-mode", "down");

  await go(page, "#/editar");
  await openDesign(page);
  await show(page).selectOption("item");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, show: "item", totalMode: "down" });
  await go(page, "#/");
  await page.clock.runFor(300);
  await expect(total(page)).toBeHidden();

  await go(page, "#/editar");
  await openDesign(page);
  await show(page).selectOption("none");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, show: "none", totalMode: "down" });
  await go(page, "#/");
  await page.clock.runFor(300);
  await expect(total(page)).toBeHidden();
  await expect(box(page)).toBeHidden();
});

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

test("[T-1] Salvar arquivo downloads a .srm whose timers match the controls, placed before slides", async ({ page }) => {
  await openTimerDesign(page, { sermon: timed() });
  await show(page).selectOption("total");
  await setWarnPercent(page, 40);
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, show: "total", warnPercent: 40 });
  await page.keyboard.press("Escape");
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#btnEditorExport").click()]);
  expect(download.suggestedFilename()).toMatch(/\.srm$/);
  const body = fs.readFileSync(await download.path(), "utf8");
  const parsed = JSON.parse(body);
  expect(parsed.timers).toEqual({ show: "total", totalMode: "up", warnPercent: 40, colorMode: "abrupt" });
  expect(Object.keys(parsed)).toEqual(["schemaVersion", "id", "title", "passage", "reading", "timers", "slides"]);
  expect(body).toBe(JSON.stringify(parsed, null, 2) + "\n");
});

test("[T-1] Salvar arquivo with the default timers writes no timers key", async ({ page }) => {
  await openTimerDesign(page, { sermon: timed() });
  await page.keyboard.press("Escape");
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#btnEditorExport").click()]);
  const parsed = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
  expect("timers" in parsed).toBe(false);
});

const file = (name, text) => ({ name, mimeType: "application/json", buffer: Buffer.from(text) });

test("[T-1] opening a file with timers shows them; opening an old file without timers shows the default controls", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await openApp(page, { sermon: timed(), hash: "#/biblioteca" });
  await expect(page.locator("#libraryPanel")).toBeVisible();

  await page.locator("#fileInput").setInputFiles(file("opcoes.srm", fixtureText("timer-options.json")));
  await expect.poll(async () => (await workingCopy(page))?.sermon.id).toBe("opcoes-cronometro");
  expect(await storedTimers(page)).toEqual(fixtureJson("timer-options.json").timers);
  await go(page, "#/editar");
  await openDesign(page);
  await expectControls(page, { show: "item", totalMode: "down", warnPercent: 30, colorMode: "gradual" });
  await expect(warnPercent(page)).toBeDisabled();

  await page.keyboard.press("Escape");
  await go(page, "#/biblioteca");
  await expect(page.locator("#libraryPanel")).toBeVisible();
  await page.locator("#fileInput").setInputFiles(file("antigo.srm", fixtureText("timer-sermon.json")));
  await expect.poll(async () => (await workingCopy(page))?.sermon.id).toBe("timer-teste");
  expect(await hasTimersKey(page)).toBe(false);
  await go(page, "#/editar");
  await openDesign(page);
  await expectControls(page, DEFAULTS);
  await expect(warnPercent(page)).toBeEnabled();
});

test("[T-1] opening a file with invalid timers loads it, warns, and shows the defaults", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await openApp(page, { sermon: timed(), hash: "#/biblioteca" });
  await expect(page.locator("#libraryPanel")).toBeVisible();
  await page.locator("#fileInput").setInputFiles(file("ruim.srm", fixtureText("timer-options-invalid.json")));
  await expect(page.locator("#libraryImportResult")).toHaveAttribute("data-state", "success");
  await expect.poll(async () => (await workingCopy(page))?.sermon.id).toBe("cronometro-invalido");
  expect(await hasTimersKey(page)).toBe(false);
  // four bad values plus the unknown key "blink"
  await expect(page.locator("#libraryImportResult ul.import-issues.warnings li")).toHaveCount(5);
  await go(page, "#/editar");
  await openDesign(page);
  await expectControls(page, DEFAULTS);
});

// ---------------------------------------------------------------------------
// Mobile and themes
// ---------------------------------------------------------------------------

test("[T-4] on a phone the Cronômetro section opens inside the viewport and a control can be changed", { tag: ["@mobile-only"] }, async ({ page }) => {
  await openTimerDesign(page, { sermon: timed() });
  await group(page).scrollIntoViewIfNeeded();
  await expect(group(page)).toBeInViewport();
  const vw = page.viewportSize().width;
  const b = await group(page).boundingBox();
  expect(b.width).toBeGreaterThan(0);
  expect(b.height).toBeGreaterThan(0);
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(vw + 1);

  await show(page).scrollIntoViewIfNeeded();
  await show(page).selectOption("item");
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, show: "item" });
  await gradual(page).scrollIntoViewIfNeeded();
  await gradual(page).tap();
  await expect(gradual(page)).toBeChecked();
  await expect.poll(() => storedTimers(page)).toEqual({ ...DEFAULTS, show: "item", colorMode: "gradual" });
  await expect(warnPercent(page)).toBeDisabled();
});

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

    test(`[T-4] ${theme}: the Cronômetro section is visible and its texts are readable`, { tag: ["@mobile"] }, async ({ page }) => {
      await openTimerDesign(page, { sermon: timed() });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await group(page).scrollIntoViewIfNeeded();
      const b = await group(page).boundingBox();
      expect(b.width).toBeGreaterThan(0);
      expect(b.height).toBeGreaterThan(0);
      for (const target of [group(page).locator("legend").first(), show(page), totalMode(page), warnPercent(page), gradual(page)]) {
        await expect(target).toBeVisible();
        const info = await colours(target);
        expect(contrast(info.color, info.background), `${theme}: ${info.color} on ${info.background}`).toBeGreaterThanOrEqual(4.5);
      }
      for (const control of [show(page), totalMode(page), warnPercent(page), gradual(page)]) {
        await expect(control).toBeVisible();
        const cb = await control.boundingBox();
        expect(cb.width).toBeGreaterThan(0);
        expect(cb.height).toBeGreaterThan(0);
      }
      await gradual(page).check();
      const note = await colours(warnNote(page));
      expect(contrast(note.color, note.background), `${theme} note`).toBeGreaterThanOrEqual(3);
    });
  });
}

// ---------------------------------------------------------------------------
// Review fixes: gradual contrast, pausing by touch, countdown tooltip
// ---------------------------------------------------------------------------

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
  await startPresentation(page, timed({ ...DEFAULTS, show: "item" }));
  await page.clock.runFor(300);
  await expect(total(page)).toBeHidden();
  await box(page).click();
  await page.clock.runFor(300);
  await expect(box(page)).toHaveClass(/\bpaused\b/);
  await box(page).click();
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
