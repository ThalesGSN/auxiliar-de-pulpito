"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");
const { EXPECTED } = require("./helpers/fixtures");

const C = loadCore();

test("[N-7.3][N-13.3] normalizeHex accepts only #rgb / #rrggbb and returns lowercase 6-digit hex", () => {
  assert.equal(C.normalizeHex("#E3B35B"), "#e3b35b");
  assert.equal(C.normalizeHex("#abc"), "#aabbcc");
  assert.equal(C.normalizeHex("#ABC"), "#aabbcc");
  assert.equal(C.normalizeHex("#e3b35b"), "#e3b35b");
  for (const bad of ["e3b35b", "#e3b35", "red", "#e3b35b;", "url(x)", 42, null, undefined, "", "#12345g", "# e3b35b", "#e3b35b ", "#e3b35b00"]) {
    assert.equal(C.normalizeHex(bad), null, JSON.stringify(bad));
  }
});

test("[N-7.2] relativeLuminance and contrastRatio follow WCAG 2.0", () => {
  assert.ok(Math.abs(C.relativeLuminance("#ffffff") - 1) < 1e-9);
  assert.equal(C.relativeLuminance("#000000"), 0);
  assert.equal(C.contrastRatio("#e3b35b", "#0e0f11").toFixed(2), "9.92");
  assert.equal(C.contrastRatio("#55554f", "#0e0f11").toFixed(2), "2.56");
  assert.equal(C.contrastRatio("#000000", "#ffffff").toFixed(2), "21.00");
  assert.equal(C.contrastRatio("#ffffff", "#000000").toFixed(2), "21.00", "symmetric");
  assert.equal(C.contrastRatio("#123456", "#123456"), 1);
});

test("[N-7.2] adjustAccent table, in both themes", () => {
  for (const [input, dark, light] of EXPECTED.ADJUST_ACCENT) {
    assert.equal(C.adjustAccent(input, "dark"), dark, `${input} dark`);
    assert.equal(C.adjustAccent(input, "light"), light, `${input} light`);
  }
});

test("[N-7.1][N-7.2] the dark default is unchanged; invalid input falls back to the default gold", () => {
  assert.equal(C.adjustAccent("#e3b35b", "dark"), "#e3b35b");
  assert.equal(C.adjustAccent("red", "dark"), "#e3b35b");
  assert.equal(C.adjustAccent(null, "light"), "#886b37");
  assert.equal(C.adjustAccent("#ABC", "dark"), C.adjustAccent("#aabbcc", "dark"), "short hex is normalized first");
});

test("[N-7.2][N-14.4] every preset in both themes reaches 4.5:1 against both backgrounds after adjustment", () => {
  for (const theme of ["dark", "light"]) {
    const { bg, panel } = C.THEME_COLORS[theme];
    for (const preset of C.ACCENT_PRESETS) {
      const shown = C.adjustAccent(preset.hex, theme);
      assert.match(shown, /^#[0-9a-f]{6}$/);
      assert.ok(C.contrastRatio(shown, bg) >= C.MIN_CONTRAST, `${preset.id} ${theme} vs bg`);
      assert.ok(C.contrastRatio(shown, panel) >= C.MIN_CONTRAST, `${preset.id} ${theme} vs panel`);
    }
  }
});

test("[N-7.2] adjustAccent: any color reaches 4.5:1 in both themes", () => {
  for (const hex of ["#ff0000", "#00ff00", "#123456", "#fefefe", "#010101", "#7f7f7f", "#808080"]) {
    for (const theme of ["dark", "light"]) {
      const shown = C.adjustAccent(hex, theme);
      const { bg, panel } = C.THEME_COLORS[theme];
      assert.ok(C.contrastRatio(shown, bg) >= 4.5 && C.contrastRatio(shown, panel) >= 4.5, `${hex} ${theme} -> ${shown}`);
    }
  }
});

test("[N-7.2] effectiveAccent applies adjustAccent to the stored accent for the theme", () => {
  assert.equal(C.effectiveAccent({ accent: "#e3b35b" }, "light"), "#886b37");
  assert.equal(C.effectiveAccent({ accent: "#e3b35b" }, "dark"), "#e3b35b");
  assert.equal(C.effectiveAccent({ accent: "#000000" }, "dark"), "#808080");
});

test("[N-6.2] resolveTheme: explicit choices win; system follows prefersDark", () => {
  assert.equal(C.resolveTheme("light", true), "light");
  assert.equal(C.resolveTheme("dark", false), "dark");
  assert.equal(C.resolveTheme("system", true), "dark");
  assert.equal(C.resolveTheme("system", false), "light");
  assert.equal(C.resolveTheme("neon", true), "dark");
  assert.equal(C.resolveTheme(undefined, false), "light");
});

test("[N-7.1] accentPresetId finds the preset by normalized hex, otherwise custom", () => {
  for (const p of EXPECTED.ACCENT_PRESETS) {
    assert.equal(C.accentPresetId(p.hex), p.id);
    assert.equal(C.accentPresetId(p.hex.toUpperCase()), p.id);
  }
  assert.equal(C.accentPresetId("#abc"), "custom");
  assert.equal(C.accentPresetId("#000000"), "custom");
  assert.equal(C.accentPresetId("garbage"), "custom");
  assert.equal(C.accentPresetId(undefined), "custom");
});
