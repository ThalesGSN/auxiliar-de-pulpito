"use strict";
// Structural assertions for the canonical sermon form (PLAN.md 2.1).
const assert = require("node:assert/strict");

const ORDER = {
  root: ["schemaVersion", "id", "title", "passage", "reading", "appearance", "timers", "slides"],
  appearance: ["accent", "font", "hideCounter"],
  timers: ["enabled", "showTotal", "showItem", "totalMode", "itemMode", "totalWarn", "totalLate", "itemWarn", "itemLate", "warnPercent", "colorMode"],
  reading: ["reference", "version", "verses"],
  verse: ["n", "text"],
  cover: ["type", "details"],
  item: ["type", "label", "title", "minutes", "points", "details"],
  readingSlide: ["type", "label", "title", "minutes", "details"],
  block: ["id", "label", "items", "text", "paragraphs"],
};

function assertKeyOrder(obj, order, where) {
  const keys = Object.keys(obj);
  const expected = order.filter((k) => Object.prototype.hasOwnProperty.call(obj, k));
  assert.deepEqual(keys, expected, `key order at ${where}`);
}

function assertCanonicalSermon(s, where = "sermon") {
  assert.equal(Object.getPrototypeOf(s), Object.prototype, `${where} prototype`);
  assertKeyOrder(s, ORDER.root, where);
  const extras = s.slides.some((slide) => (slide.points ?? []).some((point) => typeof point !== "string"));
  assert.equal(s.schemaVersion, extras ? 2 : 1, `${where}.schemaVersion`);
  assertKeyOrder(s.reading, ORDER.reading, `${where}.reading`);
  if ("appearance" in s) {
    assertKeyOrder(s.appearance, ORDER.appearance, `${where}.appearance`);
    assert.ok(Object.keys(s.appearance).length > 0, `${where}.appearance only when non-empty`);
    if ("hideCounter" in s.appearance) assert.equal(s.appearance.hideCounter, true, `${where}.appearance.hideCounter is written only when true`);
  }
  if ("timers" in s) {
    assertKeyOrder(s.timers, ORDER.timers, `${where}.timers`);
    assert.equal(Object.keys(s.timers).length, 11, `${where}.timers holds all eleven keys`);
  }
  s.reading.verses.forEach((v, k) => assertKeyOrder(v, ORDER.verse, `${where}.reading.verses[${k}]`));
  assert.ok(s.slides.length >= 1, "at least the cover");
  assert.equal(s.slides[0].type, "cover", "slides[0] is the cover");
  s.slides.forEach((slide, i) => {
    const w = `${where}.slides[${i}]`;
    if (i > 0) assert.notEqual(slide.type, "cover", `${w} is not a second cover`);
    const order = slide.type === "cover" ? ORDER.cover : slide.type === "reading" ? ORDER.readingSlide : ORDER.item;
    assertKeyOrder(slide, order, w);
    if ("minutes" in slide) assert.ok(slide.minutes > 0, `${w}.minutes only when > 0`);
    if ("details" in slide) {
      assert.ok(slide.details.length > 0, `${w}.details only when non-empty`);
      slide.details.forEach((b, k) => {
        assertKeyOrder(b, ORDER.block, `${w}.details[${k}]`);
        assert.equal(Object.keys(b).filter((key) => key !== "id").length, 2, `${w}.details[${k}] has label plus exactly one content key`);
      });
    }
    if (slide.type === "item") assert.ok(Array.isArray(slide.points), `${w}.points always present on items`);
    else assert.ok(!("points" in slide), `${w} has no points`);
  });
}

module.exports = { assertCanonicalSermon, ORDER };
