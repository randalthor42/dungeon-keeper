// Character classes, loaded from config/classes/*.json.
//
// A class file:
// {
//   "id": "warden", "name": "Warden",
//   "hitDie": 10,                      // d10 hit points per level
//   "primary": ["str", "con"],        // abilities that matter most
//   "role": "defender",               // defender | striker | support | controller
//   "description": "…"
// }

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ABILITIES } from './abilities.js';
import { idProblem } from '../util/ids.js';
import { parseJson } from '../util/json.js';
import { ProblemList, NotFoundError } from '../util/errors.js';

export const HIT_DICE = Object.freeze([6, 8, 10, 12]);
export const ROLES = Object.freeze(['defender', 'striker', 'support', 'controller']);

/** Pure check of one class object. */
export function validateClass(cls) {
  const problems = [];
  if (!cls || typeof cls !== 'object') return [{ path: '', message: 'class must be an object' }];
  const idErr = idProblem(cls.id);
  if (idErr) problems.push({ path: 'id', message: idErr });
  if (typeof cls.name !== 'string' || !cls.name.trim()) problems.push({ path: 'name', message: 'required' });
  if (!HIT_DICE.includes(cls.hitDie)) problems.push({ path: 'hitDie', message: `must be one of ${HIT_DICE.join(', ')}` });
  if (!Array.isArray(cls.primary) || cls.primary.length === 0) problems.push({ path: 'primary', message: 'list at least one ability' });
  else {
    cls.primary.forEach((a, i) => {
      if (!ABILITIES.includes(a)) problems.push({ path: `primary[${i}]`, message: `unknown ability "${a}"` });
    });
    if (new Set(cls.primary).size !== cls.primary.length) problems.push({ path: 'primary', message: 'lists an ability twice' });
  }
  if (!ROLES.includes(cls.role)) problems.push({ path: 'role', message: `must be one of ${ROLES.join(', ')}` });
  if (cls.description !== undefined && typeof cls.description !== 'string') problems.push({ path: 'description', message: 'must be text' });
  return problems;
}

/**
 * Load every class file in a folder. All problems in all files are collected
 * before throwing.
 */
export function loadClassesDir(dir) {
  const problems = new ProblemList();
  const classes = [];
  if (!existsSync(dir)) return classes;
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const parsed = parseJson(readFileSync(join(dir, file), 'utf8'), file);
    if (!parsed.ok) {
      problems.add(file, parsed.message);
      continue;
    }
    const cls = parsed.value;
    const errs = validateClass(cls);
    if (errs.length) problems.addAll(file, errs);
    else if (`${cls.id}.json` !== file) problems.add(file, `file name must match id "${cls.id}"`);
    else classes.push(Object.freeze({ ...cls, primary: Object.freeze([...cls.primary]) }));
  }
  problems.throwIfAny(`class files in ${dir}`);
  return classes;
}

export function createClassRegistry(classes) {
  const byId = new Map(classes.map((c) => [c.id, c]));
  return {
    list: () => [...byId.values()],
    has: (id) => byId.has(id),
    get(id) {
      const c = byId.get(id);
      if (!c) throw new NotFoundError('class', id);
      return c;
    },
    ids: () => [...byId.keys()],
  };
}
