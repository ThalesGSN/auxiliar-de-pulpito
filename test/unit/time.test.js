"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");
const { exampleText, fixtureText } = require("./helpers/fixtures");

const C = loadCore();

test("[R-5.5] formatClock vectors: mm:ss, then h:mm:ss with unpadded hours", () => {
  const vectors = [
    [0, "00:00"], [999, "00:00"], [1000, "00:01"], [59999, "00:59"], [60000, "01:00"], [61000, "01:01"],
    [3599999, "59:59"], [3600000, "1:00:00"], [3661000, "1:01:01"], [36000000, "10:00:00"],
  ];
  for (const [ms, expected] of vectors) assert.equal(C.formatClock(ms), expected, String(ms));
});

test("[R-4.1.2] formatMinutes vectors: seconds under one minute, decimal comma otherwise", () => {
  const vectors = [
    [0, "0 s"], [0.25, "15 s"], [0.5, "30 s"], [0.999, "60 s"],
    [1, "1 min"], [1.5, "1,5 min"], [2, "2 min"], [3.5, "3,5 min"], [19.5, "19,5 min"], [20, "20 min"], [2.25, "2,25 min"],
  ];
  for (const [m, expected] of vectors) assert.equal(C.formatMinutes(m), expected, String(m));
});

test("[R-4.1.1] estimatedMinutes sums minutes over all slides, rounded to 2 decimals", () => {
  assert.equal(C.estimatedMinutes(C.readSermonText(exampleText()).sermon), 20);
  assert.equal(C.estimatedMinutes(C.readSermonText(fixtureText("timer-sermon.json")).sermon), 122.5);
  assert.equal(C.estimatedMinutes({ slides: [{ type: "cover" }, { minutes: 0.1 }, { minutes: 0.2 }, {}] }), 0.3);
  assert.equal(C.estimatedMinutes({ slides: [{ type: "cover" }] }), 0);
});

test("[R-4.2.1] slideLabelLine joins the label and the planned time with ' · ', dropping empty parts", () => {
  assert.equal(C.slideLabelLine({ label: "Introdução", minutes: 3.5 }), "Introdução · 3,5 min");
  assert.equal(C.slideLabelLine({ label: "", minutes: 2 }), "2 min");
  assert.equal(C.slideLabelLine({ label: "" }), "");
  assert.equal(C.slideLabelLine({ label: "Só rótulo" }), "Só rótulo");
  assert.equal(C.slideLabelLine({ label: "X", minutes: 0.5 }), "X · 30 s");
});

test("[R-4.1.1][N-15.2] coverLabelLine: passage plus the estimate, or only the estimate when the passage is empty", () => {
  const example = C.readSermonText(exampleText()).sermon;
  assert.equal(C.coverLabelLine(example), "Tiago 2.1-13 · Tempo estimado: 20 min");
  assert.equal(C.coverLabelLine({ passage: "", slides: [{ type: "cover" }] }), "Tempo estimado: 0 s");
  assert.equal(C.coverLabelLine(C.readSermonText(fixtureText("sub-minute.json")).sermon), "Sl 117 · Tempo estimado: 30 s");
});

test("[R-5.2][R-5.2.1][R-5.2.2][R-5.2.3] itemTimerState with a 60 s plan", () => {
  const plan = 60000;
  const table = [
    [0, "01:00", false, false], [1, "01:00", false, false], [1000, "00:59", false, false],
    [48000, "00:12", true, false], [60000, "00:00", true, false], [60001, "+00:00", false, true],
    [102000, "+00:42", false, true], [102999, "+00:42", false, true],
  ];
  for (const [elapsed, text, warn, over] of table) {
    assert.deepEqual(C.itemTimerState(plan, elapsed), { visible: true, text, warn, over }, `elapsed ${elapsed}`);
  }
});

test("[R-5.2] itemTimerState: no plan hides the timer; the warn threshold is 20% of the plan", () => {
  assert.deepEqual(C.itemTimerState(0, 5000), { visible: false, text: "", warn: false, over: false });
  assert.deepEqual(C.itemTimerState(0, 0), { visible: false, text: "", warn: false, over: false });
  const plan = 120000;
  assert.equal(C.itemTimerState(plan, 95999).warn, false);
  assert.equal(C.itemTimerState(plan, 96000).warn, true);
  assert.equal(C.itemTimerState(plan, 7200000).text, "+1:58:00");
  assert.equal(C.itemTimerState(7200000, 0).text, "2:00:00");
});

test("[N-9.2] parseMinutesInput vectors", () => {
  const vectors = [["2", 2], ["2,5", 2.5], ["1.333", 1.33], ["0", null], ["-1", null], ["abc", null], ["900", 600], ["", null], ["  3 ", 3], ["600", 600]];
  for (const [input, expected] of vectors) assert.equal(C.parseMinutesInput(input), expected, JSON.stringify(input));
});

test("[N-4.3] parseDurationInput vectors: whole minutes from 1 to 240", () => {
  const vectors = [["45", 45], [" 30 ", 30], ["", null], ["0", null], ["241", null], ["45,5", null], ["abc", null], ["1", 1], ["240", 240], ["-5", null], ["2.5", null]];
  for (const [input, expected] of vectors) assert.equal(C.parseDurationInput(input), expected, JSON.stringify(input));
});

test("[N-11.1] formatDateTimeBR is DD/MM/YYYY HH:MM in local time, zero-padded", () => {
  assert.equal(C.formatDateTimeBR(new Date(2026, 10, 29, 14, 3)), "29/11/2026 14:03");
  assert.equal(C.formatDateTimeBR(new Date(2026, 0, 5, 0, 0)), "05/01/2026 00:00");
  assert.equal(C.formatDateTimeBR(new Date(1999, 11, 31, 23, 59)), "31/12/1999 23:59");
});
