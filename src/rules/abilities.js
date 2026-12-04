// The six ability scores and the score → modifier rule.
//
// Scores are whole numbers 1–30. The modifier is floor((score - 10) / 2), so
// 10–11 → +0, 8–9 → -1, 18 → +4.

export const ABILITIES = Object.freeze(['str', 'dex', 'con', 'int', 'wis', 'cha']);

export const ABILITY_NAMES = Object.freeze({
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
});

export const SCORE_MIN = 1;
export const SCORE_MAX = 30;

/** Standard array, used when a character is created without scores. */
export const STANDARD_ARRAY = Object.freeze([15, 14, 13, 12, 10, 8]);

export function modifier(score) {
  return Math.floor((score - 10) / 2);
}

export function formatModifier(mod) {
  return mod >= 0 ? `+${mod}` : String(mod);
}

/** Accepts "str", "STR", "strength". Returns the short key or null. */
export function normalizeAbility(name) {
  if (typeof name !== 'string') return null;
  const lower = name.trim().toLowerCase();
  if (ABILITIES.includes(lower)) return lower;
  const found = Object.entries(ABILITY_NAMES).find(([, full]) => full.toLowerCase() === lower);
  return found ? found[0] : null;
}

/**
 * Check a scores object. Missing abilities are problems; extra keys are too.
 * @returns {Array<{path:string,message:string}>}
 */
export function abilityProblems(abilities, path = 'abilities') {
  const problems = [];
  if (!abilities || typeof abilities !== 'object' || Array.isArray(abilities)) {
    return [{ path, message: 'must be an object with str, dex, con, int, wis, cha' }];
  }
  for (const a of ABILITIES) {
    const v = abilities[a];
    if (v === undefined) problems.push({ path: `${path}.${a}`, message: 'missing' });
    else if (!Number.isInteger(v)) problems.push({ path: `${path}.${a}`, message: 'must be a whole number' });
    else if (v < SCORE_MIN || v > SCORE_MAX) problems.push({ path: `${path}.${a}`, message: `must be ${SCORE_MIN}–${SCORE_MAX}` });
  }
  for (const k of Object.keys(abilities)) {
    if (!ABILITIES.includes(k)) problems.push({ path: `${path}.${k}`, message: 'unknown ability' });
  }
  return problems;
}

/**
 * Parse "str=15,dex=14,…" or "15,14,13,12,10,8" (in ABILITIES order).
 * @returns {{ ok: true, abilities: object } | { ok: false, message: string }}
 */
export function parseAbilityList(text) {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, message: 'empty ability list' };
  const parts = text.split(',').map((p) => p.trim()).filter(Boolean);
  const out = {};
  if (parts.every((p) => /^-?\d+$/.test(p))) {
    if (parts.length !== ABILITIES.length) return { ok: false, message: `give ${ABILITIES.length} scores in order ${ABILITIES.join(',')}` };
    ABILITIES.forEach((a, i) => {
      out[a] = Number(parts[i]);
    });
    return { ok: true, abilities: out };
  }
  for (const p of parts) {
    const m = /^([a-z]+)\s*[=:]\s*(-?\d+)$/i.exec(p);
    if (!m) return { ok: false, message: `cannot read "${p}" (use str=15)` };
    const key = normalizeAbility(m[1]);
    if (!key) return { ok: false, message: `unknown ability "${m[1]}"` };
    if (key in out) return { ok: false, message: `${key} given twice` };
    out[key] = Number(m[2]);
  }
  return { ok: true, abilities: out };
}

/** Point-buy cost of a set of scores (8–15 only), or null if outside that range. */
export function pointBuyCost(abilities) {
  const COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
  let total = 0;
  for (const a of ABILITIES) {
    const c = COST[abilities[a]];
    if (c === undefined) return null;
    total += c;
  }
  return total;
}
