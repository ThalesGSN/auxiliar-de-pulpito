"use strict";
// Pure helpers for CSS values: font lists and WCAG contrast.

/** Splits a font-family value on commas, trims and removes quotes (PLAN 7.2). */
function fontList(css) {
  return css
    .split(",")
    .map((s) => s.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean);
}

/** Parses "rgb(1, 2, 3)", "rgba(1, 2, 3, .5)" or "#rrggbb" into {r,g,b,a}. */
function parseColor(css) {
  const s = css.trim();
  let m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) {
    const n = parseInt(m[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  m = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(s);
  if (!m) throw new Error(`cannot parse color: ${css}`);
  let a = 1;
  if (m[4] !== undefined) a = m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  return { r: +m[1], g: +m[2], b: +m[3], a };
}

/** Source-over blend of fg (with alpha) on an opaque bg. */
function blend(fg, bg) {
  return {
    r: Math.round(fg.r * fg.a + bg.r * (1 - fg.a)),
    g: Math.round(fg.g * fg.a + bg.g * (1 - fg.a)),
    b: Math.round(fg.b * fg.a + bg.b * (1 - fg.a)),
    a: 1,
  };
}

function luminance({ r, g, b }) {
  const f = (c) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** WCAG contrast of two colors (CSS strings or {r,g,b,a}); translucent foregrounds are blended on bg. */
function contrast(fg, bg) {
  const b = typeof bg === "string" ? parseColor(bg) : bg;
  let f = typeof fg === "string" ? parseColor(fg) : fg;
  if (f.a < 1) f = blend(f, b);
  const l1 = luminance(f);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const toRgbString = (hex) => {
  const { r, g, b } = parseColor(hex);
  return `rgb(${r}, ${g}, ${b})`;
};

module.exports = { fontList, parseColor, contrast, toRgbString };
