// Encounter difficulty. Pure functions, no store access.
//
// 1. Each character has a budget per difficulty that grows with level:
//      base(L) = round(50 × L × (1 + (L - 1) / 4))
//      easy = base, medium = 2 × base, hard = 3 × base, deadly = 4.5 × base
//    The party's thresholds are the sums over its characters.
// 2. The encounter's XP is the sum of monster XP, multiplied by a group factor
//    because many weak monsters are harder than their XP suggests:
//      1 monster ×1, 2 ×1.4, 3–5 ×1.8, 6–9 ×2.2, 10+ ×2.6
//    Small parties (1–2) take ×1.25 more; big parties (6+) ×0.8.
// 3. Rating = the highest threshold the adjusted XP reaches; below easy is
//    "trivial".

import { xpForChallenge } from '../monsters/challenge.js';

export const RATINGS = Object.freeze(['trivial', 'easy', 'medium', 'hard', 'deadly']);

const FACTORS = Object.freeze({ easy: 1, medium: 2, hard: 3, deadly: 4.5 });

export function levelBase(level) {
  return Math.round(50 * level * (1 + (level - 1) / 4));
}

/** Thresholds for one character. */
export function characterThresholds(level) {
  const base = levelBase(level);
  return Object.fromEntries(Object.entries(FACTORS).map(([k, f]) => [k, Math.round(base * f)]));
}

/** Thresholds summed over a party (array of levels). */
export function partyThresholds(levels) {
  const out = { easy: 0, medium: 0, hard: 0, deadly: 0 };
  for (const level of levels) {
    const t = characterThresholds(level);
    for (const k of Object.keys(out)) out[k] += t[k];
  }
  return out;
}

export function groupFactor(monsterCount) {
  if (monsterCount <= 0) return 0;
  if (monsterCount === 1) return 1;
  if (monsterCount === 2) return 1.4;
  if (monsterCount <= 5) return 1.8;
  if (monsterCount <= 9) return 2.2;
  return 2.6;
}

export function partySizeFactor(partySize) {
  if (partySize <= 2) return 1.25;
  if (partySize >= 6) return 0.8;
  return 1;
}

/**
 * @param {{ monsters: Array<{ challenge: string, count: number }>, partyLevels: number[] }} input
 */
export function rateEncounter({ monsters, partyLevels }) {
  const count = monsters.reduce((n, m) => n + m.count, 0);
  const baseXp = monsters.reduce((sum, m) => sum + xpForChallenge(m.challenge) * m.count, 0);
  const factor = groupFactor(count) * (partyLevels.length ? partySizeFactor(partyLevels.length) : 1);
  const adjustedXp = Math.round(baseXp * factor);
  const thresholds = partyThresholds(partyLevels);
  let rating = 'trivial';
  if (partyLevels.length && count) {
    for (const r of ['easy', 'medium', 'hard', 'deadly']) if (adjustedXp >= thresholds[r]) rating = r;
  } else {
    rating = count ? 'deadly' : 'trivial';
  }
  return {
    monsterCount: count,
    baseXp,
    factor: Math.round(factor * 100) / 100,
    adjustedXp,
    thresholds,
    rating,
    /** XP shared out after the fight: base XP (not adjusted) split per character. */
    xpPerCharacter: partyLevels.length ? Math.floor(baseXp / partyLevels.length) : 0,
  };
}
