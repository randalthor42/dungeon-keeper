// Hit points.
//
// Level 1: the full hit die + CON modifier.
// Every level after: the hit die's average rounded up (d8 → 5) + CON modifier.
// A level never adds less than 1 HP.

import { modifier } from './abilities.js';

export function averagePerLevel(hitDie) {
  return Math.floor(hitDie / 2) + 1;
}

/** Max HP for a character of `level` with the class's hit die and a CON score. */
export function maxHpFor({ hitDie, level, con }) {
  if (level < 1) return 0;
  const conMod = modifier(con);
  let hp = Math.max(1, hitDie + conMod);
  for (let l = 2; l <= level; l += 1) hp += Math.max(1, averagePerLevel(hitDie) + conMod);
  return hp;
}

/** HP gained when going from `from` to `to` level. */
export function hpGain({ hitDie, from, to, con }) {
  return maxHpFor({ hitDie, level: to, con }) - maxHpFor({ hitDie, level: from, con });
}
