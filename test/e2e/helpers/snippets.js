"use strict";
// Functions that run INSIDE the page, through locator.evaluateAll(fn). They must be
// self-contained (no closures over module scope) and must not use eval or new Function,
// because the app declares a Content Security Policy.

/** For each visible element: its text color, effective opaque background, size and weight. */
function colorInfo(elements) {
  const parse = (s) => {
    const m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/.exec(s);
    if (!m) return null;
    const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { r: +m[1], g: +m[2], b: +m[3], a };
  };
  const background = (el) => {
    const layers = [];
    for (let n = el; n; n = n.parentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0) {
        layers.push(c);
        if (c.a === 1) break;
      }
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    if (layers.length && layers[layers.length - 1].a === 1) base = layers.pop();
    for (let k = layers.length - 1; k >= 0; k--) {
      const f = layers[k];
      base = {
        r: Math.round(f.r * f.a + base.r * (1 - f.a)),
        g: Math.round(f.g * f.a + base.g * (1 - f.a)),
        b: Math.round(f.b * f.a + base.b * (1 - f.a)),
        a: 1,
      };
    }
    return `rgb(${base.r}, ${base.g}, ${base.b})`;
  };
  return elements
    .filter((el) => el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true }))
    .filter((el) => (el.textContent || "").trim() !== "")
    .map((el) => {
      const cs = getComputedStyle(el);
      return {
        label: `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).join(".") : ""}`,
        text: (el.textContent || "").trim().slice(0, 40),
        color: cs.color,
        background: background(el),
        fontSize: parseFloat(cs.fontSize),
        fontWeight: parseInt(cs.fontWeight, 10) || 400,
        opacity: Number(cs.opacity),
        disabled: el.disabled === true,
      };
    });
}

/** For each visible form control or button: its accessible name from labels, aria attributes or text. */
function nameInfo(elements) {
  return elements
    .filter((el) => el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true }))
    .map((el) => {
      let name = (el.getAttribute("aria-label") || "").trim();
      if (!name && el.getAttribute("aria-labelledby")) {
        name = el
          .getAttribute("aria-labelledby")
          .split(/\s+/)
          .map((id) => (document.getElementById(id) ? document.getElementById(id).textContent : ""))
          .join(" ")
          .trim();
      }
      if (!name && el.labels && el.labels.length) name = [...el.labels].map((l) => l.textContent).join(" ").trim();
      if (!name && el.tagName === "BUTTON") name = (el.textContent || "").trim();
      return { label: `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}[type=${el.getAttribute("type") || ""}]`, name };
    });
}

/** Rendered height of each visible element. */
function heights(elements) {
  return elements
    .filter((el) => el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true }))
    .map((el) => ({
      label: `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).join(".") : ""}[${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 24)}]`,
      height: el.getBoundingClientRect().height,
    }));
}

module.exports = { colorInfo, nameInfo, heights };
