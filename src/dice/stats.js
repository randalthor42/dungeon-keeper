// Minimum, maximum and average of a dice expression.
//
// Plain dice ("2d6+3") get an exact distribution by convolution. Anything with
// keep/drop, rerolls, explosions or advantage is estimated by rolling many
// times with a fixed seed, and the result says `exact: false`.

import { parseDice } from './parse.js';
import { rollDice } from './roll.js';
import { createRng } from './rng.js';

const SAMPLE_ROLLS = 20000;

function isPlain(expr) {
  return !expr.advantage && expr.terms.every((t) => t.type === 'const' || (!t.keep && !t.reroll && !t.explode));
}

/** Distribution of the sum of `count` dice with `sides` sides: Map(total → probability). */
export function sumDistribution(count, sides) {
  let dist = new Map([[0, 1]]);
  for (let i = 0; i < count; i += 1) {
    const next = new Map();
    for (const [total, p] of dist) {
      for (let face = 1; face <= sides; face += 1) {
        next.set(total + face, (next.get(total + face) || 0) + p / sides);
      }
    }
    dist = next;
  }
  return dist;
}

function combine(a, b, sign) {
  const out = new Map();
  for (const [x, px] of a) {
    for (const [y, py] of b) {
      const v = x + sign * y;
      out.set(v, (out.get(v) || 0) + px * py);
    }
  }
  return out;
}

/** Exact distribution for a plain expression. */
export function exactDistribution(expression) {
  const expr = typeof expression === 'string' ? parseDice(expression) : expression;
  if (!isPlain(expr)) return null;
  let dist = new Map([[0, 1]]);
  for (const t of expr.terms) {
    const part = t.type === 'const' ? new Map([[t.value, 1]]) : sumDistribution(t.count, t.sides);
    dist = combine(dist, part, t.sign);
  }
  return new Map([...dist.entries()].sort((x, y) => x[0] - y[0]));
}

function round(n, digits = 2) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/**
 * @returns {{ min: number, max: number, mean: number, exact: boolean, samples?: number }}
 */
export function diceStats(expression, { samples = SAMPLE_ROLLS, seed = 1 } = {}) {
  const expr = typeof expression === 'string' ? parseDice(expression) : expression;
  const dist = exactDistribution(expr);
  if (dist) {
    const keys = [...dist.keys()];
    let mean = 0;
    for (const [v, p] of dist) mean += v * p;
    return { min: keys[0], max: keys[keys.length - 1], mean: round(mean), exact: true };
  }
  const rng = createRng(seed);
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  for (let i = 0; i < samples; i += 1) {
    const { total } = rollDice(expr, rng);
    if (total < min) min = total;
    if (total > max) max = total;
    sum += total;
  }
  return { min, max, mean: round(sum / samples), exact: false, samples };
}

/** Chance (0–1) that an exact expression rolls at least `target`. Null if not exact. */
export function chanceAtLeast(expression, target) {
  const dist = exactDistribution(expression);
  if (!dist) return null;
  let p = 0;
  for (const [v, q] of dist) if (v >= target) p += q;
  return round(p, 4);
}
