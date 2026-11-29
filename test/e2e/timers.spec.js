const { test, expect } = require("@playwright/test");
const { openApp } = require("./helpers/app");
const { fixtureJson } = require("./helpers/fixtures");

// timer-sermon.json: 1 Um minuto (60 s), 2 Meio minuto (30 s), 3 Sem tempo, 4 reading (60 s), 5 Longo (2 h).
const sermon = fixtureJson("timer-sermon.json");

const total = (page) => page.locator("#timer");
const item = (page) => page.locator("#slideTimer");
const box = (page) => page.locator("#slideTimerBox");
const count = (page) => page.locator("#count");

// The timers tick every 250 ms, so the displayed text lags the clock by up to 250 ms.
// To read an exact value, pause (time stops counting), let a tick run, assert, then resume.
async function hold(page) {
  await page.keyboard.press("t");
  await page.clock.runFor(300);
}
const release = (page) => page.keyboard.press("t");

async function startPresentation(page) {
  await openApp(page, { sermon, clock: true });
  await page.keyboard.press("ArrowRight");
  await expect(count(page)).toHaveText("1 / 5");
}

test("[R-5.1][R-5.4] total timer: counts, T pauses (dimmed, frozen) and resumes, a click on #timer toggles", async ({ page }) => {
  await startPresentation(page);
  await expect(total(page)).toHaveText("00:00");
  await page.clock.runFor(65000);
  await hold(page);
  await expect(total(page)).toHaveText("01:05");
  await expect(total(page)).toHaveClass(/paused/);

  await page.clock.runFor(10000);
  await expect(total(page), "frozen while paused").toHaveText("01:05");

  await release(page);
  await expect(total(page)).not.toHaveClass(/paused/);
  await page.clock.runFor(5000);
  await hold(page);
  await expect(total(page)).toHaveText("01:10");
  await release(page);

  await total(page).click();
  await expect(total(page)).toHaveClass(/paused/);
  await page.clock.runFor(4000);
  await total(page).click();
  await expect(total(page)).not.toHaveClass(/paused/);
  await page.clock.runFor(2000);
  await hold(page);
  await expect(total(page)).toHaveText("01:12");
});

test("[R-5.2][R-5.2.1][R-5.2.2][R-5.2.3] item timer: countdown, yellow in the last 20%, red with a + overrun, rounded up", async ({ page }) => {
  await startPresentation(page);
  await expect(item(page)).toHaveText("01:00");
  await expect(box(page)).not.toHaveClass(/warn|over/);

  await page.clock.runFor(1000);
  await hold(page);
  await expect(item(page)).toHaveText("00:59");
  await expect(box(page)).not.toHaveClass(/warn|over/);
  await release(page);

  await page.clock.runFor(47000); // 48 s elapsed: 12 s left, the last 20%
  await hold(page);
  await expect(item(page)).toHaveText("00:12");
  await expect(box(page)).toHaveClass(/warn/);
  await expect(box(page)).not.toHaveClass(/over/);
  await release(page);

  await page.clock.runFor(11500); // 59.5 s: still one second to go, rounded up
  await hold(page);
  await expect(item(page)).toHaveText("00:01");
  await release(page);

  await page.clock.runFor(500); // 60 s: 00:00 and not over yet
  await hold(page);
  await expect(item(page)).toHaveText("00:00");
  await expect(box(page)).toHaveClass(/warn/);
  await expect(box(page)).not.toHaveClass(/over/);
  await release(page);

  await page.clock.runFor(250); // 60.25 s: over
  await hold(page);
  await expect(item(page)).toHaveText("+00:00");
  await expect(box(page)).toHaveClass(/over/);
  await expect(box(page)).not.toHaveClass(/warn/);
  await release(page);

  await page.clock.runFor(41750); // 102 s
  await hold(page);
  await expect(item(page)).toHaveText("+00:42");
  await expect(box(page)).toHaveClass(/over/);
});

test("[R-5.2] the item timer box is hidden on a slide without minutes and visible on the others", async ({ page }) => {
  await startPresentation(page);
  await expect(box(page)).toHaveCSS("visibility", "visible");
  await page.keyboard.press("ArrowRight");
  await expect(count(page)).toHaveText("2 / 5");
  await expect(box(page)).toHaveCSS("visibility", "visible");
  await expect(item(page)).toHaveText("00:30");
  await page.keyboard.press("ArrowRight");
  await expect(count(page)).toHaveText("3 / 5");
  await expect(box(page)).toHaveCSS("visibility", "hidden");
  await page.keyboard.press("ArrowRight");
  await expect(count(page)).toHaveText("4 / 5");
  await expect(box(page)).toHaveCSS("visibility", "visible");
});

test("[R-5.3] time spent on each slide accumulates: going back resumes the countdown where it was left", async ({ page }) => {
  await startPresentation(page);
  await page.clock.runFor(20000);
  await page.keyboard.press("ArrowRight");
  await expect(item(page)).toHaveText("00:30");
  await page.keyboard.press("ArrowLeft");
  await expect(item(page)).toHaveText("00:40");
  await page.clock.runFor(10000);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  await expect(item(page)).toHaveText("00:30");
});

test("[R-5.4] pausing dims both timers", async ({ page }) => {
  await startPresentation(page);
  await page.keyboard.press("t");
  await expect(total(page)).toHaveClass(/paused/);
  await expect(box(page)).toHaveClass(/paused/);
  await page.keyboard.press("t");
  await expect(total(page)).not.toHaveClass(/paused/);
  await expect(box(page)).not.toHaveClass(/paused/);
});

test("[R-5.5] hours: the 2-hour slide shows 2:00:00 and the total after one hour reads 1:00:00", async ({ page }) => {
  await startPresentation(page);
  await page.keyboard.press("End");
  await expect(count(page)).toHaveText("5 / 5");
  await expect(item(page)).toHaveText("2:00:00");
  await page.clock.runFor(3_600_000);
  await hold(page);
  await expect(total(page)).toHaveText("1:00:00");
  await expect(item(page)).toHaveText("1:00:00");
});

test("[R-5.5] the display updates at least four times per second", async ({ page }) => {
  await startPresentation(page);
  const seconds = async () => {
    const [mm, ss] = (await total(page).textContent()).split(":").map(Number);
    return mm * 60 + ss;
  };
  await page.clock.runFor(250);
  for (let step = 1; step <= 80; step++) {
    await page.clock.runFor(50);
    const elapsed = 250 + step * 50;
    const shown = await seconds();
    // the last tick ran within the previous 250 ms
    expect(shown, `after ${elapsed} ms`).toBeGreaterThanOrEqual(Math.floor((elapsed - 250) / 1000));
    expect(shown, `after ${elapsed} ms`).toBeLessThanOrEqual(Math.floor(elapsed / 1000));
  }
  await expect(total(page)).not.toHaveText("00:00");
});

test("[R-4.1.3][R-5.4] Continuar resumes a paused session", async ({ page }) => {
  await startPresentation(page);
  await page.clock.runFor(10000);
  await page.keyboard.press("t");
  await expect(total(page)).toHaveClass(/paused/);
  await page.keyboard.press("Home");
  await expect(page.locator("#btnStart")).toHaveText("Continuar");
  await page.clock.runFor(30000); // time on the cover while paused does not count
  await page.locator("#btnStart").click();
  await expect(count(page)).toHaveText("1 / 5");
  await expect(total(page)).not.toHaveClass(/paused/);
  await page.clock.runFor(5000);
  await hold(page);
  await expect(total(page)).toHaveText("00:15");
});
