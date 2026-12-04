// Ordered list of store migrations. Each one moves the store up exactly one
// schemaVersion. Add new files here in order.

import * as initial from './2026-12-04-initial.js';
import * as inventory from './2026-12-04-inventory.js';
import { CURRENT_SCHEMA_VERSION } from '../schema.js';
import { StoreError } from '../../util/errors.js';

export const MIGRATIONS = Object.freeze([initial, inventory]);

/** Version of a raw store; files without schemaVersion are version 0. */
export function versionOf(store) {
  if (store.schemaVersion === undefined) return 0;
  return store.schemaVersion;
}

/**
 * Steps needed to bring `store` to the current version.
 * @returns {Array<{from:number,to:number,description:string,up:Function}>}
 */
export function plan(store) {
  const version = versionOf(store);
  if (!Number.isInteger(version) || version < 0) {
    throw new StoreError(`store has an invalid schemaVersion ${JSON.stringify(store.schemaVersion)}`);
  }
  if (version > CURRENT_SCHEMA_VERSION) {
    throw new StoreError(
      `store is schemaVersion ${version}, newer than this dungeon-keeper (${CURRENT_SCHEMA_VERSION}); upgrade the app instead`,
      { version, supported: CURRENT_SCHEMA_VERSION },
    );
  }
  const steps = [];
  let v = version;
  while (v < CURRENT_SCHEMA_VERSION) {
    const step = MIGRATIONS.find((m) => m.from === v);
    if (!step) throw new StoreError(`no migration from schemaVersion ${v}`);
    steps.push(step);
    v = step.to;
  }
  return steps;
}

/** Run every needed migration. Returns { store, applied: [descriptions] }. */
export function migrate(store, { nowIso }) {
  const steps = plan(store);
  let current = store;
  for (const step of steps) current = step.up(current, { nowIso });
  return { store: current, applied: steps.map((s) => `${s.from} → ${s.to}: ${s.description}`) };
}
