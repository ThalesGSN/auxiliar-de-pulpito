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

/** @param {string} html @returns {string} */
function buildDesktopCsp(html) {
  const meta = CSP_META.exec(html);
  if (!meta) throw new Error("The page has no Content-Security-Policy meta.");
  const hashes = scriptHashes(html);
  return meta[1].replace("script-src 'unsafe-inline'", () => `script-src ${hashes.length > 0 ? hashes.join(" ") : "'none'"}`);
}

module.exports = { scriptHashes, buildDesktopCsp };
