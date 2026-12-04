// Level tables: how much XP each level needs. Loaded from config/levels/*.json.
//
// {
//   "id": "standard", "name": "Standard",
//   "thresholds": [0, 300, 900, …]     // thresholds[i] = XP needed for level i+1
// }
//
// thresholds[0] must be 0 and the list must go strictly up.

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { idProblem } from '../util/ids.js';
import { parseJson } from '../util/json.js';
import { ProblemList, NotFoundError } from '../util/errors.js';

export const MAX_LEVEL = 20;

export function validateLevelTable(table) {
  const problems = [];
  if (!table || typeof table !== 'object') return [{ path: '', message: 'level table must be an object' }];
  const idErr = idProblem(table.id);
  if (idErr) problems.push({ path: 'id', message: idErr });
  if (typeof table.name !== 'string' || !table.name.trim()) problems.push({ path: 'name', message: 'required' });
  const t = table.thresholds;
  if (!Array.isArray(t) || t.length < 2) {
    problems.push({ path: 'thresholds', message: 'list at least 2 thresholds' });
    return problems;
  }
  if (t.length > MAX_LEVEL) problems.push({ path: 'thresholds', message: `at most ${MAX_LEVEL} levels` });
  if (t[0] !== 0) problems.push({ path: 'thresholds[0]', message: 'level 1 must start at 0 XP' });
  t.forEach((v, i) => {
    if (!Number.isInteger(v) || v < 0) problems.push({ path: `thresholds[${i}]`, message: 'must be a whole number ≥ 0' });
    else if (i > 0 && Number.isInteger(t[i - 1]) && v <= t[i - 1]) problems.push({ path: `thresholds[${i}]`, message: `must be more than ${t[i - 1]}` });
  });
  return problems;
}

export function loadLevelsDir(dir) {
  const problems = new ProblemList();
  const tables = [];
  if (!existsSync(dir)) return tables;
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const parsed = parseJson(readFileSync(join(dir, file), 'utf8'), file);
    if (!parsed.ok) {
      problems.add(file, parsed.message);
      continue;
    }
    const errs = validateLevelTable(parsed.value);
    if (errs.length) problems.addAll(file, errs);
    else tables.push(Object.freeze({ ...parsed.value, thresholds: Object.freeze([...parsed.value.thresholds]) }));
  }
  problems.throwIfAny(`level tables in ${dir}`);
  return tables;
}

/** Level reached with `xp` points on `table`. */
export function levelForXp(table, xp) {
  let level = 1;
  for (let i = 1; i < table.thresholds.length; i += 1) {
    if (xp >= table.thresholds[i]) level = i + 1;
    else break;
  }
  return level;
}

/** XP still needed for the next level, or null at the top. */
export function xpToNext(table, xp) {
  const level = levelForXp(table, xp);
  if (level >= table.thresholds.length) return null;
  return table.thresholds[level] - xp;
}

export function maxLevel(table) {
  return table.thresholds.length;
}

export function createLevelRegistry(tables) {
  const byId = new Map(tables.map((t) => [t.id, t]));
  return {
    list: () => [...byId.values()],
    has: (id) => byId.has(id),
    get(id) {
      const t = byId.get(id);
      if (!t) throw new NotFoundError('level table', id);
      return t;
    },
  };
}
