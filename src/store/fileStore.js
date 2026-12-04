// JSON file store.
//
// - Reads the whole file, migrates it in memory if it is older, and writes a
//   `<file>.bak-<stamp>` copy before saving a migrated store for the first time.
// - Writes go to `<file>.tmp` and are renamed over the original, so a crash
//   never leaves half a file.
// - A `<file>.lock` file stops two processes writing at once. Locks older than
//   LOCK_STALE_MS are treated as left over from a crashed process.

import { readFileSync, writeFileSync, renameSync, existsSync, copyFileSync, mkdirSync, unlinkSync, statSync, openSync, closeSync } from 'node:fs';
import { dirname } from 'node:path';
import { emptyStore, checkShape } from './schema.js';
import { migrate, versionOf } from './migrations/index.js';
import { StoreError, NotFoundError } from '../util/errors.js';
import { parseJson } from '../util/json.js';

export const LOCK_STALE_MS = 30_000;

function stamp(iso) {
  return iso.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

function acquireLock(path) {
  const lock = `${path}.lock`;
  try {
    const fd = openSync(lock, 'wx');
    writeFileSync(fd, String(process.pid));
    closeSync(fd);
    return lock;
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
    const age = Date.now() - statSync(lock).mtimeMs;
    if (age > LOCK_STALE_MS) {
      unlinkSync(lock);
      return acquireLock(path);
    }
    throw new StoreError(`store ${path} is locked by another process (remove ${lock} if nothing is running)`);
  }
}

function releaseLock(lock) {
  try {
    unlinkSync(lock);
  } catch {
    // already gone
  }
}

/**
 * @param {string} path
 * @param {{ clock: { iso(): string } }} opts
 */
export function createFileStore(path, { clock }) {
  let migratedNotes = [];

  function readRaw() {
    if (!existsSync(path)) throw new NotFoundError('store file', path);
    const text = readFileSync(path, 'utf8');
    const parsed = parseJson(text, `store ${path}`);
    if (!parsed.ok) throw new StoreError(parsed.message);
    return parsed.value;
  }

  function load() {
    const raw = readRaw();
    const before = versionOf(raw);
    const { store, applied } = migrate(raw, { nowIso: clock.iso() });
    const problems = checkShape(store);
    if (problems.length) throw new StoreError(`store ${path} is damaged: ${problems[0].path} ${problems[0].message}`, { problems });
    migratedNotes = applied;
    return { store, migratedFrom: applied.length ? before : null };
  }

  function writeAtomic(store) {
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(store, null, 2)}\n`);
    renameSync(tmp, path);
  }

  return {
    kind: 'file',
    path,

    exists() {
      return existsSync(path);
    },

    /** Create a new empty store. Refuses to overwrite unless force. */
    init({ force = false } = {}) {
      if (existsSync(path) && !force) throw new StoreError(`store ${path} already exists (use --force to replace it)`);
      const lock = acquireLock(path);
      try {
        if (existsSync(path)) copyFileSync(path, `${path}.bak-${stamp(clock.iso())}`);
        const store = emptyStore(clock.iso());
        writeAtomic(store);
        return store;
      } finally {
        releaseLock(lock);
      }
    },

    read() {
      return load().store;
    },

    /** Migrations applied by the last read/update. */
    get lastMigrations() {
      return migratedNotes;
    },

    /**
     * Load, change and save in one step. `fn` gets the store and may change it
     * in place; its return value is passed back.
     */
    update(fn) {
      const lock = acquireLock(path);
      try {
        const { store, migratedFrom } = load();
        if (migratedFrom !== null) copyFileSync(path, `${path}.bak-${stamp(clock.iso())}`);
        const result = fn(store);
        store.meta = { ...store.meta, updatedAt: clock.iso() };
        writeAtomic(store);
        return result;
      } finally {
        releaseLock(lock);
      }
    },

    /** Replace the whole store (used by restore). Writes a backup first. */
    replace(next) {
      const lock = acquireLock(path);
      try {
        if (existsSync(path)) copyFileSync(path, `${path}.bak-${stamp(clock.iso())}`);
        writeAtomic(next);
      } finally {
        releaseLock(lock);
      }
    },
  };
}
