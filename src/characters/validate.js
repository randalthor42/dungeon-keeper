// Character records (kept simple on purpose: no derived stats beyond the
// ability modifiers and level progress).
//
// { id, campaignId, name, player, className, level, xp,
//   abilities: { str, dex, con, int, wis, cha }, maxHp,
//   status: 'active' | 'retired' | 'dead', notes, createdAt }

import { ABILITIES, STANDARD_ARRAY, abilityProblems } from '../rules/abilities.js';
import { idProblem } from '../util/ids.js';

export const CHARACTER_STATUSES = Object.freeze(['active', 'retired', 'dead']);
export const MAX_NAME = 60;
const FULL_TEN = Object.freeze(Object.fromEntries(ABILITIES.map((a) => [a, 10])));

/**
 * Field checks shared by create, update and import. `partial` skips fields
 * that are not present (update).
 * @returns {Array<{path:string,message:string}>}
 */
export function characterFieldProblems(input, { classes, partial = false }) {
  const problems = [];
  const has = (k) => !partial || (k in input && input[k] !== undefined);
  if (has('name')) {
    if (typeof input.name !== 'string' || !input.name.trim()) problems.push({ path: 'name', message: 'required' });
    else if (input.name.trim().length > MAX_NAME) problems.push({ path: 'name', message: `at most ${MAX_NAME} characters` });
  }
  if ('id' in input && input.id !== undefined) {
    const err = idProblem(input.id);
    if (err) problems.push({ path: 'id', message: err });
  }
  if (has('className')) {
    if (typeof input.className !== 'string' || !input.className) problems.push({ path: 'className', message: 'required' });
    else if (!classes.has(input.className)) problems.push({ path: 'className', message: `unknown class "${input.className}" (have: ${classes.ids().join(', ')})` });
  }
  if ('player' in input && input.player !== undefined && typeof input.player !== 'string') problems.push({ path: 'player', message: 'must be text' });
  if ('level' in input && input.level !== undefined && (!Number.isInteger(input.level) || input.level < 1 || input.level > 20)) problems.push({ path: 'level', message: 'must be 1–20' });
  if ('xp' in input && input.xp !== undefined && (!Number.isInteger(input.xp) || input.xp < 0)) problems.push({ path: 'xp', message: 'must be a whole number ≥ 0' });
  if ('maxHp' in input && input.maxHp !== undefined && (!Number.isInteger(input.maxHp) || input.maxHp < 1 || input.maxHp > 999)) problems.push({ path: 'maxHp', message: 'must be 1–999' });
  if ('abilities' in input && input.abilities !== undefined) {
    if (partial && input.abilities && typeof input.abilities === 'object' && !Array.isArray(input.abilities)) {
      // An edit may change only some scores; check the ones given.
      problems.push(...abilityProblems({ ...FULL_TEN, ...input.abilities }));
    } else problems.push(...abilityProblems(input.abilities));
  }
  if ('status' in input && input.status !== undefined && !CHARACTER_STATUSES.includes(input.status)) problems.push({ path: 'status', message: `must be one of ${CHARACTER_STATUSES.join(', ')}` });
  if ('notes' in input && input.notes !== undefined && typeof input.notes !== 'string') problems.push({ path: 'notes', message: 'must be text' });
  return problems;
}

/**
 * Standard array placed by class: the class's primary abilities get the
 * highest scores (in the order listed), the rest follow ABILITIES order.
 */
export function defaultAbilities(cls) {
  const order = [...cls.primary, ...ABILITIES.filter((a) => !cls.primary.includes(a))];
  const out = {};
  order.forEach((a, i) => {
    out[a] = STANDARD_ARRAY[i];
  });
  return Object.fromEntries(ABILITIES.map((a) => [a, out[a]]));
}
