// @ts-check
"use strict";
// The desktop Content-Security-Policy: the page's own policy, sent as a header too. The page has no inline scripts (every
// script is a same-origin file), so the policy needs no hashes: script-src is 'self' and nothing else.

const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script>/g;
const CSP_META = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"\s*>/i;

/** The executable inline scripts of the page (a <script> with no src that is not a JSON data block). @param {string} html @returns {string[]} */
function inlineScripts(html) {
  return [...html.matchAll(SCRIPT)].filter((m) => !/\bsrc=/.test(m[1]) && !/type="application\/json"/.test(m[1])).map((m) => m[2]);
}

/**
 * The page's policy. Fails closed: it throws when the page has an inline script or when script-src is not exactly 'self',
 * instead of returning something that would allow either.
 * @param {string} html @returns {string}
 */
function buildDesktopCsp(html) {
  const meta = CSP_META.exec(html);
  if (!meta) throw new Error("The page has no Content-Security-Policy meta.");
  const scripts = meta[1].split(";").filter((directive) => /^\s*script-src(-elem|-attr)?(\s|$)/i.test(directive));
  if (scripts.length !== 1 || scripts[0].trim().replace(/\s+/g, " ") !== "script-src 'self'") {
    throw new Error("The page's policy must have exactly \"script-src 'self'\".");
  }
  if (inlineScripts(html).length > 0) throw new Error("The page has an inline script, which its policy does not allow.");
  return meta[1];
}

module.exports = { inlineScripts, buildDesktopCsp };
