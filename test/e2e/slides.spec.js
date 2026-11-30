const { test, expect } = require("@playwright/test");
const { openApp, toSlide, go, readKey, trackErrors } = require("./helpers/app");
const { fixtureJson } = require("./helpers/fixtures");
const { sermon, cover, item, emptyReadingExample } = require("./helpers/sermons");

const count = (page) => page.locator("#count");
const widthPct = (page) => page.locator("#bar").evaluate((el) => parseFloat(el.style.width));

test("[R-4.2.1] item label line: label and time, time only, and no line when both are empty", async ({ page }) => {
  await openApp(page);
  await toSlide(page, 1);
  await expect(page.locator("#stage .rotulo")).toHaveText("2 min");
  await expect(page.locator("#stage h1.titulo")).toHaveText("Oração inicial");
  await expect(page.locator("#stage ul.topicos")).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#stage .rotulo")).toHaveText("Introdução · 3,5 min");
  await expect(page.locator("#stage h1.titulo")).toHaveText("A régua do coração");
  await expect(page.locator("#stage ul.topicos li")).toHaveCount(3);
});

test("[R-4.2.1] an item with no label and no minutes has no label line", async ({ page }) => {
  await openApp(page, { sermon: fixtureJson("no-label.json") });
  await toSlide(page, 1);
  await expect(page.locator("#stage .rotulo")).toHaveCount(0);
  await expect(page.locator("#stage h1.titulo")).toHaveText("Slide sem rótulo");
  await expect(page.locator("#stage ul.topicos li")).toHaveText(["Um lembrete"]);
});

test("[R-4.2.2][R-3.1] the title and points render em and strong; literal HTML shows as text; the panel title keeps raw asterisks", async ({ page }) => {
  const title = "**Negrito** e *itálico* e ***ambos*** <b>x</b>";
  await openApp(page, {
    sermon: sermon({
      slides: [
        cover(),
        item(title, {
          points: ["*it* ponto", "<i>tag</i> literal", "**forte** e *suave*"],
          details: [{ label: "L *x*", items: ["**b** item"] }],
        }),
      ],
    }),
  });
  await toSlide(page, 1);
  const h1 = page.locator("#stage h1.titulo");
  await expect(h1.locator("strong").first()).toHaveText("Negrito");
  await expect(h1.locator("em").first()).toHaveText("itálico");
  await expect(h1.locator("strong > em")).toHaveText("ambos");
  await expect(h1.locator("b")).toHaveCount(0);
  await expect(h1).toContainText("<b>x</b>");

  const points = page.locator("#stage ul.topicos li");
  await expect(points.nth(0).locator("em")).toHaveText("it");
  await expect(points.nth(1)).toHaveText("<i>tag</i> literal");
  await expect(points.nth(1).locator("i")).toHaveCount(0);
  await expect(points.nth(2).locator("strong")).toHaveText("forte");
  await expect(points.nth(2).locator("em")).toHaveText("suave");

  await expect(page.locator("#panelTitle")).toHaveText(title);
  await expect(page.locator("#panelBody h3")).toHaveText(["L *x*"]);
  await expect(page.locator("#panelBody h3 em")).toHaveCount(0);
  await expect(page.locator("#panelBody ol li strong")).toHaveText("b");
});

for (const key of ["ArrowRight", "PageDown", "Space", "Enter"]) {
  test(`[R-6.4][R-6.2] ${key} on the cover starts the session at slide 1`, async ({ page }) => {
    await openApp(page);
    await page.keyboard.press(key);
    await expect(count(page)).toHaveText("1 / 10");
    await expect(page.locator("body")).not.toHaveClass(/on-capa/);
    const session = await readKey(page, "pulpito:sermao-exemplo");
    expect(session).toMatchObject({ i: 1, started: true });
  });
}

test("[R-6.2] navigation keys: next, previous, Home and End", async ({ page }) => {
  await openApp(page);
  await toSlide(page, 1);
  for (const [key, expected] of [
    ["ArrowRight", "2 / 10"], ["PageDown", "3 / 10"], ["Space", "4 / 10"], ["Enter", "5 / 10"],
    ["ArrowLeft", "4 / 10"], ["PageUp", "3 / 10"], ["Backspace", "2 / 10"],
  ]) {
    await page.keyboard.press(key);
    await expect(count(page), key).toHaveText(expected);
  }
  await page.keyboard.press("End");
  await expect(count(page)).toHaveText("10 / 10");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#endSlide"), "after the last slide comes the closing slide").toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#endSlide"), "the closing slide is a limit").toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(count(page)).toHaveText("10 / 10");
  await page.keyboard.press("Home");
  await expect(count(page)).toHaveText("");
  await expect(page.locator("#btnStart")).toHaveText("Continuar");
  await page.keyboard.press("ArrowRight");
  await expect(count(page), "Continuar goes to slide 1").toHaveText("1 / 10");
  await page.keyboard.press("ArrowLeft");
  await expect(count(page), "going back from slide 1 reaches the cover").toHaveText("");
  await expect(page.locator("body")).toHaveClass(/on-capa/);
});

test("[R-6.2] D, T, F and Escape", async ({ page }) => {
  await openApp(page);
  await toSlide(page, 1);
  const body = page.locator("body");
  await page.keyboard.press("d");
  await expect(body).toHaveClass(/panel-open/);
  await expect(page.locator("#btnDet")).toHaveClass(/on/);
  await page.keyboard.press("D");
  await expect(body).not.toHaveClass(/panel-open/);
  await expect(page.locator("#btnDet")).not.toHaveClass(/on/);
  await page.keyboard.press("d");
  await page.keyboard.press("Escape");
  await expect(body).not.toHaveClass(/panel-open/);

  await page.keyboard.press("t");
  await expect(page.locator("#timer")).toHaveClass(/paused/);
  await page.keyboard.press("T");
  await expect(page.locator("#timer")).not.toHaveClass(/paused/);

  await page.keyboard.press("f");
  await expect(body).toHaveClass(/panel-open/);
  await expect(body).toHaveClass(/pinned/);
  await page.keyboard.press("F");
  await expect(body).not.toHaveClass(/pinned/);
});

test("[R-6.1][R-3.2] the counter and the progress bar follow the slide; the cover is not counted", async ({ page }) => {
  await openApp(page);
  await expect(count(page)).toHaveText("");
  await toSlide(page, 1);
  for (let k = 1; k <= 10; k++) {
    await expect(count(page)).toHaveText(`${k} / 10`);
    expect(await widthPct(page)).toBeCloseTo(k * 10, 3);
    if (k < 10) await page.keyboard.press("ArrowRight");
  }
});

test("[R-9.3][R-9.5][R-9.4] fade animation, selection rules and a page that does not scroll", async ({ page }) => {
  await openApp(page, { sermon: fixtureJson("timer-sermon.json") });
  const slideStyle = await page.locator("#stage .slide").evaluate((el) => {
    const cs = getComputedStyle(el);
    return { name: cs.animationName, duration: cs.animationDuration };
  });
  expect(slideStyle.name).toBe("fade");
  expect(slideStyle.duration).toBe("0.28s");
  const userSelect = (sel) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).userSelect);
  expect(await userSelect("#stage .titulo")).toBe("none");
  expect(await userSelect("#panelBody")).toBe("text");
  expect(await userSelect("body")).toBe("none");
  await toSlide(page, 4);
  await expect(page.locator("#texto")).toBeVisible();
  expect(await userSelect("#texto")).toBe("text");
  const overflow = await page.evaluate(() => [getComputedStyle(document.documentElement).overflow, getComputedStyle(document.body).overflow]);
  expect(overflow).toEqual(["hidden", "hidden"]);
});

test("[R-6.2] shortcuts are ignored while typing in the paste textarea", async ({ page }) => {
  await openApp(page, { sermon: emptyReadingExample() });
  await toSlide(page, 3);
  await page.locator("#btnEdit").click();
  await expect(page.locator("#txtIn")).toBeFocused();
  for (const key of ["ArrowRight", "ArrowLeft", "Backspace", "Enter", "Space", "End", "Home", "PageDown", "Escape"]) {
    await page.keyboard.press(key);
  }
  await page.keyboard.type("d t f 1");
  await expect(count(page)).toHaveText("3 / 10");
  await expect(page.locator("body")).not.toHaveClass(/panel-open/);
  await expect(page.locator("body")).not.toHaveClass(/pinned/);
  await expect(page.locator("#timer")).not.toHaveClass(/paused/);
  await expect(page.locator("#txtIn")).toHaveValue(/d t f 1/);
});

test("[R-6.2][N-15.4][H-2.10] shortcuts are ignored on every non-presenter view", async ({ page }) => {
  await openApp(page);
  await toSlide(page, 1);
  for (const hash of ["#/prompt", "#/editar", "#/novo"]) {
    await go(page, hash);
    await expect(page.locator("body")).not.toHaveAttribute("data-view", "presenter");
    for (const key of ["d", "t", "f", "ArrowRight", "End", "Space", "Escape"]) await page.keyboard.press(key);
  }
  // PLAN-home H-2.10: the library panel over the presenter swallows the shortcuts; Escape closes only it.
  await go(page, "#/biblioteca");
  await expect(page.locator("#libraryPanel")).toBeVisible();
  for (const key of ["d", "t", "f", "ArrowRight", "End", "Space"]) await page.keyboard.press(key);
  await page.keyboard.press("Escape");
  await expect(page.locator("#libraryPanel")).toBeHidden();
  await go(page, "#/");
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(count(page)).toHaveText("1 / 10");
  await expect(page.locator("body")).not.toHaveClass(/panel-open/);
  await expect(page.locator("body")).not.toHaveClass(/pinned/);
  await expect(page.locator("#timer")).not.toHaveClass(/paused/);
  expect((await readKey(page, "pulpito:sermao-exemplo")).pinned).toBe(false);

  // PLAN-editor 5.5: nothing changed in the editor either (still the cover, the example not forked).
  await go(page, "#/editar");
  await expect(page.locator('#edThumbs > li.ed-thumb[aria-selected="true"]')).toHaveAttribute("data-index", "0");
  const wc = await readKey(page, "pulpito-app:current");
  expect(wc === null || wc.sermon.id === "sermao-exemplo", "the example is not forked").toBe(true);
  await expect(page.locator("#editorExampleNotice")).toBeVisible();
});

test("[R-6.2][N-15.4] shortcuts are ignored while Ctrl, Meta or Alt is held", async ({ page }) => {
  await openApp(page);
  await toSlide(page, 1);
  for (const combo of ["Control+d", "Meta+d", "Alt+d", "Control+ArrowRight", "Meta+ArrowRight", "Alt+f", "Control+t", "Meta+End"]) {
    await page.keyboard.press(combo);
  }
  await expect(count(page)).toHaveText("1 / 10");
  await expect(page.locator("body")).not.toHaveClass(/panel-open/);
  await expect(page.locator("body")).not.toHaveClass(/pinned/);
  await expect(page.locator("#timer")).not.toHaveClass(/paused/);
  await page.keyboard.press("ArrowRight");
  await expect(count(page), "plain keys still work afterwards").toHaveText("2 / 10");
});

test("[R-6.1] the presenter has no console or page errors across a full walk through the example", async ({ page }) => {
  const errors = trackErrors(page);
  await openApp(page);
  await toSlide(page, 1);
  for (let k = 0; k < 9; k++) await page.keyboard.press("ArrowRight");
  await page.keyboard.press("d");
  await page.keyboard.press("Home");
  errors.assertNone();
});

test("every sermon ends on a closing slide: Fim, only the total timer, and a link back to the cover", async ({ page }) => {
  const errors = trackErrors(page);
  await openApp(page);
  await toSlide(page, 1);
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowRight");
  const end = page.locator("#endSlide");
  await expect(end.locator("h1")).toHaveText("Fim");
  await expect(page.locator("body")).toHaveClass(/on-fim/);
  await expect(page.locator("#timer")).toBeVisible();
  await expect(page.locator("#slideTimerBox")).toBeHidden();
  await expect(page.locator("#btnDet")).toBeHidden();
  await expect(count(page)).toHaveText("");
  expect(await widthPct(page)).toBe(100);
  await page.keyboard.press("d");
  await expect(page.locator("body")).not.toHaveClass(/panel-open/);
  expect(await readKey(page, "pulpito:sermao-exemplo")).toMatchObject({ i: 11, started: true });

  await page.reload();
  await expect(end, "the closing slide survives a reload").toBeVisible();

  const link = page.locator("#linkCover");
  await expect(link).toContainText(await page.evaluate(() => JSON.parse(localStorage.getItem("pulpito-app:current")).sermon.title));
  await link.click();
  await expect(page.locator("body")).toHaveClass(/on-capa/);
  await expect(page.locator("#btnStart")).toHaveText("Continuar");
  errors.assertNone();
});

test("a sermon with only the cover has no closing slide", async ({ page }) => {
  await openApp(page, { sermon: sermon({ slides: [cover()] }) });
  for (const key of ["End", "ArrowRight"]) await page.keyboard.press(key);
  await expect(page.locator("#endSlide")).toHaveCount(0);
  await expect(page.locator("body")).toHaveClass(/on-capa/);
});
