"use strict";
// PLAN-editor 3.3 and 3.5: pure editor operations and the editor history.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");

const C = loadCore();

const clone = (v) => JSON.parse(JSON.stringify(v));
const cover = () => ({ type: "cover" });
const it = (title) => ({ type: "item", label: "", title, points: [] });
const titles = (slides) => slides.map((s) => (s.type === "cover" ? "C" : s.title));
const CAB = () => [cover(), it("a"), it("b")];
const X = () => it("x");
const many = (n) => [cover(), ...Array.from({ length: n - 1 }, (_, k) => it(`s${k + 1}`))];

/** Asserts fn(input...) did not mutate the inputs. */
function assertPure(fn, ...args) {
  const before = clone(args);
  const out = fn(...args);
  assert.deepEqual(clone(args), before, "inputs are not mutated");
  return out;
}

// ---------------------------------------------------------------------------
// insertSlideAfter, duplicateSlide, deleteSlide
// ---------------------------------------------------------------------------

test("[E-5.2] insertSlideAfter: the 3.5 vectors, clamping and non-integer k", () => {
  assert.deepEqual(titles(C.insertSlideAfter(CAB(), 0, X())), ["C", "x", "a", "b"]);
  assert.deepEqual(titles(C.insertSlideAfter(CAB(), 2, X())), ["C", "a", "b", "x"]);
  assert.deepEqual(titles(C.insertSlideAfter(CAB(), 9, X())), ["C", "a", "b", "x"]);
  assert.deepEqual(titles(C.insertSlideAfter(CAB(), -3, X())), ["C", "x", "a", "b"]);
  assert.deepEqual(titles(C.insertSlideAfter(CAB(), 1.5, X())), ["C", "a", "b", "x"]);
  assert.deepEqual(titles(C.insertSlideAfter(CAB(), "1", X())), ["C", "a", "b", "x"], "a string k goes to the end");
  assert.deepEqual(titles(C.insertSlideAfter(CAB(), NaN, X())), ["C", "a", "b", "x"]);
  assert.deepEqual(titles(C.insertSlideAfter(CAB(), 1, X())), ["C", "a", "x", "b"]);
});

test("[E-5.2] insertSlideAfter refuses a cover and the 200-slide limit (unchanged copies); inserts a clone; pure", () => {
  const input = CAB();
  const refused = C.insertSlideAfter(input, 0, cover());
  assert.deepEqual(refused, CAB());
  assert.notEqual(refused, input, "a copy");

  const full = many(200);
  const atLimit = C.insertSlideAfter(full, 3, X());
  assert.equal(atLimit.length, 200);
  assert.deepEqual(atLimit, many(200));
  assert.equal(C.insertSlideAfter(many(199), 3, X()).length, 200, "199 still accepts one");

  const slide = X();
  const out = assertPure(C.insertSlideAfter, CAB(), 1, slide);
  assert.notEqual(out[2], slide, "the inserted slide is a clone");
  out[2].title = "changed";
  assert.equal(slide.title, "x");
  assert.notEqual(out[1], input[1]);
});

test("[E-5.3] duplicateSlide: a deep copy at k+1; k = 0, out of range and non-integer give unchanged copies; limit", () => {
  const rich = [cover(), { type: "item", label: "L", title: "a", minutes: 2, points: ["p"], details: [{ label: "n", items: ["i"] }] }, it("b")];
  const out = assertPure(C.duplicateSlide, rich, 1);
  assert.deepEqual(titles(out), ["C", "a", "a", "b"]);
  assert.deepEqual(out[2], rich[1]);
  out[2].points.push("q");
  out[2].details[0].items[0] = "changed";
  assert.deepEqual(out[1], rich[1], "changing the copy never changes the original");
  assert.deepEqual(rich[1].points, ["p"]);

  assert.deepEqual(titles(C.duplicateSlide(CAB(), 2)), ["C", "a", "b", "b"]);
  for (const k of [0, 3, -1, 1.5, "1", NaN, undefined]) {
    const input = CAB();
    const r = C.duplicateSlide(input, k);
    assert.deepEqual(r, CAB(), `k=${String(k)}`);
    assert.notEqual(r, input, "a copy");
  }
  assert.equal(C.duplicateSlide(many(200), 1).length, 200, "200 slides: unchanged");
  assert.equal(C.duplicateSlide(many(199), 1).length, 200);
});

test("[E-5.3] deleteSlide removes k >= 1; k = 0, out of range and non-integer give unchanged copies", () => {
  assert.deepEqual(titles(assertPure(C.deleteSlide, CAB(), 1)), ["C", "b"]);
  assert.deepEqual(titles(C.deleteSlide(CAB(), 2)), ["C", "a"]);
  assert.deepEqual(titles(C.deleteSlide([cover(), it("a")], 1)), ["C"]);
  for (const k of [0, 3, -1, 1.5, "1", NaN, undefined]) {
    const input = CAB();
    const r = C.deleteSlide(input, k);
    assert.deepEqual(r, CAB(), `k=${String(k)}`);
    assert.notEqual(r, input, "a copy");
  }
});

// ---------------------------------------------------------------------------
// splitEntry, joinEntry
// ---------------------------------------------------------------------------

test("[E-2.4] splitEntry: the 3.5 vectors and the offset clamp", () => {
  assert.deepEqual(C.splitEntry(["ab", "c"], 0, 1, 20), { list: ["a", "b", "c"], index: 1, offset: 0 });
  assert.deepEqual(C.splitEntry(["ab"], 0, 2, 20), { list: ["ab", ""], index: 1, offset: 0 });
  assert.deepEqual(C.splitEntry(["ab"], 0, 0, 20), { list: ["", "ab"], index: 1, offset: 0 });
  assert.deepEqual(C.splitEntry(["ab"], 0, 99, 20), { list: ["ab", ""], index: 1, offset: 0 });
  assert.deepEqual(C.splitEntry(["ab"], 0, -5, 20), { list: ["", "ab"], index: 1, offset: 0 }, "negative offset clamps to 0");
  assert.deepEqual(C.splitEntry(["x", "abc"], 1, 2, 20), { list: ["x", "ab", "c"], index: 2, offset: 0 });
});

test("[E-2.4] splitEntry at the limit and with an invalid j: unchanged copies", () => {
  const full = Array.from({ length: 20 }, (_, k) => `p${k}`);
  const r = assertPure(C.splitEntry, full, 0, 1, 20);
  assert.deepEqual(r.list, full);
  assert.notEqual(r.list, full, "a copy");
  assert.equal(r.index, 0);
  assert.equal(r.offset, 1);
  assert.equal(C.splitEntry(full, 3, 99, 20).offset, 2, "the clamped offset");
  assert.equal(C.splitEntry(["a", "b"], 0, 0, 2).index, 0, "max 2 with 2 entries");

  for (const j of [-1, 2, 0.5, "0", NaN]) {
    const input = ["ab", "c"];
    const out = C.splitEntry(input, j, 1, 20);
    assert.deepEqual(out, { list: ["ab", "c"], index: -1, offset: 0 }, `j=${String(j)}`);
    assert.notEqual(out.list, input);
  }
});

test("[E-2.4] joinEntry: the 3.5 vectors, j = 0, the maxLength refusal and an invalid j", () => {
  assert.deepEqual(assertPure(C.joinEntry, ["a", "b"], 1, 500), { list: ["ab"], index: 0, offset: 1 });
  assert.deepEqual(C.joinEntry(["a", ""], 1, 500), { list: ["a"], index: 0, offset: 1 });
  assert.deepEqual(C.joinEntry(["x", "abc", "de"], 2, 500), { list: ["x", "abcde"], index: 1, offset: 3 });
  assert.deepEqual(C.joinEntry(["a", "b"], 0, 500), { list: ["a", "b"], index: 0, offset: 0 });
  assert.deepEqual(C.joinEntry(["aaa", "bb"], 1, 4), { list: ["aaa", "bb"], index: 1, offset: 0 });
  assert.deepEqual(C.joinEntry(["aa", "bb"], 1, 4), { list: ["aabb"], index: 0, offset: 2 }, "exactly maxLength is allowed");
  for (const j of [2, -1, 1.5, "1", NaN]) {
    const input = ["a", "b"];
    const out = C.joinEntry(input, j, 500);
    assert.deepEqual(out, { list: ["a", "b"], index: -1, offset: 0 }, `j=${String(j)}`);
    assert.notEqual(out.list, input);
  }
});

// ---------------------------------------------------------------------------
// stepMinutes, changeBlockKind
// ---------------------------------------------------------------------------

test("[E-3.1] stepMinutes vectors", () => {
  const rows = [
    [undefined, 1, 0.5], [null, -1, null], [2, 1, 2.5], [2.25, 1, 2.5], [2.25, -1, 2], [0.5, -1, null],
    [0.3, -1, null], [600, 1, 600], [599.75, 1, 600], [null, 1, 0.5], [1, -1, 0.5], [3.5, -1, 3], [0, 1, 0.5], [-4, 1, 0.5],
  ];
  for (const [m, d, expected] of rows) assert.equal(C.stepMinutes(m, d), expected, `stepMinutes(${m}, ${d})`);
});

test("[E-4.1] changeBlockKind vectors; same kind gives a deep-equal copy; the result always validates", () => {
  assert.deepEqual(C.changeBlockKind({ label: "L", items: ["a", "b"] }, "text"), { label: "L", text: "a\nb" });
  assert.deepEqual(C.changeBlockKind({ label: "", text: "p1\n\np2" }, "paragraphs"), { label: "", paragraphs: ["p1", "p2"] });
  const canonical = [
    { label: "L", items: ["a", "b"] },
    { label: "T", text: "um\ndois" },
    { label: "P", paragraphs: ["p1", "p2"] },
    { label: "", text: "" },
  ];
  const kindOf = (b) => ("items" in b ? "items" : "paragraphs" in b ? "paragraphs" : "text");
  for (const block of canonical) {
    const same = assertPure(C.changeBlockKind, block, kindOf(block));
    assert.deepEqual(same, block);
    assert.notEqual(same, block, "a copy");
    for (const kind of ["items", "text", "paragraphs"]) {
      const out = C.changeBlockKind(block, kind);
      const sermon = {
        schemaVersion: 1, id: "t", title: "T", passage: "", reading: { reference: "", version: "", verses: [] },
        slides: [{ type: "cover" }, { type: "item", label: "", title: "x", points: [], details: [out] }],
      };
      const r = C.validateSermon(sermon);
      assert.equal(r.ok, true, `${JSON.stringify(block)} -> ${kind}`);
      assert.deepEqual(r.warnings, [], `${JSON.stringify(block)} -> ${kind}: no warnings`);
    }
  }
});

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

const S = (n) => ({
  schemaVersion: 1, id: "h", title: String(n), passage: "", reading: { reference: "", version: "", verses: [] }, slides: [{ type: "cover" }],
});
const snap = (n, selected = 0) => ({ sermon: S(n), selected });
const h0 = () => C.createHistory(snap(0));
const h1 = () => C.historyRecord(h0(), snap(1, 1), { key: "title", now: 1000 });
const title = (h) => h.present.sermon.title;
const stitle = (snapshot) => snapshot.sermon.title;

test("[E-7.1] EDITOR_HISTORY is { limit: 100, coalesceMs: 800 }", () => {
  assert.deepEqual(C.EDITOR_HISTORY, { limit: 100, coalesceMs: 800 });
});

test("[E-7.1] createHistory: the initial state; invalid limits fall back to 100", () => {
  const h = h0();
  assert.deepEqual(h, { past: [], present: snap(0), future: [], key: null, at: -Infinity, limit: 100 });
  assert.equal(C.canUndo(h), false);
  assert.equal(C.canRedo(h), false);
  assert.equal(C.createHistory(snap(0), 5).limit, 5);
  for (const bad of [0, -1, 2.5, "10", null, NaN, Infinity]) assert.equal(C.createHistory(snap(0), bad).limit, 100, String(bad));
  const input = snap(0);
  const h2 = C.createHistory(input);
  assert.notEqual(h2.present, input, "the snapshot is cloned");
  assert.notEqual(h2.present.sermon, input.sermon);
});

test("[E-7.1] historyRecord: a new step, key coalescing at 800 ms (merge) and 801 ms (new step)", () => {
  const a = h1();
  assert.equal(a.past.length, 1);
  assert.equal(title(a), "1");
  assert.equal(a.key, "title");
  assert.equal(a.at, 1000);
  assert.equal(stitle(a.past[0]), "0");
  assert.equal(C.canUndo(a), true);

  const merged = C.historyRecord(a, snap(2, 1), { key: "title", now: 1800 });
  assert.equal(merged.past.length, 1);
  assert.equal(title(merged), "2");
  assert.equal(merged.at, 1800, "a key merge slides the window");

  const step = C.historyRecord(a, snap(2, 1), { key: "title", now: 1801 });
  assert.equal(step.past.length, 2);
  assert.equal(title(step), "2");
});

test("[E-7.1] historyRecord: the window slides across three records 700 ms apart", () => {
  let h = h1();
  h = C.historyRecord(h, snap(2, 1), { key: "title", now: 1700 });
  h = C.historyRecord(h, snap(3, 1), { key: "title", now: 2400 });
  assert.equal(h.past.length, 1);
  assert.equal(title(h), "3");
  assert.equal(h.at, 2400);
});

test("[E-7.1] historyRecord: a different key, a null key and a clock going backwards are new steps", () => {
  assert.equal(C.historyRecord(h1(), snap(2, 1), { key: "label", now: 1100 }).past.length, 2);
  assert.equal(C.historyRecord(h1(), snap(2, 1), { key: null, now: 1100 }).past.length, 2);
  assert.equal(C.historyRecord(h1(), snap(2, 1), {}).past.length, 2, "defaults: key null");
  assert.equal(C.historyRecord(h1(), snap(2, 1), { key: "title", now: 999 }).past.length, 2, "now < at");
  const nullKey = C.historyRecord(h0(), snap(1), { key: null, now: 1000 });
  assert.equal(C.historyRecord(nullKey, snap(2), { key: null, now: 1001 }).past.length, 2, "two null keys never merge");
});

test("[E-7.1] historyRecord: same content only updates the selection", () => {
  const a = h1();
  const r = C.historyRecord(a, snap(1, 4));
  assert.equal(r.past.length, 1);
  assert.equal(r.present.selected, 4);
  assert.equal(title(r), "1");
  assert.equal(r.key, a.key);
  assert.equal(r.at, a.at);
  assert.equal(a.present.selected, 1, "input untouched");
});

test("[E-7.1] historyRecord: typing back to the previous content drops the no-op step", () => {
  const r = C.historyRecord(h1(), snap(0, 1), { key: "title", now: 1200 });
  assert.equal(r.past.length, 0);
  assert.equal(C.canUndo(r), false);
  assert.equal(title(r), "0");
  assert.equal(r.present.selected, 1, "keeps the snapshot's selection");
  assert.equal(r.key, null);
});

test("[E-7.1] historyRecord: merge: true replaces the present without touching key and at; on an empty past it is a new step", () => {
  const a = h1();
  const m = C.historyRecord(a, snap(2, 1), { merge: true, now: 99999 });
  assert.equal(m.past.length, 1);
  assert.equal(title(m), "2");
  assert.equal(m.key, "title");
  assert.equal(m.at, 1000);

  const first = C.historyRecord(h0(), snap(1), { merge: true, now: 5 });
  assert.equal(first.past.length, 1, "empty past: a new step");
  assert.equal(title(first), "1");

  const undo = C.historyRecord(C.historyUndo(C.historyRecord(a, snap(2, 1), { key: null })), snap(9), { merge: true });
  assert.equal(C.canRedo(undo), false, "the future is cleared by a merge");
});

test("[E-7.1] historyRecord: selectedBefore is stored on the pushed snapshot", () => {
  const r = C.historyRecord(h0(), snap(1, 3), { selectedBefore: 5 });
  const u = C.historyUndo(r);
  assert.equal(u.present.selected, 5);
  assert.equal(title(u), "0");
  const back = C.historyRedo(u);
  assert.equal(back.present.selected, 3);
  assert.equal(title(back), "1");
  const noInt = C.historyUndo(C.historyRecord(h0(), snap(1, 3), { selectedBefore: "5" }));
  assert.equal(noInt.present.selected, 0, "a non-integer selectedBefore keeps the old selection");
});

test("[E-7.1] historyUndo / historyRedo / canUndo / canRedo: a round trip restores sermons and selections", () => {
  let h = C.createHistory(snap(0, 0));
  h = C.historyRecord(h, snap(1, 1), { key: null, now: 1 });
  h = C.historyRecord(h, snap(2, 2), { key: null, now: 2 });
  h = C.historyUndo(h);
  assert.equal(title(h), "1");
  assert.equal(h.present.selected, 1);
  assert.equal(h.key, null);
  assert.equal(h.at, -Infinity);
  assert.equal(C.canRedo(h), true);
  assert.equal(stitle(h.future[0]), "2");
  h = C.historyUndo(h);
  assert.equal(title(h), "0");
  assert.equal(C.canUndo(h), false);
  assert.equal(h.future.length, 2);
  assert.deepEqual(h.future.map(stitle), ["1", "2"], "next redo first");
  h = C.historyRedo(h);
  assert.equal(title(h), "1");
  h = C.historyRedo(h);
  assert.equal(title(h), "2");
  assert.equal(h.present.selected, 2);
  assert.equal(C.canRedo(h), false);
  assert.equal(h.key, null);
});

test("[E-7.1] undo on an empty past and redo on an empty future return unchanged copies; a record after undo clears the future", () => {
  const a = h0();
  const u = C.historyUndo(a);
  assert.deepEqual(u, a);
  assert.notEqual(u, a);
  const b = h1();
  const r = C.historyRedo(b);
  assert.deepEqual(r, b);
  assert.notEqual(r, b);

  const undone = C.historyUndo(h1());
  assert.equal(C.canRedo(undone), true);
  const again = C.historyRecord(undone, snap(7), { key: null, now: 5000 });
  assert.equal(C.canRedo(again), false);
  assert.deepEqual(again.future, []);
});

test("[E-7.1] the limit: 101 steps keep 100; 100 undos reach S(1), never S(0)", () => {
  let h = h0();
  for (let n = 1; n <= 101; n++) h = C.historyRecord(h, snap(n), { key: null, now: n * 10_000 });
  assert.equal(h.past.length, 100);
  for (let k = 0; k < 100; k++) h = C.historyUndo(h);
  assert.equal(title(h), "1");
  assert.equal(C.canUndo(h), false);
  const small = [1, 2, 3, 4].reduce((acc, n) => C.historyRecord(acc, snap(n), { key: null, now: n * 10_000 }), C.createHistory(snap(0), 2));
  assert.equal(small.past.length, 2);
});

test("[E-7.1] purity: no input is mutated; returned snapshots are not the inputs", () => {
  const start = h1();
  const frozen = clone(start);
  const input = snap(2, 1);
  const next = C.historyRecord(start, input, { key: null, now: 9000 });
  assert.deepEqual(clone(start), frozen, "history untouched");
  assert.notEqual(next.present, input);
  assert.notEqual(next.present.sermon, input.sermon);
  input.sermon.title = "mutated later";
  assert.equal(title(next), "2");

  const fresh = C.historyRecord(start, snap(3, 1), { key: null, now: 9000 });
  fresh.present.sermon.title = "mutated present";
  assert.equal(title(C.historyUndo(fresh)), "1", "mutating a returned present does not change a later undo result");

  C.historyUndo(start);
  C.historyRedo(C.historyUndo(start));
  assert.deepEqual(clone(start), frozen, "undo and redo do not mutate their argument");
});
