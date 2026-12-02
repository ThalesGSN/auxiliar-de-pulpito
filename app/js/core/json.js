// Lighthouse app core: json. Pure logic (no DOM). Split from the former single-file core.
import { LIMITS } from "./constants.js";
import { hasOwn, isString } from "./helpers.js";
import { t } from "./locale.js";

/* ---------- 3. JSON text: strict parse and tolerant extraction ---------- */

export const SMART_QUOTES = "“”‘’";
export const REASON_TEXT = {
  "unexpected-end": () => t("o texto terminou antes do fim do JSON"),
  "smart-quote": () => t("aspas tipográficas (“ ” ‘ ’) não são válidas; use aspas retas (\")"),
  "single-quote": () => t("aspas simples (') não são válidas; use aspas duplas (\")"),
  "control-char": () => t("quebra de linha ou caractere de controle dentro de um texto"),
  "invalid-escape": () => t("sequência de escape inválida"),
  "trailing-comma": (e) => t("vírgula sobrando antes de “{closer}”", { closer: e.closer }),
  "unexpected-char": (e) => t("caractere inesperado {char}", { char: describeChar(e.char) }),
};
export const ESCAPES = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };

export function describeChar(c) {
  const code = c.charCodeAt(0);
  const invisible = code < 0x20 || [0xa0, 0xfeff, 0x2028, 0x2029].includes(code);
  return invisible ? "U+" + code.toString(16).toUpperCase().padStart(4, "0") : `“${c}”`;
}

/** Turns a parser failure into an Issue, with line and column computed on the full original text. */
export function syntaxIssue(text, failure) {
  const before = text.slice(0, failure.offset);
  const line = 1 + (before.match(/\n/g) || []).length;
  const column = failure.offset - before.lastIndexOf("\n");
  const where = t("JSON inválido na linha {line}, coluna {column}: ", { line, column });
  const tooDeep = failure.reason === "too-deep";
  const description = tooDeep ? t("níveis demais de aninhamento (máximo {max})", { max: LIMITS.maxDepth }) : REASON_TEXT[failure.reason](failure);
  const issue = {
    level: "error", code: tooDeep ? "json-too-deep" : "json-syntax", path: "", slide: null,
    message: `${where}${description}.`, line, column, offset: failure.offset,
  };
  if (!tooDeep) issue.reason = failure.reason;
  return issue;
}

/**
 * Parses ONE JSON value found in text[start, limit) (the whole range when `wholeText`). Returns
 * { value, end } and throws a failure object { reason, offset, ... } on bad input. RFC 8259
 * grammar; objects are plain and every key becomes an own property.
 */
export function parseValueIn(text, start, limit, wholeText) {
  let pos = start;
  const fail = (reason, offset, extra) => {
    throw Object.assign({ reason, offset }, extra);
  };
  const peek = (at = pos) => (at < limit ? text[at] : "");
  const unexpected = (at) => {
    const c = peek(at);
    if (c === "") fail("unexpected-end", limit);
    if (SMART_QUOTES.includes(c)) fail("smart-quote", at);
    if (c === "'") fail("single-quote", at);
    fail("unexpected-char", at, { char: c });
  };
  const skipSpace = () => {
    while (pos < limit && " \t\n\r".includes(text[pos])) pos++;
  };
  const expect = (c) => {
    if (peek() !== c) unexpected(pos);
    pos++;
  };
  const digits = () => {
    if (!/[0-9]/.test(peek())) unexpected(pos);
    while (/[0-9]/.test(peek())) pos++;
  };

  function parseNumber() {
    const from = pos;
    if (peek() === "-") pos++;
    if (peek() === "0") pos++;
    else digits();
    if (peek() === ".") {
      pos++;
      digits();
    }
    if (peek() === "e" || peek() === "E") {
      pos++;
      if (peek() === "+" || peek() === "-") pos++;
      digits();
    }
    return Number(text.slice(from, pos));
  }

  function parseLiteral(word, value) {
    for (let k = 0; k < word.length; k++) {
      if (peek(pos + k) !== word[k]) unexpected(pos + k);
    }
    pos += word.length;
    return value;
  }

  function parseHexEscape() {
    const hex = text.slice(pos + 2, pos + 6);
    if (pos + 6 > limit || !/^[0-9a-fA-F]{4}$/.test(hex)) fail("invalid-escape", pos);
    pos += 6;
    return String.fromCharCode(parseInt(hex, 16));
  }

  function parseString() {
    pos++;
    let out = "";
    for (;;) {
      const c = peek();
      if (c === "") fail("unexpected-end", limit);
      if (c === '"') break;
      if (c < " ") fail("control-char", pos);
      if (c !== "\\") {
        out += c;
        pos++;
      } else if (peek(pos + 1) === "u") {
        out += parseHexEscape();
      } else if (peek(pos + 1) === "") {
        fail("unexpected-end", limit);
      } else if (hasOwn(ESCAPES, text[pos + 1])) {
        out += ESCAPES[text[pos + 1]];
        pos += 2;
      } else {
        fail("invalid-escape", pos);
      }
    }
    pos++;
    return out;
  }

  /** Parses the members of a container; `item` parses one member, `closer` ends it. */
  function parseMembers(closer, item) {
    pos++;
    skipSpace();
    if (peek() === closer) {
      pos++;
      return;
    }
    for (;;) {
      skipSpace();
      item();
      skipSpace();
      if (peek() === closer) {
        pos++;
        return;
      }
      if (peek() !== ",") unexpected(pos);
      const comma = pos;
      pos++;
      skipSpace();
      if (peek() === closer) fail("trailing-comma", comma, { closer });
    }
  }

  function parseObject(depth) {
    const object = {};
    parseMembers("}", () => {
      if (peek() !== '"') unexpected(pos);
      const key = parseString();
      skipSpace();
      expect(":");
      const value = parseValue(depth);
      Object.defineProperty(object, key, { value, writable: true, enumerable: true, configurable: true });
    });
    return object;
  }

  function parseArray(depth) {
    const array = [];
    parseMembers("]", () => array.push(parseValue(depth)));
    return array;
  }

  function parseValue(depth) {
    skipSpace();
    const c = peek();
    if (c === "{" || c === "[") {
      if (depth + 1 > LIMITS.maxDepth) fail("too-deep", pos);
      return c === "{" ? parseObject(depth + 1) : parseArray(depth + 1);
    }
    if (c === '"') return parseString();
    if (c === "-" || /[0-9]/.test(c)) return parseNumber();
    if (c === "t") return parseLiteral("true", true);
    if (c === "f") return parseLiteral("false", false);
    if (c === "n") return parseLiteral("null", null);
    return unexpected(pos);
  }

  const value = parseValue(0);
  if (wholeText) {
    skipSpace();
    if (pos < limit) unexpected(pos);
  }
  return { value, end: pos };
}

/** Runs the parser and converts a failure into { ok: false, error }. */
export function runParser(text, start, limit, wholeText) {
  try {
    const parsed = parseValueIn(text, start, limit, wholeText);
    return { ok: true, value: parsed.value, end: parsed.end };
  } catch (failure) {
    if (failure && typeof failure.reason === "string") return { ok: false, error: syntaxIssue(text, failure) };
    throw failure;
  }
}

export function parseJson(text) {
  const source = isString(text) ? text : "";
  const result = runParser(source, 0, source.length, true);
  return result.ok ? { ok: true, value: result.value } : result;
}

/** The region of `text` where the JSON object is searched: the first fenced block holding a brace, else all. */
export function searchRegion(text) {
  const fence = "```";
  let brace = text.indexOf("{");
  for (let from = 0; brace >= 0; ) {
    const open = text.indexOf(fence, from);
    if (open < 0) break;
    const close = text.indexOf(fence, open + 3);
    const end = close < 0 ? text.length : close;
    if (brace < open + 3) brace = text.indexOf("{", open + 3); // only ever moves forward: linear overall
    if (brace >= 0 && brace < end) return { start: open + 3, end };
    if (close < 0) break;
    from = close + 3;
  }
  return { start: 0, end: text.length };
}

export function plainIssue(code, message) {
  return { level: "error", code, path: "", slide: null, message };
}

export function extractJson(text) {
  const source = isString(text) ? text : "";
  if (source.trim() === "") return { ok: false, error: plainIssue("json-empty", t("Nada para carregar: cole o JSON gerado pelo chatbot.")) };
  const region = searchRegion(source);
  const brace = source.indexOf("{", region.start);
  if (brace < 0 || brace >= region.end) {
    return {
      ok: false,
      error: plainIssue("json-not-found", t("Não encontrei um objeto JSON no texto: ele deve começar com { e terminar com }.")),
    };
  }
  const result = runParser(source, brace, region.end, false);
  return result.ok ? { ok: true, value: result.value, start: brace, end: result.end } : result;
}
