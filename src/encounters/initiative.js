// Initiative order. Pure: takes combatants and an rng, returns the order.
//
// Each combatant rolls 1d20 + DEX modifier. Ties are broken by:
//   1. higher DEX score
//   2. characters before monsters
//   3. label (alphabetical), so the order never depends on input order
// With `grouped`, all monsters of one kind share a single roll.

import { modifier } from '../rules/abilities.js';

/**
 * Build the combatant list for an encounter.
 * @param {object[]} characters character records
 * @param {Array<{ monster: object, count: number }>} groups
 */
export function buildCombatants(characters, groups) {
  const out = characters.map((c) => ({
    key: `character:${c.id}`,
    kind: 'character',
    refId: c.id,
    label: c.name,
    dex: c.abilities.dex,
  }));
  for (const { monster, count } of groups) {
    for (let i = 1; i <= count; i += 1) {
      out.push({
        key: `monster:${monster.id}:${i}`,
        kind: 'monster',
        refId: monster.id,
        label: count > 1 ? `${monster.name} ${i}` : monster.name,
        dex: monster.abilities.dex,
        group: monster.id,
      });
    }
  }
  return out;
}

export function compareInitiative(a, b) {
  if (b.total !== a.total) return b.total - a.total;
  if (b.dex !== a.dex) return b.dex - a.dex;
  if (a.kind !== b.kind) return a.kind === 'character' ? -1 : 1;
  return a.label.localeCompare(b.label, 'en', { numeric: true });
}

/**
 * @param {object[]} combatants from buildCombatants
 * @param {{ int(min:number,max:number):number }} rng
 * @param {{ grouped?: boolean }} [opts]
 */
export function rollInitiative(combatants, rng, { grouped = false } = {}) {
  const groupRolls = new Map();
  const rolled = combatants.map((c) => {
    let roll;
    if (grouped && c.kind === 'monster') {
      if (!groupRolls.has(c.group)) groupRolls.set(c.group, rng.int(1, 20));
      roll = groupRolls.get(c.group);
    } else {
      roll = rng.int(1, 20);
    }
    const bonus = modifier(c.dex);
    return { ...c, roll, bonus, total: roll + bonus };
  });
  return rolled.sort(compareInitiative).map((c, i) => ({ ...c, position: i + 1 }));
}
