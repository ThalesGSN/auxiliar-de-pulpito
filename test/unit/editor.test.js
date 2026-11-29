"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");
const { exampleText } = require("./helpers/fixtures");

const C = loadCore();
const abcd = () => ["a", "b", "c", "d"];

test("[N-9.3] moveItem vectors; out-of-range or non-integer indexes leave an unchanged copy", () => {
  assert.deepEqual(C.moveItem(abcd(), 0, 2), ["b", "c", "a", "d"]);
  assert.deepEqual(C.moveItem(abcd(), 3, 0), ["d", "a", "b", "c"]);
  for (const [from, to] of [[1, 1], [5, 0], [0, 5], [-1, 2], [1.5, 2], ["1", 2], [NaN, 0]]) {
    const input = abcd();
    const out = C.moveItem(input, from, to);
    assert.deepEqual(out, abcd(), `${from}->${to}`);
    assert.notEqual(out, input, "a copy");
  }
});

test("[N-9.2] moveItem never mutates its input", () => {
  const input = abcd();
  C.moveItem(input, 0, 3);
  assert.deepEqual(input, abcd());
});

test("[N-9.3] moveSlide keeps the cover fixed and clamps the target", () => {
  const S = () => ["C", "a", "b", "c"];
  assert.deepEqual(C.moveSlide(S(), 3, 0), ["C", "c", "a", "b"]);
  assert.deepEqual(C.moveSlide(S(), 0, 2), S());
  assert.deepEqual(C.moveSlide(S(), 1, 99), ["C", "b", "c", "a"]);
  assert.deepEqual(C.moveSlide(S(), 2, -4), ["C", "b", "a", "c"]);
  assert.deepEqual(C.moveSlide(S(), 2, 3), ["C", "a", "c", "b"]);
  assert.deepEqual(C.moveSlide(S(), 4, 1), S());
  assert.deepEqual(C.moveSlide(S(), -1, 1), S());
  assert.notEqual(C.moveSlide(S(), 0, 2), S());
});

test("[N-9.2][N-9.3] createEmptySlide", () => {
  assert.deepEqual(C.createEmptySlide("item"), { type: "item", label: "", title: "", points: [] });
  assert.deepEqual(C.createEmptySlide("reading"), { type: "reading", label: "", title: "" });
  assert.deepEqual(C.createEmptySlide("cover"), { type: "item", label: "", title: "", points: [] });
  assert.deepEqual(C.createEmptySlide(undefined), { type: "item", label: "", title: "", points: [] });
  const a = C.createEmptySlide("item");
  a.points.push("x");
  assert.deepEqual(C.createEmptySlide("item").points, [], "fresh arrays");
});

test("[N-9.2] changeSlideType: item to reading drops the points and keeps the rest; reading to item adds points", () => {
  const item = { type: "item", label: "L", title: "T", minutes: 2, points: ["a"], details: [{ label: "x", text: "y" }] };
  const reading = C.changeSlideType(item, "reading");
  assert.deepEqual(reading, { type: "reading", label: "L", title: "T", minutes: 2, details: [{ label: "x", text: "y" }] });
  assert.ok(!("points" in reading));
  assert.deepEqual(item.points, ["a"], "input untouched");

  const back = C.changeSlideType(reading, "item");
  assert.deepEqual(back, { type: "item", label: "L", title: "T", minutes: 2, points: [], details: [{ label: "x", text: "y" }] });

  const bare = C.changeSlideType({ type: "item", label: "", title: "", points: [] }, "reading");
  assert.deepEqual(bare, { type: "reading", label: "", title: "" });
});

test("[N-9.2] changeSlideType: same type, cover and unknown types return an unchanged copy", () => {
  const item = { type: "item", label: "", title: "T", points: ["a"] };
  for (const [slide, type] of [[item, "item"], [item, "cover"], [item, "weird"], [{ type: "cover" }, "item"], [{ type: "cover" }, "reading"]]) {
    const out = C.changeSlideType(slide, type);
    assert.deepEqual(out, slide);
    assert.notEqual(out, slide, "a copy");
  }
});

test("[N-9.2] blockToEditor", () => {
  assert.deepEqual(C.blockToEditor({ label: "L", items: ["a", "b"] }), { label: "L", kind: "items", value: "a\nb" });
  assert.deepEqual(C.blockToEditor({ label: "L", text: "t" }), { label: "L", kind: "text", value: "t" });
  assert.deepEqual(C.blockToEditor({ label: "L", paragraphs: ["p1", "p2"] }), { label: "L", kind: "paragraphs", value: "p1\n\np2" });
});

test("[N-9.2] editorToBlock vectors", () => {
  assert.deepEqual(C.editorToBlock({ label: "L", kind: "items", value: "a\n\n b \r\nc" }), { label: "L", items: ["a", "b", "c"] });
  assert.deepEqual(
    C.editorToBlock({ kind: "paragraphs", value: "p1 linha\ncont\n\n\n p2 " }),
    { label: "", paragraphs: ["p1 linha\ncont", "p2"] }
  );
  assert.deepEqual(C.editorToBlock({ label: "X", kind: "text", value: "um\r\ndois" }), { label: "X", text: "um\ndois" });
  assert.deepEqual(C.editorToBlock({ label: "X", kind: "weird", value: "t" }), { label: "X", text: "t" });
  assert.deepEqual(C.editorToBlock({ label: "X", kind: "text", value: "  mantém  espaços  " }), { label: "X", text: "  mantém  espaços  " });
  assert.deepEqual(C.editorToBlock({ kind: "text", value: "" }), { label: "", text: "" });
  assert.deepEqual(C.editorToBlock({ kind: "items", value: "   \n  " }), { label: "", items: [] });
  assert.deepEqual(C.editorToBlock({ kind: "paragraphs", value: "a\r\rb" }), { label: "", paragraphs: ["a", "b"] });
});

test("[N-9.2][N-2.4] editorToBlock clamps to the schema limits, so the result always validates", () => {
  const label = C.editorToBlock({ label: "l".repeat(300), kind: "text", value: "t" });
  assert.equal(label.label.length, 200);
  assert.equal(C.editorToBlock({ kind: "text", value: "t".repeat(10001) }).text.length, 10000);
  assert.equal(C.editorToBlock({ kind: "items", value: "i".repeat(10001) }).items[0].length, 10000);
  assert.equal(C.editorToBlock({ kind: "items", value: Array(150).fill("i").join("\n") }).items.length, 100);
  assert.equal(C.editorToBlock({ kind: "paragraphs", value: Array(150).fill("p").join("\n\n") }).paragraphs.length, 100);
  const worst = C.editorToBlock({ label: "l".repeat(300), kind: "items", value: Array(150).fill("i".repeat(10001)).join("\n") });
  const r = C.validateSermon({ schemaVersion: 1, id: "t", title: "T", slides: [{ type: "cover" }, { type: "item", title: "A", details: [worst] }] });
  assert.deepEqual(r.errors, []);
});

test("[N-9.2] editorToBlock(blockToEditor(b)) deep-equals b for every block of the example", () => {
  const { sermon } = C.readSermonText(exampleText());
  const blocks = sermon.slides.flatMap((s) => s.details ?? []);
  assert.ok(blocks.length > 10);
  for (const b of blocks) assert.deepEqual(C.editorToBlock(C.blockToEditor(b)), b, b.label);
});

test("[N-9.3] slideHasContent", () => {
  const empty = { type: "item", label: "", title: "", points: [] };
  assert.equal(C.slideHasContent(empty), false);
  assert.equal(C.slideHasContent({ type: "item", label: " ", title: "  ", points: ["  ", ""] }), false);
  assert.equal(C.slideHasContent({ type: "reading", label: "", title: "" }), false);
  assert.equal(C.slideHasContent({ ...empty, label: "L" }), true);
  assert.equal(C.slideHasContent({ ...empty, title: "T" }), true);
  assert.equal(C.slideHasContent({ ...empty, minutes: 1 }), true);
  assert.equal(C.slideHasContent({ ...empty, points: ["", "x"] }), true);
  assert.equal(C.slideHasContent({ ...empty, details: [{ label: "", text: "t" }] }), true);
  assert.equal(C.slideHasContent({ ...empty, details: [] }), false);
});

test("[N-9.3] blockHasContent", () => {
  assert.equal(C.blockHasContent({ label: "", text: "" }), false);
  assert.equal(C.blockHasContent({ label: "  ", text: "  \n " }), false);
  assert.equal(C.blockHasContent({ label: "", items: [] }), false);
  assert.equal(C.blockHasContent({ label: "L", text: "" }), true);
  assert.equal(C.blockHasContent({ label: "", text: "t" }), true);
  assert.equal(C.blockHasContent({ label: "", items: ["a"] }), true);
  assert.equal(C.blockHasContent({ label: "", paragraphs: ["a"] }), true);
});
