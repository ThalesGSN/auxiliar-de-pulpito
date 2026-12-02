// Lighthouse app core: history. Pure logic (no DOM). Split from the former single-file core.
import { clone, deepFreeze } from "./helpers.js";
import { sermonsEqual } from "./serialize.js";

/* ---------- 16. Editor operations and history ---------- */

export const EDITOR_HISTORY = deepFreeze({ limit: 100, coalesceMs: 800 });

export const copySnapshot = (snapshot) => ({ sermon: clone(snapshot.sermon), selected: snapshot.selected });

export function createHistory(snapshot, limit = EDITOR_HISTORY.limit) {
  const max = Number.isInteger(limit) && limit >= 1 ? limit : EDITOR_HISTORY.limit;
  return { past: [], present: copySnapshot(snapshot), future: [], key: null, at: -Infinity, limit: max };
}

/** A new history sharing the stored snapshots: they are never mutated, only replaced, so only the incoming snapshot is cloned (one clone per keystroke). */
export const copyHistory = (h) => ({ ...h, past: h.past.slice(), future: h.future.slice() });

/** Records `snapshot` as the new present: nothing when the content is the same, a merge for the same key shortly after, else a new step. */
export function historyRecord(history, snapshot, { key = null, now = 0, merge = false, selectedBefore } = {}) {
  const next = copyHistory(history);
  const incoming = copySnapshot(snapshot);
  if (sermonsEqual(incoming.sermon, next.present.sermon)) {
    next.present = { sermon: next.present.sermon, selected: incoming.selected };
    return next;
  }
  const sameKey = key !== null && key === next.key && now >= next.at && now - next.at <= EDITOR_HISTORY.coalesceMs;
  if (next.past.length > 0 && (merge === true || sameKey)) {
    next.present = incoming;
    if (merge !== true) next.at = now;
    next.future = [];
    if (sermonsEqual(next.present.sermon, next.past[next.past.length - 1].sermon)) {
      const earlier = next.past.pop();
      next.present = { sermon: earlier.sermon, selected: incoming.selected };
      next.key = null;
    }
    return next;
  }
  const previous = Number.isInteger(selectedBefore) ? { sermon: next.present.sermon, selected: selectedBefore } : next.present;
  next.past.push(previous);
  if (next.past.length > next.limit) next.past.shift();
  next.present = incoming;
  next.future = [];
  next.key = key;
  next.at = now;
  return next;
}

export function historyUndo(history) {
  const next = copyHistory(history);
  if (next.past.length === 0) return next;
  next.future.unshift(next.present);
  next.present = next.past.pop();
  next.key = null;
  next.at = -Infinity;
  return next;
}

export function historyRedo(history) {
  const next = copyHistory(history);
  if (next.future.length === 0) return next;
  next.past.push(next.present);
  next.present = next.future.shift();
  next.key = null;
  next.at = -Infinity;
  return next;
}

export const canUndo = (history) => history.past.length > 0;
export const canRedo = (history) => history.future.length > 0;
