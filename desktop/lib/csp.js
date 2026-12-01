// @ts-check
"use strict";
// The desktop Content-Security-Policy: the page's own policy, with 'unsafe-inline' for scripts replaced by the hashes of its
// inline scripts (computed from the page itself, so they follow every edit).
const crypto = require("node:crypto");

const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script>/g;
const CSP_META = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"\s*>/i;

/** @param {string} html @returns {string[]} */
function scriptHashes(html) {
  const hashes = [];
  for (const match of html.matchAll(SCRIPT)) {
    if (/type="application\/json"/.test(match[1])) continue;
    hashes.push(`'sha256-${crypto.createHash("sha256").update(match[2], "utf8").digest("base64")}'`);
  }
  return hashes;
}

/**
 * The page's policy with its script-src ('unsafe-inline') replaced by the inline scripts' hashes. Fails closed: when the
 * policy is not the expected one, it throws instead of returning something that still allows inline scripts.
 * @param {string} html @returns {string}
 */
function buildDesktopCsp(html) {
  const meta = CSP_META.exec(html);
  if (!meta) throw new Error("The page has no Content-Security-Policy meta.");
  const directives = meta[1].split(";");
  const scripts = directives.filter((directive) => /^\s*script-src(\s|$)/i.test(directive));
  if (scripts.length !== 1 || scripts[0].trim().replace(/\s+/g, " ") !== "script-src 'unsafe-inline'") {
    throw new Error("The page's policy must have exactly \"script-src 'unsafe-inline'\".");
  }
  const hashes = scriptHashes(html);
  const replacement = `script-src ${hashes.length > 0 ? hashes.join(" ") : "'none'"}`;
  return directives.map((directive) => (directive === scripts[0] ? directive.replace(/script-src[\s\S]*$/i, () => replacement) : directive)).join(";");
}

module.exports = { scriptHashes, buildDesktopCsp };
