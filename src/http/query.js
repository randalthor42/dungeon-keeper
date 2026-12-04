// Query-string helpers for routes.

import { UsageError } from '../util/errors.js';

export function intParam(query, name, { min, max } = {}) {
  const raw = query[name];
  if (raw === undefined || raw === '') return undefined;
  if (!/^-?\d+$/.test(raw)) throw new UsageError(`query "${name}" must be a whole number`);
  const n = Number(raw);
  if ((min !== undefined && n < min) || (max !== undefined && n > max)) throw new UsageError(`query "${name}" must be ${min ?? '…'}–${max ?? '…'}`);
  return n;
}

export function listParam(query, name) {
  const raw = query[name];
  if (!raw) return [];
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

export function boolParam(query, name) {
  const raw = query[name];
  if (raw === undefined) return undefined;
  if (['1', 'true', 'yes'].includes(raw)) return true;
  if (['0', 'false', 'no'].includes(raw)) return false;
  throw new UsageError(`query "${name}" must be true or false`);
}

/** Simple paging: ?limit=20&offset=40. */
export function page(list, query) {
  const limit = intParam(query, 'limit', { min: 1, max: 500 });
  const offset = intParam(query, 'offset', { min: 0 }) ?? 0;
  const items = limit === undefined ? list.slice(offset) : list.slice(offset, offset + limit);
  return { total: list.length, offset, limit: limit ?? null, items };
}
