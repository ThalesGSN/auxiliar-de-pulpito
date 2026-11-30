const { test, expect } = require("@playwright/test");
const { emptyReadingExample } = require("./helpers/sermons");
const { openApp, toSlide, go, workingCopy } = require("./helpers/app");
const { exampleJson } = require("./helpers/fixtures");
const { swipe } = require("./helpers/swipe");

const MOBILE = { tag: ["@mobile-only"] };
const count = (page) => page.locator("#count");
const body = (page) => page.locator("body");

async function startedAt(page, n = 1) {
  await openApp(page, { clock: true });
  await toSlide(page, n);
}

test("[R-6.3] the edge zones are 18% of the screen wide, start 70 px from the top, and tapping them navigates", MOBILE, async ({ page }) => {
  await openApp(page);
  await toSlide(page, 1);
  const vw = page.viewportSize().width;
  const next = await page.locator("#zNext").boundingBox();
  const prev = await page.locator("#zPrev").boundingBox();
  expect(Math.abs(next.width - vw * 0.18)).toBeLessThanOrEqual(1);
  expect(Math.abs(prev.width - vw * 0.18)).toBeLessThanOrEqual(1);
  expect(Math.abs(next.y - 70)).toBeLessThanOrEqual(1);
  expect(Math.abs(prev.y - 70)).toBeLessThanOrEqual(1);
  expect(Math.abs(next.x + next.width - vw)).toBeLessThanOrEqual(1);
  expect(prev.x).toBeLessThanOrEqual(1);

  await page.locator("#zNext").tap();
  await expect(count(page)).toHaveText("2 / 10");
  await page.locator("#zPrev").tap();
  await expect(count(page)).toHaveText("1 / 10");
});

test("[R-6.3] a 120 px swipe to the left goes to the next slide, to the right goes back", MOBILE, async ({ page }) => {
  await startedAt(page, 2);
  await swipe(page, 300, 300, 180, 300, { durationMs: 100 });
  await expect(count(page)).toHaveText("3 / 10");
  await swipe(page, 180, 300, 300, 300, { durationMs: 100 });
  await expect(count(page)).toHaveText("2 / 10");
  await swipe(page, 300, 300, 250, 320, { durationMs: 100 });
  await expect(count(page), "exactly 50 px counts").toHaveText("3 / 10");
});

test("[R-6.3] a 49 px move, a mostly vertical move and a slow swipe do nothing; a 600 ms swipe works", MOBILE, async ({ page }) => {
  await startedAt(page, 2);
  await swipe(page, 300, 300, 251, 300, { durationMs: 100 });
  await swipe(page, 300, 300, 200, 400, { durationMs: 100 });
  await swipe(page, 300, 300, 180, 300, { durationMs: 800 });
  await expect(count(page)).toHaveText("2 / 10");
  await swipe(page, 300, 300, 180, 300, { durationMs: 600 });
  await expect(count(page)).toHaveText("3 / 10");
});

test("[R-6.3] swiping left from the rightmost 30 px opens the details panel, on a slide and on the cover", MOBILE, async ({ page }) => {
  await startedAt(page, 1);
  const vw = page.viewportSize().width;
  await swipe(page, vw - 10, 300, vw - 130, 300, { durationMs: 100 });
  await expect(body(page)).toHaveClass(/panel-open/);
  await expect(count(page), "opening the panel does not change the slide").toHaveText("1 / 10");

  await page.locator("#btnClose").click();
  await page.keyboard.press("Home");
  await expect(body(page)).toHaveClass(/on-capa/);
  await swipe(page, vw - 10, 300, vw - 130, 300, { durationMs: 100 });
  await expect(body(page)).toHaveClass(/panel-open/);
});

test("[R-6.3] swipes that start in the panel or in the paste textarea, and swipes on the cover, do nothing", MOBILE, async ({ page }) => {
  await openApp(page, { sermon: emptyReadingExample(), clock: true });
  await swipe(page, 300, 300, 180, 300, { durationMs: 100 });
  await expect(body(page), "a swipe on the cover does nothing").toHaveClass(/on-capa/);
  await expect(page.locator("#btnStart")).toHaveText("Start");

  await toSlide(page, 3);
  await page.locator("#btnEdit").click();
  await expect(page.locator("#txtIn")).toBeVisible();
  await swipe(page, 300, 300, 180, 300, { target: "#txtIn", durationMs: 100 });
  await swipe(page, 180, 300, 300, 300, { target: "#txtIn", durationMs: 100 });
  await expect(count(page)).toHaveText("3 / 10");
  await page.locator("#btnCancel").click();

  await page.locator("#btnDet").click();
  await expect(body(page)).toHaveClass(/panel-open/);
  await swipe(page, 300, 300, 180, 300, { target: "#panel", durationMs: 100 });
  await swipe(page, 180, 300, 300, 300, { target: "#panelBody", durationMs: 100 });
  await expect(count(page)).toHaveText("3 / 10");
  await expect(body(page)).toHaveClass(/panel-open/);
});

test("[N-15.5] a swipe on another view does nothing", MOBILE, async ({ page }) => {
  await startedAt(page, 2);
  await go(page, "#/editar");
  await expect(page.locator("body")).toHaveAttribute("data-view", "editor");
  await swipe(page, 300, 300, 180, 300, { durationMs: 100 });
  await swipe(page, 180, 300, 300, 300, { durationMs: 100 });
  const vw = page.viewportSize().width;
  await swipe(page, vw - 10, 300, vw - 130, 300, { durationMs: 100 });
  // PLAN-editor 5.5: the editor's slide order is untouched and the example is not forked.
  await expect(page.locator("#edThumbs > li.ed-thumb .ed-thumb-title")).toHaveText(["Capa", ...exampleJson().slides.slice(1).map((s) => s.title)]);
  const wc = await workingCopy(page);
  expect(wc === null || wc.sermon.id === "sermao-exemplo", "not forked").toBe(true);
  if (wc) expect(wc.sermon.slides.map((s) => s.title || "")).toEqual(exampleJson().slides.map((s) => s.title || ""));
  await go(page, "#/");
  await expect(count(page)).toHaveText("2 / 10");
  await expect(body(page)).not.toHaveClass(/panel-open/);
});
