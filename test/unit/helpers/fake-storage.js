"use strict";
// A tiny Storage fake for the storage tests. Each method can be made to throw.

function makeError(name, code) {
  const e = new Error(name);
  e.name = name;
  if (code !== undefined) e.code = code;
  return e;
}

/**
 * @param {object} [opts]
 * @param {Record<string,string>} [opts.initial]
 * @param {Error|((key:string)=>Error|null|undefined)} [opts.failSet]
 * @param {Error|((key:string)=>Error|null|undefined)} [opts.failGet]
 * @param {Error|((key:string)=>Error|null|undefined)} [opts.failRemove]
 */
function createFakeStorage({ initial = {}, failSet, failGet, failRemove } = {}) {
  const data = new Map(Object.entries(initial));
  const check = (fail, key) => {
    const err = typeof fail === "function" ? fail(key) : fail;
    if (err) throw err;
  };
  return {
    data,
    getItem(key) {
      check(failGet, key);
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      check(failSet, key);
      data.set(key, String(value));
    },
    removeItem(key) {
      check(failRemove, key);
      data.delete(key);
    },
    key(i) {
      return [...data.keys()][i] ?? null;
    },
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
  };
}

const quotaByName = () => makeError("QuotaExceededError");
const quotaByFirefoxName = () => makeError("NS_ERROR_DOM_QUOTA_REACHED");
const quotaByCode22 = () => Object.assign(makeError("Error"), { code: 22 });
const quotaByCode1014 = () => Object.assign(makeError("Error"), { code: 1014 });
const securityError = () => makeError("SecurityError", 18);

module.exports = {
  createFakeStorage,
  makeError,
  quotaByName,
  quotaByFirefoxName,
  quotaByCode22,
  quotaByCode1014,
  securityError,
};
