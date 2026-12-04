// Rolling parsed dice expressions.
//
//   const result = rollDice('4d6kh3', createRng(7));
//   result.total        // 13
//   explainRoll(result) // "4d6kh3: [6, 5, 2, (1)] = 13"

import { parseDice, LIMITS } from './parse.js';
import { createRng } from './rng.js';

function rollOneDie(term, rng) {
  const sides = term.sides;
  const history = [];
  let value = rng.int(1, sides);
  if (term.reroll) {
    let guard = 0;
    while (value <= term.reroll.atOrBelow && guard < 100) {
      history.push(value);
      value = rng.int(1, sides);
      guard += 1;
      if (term.reroll.once) break;
    }
  }
  const die = { value, kept: true };
  if (history.length) die.rerolled = history;
  if (term.explode && value === sides) {
    const extra = [];
    let last = value;
    while (last === sides && extra.length < LIMITS.maxExplosions) {
      last = rng.int(1, sides);
      extra.push(last);
    }
    die.exploded = extra;
  }
  return die;
}

function dieTotal(die) {
  return die.value + (die.exploded ? die.exploded.reduce((a, b) => a + b, 0) : 0);
}

function applyKeep(dice, keep) {
  if (!keep) return;
  const order = dice
    .map((d, i) => ({ i, v: dieTotal(d) }))
    .sort((a, b) => (keep.which === 'highest' ? b.v - a.v : a.v - b.v) || a.i - b.i);
  const keepSet = new Set(order.slice(0, keep.n).map((o) => o.i));
  dice.forEach((d, i) => {
    d.kept = keepSet.has(i);
  });
}

function rollTerm(term, rng) {
  if (term.type === 'const') return { ...term, subtotal: term.sign * term.value };
  const dice = [];
  for (let i = 0; i < term.count; i += 1) dice.push(rollOneDie(term, rng));
  applyKeep(dice, term.keep);
  const sum = dice.filter((d) => d.kept).reduce((acc, d) => acc + dieTotal(d), 0);
  return { ...term, dice, subtotal: term.sign * sum };
}

/**
 * Roll an expression (string or parsed).
 * @param {string|object} expression
 * @param {object} [rng] from createRng; a random one if omitted
 */
export function rollDice(expression, rng = createRng()) {
  const expr = typeof expression === 'string' ? parseDice(expression) : expression;
  if (expr.advantage) {
    const first = expr.terms.map((t) => rollTerm(t, rng));
    const second = expr.terms.map((t) => rollTerm(t, rng));
    const a = first.reduce((s, t) => s + t.subtotal, 0);
    const b = second.reduce((s, t) => s + t.subtotal, 0);
    const useFirst = expr.advantage === 'adv' ? a >= b : a <= b;
    return {
      source: expr.source,
      advantage: expr.advantage,
      terms: useFirst ? first : second,
      other: { terms: useFirst ? second : first, total: useFirst ? b : a },
      total: useFirst ? a : b,
      natural: d20Natural(useFirst ? first : second),
    };
  }
  const terms = expr.terms.map((t) => rollTerm(t, rng));
  return {
    source: expr.source,
    advantage: null,
    terms,
    total: terms.reduce((s, t) => s + t.subtotal, 0),
    natural: d20Natural(terms),
  };
}

/** The raw d20 face when the expression is a single d20 (for crits), else null. */
function d20Natural(terms) {
  const dice = terms.filter((t) => t.type === 'dice');
  if (dice.length === 1 && dice[0].sides === 20 && dice[0].count === 1) return dice[0].dice[0].value;
  return null;
}

function describeDie(d) {
  let s = String(d.value);
  if (d.rerolled) s = `${d.rerolled.map((v) => `~${v}~`).join(' ')} ${s}`;
  if (d.exploded) s += `!${d.exploded.join('!')}`;
  return d.kept ? s : `(${s})`;
}

function describeTerms(terms) {
  return terms
    .map((t, i) => {
      const op = t.subtotal < 0 || t.sign < 0 ? '- ' : i === 0 ? '' : '+ ';
      if (t.type === 'const') return `${op}${t.value}`;
      return `${op}[${t.dice.map(describeDie).join(', ')}]`;
    })
    .join(' ');
}

/** Human-readable breakdown of a roll result. */
export function explainRoll(result) {
  let text = `${result.source}: ${describeTerms(result.terms)} = ${result.total}`;
  if (result.advantage) {
    text += ` (${result.advantage === 'adv' ? 'advantage' : 'disadvantage'}; other roll ${describeTerms(result.other.terms)} = ${result.other.total})`;
  }
  if (result.natural === 20) text += ' — natural 20';
  if (result.natural === 1) text += ' — natural 1';
  return text;
}

/** Roll the same expression n times. */
export function rollMany(expression, n, rng = createRng()) {
  const expr = typeof expression === 'string' ? parseDice(expression) : expression;
  const out = [];
  for (let i = 0; i < n; i += 1) out.push(rollDice(expr, rng));
  return out;
}
