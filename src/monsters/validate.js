// Monster stat blocks.
//
// {
//   "id": "ash-hound", "name": "Ash Hound",
//   "size": "medium", "type": "beast",
//   "challenge": "1/2",            // 0, 1/8, 1/4, 1/2, 1 … 20
//   "armor": 13, "hp": "4d8+4",    // hp as dice; average is used when not rolled
//   "speed": 40,
//   "abilities": { "str": 14, … },
//   "attacks": [{ "name": "Bite", "bonus": 4, "damage": "1d8+2", "type": "fire" }],
//   "traits": ["Smoke cloud: …"],
//   "tags": ["vale", "fire"]
// }

import { ABILITIES, abilityProblems } from '../rules/abilities.js';
import { idProblem } from '../util/ids.js';
import { tryParseDice } from '../dice/parse.js';

export const SIZES = Object.freeze(['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan']);
export const TYPES = Object.freeze(['aberration', 'beast', 'construct', 'elemental', 'fey', 'fiend', 'giant', 'humanoid', 'monstrosity', 'ooze', 'plant', 'undead']);
export const DAMAGE_TYPES = Object.freeze(['slashing', 'piercing', 'bludgeoning', 'fire', 'cold', 'lightning', 'acid', 'poison', 'necrotic', 'radiant', 'psychic', 'thunder', 'force']);

export const CHALLENGES = Object.freeze(['0', '1/8', '1/4', '1/2', ...Array.from({ length: 20 }, (_, i) => String(i + 1))]);

/** "1/4" → 0.25, "3" → 3. Null if not a known challenge. */
export function challengeValue(text) {
  const c = String(text);
  if (!CHALLENGES.includes(c)) return null;
  if (c.includes('/')) {
    const [a, b] = c.split('/').map(Number);
    return a / b;
  }
  return Number(c);
}

export function validateMonster(m) {
  const problems = [];
  if (!m || typeof m !== 'object' || Array.isArray(m)) return [{ path: '', message: 'monster must be an object' }];
  const idErr = idProblem(m.id);
  if (idErr) problems.push({ path: 'id', message: idErr });
  if (typeof m.name !== 'string' || !m.name.trim()) problems.push({ path: 'name', message: 'required' });
  if (!SIZES.includes(m.size)) problems.push({ path: 'size', message: `must be one of ${SIZES.join(', ')}` });
  if (!TYPES.includes(m.type)) problems.push({ path: 'type', message: `must be one of ${TYPES.join(', ')}` });
  if (challengeValue(m.challenge) === null) problems.push({ path: 'challenge', message: 'must be 0, 1/8, 1/4, 1/2 or 1–20 (as text)' });
  if (!Number.isInteger(m.armor) || m.armor < 1 || m.armor > 30) problems.push({ path: 'armor', message: 'must be a whole number 1–30' });
  if (typeof m.hp !== 'string') problems.push({ path: 'hp', message: 'must be a dice expression like "4d8+4"' });
  else {
    const parsed = tryParseDice(m.hp);
    if (!parsed.ok) problems.push({ path: 'hp', message: parsed.problems.map((p) => p.message).join('; ') });
    else if (parsed.expr.advantage || parsed.expr.terms.some((t) => t.keep || t.explode || t.reroll)) problems.push({ path: 'hp', message: 'plain dice only (no keep, reroll, explode or adv)' });
  }
  if (!Number.isInteger(m.speed) || m.speed < 0 || m.speed > 200) problems.push({ path: 'speed', message: 'must be a whole number 0–200' });
  problems.push(...abilityProblems(m.abilities));
  if (!Array.isArray(m.attacks)) problems.push({ path: 'attacks', message: 'must be a list (may be empty)' });
  else {
    const names = new Set();
    m.attacks.forEach((a, i) => {
      const p = `attacks[${i}]`;
      if (!a || typeof a !== 'object') {
        problems.push({ path: p, message: 'must be an object' });
        return;
      }
      if (typeof a.name !== 'string' || !a.name.trim()) problems.push({ path: `${p}.name`, message: 'required' });
      else if (names.has(a.name.toLowerCase())) problems.push({ path: `${p}.name`, message: `duplicate attack "${a.name}"` });
      else names.add(a.name.toLowerCase());
      if (!Number.isInteger(a.bonus) || a.bonus < -5 || a.bonus > 20) problems.push({ path: `${p}.bonus`, message: 'must be a whole number -5–20' });
      if (typeof a.damage !== 'string' || !tryParseDice(a.damage).ok) problems.push({ path: `${p}.damage`, message: 'must be a dice expression' });
      if (!DAMAGE_TYPES.includes(a.type)) problems.push({ path: `${p}.type`, message: `unknown damage type "${a.type}"` });
    });
  }
  if (m.traits !== undefined && (!Array.isArray(m.traits) || m.traits.some((t) => typeof t !== 'string'))) problems.push({ path: 'traits', message: 'must be a list of text' });
  if (m.tags !== undefined && (!Array.isArray(m.tags) || m.tags.some((t) => typeof t !== 'string' || !/^[a-z0-9-]+$/.test(t)))) problems.push({ path: 'tags', message: 'must be a list of lowercase words' });
  return problems;
}

/** Keep only known keys, in a stable order (used before saving or exporting). */
export function normalizeMonster(m) {
  const out = {
    id: m.id,
    name: m.name.trim(),
    size: m.size,
    type: m.type,
    challenge: String(m.challenge),
    armor: m.armor,
    hp: m.hp,
    speed: m.speed,
    abilities: Object.fromEntries(ABILITIES.map((a) => [a, m.abilities[a]])),
    attacks: m.attacks.map((a) => ({ name: a.name.trim(), bonus: a.bonus, damage: a.damage, type: a.type })),
    traits: m.traits ? [...m.traits] : [],
    tags: m.tags ? [...m.tags] : [],
  };
  return out;
}
