// Lighthouse app UI: dom.
import { tokenizeInline } from "./core/markup.js";

/* ---------- 2. DOM helpers ---------- */

export const $ = (id) => document.getElementById(id);
export const on = (target, type, handler, options) => target.addEventListener(type, handler, options);
export const body = document.body;
export const inPresenter = () => body.dataset.view === "presenter";

export function appendNodes(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    parent.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
}

/** el("div", { class: "x", hidden: true }, "text", childNode): attributes (false/null skipped, true is empty) and children. */
export function el(tag, attributes, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes || {})) {
    if (value !== null && value !== undefined && value !== false) node.setAttribute(name, value === true ? "" : String(value));
  }
  appendNodes(node, children);
  return node;
}

/** Appends text with *italic* and **bold** markup as <strong>/<em> elements. */
export function renderInline(parent, text) {
  for (const segment of tokenizeInline(text)) {
    let node = document.createTextNode(segment.text);
    if (segment.italic) node = el("em", null, node);
    if (segment.bold) node = el("strong", null, node);
    parent.appendChild(node);
  }
}

export function inlineElement(tag, attributes, text) {
  const node = el(tag, attributes);
  renderInline(node, text);
  return node;
}
