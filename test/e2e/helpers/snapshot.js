"use strict";
// Structural snapshots of the presenter (PLAN-editor 5.4). The fixtures in test/fixtures/presenter-*.json
// were recorded from the app BEFORE the WYSIWYG editor work, so the presenter must stay as it was.

const fs = require("node:fs");
const path = require("node:path");
const { ROOT } = require("./fixtures");

const FIXTURES_DIR = path.join(ROOT, "test", "fixtures");

/**
 * Structural tree of an element: tag, id, class, role, aria-*, data-*, href, disabled, hidden, tabindex,
 * own text (its direct text nodes, whitespace collapsed) and children. Runs in the page.
 */
async function domTree(locator) {
  return locator.evaluate((root) => {
    const KEEP = (name) =>
      name === "id" || name === "class" || name === "role" || name === "href" || name === "disabled" ||
      name === "hidden" || name === "tabindex" || name.startsWith("aria-") || name.startsWith("data-");
    const walk = (el) => {
      const attrs = {};
      for (const a of [...el.attributes].sort((x, y) => (x.name < y.name ? -1 : 1))) {
        if (KEEP(a.name)) attrs[a.name] = a.name === "class" ? a.value.trim().split(/\s+/).sort().join(" ") : a.value;
      }
      const text = [...el.childNodes]
        .filter((n) => n.nodeType === 3)
        .map((n) => n.nodeValue)
        .join("")
        .replace(/\s+/g, " ")
        .trim();
      const node = { tag: el.tagName.toLowerCase(), attrs };
      if (text) node.text = text;
      const kids = [...el.children].map(walk);
      if (kids.length) node.children = kids;
      return node;
    };
    return walk(root);
  });
}

/** Computed styles of the PLAN 7.2 presenter elements (plus their type metrics). Runs in the page. */
const STYLE_TARGETS = {
  body: ["background-color", "color", "font-family"],
  "#stage": ["display", "padding-top", "padding-left", "font-family"],
  "#stage .slide": ["animation-name", "text-align"],
  "#stage .capa .titulo": ["font-family", "font-weight", "font-size", "line-height", "letter-spacing", "color"],
  "#stage .item .titulo": ["font-family", "font-weight", "font-size", "line-height", "letter-spacing", "color"],
  "#stage .leitura .titulo": ["font-family", "font-weight", "font-size", "line-height", "color"],
  "#stage .rotulo": ["color", "font-size", "font-weight", "letter-spacing", "text-transform", "line-height"],
  "#stage .topicos li": ["color", "font-size", "font-weight", "line-height"],
  "#stage .texto": ["color", "font-family", "font-size", "line-height"],
  "#stage .texto sup": ["color", "font-size", "font-weight"],
  "#stage .versao": ["color", "font-size", "font-weight"],
  "#stage p.exemplo": ["color", "font-size", "font-weight", "text-transform"],
  "#stage .dica": ["color", "font-size"],
  "#stage kbd": ["border-top-color", "color"],
  "#stage .start": ["background-color", "color", "font-size"],
  "#stage .editar-txt": ["color"],
  "#count": ["color", "font-size"],
  "#timer": ["color", "font-family", "font-size"],
  ".panel": ["background-color", "border-left-color", "width"],
  ".panel-head h2": ["color", "font-size", "font-weight"],
  ".panel-body": ["color", "font-family", "font-size", "line-height"],
  ".panel-body h3": ["color", "font-size", "font-weight", "letter-spacing", "text-transform"],
  ".panel-body p": ["color", "font-size", "line-height", "margin-top", "margin-bottom"],
  ".panel-body ol": ["list-style-type", "padding-left"],
  ".scrim": ["background-color"],
  ".progress": ["background-color", "height"],
  "#bar": ["background-color"],
};

async function presenterStyles(page) {
  return page.evaluate((targets) => {
    const out = {};
    for (const [sel, props] of Object.entries(targets)) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const cs = getComputedStyle(el);
      out[sel] = Object.fromEntries(props.map((p) => [p, cs.getPropertyValue(p)]));
    }
    out["meta[name=theme-color]"] = { content: document.querySelector('meta[name="theme-color"]').getAttribute("content") };
    return out;
  }, STYLE_TARGETS);
}

const fixturePath = (name) => path.join(FIXTURES_DIR, name);
const readSnapshot = (name) => JSON.parse(fs.readFileSync(fixturePath(name), "utf8"));
const writeSnapshot = (name, value) => fs.writeFileSync(fixturePath(name), JSON.stringify(value, null, 2) + "\n");

module.exports = { domTree, presenterStyles, readSnapshot, writeSnapshot, STYLE_TARGETS };
