// Reading files and stdin for commands that import data.

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { UsageError } from '../util/errors.js';

/** Read a file given on the command line ("-" = stdin). */
export function readInputFile(path, io) {
  if (!path) throw new UsageError('give a file to read');
  if (path === '-') {
    if (io.stdin !== undefined) return io.stdin;
    return readFileSync(0, 'utf8');
  }
  const full = resolve(io.cwd, path);
  if (!existsSync(full)) throw new UsageError(`file ${path} not found`);
  return readFileSync(full, 'utf8');
}

/** "a,b" or repeated flags → array; trims and drops empties. */
export function splitList(value) {
  if (value === undefined) return [];
  return (Array.isArray(value) ? value : [value])
    .flatMap((v) => String(v).split(','))
    .map((v) => v.trim())
    .filter(Boolean);
}

/** Parse a number option that may have decimals ("12.5"). */
export function numberOption(options, name) {
  const raw = options[name];
  if (raw === undefined) return undefined;
  if (!/^-?\d+(\.\d+)?$/.test(String(raw).trim())) throw new UsageError(`--${name} must be a number`);
  return Number(raw);
}
