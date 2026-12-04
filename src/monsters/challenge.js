// XP value of a monster by challenge, and the challenge → proficiency table.
// Numbers are this app's own table, tuned so a level-1 party of four earns
// about 300 XP from a "medium" fight.

import { challengeValue } from './validate.js';

export const XP_BY_CHALLENGE = Object.freeze({
  0: 10,
  '1/8': 25,
  '1/4': 50,
  '1/2': 100,
  1: 200,
  2: 450,
  3: 700,
  4: 1100,
  5: 1800,
  6: 2300,
  7: 2900,
  8: 3900,
  9: 5000,
  10: 5900,
  11: 7200,
  12: 8400,
  13: 10000,
  14: 11500,
  15: 13000,
  16: 15000,
  17: 18000,
  18: 20000,
  19: 22000,
  20: 25000,
});

export function xpForChallenge(challenge) {
  const key = String(challenge);
  const xp = XP_BY_CHALLENGE[key];
  if (xp === undefined) throw new RangeError(`unknown challenge "${challenge}"`);
  return xp;
}

/** Sort helper: lower challenge first. */
export function compareChallenge(a, b) {
  return challengeValue(a) - challengeValue(b);
}
