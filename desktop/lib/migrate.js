// @ts-check
"use strict";
// One-time import of the sermons that Electron's own localStorage library holds into the sermon folder.

/**
 * @param {{ entries: Array<{ id: string, name: string, text: string }>,
 *   store: { list(): Promise<Array<{ id?: string }>>, create(input: { title: string, text: string }): Promise<unknown> },
 *   prefs: { get(key: string): Promise<unknown>, set(key: string, value: unknown): Promise<unknown> } }} options
 */
async function migrateLibrary({ entries, store, prefs }) {
  if ((await prefs.get("migrationDone")) === true) return { imported: 0, skipped: 0, failed: 0, alreadyDone: true };
  const known = new Set((await store.list()).map((entry) => entry.id).filter((id) => typeof id === "string"));
  let imported = 0;
  let skipped = 0;
  let failed = 0;
  for (const entry of entries) {
    if (known.has(entry.id)) {
      skipped += 1;
      continue;
    }
    known.add(entry.id);
    try {
      await store.create({ title: entry.name, text: entry.text });
      imported += 1;
    } catch {
      failed += 1;
    }
  }
  if (failed === 0) await prefs.set("migrationDone", true);
  return { imported, skipped, failed, alreadyDone: false };
}

module.exports = { migrateLibrary };
