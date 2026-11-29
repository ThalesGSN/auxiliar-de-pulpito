"use strict";

/**
 * Dispatches synthetic touchstart/touchend events (PLAN 12.2).
 * - target: CSS selector of the element the touch starts on (default: document.body).
 * - durationMs: time between start and end; needs page.clock.install() before the first goto.
 */
async function swipe(page, x1, y1, x2, y2, { target = "body", durationMs = 0 } = {}) {
  await page.evaluate(
    ({ x, y, target: sel }) => {
      const el = sel === "body" ? document.body : document.querySelector(sel);
      if (!el) throw new Error(`swipe target not found: ${sel}`);
      const t = new Touch({ identifier: 7, target: el, clientX: x, clientY: y, pageX: x, pageY: y });
      el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, cancelable: true, touches: [t], targetTouches: [t], changedTouches: [t] }));
    },
    { x: x1, y: y1, target }
  );
  if (durationMs) await page.clock.runFor(durationMs);
  await page.evaluate(
    ({ x, y, target: sel }) => {
      const el = sel === "body" ? document.body : document.querySelector(sel);
      const t = new Touch({ identifier: 7, target: el, clientX: x, clientY: y, pageX: x, pageY: y });
      el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t] }));
    },
    { x: x2, y: y2, target }
  );
}

module.exports = { swipe };
