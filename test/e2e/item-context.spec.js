// @ts-check
// Item context popovers and item-to-note links: presenter and editor.
const { test, expect } = require("@playwright/test");
const { openApp, toSlide, trackErrors, workingCopy, counter } = require("./helpers/app");

const filler = Array.from({ length: 12 }, (_, n) => ({ label: `Extra ${n + 1}`, text: "Texto de enchimento para a nota ficar longe. ".repeat(4) }));
const item = (title, points, details) => ({ type: "item", label: "", title, points, ...(details ? { details } : {}) });
const sermon = () => ({
  schemaVersion: 2, id: "ctx", title: "Contexto", passage: "", reading: { reference: "", version: "", verses: [] },
  slides: [
    { type: "cover" },
    item(
      "Primeiro",
      ["simples", { text: "com contexto", context: "porque **sim**" }, { text: "com ligação", note: "n1" }, { text: "os dois", context: "ambos", note: "n1" }],
      [...filler, { id: "n1", label: "Alvo", text: "A nota ligada." }]
    ),
    item("Segundo", ["outro"]),
  ],
});

const items = (page) => page.locator("#stage .topicos li");
const popover = (page) => page.locator("#itemPopover");
const panelOpen = (page) => page.locator("body.panel-open");
const followed = (page) => page.locator("#panelBody .note-followed");

async function present(page) {
  await openApp(page, { sermon: sermon() });
  await expect(page.locator("#btnStart")).toBeVisible();
  await toSlide(page, 1);
}

test("[context] a plain item is a bare li, as before", async ({ page }) => {
  await present(page);
  expect(await items(page).first().evaluate((li) => [li.attributes.length, li.children.length, li.textContent])).toEqual([0, 0, "simples"]);
});

test("[context] hover shows the popover, the pointer can move into it, leaving closes it", async ({ page }) => {
  const errors = trackErrors(page);
  await present(page);
  await items(page).nth(1).locator(".item-body").hover();
  await expect(popover(page)).toBeVisible();
  await expect(popover(page).locator("strong")).toHaveText("sim");
  await popover(page).hover();
  await page.waitForTimeout(400);
  await expect(popover(page)).toBeVisible();
  await page.mouse.move(700, 100);
  await expect(popover(page)).toBeHidden();
  errors.assertNone();
});

test("[context] keyboard focus shows it with aria-describedby; Escape closes it before the panel; blur and slide change close it", async ({ page }) => {
  await present(page);
  const mark = items(page).nth(1).locator(".item-mark");
  await page.keyboard.press("Tab");
  await mark.focus();
  await expect(popover(page)).toBeVisible();
  await expect(mark).toHaveAttribute("aria-describedby", "itemPopover");
  await page.keyboard.press("d");
  await expect(panelOpen(page)).toHaveCount(1);
  await expect(popover(page)).toBeHidden(); // the panel re-rendered the slide
  await page.keyboard.press("Escape");
  await expect(panelOpen(page)).toHaveCount(0);
  const again = items(page).nth(1).locator(".item-mark");
  await page.keyboard.press("Tab");
  await again.focus();
  await expect(popover(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(popover(page)).toBeHidden();
  await again.evaluate((node) => node.blur());
  await again.focus();
  await expect(popover(page)).toBeVisible();
  await again.evaluate((node) => node.blur());
  await expect(popover(page)).toBeHidden();
  await again.focus();
  await page.keyboard.press("ArrowRight");
  await expect(counter(page)).toHaveText("2 / 2");
  await expect(popover(page)).toBeHidden();
});

test("[context] clicking a linked item opens the panel at the highlighted note, and Space then moves on", async ({ page }) => {
  await present(page);
  await items(page).nth(2).locator(".item-link").click();
  await expect(panelOpen(page)).toHaveCount(1);
  await expect(followed(page).locator("h3")).toHaveText("Alvo");
  await expect(followed(page)).toBeInViewport();
  await expect(followed(page)).toBeFocused();
  await page.evaluate(() => dispatchEvent(new Event("resize"))); // the highlight survives a re-render
  await expect(followed(page)).toBeInViewport();
  await page.keyboard.press("Space");
  await expect(counter(page)).toHaveText("2 / 2");
  await page.keyboard.press("ArrowLeft");
  await expect(followed(page)).toHaveCount(0);
});

for (const key of ["Enter", "Space"]) {
  test(`[context] ${key} on a focused linked item follows the link and stays on the slide`, async ({ page }) => {
    await present(page);
    await items(page).nth(3).locator(".item-link").focus();
    await page.keyboard.press(key);
    await expect(followed(page)).toBeFocused();
    await expect(counter(page)).toHaveText("1 / 2");
    await page.keyboard.press("Escape");
    await expect(panelOpen(page)).toHaveCount(0);
  });
}

test("[context] the popover stays inside the viewport, and the side tap zones still navigate", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 420 });
  await openApp(page, { sermon: { ...sermon(), slides: [{ type: "cover" }, item("A", ["um", "dois", { text: "no fim", context: "longo ".repeat(99) }]), item("B", [])] } });
  await expect(page.locator("#btnStart")).toBeVisible();
  await toSlide(page, 1);
  await items(page).nth(2).locator(".item-body").hover();
  await expect(popover(page)).toBeVisible();
  const box = await popover(page).boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(800);
  expect(box.y + box.height).toBeLessThanOrEqual(420);
  await page.mouse.click(790, 380);
  await expect(counter(page)).toHaveText("2 / 2");
});

test("[context] touch: the marker shows the context, a tap on the item follows the link, a swipe on an item navigates @mobile-only", async ({ page }) => {
  await present(page);
  await items(page).nth(1).locator(".item-mark").tap();
  await expect(popover(page)).toBeVisible();
  await page.touchscreen.tap(200, 100);
  await expect(popover(page)).toBeHidden();
  await items(page).nth(3).locator(".item-mark").tap();
  await expect(popover(page)).toHaveText("ambos");
  await expect(panelOpen(page)).toHaveCount(0);
  const link = items(page).nth(2).locator(".item-link");
  const box = await link.boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const point = (x) => [{ x, y: box.y + box.height / 2 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(box.x + 150) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(box.x + 90) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(box.x + 20) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(counter(page)).toHaveText("2 / 2");
  await expect(panelOpen(page)).toHaveCount(0);
  await page.keyboard.press("ArrowLeft");
  await items(page).nth(2).locator(".item-link").tap();
  await expect(followed(page)).toBeInViewport();
});

/* -- editor -- */

const base = () => ({
  schemaVersion: 1, id: "ed", title: "Edição", passage: "", reading: { reference: "", version: "", verses: [] },
  slides: [{ type: "cover" }, item("Primeiro", ["alfa", "beta"])],
});
const point = (page, j) => page.locator(`#edPoints .ed-point[data-point="${j}"]`);
const itemMenu = (page, j) => page.locator(`#edPoints [data-item="${j}"]`);
const pick = (page, action) => page.locator(`#edMenu [data-action="${action}"]`).click();
const stored = async (page) => (await workingCopy(page)).sermon.slides[1];

async function edit(page) {
  await openApp(page, { sermon: base(), hash: "#/editar" });
  await page.locator('#edThumbs li[data-index="1"]').click();
  await expect(point(page, 0)).toBeVisible();
}

async function addContext(page, j, text) {
  await itemMenu(page, j).click();
  await pick(page, "context");
  await page.locator("#edContextText").fill(text);
  await page.locator("#edContextDone").click();
}

test("[context] authoring: add, edit and remove context; one session is one undo step", async ({ page }) => {
  const errors = trackErrors(page);
  await edit(page);
  await itemMenu(page, 0).click();
  await pick(page, "context");
  await page.locator("#edContextText").pressSequentially("um");
  await page.waitForTimeout(1000);
  await page.locator("#edContextText").pressSequentially(" dois");
  await page.keyboard.press("Escape");
  await expect(page.locator("#edContext")).toHaveCount(0);
  await expect(itemMenu(page, 0)).toBeFocused();
  await expect(itemMenu(page, 0)).toHaveClass(/ed-has-extra/);
  expect((await stored(page)).points[0]).toEqual({ text: "alfa", context: "um dois" });
  await page.locator("#btnUndo").click();
  expect((await stored(page)).points[0]).toBe("alfa");
  await page.locator("#btnRedo").click();
  await itemMenu(page, 0).click();
  await pick(page, "context-remove");
  expect((await stored(page)).points[0]).toBe("alfa");
  errors.assertNone();
});

test("[context] authoring: new note and link, change, delete the note and undo restores both", async ({ page }) => {
  await edit(page);
  await itemMenu(page, 0).click();
  await pick(page, "link-new");
  await expect(page.locator("#edNotesBody .ed-note-label")).toBeFocused();
  await page.keyboard.type("Primeira");
  await page.locator("#edAddNote").click();
  await itemMenu(page, 1).click();
  await pick(page, "link-1");
  let slide = await stored(page);
  expect(slide.points.map((p) => p.note)).toEqual([slide.details[0].id, slide.details[1].id]);
  await page.locator('#edNotesBody article[data-block="0"] .ed-note-menu').click();
  await pick(page, "down");
  await itemMenu(page, 0).click();
  await expect(page.locator('#edMenu [data-action="link-1"]')).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await page.locator('#edNotesBody article[data-block="1"] .ed-note-menu').click();
  await pick(page, "delete");
  await expect(itemMenu(page, 0)).not.toHaveClass(/ed-has-extra/);
  expect((await stored(page)).points[0]).toBe("alfa");
  await page.locator("#btnUndo").click();
  await expect(itemMenu(page, 0)).toHaveClass(/ed-has-extra/);
  slide = await stored(page);
  expect(slide.points[0].note).toBe(slide.details[1].id);
});

test("[context] context stays with its item through reorder, split, join and slide duplicate", async ({ page }) => {
  await edit(page);
  await addContext(page, 0, "meu");
  await point(page, 0).click();
  await page.keyboard.press("Alt+ArrowDown");
  expect((await stored(page)).points).toEqual(["beta", { text: "alfa", context: "meu" }]);
  await point(page, 1).click();
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  expect((await stored(page)).points).toEqual(["beta", { text: "al", context: "meu" }, "fa"]);
  await expect(itemMenu(page, 1)).toHaveClass(/ed-has-extra/);
  await page.keyboard.press("Backspace");
  expect((await stored(page)).points).toEqual(["beta", { text: "alfa", context: "meu" }]);
  await page.keyboard.press("ControlOrMeta+d");
  const copy = (await workingCopy(page)).sermon.slides[2];
  expect(copy.points[1]).toEqual({ text: "alfa", context: "meu" });
});
