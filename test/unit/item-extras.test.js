"use strict";
// Item context and item-to-note links: data model, round-trip and editor operations.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");

const C = loadCore();

const sermon = (slide, over = {}) => ({
  schemaVersion: 1, id: "t", title: "T", passage: "", reading: { reference: "", version: "", verses: [] },
  slides: [{ type: "cover" }, { type: "item", label: "", title: "A", points: [], ...slide }], ...over,
});
const rich = () => ({
  points: ["plain", { text: "both", context: "*why*", note: "n1" }, { text: "ctx", context: "c" }],
  details: [{ id: "n1", label: "N", text: "t" }, { label: "M", items: ["i"] }],
});
const read = (slide, over) => C.validateSermon(sermon(slide, over));
const slideOf = (result) => result.sermon.slides[1];
const codes = (result) => result.warnings.map((w) => w.code);

test("[context] context and link round-trip and make the file version 2", () => {
  const result = read(rich());
  assert.deepEqual(codes(result), []);
  assert.equal(result.sermon.schemaVersion, 2);
  assert.deepEqual(slideOf(result).points, rich().points);
  const text = C.serializeSermon(result.sermon);
  assert.equal(JSON.parse(text).schemaVersion, 2);
  assert.deepEqual(C.readSermonText(text).sermon, result.sermon);
});

test("[context] a sermon without them stays version 1, plain strings and no ids", () => {
  const input = sermon({ points: ["a", { text: "b" }, { text: "c", context: "" }], details: [{ id: "unused", label: "N", text: "t" }] }, { schemaVersion: 2 });
  const out = JSON.parse(C.serializeSermon(C.validateSermon(input).sermon));
  assert.equal(out.schemaVersion, 1);
  assert.deepEqual(out.slides[1].points, ["a", "b", "c"]);
  assert.deepEqual(out.slides[1].details, [{ label: "N", text: "t" }]);
});

test("[context] a link to a missing note is a warning and is dropped", () => {
  const result = read({ points: [{ text: "a", note: "gone" }, { text: "b", note: 5 }] });
  assert.equal(result.ok, true);
  assert.deepEqual(slideOf(result).points, ["a", "b"]);
  assert.equal(codes(result).filter((c) => c === "missing-note").length, 2);
});

test("[context] bad and repeated note ids are warnings; a split block keeps the id on its first part", () => {
  const result = read({
    points: [{ text: "a", note: "x" }],
    details: [{ id: "x", label: "N", items: ["i"], text: "t" }, { id: "x", text: "u" }, { id: "y".repeat(33), text: "v" }],
  });
  assert.equal(result.ok, true);
  assert.deepEqual(slideOf(result).details.map((b) => b.id), ["x", undefined, undefined, undefined]);
  assert.ok(codes(result).includes("duplicate-note-id") && codes(result).includes("invalid-note-id"));
});

test("[context] limits and types are errors, as for other texts", () => {
  assert.equal(read({ points: [{ text: "a", context: "x".repeat(601) }] }).errors[0].code, "too-long");
  assert.equal(read({ points: [{ context: "x" }] }).errors[0].code, "required");
  assert.equal(read({ points: [5] }).errors[0].code, "type");
});

test("[context] split keeps context and link with the half that has the text", () => {
  const item = { text: "abcd", context: "c", note: "n1" };
  assert.deepEqual(C.splitEntry([item], 0, 2, 20).list, [{ text: "ab", context: "c", note: "n1" }, "cd"]);
  assert.deepEqual(C.splitEntry([item], 0, 4, 20).list, [item, ""]);
  assert.deepEqual(C.splitEntry([item], 0, 0, 20).list, ["", item]);
});

test("[context] join keeps them, concatenates contexts and refuses what would not fit", () => {
  assert.deepEqual(C.joinEntry(["a", { text: "b", context: "c", note: "n1" }], 1, 500).list, [{ text: "ab", context: "c", note: "n1" }]);
  assert.deepEqual(C.joinEntry([{ text: "a", context: "x", note: "n1" }, { text: "b", context: "y", note: "n2" }], 1, 500).list, [{ text: "ab", context: "x y", note: "n1" }]);
  const long = [{ text: "a", context: "x".repeat(400) }, { text: "b", context: "y".repeat(400) }];
  assert.equal(C.joinEntry(long, 1, 500).list.length, 2);
});

test("[context] linking, reordering notes, changing a note's kind and duplicating keep the link", () => {
  const slide = slideOf(read(rich()));
  const linked = C.linkPoint(slide, 0, 1);
  assert.deepEqual(linked.points[0], { text: "plain", note: "n2" });
  assert.equal(linked.details[1].id, "n2");
  assert.deepEqual(slide.points[0], "plain", "input untouched");
  const moved = { ...linked, details: C.moveItem(linked.details, 1, 0) };
  assert.equal(moved.details[0].id, linked.points[0].note);
  assert.equal(C.changeBlockKind(linked.details[1], "text").id, "n2");
  assert.deepEqual(C.duplicateSlide([{ type: "cover" }, linked], 1)[2], linked);
  assert.equal(C.linkPoint(linked, 0, null).points[0], "plain");
});

test("[context] deleting a linked note removes the links to it and nothing else", () => {
  const out = C.removeNote(slideOf(read(rich())), 0);
  assert.deepEqual(out.points, ["plain", { text: "both", context: "*why*" }, { text: "ctx", context: "c" }]);
  assert.equal(out.details.length, 1);
});

test("[context] setting an empty context turns the item back into a string", () => {
  const slide = slideOf(read(rich()));
  assert.equal(C.setPointContext(slide, 2, "").points[2], "ctx");
  assert.deepEqual(C.setPointContext(slide, 0, "z").points[0], { text: "plain", context: "z" });
});
