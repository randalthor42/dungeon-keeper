// Output helpers for commands: every list/show command supports
// --format table (default) or json.

import { renderTable, renderPairs } from '../util/table.js';
import { UsageError } from '../util/errors.js';

export const FORMATS = Object.freeze(['table', 'json']);

export function formatOf(options, allowed = FORMATS) {
  const f = options.format || 'table';
  if (!allowed.includes(f)) throw new UsageError(`--format must be one of ${allowed.join(', ')}`);
  return f;
}

export function printJson(io, value) {
  io.out(`${JSON.stringify(value, null, 2)}\n`);
}

/** Print rows as a table or JSON depending on --format. */
export function printList(io, options, columns, rows, { empty } = {}) {
  if (formatOf(options) === 'json') printJson(io, rows);
  else io.out(renderTable(columns, rows, { empty }));
}

/** Print one record as "Key: value" lines or JSON. */
export function printRecord(io, options, pairs, value) {
  if (formatOf(options) === 'json') printJson(io, value);
  else io.out(renderPairs(pairs));
}

export function plural(n, word, many = `${word}s`) {
  return `${n} ${n === 1 ? word : many}`;
}
