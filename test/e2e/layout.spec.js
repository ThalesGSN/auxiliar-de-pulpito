const { test, expect } = require("@playwright/test");
const { openApp, go, toSlide, importText } = require("./helpers/app");
const { heights } = require("./helpers/snippets");
const { promptExampleText } = require("./helpers/fixtures");

const MOBILE = { tag: ["@mobile-only"] };
const VIEWS = [
  ["#/prompt", "prompt"],
  ["#/editar", "editor"],
  ["#/novo", "new"],
]; // PLAN-home H-2.8: Sermões salvos is a panel over the presenter, checked after each view loop. PLAN-editor 4.3: no #/aparencia; the editor runs on the example (10 slides), so its strip overflows inside itself
// The example's reading slide carries the 13 real BLT verses (PLAN 15), which is long enough to test the wrapping.

const overflow = (page) =>
  page.evaluate(() => {
    const active = document.querySelector(".view:not([hidden])");
    return {
      html: [document.documentElement.scrollWidth, document.documentElement.clientWidth],
      body: [document.body.scrollWidth, document.body.clientWidth],
      view: active ? [active.scrollWidth, active.clientWidth] : null,
    };
  });

function assertFits(o, where) {
  expect(o.html[0], `${where}: documentElement scrollWidth`).toBeLessThanOrEqual(o.html[1]);
  expect(o.body[0], `${where}: body scrollWidth`).toBeLessThanOrEqual(o.body[1]);
  if (o.view) expect(o.view[0], `${where}: active view scrollWidth`).toBeLessThanOrEqual(o.view[1]);
}

for (const theme of ["light", "dark"]) {
  test(`[N-15.6][R-2.5][N-14.2] ${theme}: at phone width every view fits without horizontal scrolling`, MOBILE, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await openApp(page, {
      seed: {
        "pulpito-app:library": {
          version: 1,
          entries: [
            {
              id: "estudo-longo",
              name: "Um estudo com um nome razoavelmente comprido para testar a quebra de linha",
              savedAt: "2026-02-02T10:00:00.000Z",
              sermon: { schemaVersion: 1, id: "estudo-longo", title: "Estudo", passage: "Sl 1", reading: { reference: "Sl 1", version: "", verses: [] }, slides: [{ type: "cover" }] },
            },
          ],
        },
      },
    });
    expect(page.viewportSize().width).toBeLessThan(768);
    assertFits(await overflow(page), "cover");

    for (const [hash, view] of VIEWS) {
      await go(page, hash);
      await expect(page.locator("body")).toHaveAttribute("data-view", view);
      assertFits(await overflow(page), hash);
    }
    await go(page, "#/biblioteca");
    await expect(page.locator("#libraryPanel")).toBeVisible();
    assertFits(await overflow(page), "library panel");
    await page.keyboard.press("Escape");

    await go(page, "#/prompt");
    await page.locator("#promptMinutes").fill("45");
    await page.locator("#jsonInput").fill("{ texto inválido");
    await page.locator("#btnLoadJson").click();
    await expect(page.locator("#jsonResult")).toHaveAttribute("data-state", "error");
    assertFits(await overflow(page), "prompt with an error");
    await importText(page, promptExampleText());
    await expect(page.locator("#jsonResult")).toHaveAttribute("data-state", "success");
    assertFits(await overflow(page), "prompt with a success");
  });

  test(`[N-15.6][R-9.2] ${theme}: the cover, an item slide, the reading slide and the open panel fit the phone width`, MOBILE, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await openApp(page);
    assertFits(await overflow(page), "cover");

    await toSlide(page, 5); // the longest title of the example
    assertFits(await overflow(page), "item slide");
    const title = await page.locator("#stage h1.titulo").evaluate((el) => ({
      size: parseFloat(getComputedStyle(el).fontSize),
      fits: el.scrollWidth <= el.clientWidth + 1,
    }));
    expect(title.fits, "the title wraps inside the stage").toBe(true);
    const vw = page.viewportSize().width;
    expect(title.size, "very large type, but not larger than a fifth of the width in portrait").toBeGreaterThanOrEqual(24);
    expect(title.size).toBeLessThanOrEqual(vw * 0.2);

    await page.keyboard.press("d");
    await expect(page.locator("body")).toHaveClass(/panel-open/);
    assertFits(await overflow(page), "item slide with the panel open");
    await page.keyboard.press("Escape");

    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator("#count")).toHaveText("3 / 10");
    await expect(page.locator("#texto")).toBeVisible();
    assertFits(await overflow(page), "reading slide");
  });

  test(`[N-15.6][N-14.2] ${theme}: new buttons and inputs are at least 44 px tall on a phone`, MOBILE, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await openApp(page);
    for (const [hash, view] of VIEWS) {
      await go(page, hash);
      await expect(page.locator("body")).toHaveAttribute("data-view", view);
      const controls = page.locator(
        `#view-${view} :is(button, select, textarea, input:not([type=radio]):not([type=checkbox]):not([type=file]):not([type=hidden]))`
      );
      const sizes = await controls.evaluateAll(heights);
      expect(sizes.length, `${hash} has controls`).toBeGreaterThan(0);
      const short = sizes.filter((s) => s.height < 43.9);
      expect(short, `${hash}: controls shorter than 44 px`).toEqual([]);
    }
    await go(page, "#/biblioteca");
    await expect(page.locator("#libraryPanel")).toBeVisible();
    const panelSizes = await page
      .locator("#libraryPanel :is(button, select, textarea, input:not([type=radio]):not([type=checkbox]):not([type=file]):not([type=hidden]))")
      .evaluateAll(heights);
    expect(panelSizes.length, "the library panel has controls").toBeGreaterThan(0);
    expect(panelSizes.filter((s) => s.height < 43.9), "library panel: controls shorter than 44 px").toEqual([]);
  });
}

test("[N-15.6] the cover links wrap on a phone instead of overflowing", MOBILE, async ({ page }) => {
  await openApp(page);
  const nav = page.locator("#coverNav");
  await expect(nav).toBeVisible();
  const box = await nav.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width + 1);
  for (const a of await page.locator("#coverNav a").all()) {
    const b = await a.boundingBox();
    expect(b.x + b.width).toBeLessThanOrEqual(page.viewportSize().width + 1);
  }
});

// ---------------------------------------------------------------------------
// 14.13 Phone top bar
// ---------------------------------------------------------------------------

const { sermon: buildSermon, cover: coverSlide, item: itemSlide } = require("./helpers/sermons");
const { T0 } = require("./helpers/app");

/** 17 items: slide 1 plans 2 hours; slides 2..17 plan 1 minute. */
const longSermon = () =>
  buildSermon({
    id: "dezessete",
    title: "Dezessete slides",
    slides: [coverSlide(), ...Array.from({ length: 17 }, (_, k) => itemSlide(`Slide ${k + 1}`, { minutes: k === 0 ? 120 : 1 }))],
  });

/** Start requests full screen, and Chromium refuses to resize a fullscreen window: stub it out. */
const stubFullscreen = (page) =>
  page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.resolve();
  });

async function holdClock(page) {
  await page.keyboard.press("t");
  await page.clock.runFor(300);
}

/** Boxes of the four top-bar parts, the line counts of the counter and the button, and the bar's own box. */
const topBarGeometry = (page) =>
  page.evaluate(() => {
    const box = (sel) => {
      const r = document.querySelector(sel).getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    };
    const lines = (sel) => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector(sel));
      return range.getClientRects().length;
    };
    return {
      vw: document.documentElement.clientWidth,
      vh: document.documentElement.clientHeight,
      timerBox: box("#slideTimerBox"),
      count: box("#count"),
      det: box("#btnDet"),
      total: box("#timer"),
      top: box(".top"),
      countLines: lines("#count"),
      detLines: lines("#btnDet"),
      countWrap: getComputedStyle(document.querySelector("#count")).whiteSpace,
      detWrap: getComputedStyle(document.querySelector("#btnDet")).whiteSpace,
      topPadding: parseFloat(getComputedStyle(document.querySelector(".top")).paddingLeft),
    };
  });

function assertTopBar(g, where) {
  // on the phone the counter is not in the top bar: it sits in the bottom left corner
  const parts = { "#slideTimerBox": g.timerBox, "#btnDet": g.det, "#timer": g.total };
  expect(g.count.x, `${where}: #count is on the left`).toBeLessThan(g.vw / 2);
  expect(g.count.y, `${where}: #count is at the bottom`).toBeGreaterThan(g.vh - 80);
  expect(g.count.y + g.count.h, `${where}: #count bottom edge within ${g.vh}`).toBeLessThanOrEqual(g.vh + 0.5);
  for (const [name, b] of Object.entries(parts)) {
    expect(b.x, `${where}: ${name} left edge`).toBeGreaterThanOrEqual(-0.5);
    expect(b.y, `${where}: ${name} top edge`).toBeGreaterThanOrEqual(-0.5);
    expect(b.x + b.w, `${where}: ${name} right edge within ${g.vw}`).toBeLessThanOrEqual(g.vw + 0.5);
    expect(b.y + b.h, `${where}: ${name} bottom edge`).toBeLessThanOrEqual(70.5);
    expect(b.w, `${where}: ${name} has a box`).toBeGreaterThan(0);
  }
  const names = Object.keys(parts);
  for (let a = 0; a < names.length; a++) {
    for (let b = a + 1; b < names.length; b++) {
      const p = parts[names[a]];
      const q = parts[names[b]];
      const overlapX = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x);
      const overlapY = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y);
      expect(overlapX > 0.5 && overlapY > 0.5, `${where}: ${names[a]} and ${names[b]} overlap`).toBe(false);
    }
  }
  expect(g.countLines, `${where}: #count is one line`).toBe(1);
  expect(g.detLines, `${where}: #btnDet is one line`).toBe(1);
  expect(g.top.h, `${where}: .top is at most 70 px tall`).toBeLessThanOrEqual(70);
}

for (const [width, height] of [[360, 740], [393, 851]]) {
  test(`[14.13][N-15.6][R-9.4] ${width}x${height}: on slide 16 of 17 the top bar fits with the total past 1:00:00, and with the item in overrun (+12:34)`, MOBILE, async ({ page }) => {
    await stubFullscreen(page);
    await page.setViewportSize({ width, height });
    await openApp(page, { sermon: longSermon(), clock: true });
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#count")).toHaveText("1 / 17");
    await page.clock.runFor(3_600_000);
    for (let k = 0; k < 15; k++) await page.keyboard.press("ArrowRight");
    await expect(page.locator("#count")).toHaveText("16 / 17");
    await holdClock(page);
    await expect(page.locator("#timer")).toHaveText("1:00:00");
    await expect(page.locator("#slideTimer")).toHaveText("01:00");
    assertTopBar(await topBarGeometry(page), `${width}px, total past 1 h`);
    await page.keyboard.press("t");

    await page.clock.runFor(814_000); // 60 s planned + 12:34 over
    await holdClock(page);
    await expect(page.locator("#slideTimer")).toHaveText("+12:34");
    await expect(page.locator("#slideTimerBox")).toHaveClass(/over/);
    await expect(page.locator("#timer")).toHaveText("1:13:34");
    const g = await topBarGeometry(page);
    assertTopBar(g, `${width}px, item overrun`);
    expect(g.vw).toBe(width);
  });
}

test("[14.13] on the phone the counter wraps nowhere even with the widest text, and the top bar padding is reduced", MOBILE, async ({ page }) => {
  await stubFullscreen(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await openApp(page, { sermon: longSermon(), clock: true });
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("End");
  await expect(page.locator("#count")).toHaveText("17 / 17");
  const small = await topBarGeometry(page);
  assert17(small);
  await page.setViewportSize({ width: 700, height: 900 });
  const wide = await topBarGeometry(page);
  expect(small.topPadding, "horizontal padding is smaller at 360 px than at 700 px").toBeLessThan(wide.topPadding);
});

function assert17(g) {
  expect(g.countLines).toBe(1);
  expect(g.detLines).toBe(1);
  expect(g.countWrap).toMatch(/nowrap|pre/);
  expect(g.detWrap).toMatch(/nowrap|pre/);
}

test("[14.13] above 480 px the counter stays beside the item timer, as before", MOBILE, async ({ page }) => {
  await stubFullscreen(page);
  await page.setViewportSize({ width: 700, height: 900 });
  await openApp(page, { sermon: longSermon(), clock: true });
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#count")).toHaveText("1 / 17");
  const g = await topBarGeometry(page);
  const countMiddle = g.count.y + g.count.h / 2;
  expect(countMiddle, "the counter's middle is within the item timer's rows").toBeLessThan(g.timerBox.y + g.timerBox.h);
  expect(countMiddle).toBeGreaterThan(g.timerBox.y);
  expect(g.top.h).toBeLessThanOrEqual(70);
});

// ---------------------------------------------------------------------------
// 14.15 Reduced motion
// ---------------------------------------------------------------------------

/** Longest duration, in ms, of a comma separated list such as "0.3s, 120ms". */
const longestMs = (list) =>
  Math.max(
    ...list.split(",").map((part) => {
      const m = /^\s*([\d.]+(?:e-?\d+)?)(ms|s)\s*$/i.exec(part);
      if (!m) throw new Error(`cannot parse duration: ${part}`);
      return parseFloat(m[1]) * (m[2].toLowerCase() === "s" ? 1000 : 1);
    })
  );
const durationsOf = (page, selector) =>
  page.locator(selector).first().evaluate((el) => {
    const cs = getComputedStyle(el);
    return { transition: cs.transitionDuration, animation: cs.animationDuration };
  });

test("[14.15][R-9.3] with reduced motion, #stage, #panel, .scrim and .progress i have transitions of at most 0.01 ms", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openApp(page);
  await toSlide(page, 2);
  for (const selector of ["#stage", "#panel", ".scrim", ".progress i"]) {
    const d = await durationsOf(page, selector);
    expect(longestMs(d.transition), `${selector} transition-duration "${d.transition}"`).toBeLessThanOrEqual(0.01);
  }
  const slide = await durationsOf(page, "#stage .slide");
  expect(longestMs(slide.animation), `slide animation-duration "${slide.animation}"`).toBeLessThanOrEqual(0.01);
  await page.keyboard.press("d");
  await expect(page.locator("body")).toHaveClass(/panel-open/);
});

test("[14.15] with reduced motion no element in the presenter or in any view has a transition or animation over 0.01 ms", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openApp(page);
  await toSlide(page, 2);
  const scan = () =>
    page.evaluate(() => {
      const ms = (list) =>
        Math.max(0, ...list.split(",").map((p) => {
          const m = /^\s*([\d.]+(?:e-?\d+)?)(ms|s)\s*$/i.exec(p);
          return m ? parseFloat(m[1]) * (m[2].toLowerCase() === "s" ? 1000 : 1) : 0;
        }));
      const slow = [];
      for (const el of document.querySelectorAll("*")) {
        const cs = getComputedStyle(el);
        const t = ms(cs.transitionDuration);
        const a = cs.animationName !== "none" ? ms(cs.animationDuration) : 0;
        if (t > 0.01 || a > 0.01) slow.push(`${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}.${el.className} transition ${cs.transitionDuration} animation ${cs.animationDuration}`);
      }
      return slow;
    });
  expect(await scan(), "presenter").toEqual([]);
  for (const hash of ["#/prompt", "#/editar", "#/novo", "#/biblioteca"]) {
    await go(page, hash);
    expect(await scan(), hash).toEqual([]);
  }
  // PLAN-editor 5.5: the editor scan also covers the Design popover and a shown toast.
  await go(page, "#/editar");
  await page.locator("#btnDesign").click();
  await expect(page.locator("#edDesign")).toBeVisible();
  expect(await scan(), "editor with Design open").toEqual([]);
  await page.keyboard.press("Escape");
  await page.locator('#edThumbs > li.ed-thumb[data-index="2"]').click();
  await page.locator("#edDelete").click();
  await expect(page.locator('#edToast[data-state="shown"]')).toBeVisible();
  expect(await scan(), "editor with a toast").toEqual([]);
});

test("[14.15] without the preference the stage and the panel still animate (nothing changes)", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openApp(page);
  await toSlide(page, 2);
  for (const selector of ["#stage", "#panel"]) {
    const d = await durationsOf(page, selector);
    expect(longestMs(d.transition), `${selector} transition-duration "${d.transition}"`).toBeGreaterThan(0.01);
  }
  const slide = await page.locator("#stage .slide").evaluate((el) => ({ name: getComputedStyle(el).animationName, duration: getComputedStyle(el).animationDuration }));
  expect(slide).toEqual({ name: "fade", duration: "0.28s" });
});
