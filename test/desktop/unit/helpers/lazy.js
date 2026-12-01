"use strict";
// Loads a desktop module on first property access, so a missing module fails each test on its own
// (MODULE_NOT_FOUND) instead of the whole file.
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..", "..", "..", "..");

function lazy(relative) {
  const file = path.join(ROOT, relative);
  let mod;
  return new Proxy(
    {},
    {
      get(_, prop) {
        if (!mod) mod = require(file);
        return mod[prop];
      },
    }
  );
}

module.exports = { lazy, ROOT };
