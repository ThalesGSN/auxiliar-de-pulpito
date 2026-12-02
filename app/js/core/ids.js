// Lighthouse app core: ids. Pure logic (no DOM). Split from the former single-file core.
import { LIMITS, SCHEMA_VERSION } from "./constants.js";
import { clone, makeIssue } from "./helpers.js";
import { t } from "./locale.js";
import { sermonsEqual } from "./serialize.js";

/* ---------- 4. Ids ---------- */

export function slugify(text) {
  return String(text)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, LIMITS.maxIdLength)
    .replace(/-+$/, "");
}

export function uniqueId(base, taken) {
  const used = new Set(taken);
  const slug = slugify(base) || "sermao";
  if (!used.has(slug)) return slug;
  for (let k = 2; ; k++) {
    const suffix = "-" + k;
    const candidate = slug.slice(0, LIMITS.maxIdLength - suffix.length).replace(/-+$/, "") + suffix;
    if (!used.has(candidate)) return candidate;
  }
}

/* ---------- 7. Sermon identity: collisions, new and forked sermons ---------- */

export function resolveIdCollision(sermon, holders) {
  const copy = clone(sermon);
  const sameId = holders.filter((holder) => holder.id === sermon.id);
  if (sameId.length === 0 || sameId.some((holder) => sermonsEqual(holder, sermon))) return { sermon: copy, warning: null };
  copy.id = uniqueId(sermon.id, holders.map((holder) => holder.id));
  const description = t('já existe outro sermão com o id "{id}"; este foi carregado como "{newId}".', { id: sermon.id, newId: copy.id });
  return { sermon: copy, warning: makeIssue("warning", "id-renamed", "id", description) };
}

export function createEmptySermon(title, taken) {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: uniqueId(title, taken),
    title,
    passage: "",
    reading: { reference: "", version: "", verses: [] },
    slides: [{ type: "cover" }],
  };
}

export function forkSermon(sermon, taken) {
  return { ...clone(sermon), id: uniqueId(sermon.title, taken) };
}
