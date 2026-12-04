// Monsters come from two places:
//   built-in: config/monsters/*.json (read-only)
//   custom:   the store's `monsters` collection (add/import/remove)
// A custom monster may not reuse a built-in id.

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { validateMonster, normalizeMonster, challengeValue } from './validate.js';
import { parseJson } from '../util/json.js';
import { ProblemList, NotFoundError } from '../util/errors.js';
import { diceStats } from '../dice/stats.js';

export function loadMonstersDir(dir) {
  const problems = new ProblemList();
  const monsters = [];
  if (!existsSync(dir)) return monsters;
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const parsed = parseJson(readFileSync(join(dir, file), 'utf8'), file);
    if (!parsed.ok) {
      problems.add(file, parsed.message);
      continue;
    }
    const errs = validateMonster(parsed.value);
    if (errs.length) problems.addAll(file, errs);
    else if (`${parsed.value.id}.json` !== file) problems.add(file, `file name must match id "${parsed.value.id}"`);
    else monsters.push(Object.freeze(normalizeMonster(parsed.value)));
  }
  problems.throwIfAny(`monster files in ${dir}`);
  return monsters;
}

/** Average HP of a stat block ("4d8+4" → 22). */
export function averageHp(monster) {
  return Math.floor(diceStats(monster.hp).mean);
}

/**
 * @param {object[]} builtIns from loadMonstersDir
 * @param {object[]} custom from store.monsters
 */
export function createMonsterRegistry(builtIns, custom = []) {
  const all = new Map();
  for (const m of builtIns) all.set(m.id, { ...m, source: 'built-in' });
  for (const m of custom) if (!all.has(m.id)) all.set(m.id, { ...m, source: 'custom' });
  return {
    list({ type, tag, maxChallenge, minChallenge, search } = {}) {
      let out = [...all.values()];
      if (type) out = out.filter((m) => m.type === type);
      if (tag) out = out.filter((m) => m.tags.includes(tag));
      if (minChallenge !== undefined) out = out.filter((m) => challengeValue(m.challenge) >= challengeValue(minChallenge));
      if (maxChallenge !== undefined) out = out.filter((m) => challengeValue(m.challenge) <= challengeValue(maxChallenge));
      if (search) {
        const s = search.toLowerCase();
        out = out.filter((m) => m.name.toLowerCase().includes(s) || m.id.includes(s));
      }
      return out.sort((a, b) => challengeValue(a.challenge) - challengeValue(b.challenge) || a.name.localeCompare(b.name));
    },
    has: (id) => all.has(id),
    isBuiltIn: (id) => all.get(id)?.source === 'built-in',
    get(id) {
      const m = all.get(id);
      if (!m) throw new NotFoundError('monster', id);
      return m;
    },
  };
}
