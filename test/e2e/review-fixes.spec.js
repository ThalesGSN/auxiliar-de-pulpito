const { test, expect } = require("@playwright/test");
const { sermon, cover, item, numberedSermon } = require("./helpers/sermons");
const E = require("./helpers/editor");

const { openEditor, thumb, point, menu, selectSlide, caret, typeAtEnd, center, mouseDragThumb, storedSlide } = E;

// Review findings 1, 2 and 10 (each starts red).

test("[E-7.2] the first edit forks the example and the canvas drops the Sermão de exemplo badge at once", async ({ page }) => {
  await openEditor(page);
  await expect(page.locator("#edCanvas p.exemplo")).toHaveCount(1);
  await typeAtEnd(page, page.locator("#edCoverTitle"), "!");
  await expect(page.locator("#editorExampleNotice")).toBeHidden();
  await expect(page.locator("#edCanvas p.exemplo")).toHaveCount(0);
  await expect(thumb(page, 0).locator(".ed-thumb-view p.exemplo")).toHaveCount(0);
});

test("[E-2.4] losing the window's focus neither drops an empty point nor repaints the field", async ({ page }) => {
  await openEditor(page, { sermon: sermon({ id: "janela", slides: [cover(), item("T", { points: ["a"] })] }) });
  await selectSlide(page, 1);
  await caret(point(page, 0), "end");
  await page.keyboard.press("Enter");
  await expect(point(page, 1)).toBeFocused();
  await expect.poll(async () => (await storedSlide(page, 1)).points).toEqual(["a", ""]);
  // What the page sees when the user switches to another app: a focusout with no related target, in an unfocused document.
  await page.evaluate(() => {
    document.hasFocus = () => false;
    document.querySelector('#edPoints .ed-point[data-point="1"]').dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
  });
  await page.waitForTimeout(100);
  expect((await storedSlide(page, 1)).points).toEqual(["a", ""]);
  await expect(page.locator("#edPoints .ed-point")).toHaveCount(2);
});

test("[E-2.6] dragging text out of an editable is not allowed (it would duplicate it); the field keeps its text", async ({ page }) => {
  await openEditor(page, { sermon: sermon({ id: "arrastar", slides: [cover(), item("Título")] }) });
  await selectSlide(page, 1);
  const prevented = await page.locator("#edSlideTitle").evaluate((el) => !el.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true })));
  expect(prevented).toBe(true);
});

test("[E-6.1] a drag cancelled with Esc and released outside the rail does not swallow the next ⋯ click", async ({ page }) => {
  await openEditor(page, { sermon: numberedSermon(5) });
  const t4 = await thumb(page, 4).boundingBox();
  await mouseDragThumb(page, 2, { x: t4.x + 20, y: t4.y + t4.height / 2 }, { release: false });
  await expect(page.locator("#edDropIndicator")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.mouse.move(700, 400);
  await page.mouse.up();
  await thumb(page, 3).hover();
  await thumb(page, 3).locator("button.ed-thumb-menu").click();
  await expect(menu(page)).toBeVisible();
  void center;
});
