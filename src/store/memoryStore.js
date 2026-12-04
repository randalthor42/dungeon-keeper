// In-memory store with the same interface as the file store. Used by tests
// and by `--dry-run` previews.

import { emptyStore, checkShape } from './schema.js';
import { migrate } from './migrations/index.js';
import { StoreError } from '../util/errors.js';

export function createMemoryStore(initial, { clock }) {
  let data;
  let notes = [];
  if (initial) {
    const { store, applied } = migrate(structuredClone(initial), { nowIso: clock.iso() });
    data = store;
    notes = applied;
  } else {
    data = emptyStore(clock.iso());
  }
  const problems = checkShape(data);
  if (problems.length) throw new StoreError(`memory store is damaged: ${problems[0].path} ${problems[0].message}`, { problems });
  let writes = 0;

  return {
    kind: 'memory',
    path: ':memory:',
    exists: () => true,
    init() {
      data = emptyStore(clock.iso());
      return structuredClone(data);
    },
    read() {
      return structuredClone(data);
    },
    get lastMigrations() {
      return notes;
    },
    update(fn) {
      const draft = structuredClone(data);
      const result = fn(draft);
      draft.meta = { ...draft.meta, updatedAt: clock.iso() };
      data = draft;
      writes += 1;
      return result;
    },
    replace(next) {
      data = structuredClone(next);
      writes += 1;
    },
    /** Number of successful writes; tests use it to prove dry runs write nothing. */
    get writes() {
      return writes;
    },
    snapshot() {
      return structuredClone(data);
    },
  };
}
