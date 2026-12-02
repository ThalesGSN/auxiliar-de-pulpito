"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..", "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const { version } = require(path.join(root, "package.json"));

test("landing: the version shown and the download links match package.json", () => {
  assert.match(html, new RegExp(`id="dlVersion">${version.replace(/\./g, "\\.")}<`));
  const links = html.match(/releases\/download\/v[^/]+\//g) || [];
  assert.equal(links.length, 4);
  for (const l of links) assert.equal(l, `releases/download/v${version}/`);
});

test("landing: nav links to #download and scrolls smoothly", () => {
  assert.match(html, /<a class="nav__link" href="#download"/);
  assert.match(html, /scroll-behavior:\s*smooth/);
});
