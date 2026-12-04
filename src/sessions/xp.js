// XP sharing and level-ups. Pure functions.

import { levelForXp } from '../rules/levels.js';

/**
 * Split `total` XP evenly between characters. The remainder goes one point
 * each to the first characters in id order, so the split is stable and adds
 * up exactly.
 * @returns {Array<{ characterId: string, xp: number }>}
 */
export function splitXp(total, characterIds) {
  if (!characterIds.length) return [];
  const ids = [...characterIds].sort();
  const each = Math.floor(total / ids.length);
  let rest = total - each * ids.length;
  return ids.map((id) => {
    const extra = rest > 0 ? 1 : 0;
    rest -= extra;
    return { characterId: id, xp: each + extra };
  });
}

/**
 * Apply XP awards to characters (in place) and report level changes.
 * @param {object[]} characters records that may be changed
 * @param {Array<{ characterId: string, xp: number }>} awards
 * @param {object} table level table
 * @returns {Array<{ characterId: string, from: number, to: number }>}
 */
export function applyXp(characters, awards, table) {
  const byId = new Map(characters.map((c) => [c.id, c]));
  const totals = new Map();
  for (const a of awards) totals.set(a.characterId, (totals.get(a.characterId) || 0) + a.xp);
  const levelUps = [];
  for (const [id, xp] of totals) {
    const ch = byId.get(id);
    if (!ch) continue;
    const before = ch.level;
    ch.xp = Math.max(0, ch.xp + xp);
    const after = levelForXp(table, ch.xp);
    if (after !== before) {
      ch.level = after;
      levelUps.push({ characterId: id, from: before, to: after });
    }
  }
  return levelUps;
}
