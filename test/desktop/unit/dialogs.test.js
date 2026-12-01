"use strict";
// desktop/lib/dialogs.js: native dialog options built in main (never from renderer-supplied labels).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { lazy, ROOT } = require("./helpers/lazy");

const DG = lazy("desktop/lib/dialogs.js");

test("removeConfirmOptions: a warning naming the file, Cancel as default and cancel button, in Portuguese or English", () => {
  const pt = DG.removeConfirmOptions("Estudo A.srm", { pt: true });
  const en = DG.removeConfirmOptions("Estudo A.srm", { pt: false });
  for (const options of [pt, en]) {
    assert.equal(options.type, "warning");
    assert.equal(options.buttons.length, 2);
    assert.equal(options.defaultId, 1);
    assert.equal(options.cancelId, 1);
    assert.ok(options.message.includes("Estudo A"), options.message);
  }
  assert.notDeepEqual(pt.buttons, en.buttons);
  assert.equal(pt.buttons[1], "Cancelar");
  assert.equal(en.buttons[1], "Cancel");
  assert.notEqual(pt.message, en.message);
});

test("the preload's library.remove forwards only the file name (no labels from the page)", () => {
  const source = fs.readFileSync(path.join(ROOT, "desktop", "preload.js"), "utf8");
  const m = /remove:\s*\(([^)]*)\)\s*=>\s*invoke\("library:remove"([^)]*)\)/.exec(source);
  assert.ok(m, "library.remove is an invoke wrapper");
  assert.equal(m[1].split(",").length, 1, `one parameter, got (${m[1]})`);
  assert.equal(m[2].split(",").filter((s) => s.trim() !== "").length, 1, `one argument, got (${m[2]})`);
});
