// Dice expression parser.
//
// Grammar (spaces allowed between terms, case-insensitive):
//   expr     := term (('+' | '-') term)* [' adv' | ' dis']
//   term     := dice | integer
//   dice     := [count] 'd' (sides | '%') modifier*
//   modifier := 'kh' n | 'kl' n | 'dh' n | 'dl' n    keep/drop highest/lowest
//             | 'r' n | 'ro' n                        reroll results <= n (always / once)
//             | '!'                                   exploding: max result rolls again
//
// Examples: "2d6+3", "4d6kh3", "1d20 adv", "d%", "3d8!-1", "2d10r1"

import { ProblemList, ValidationError } from '../util/errors.js';

export const LIMITS = Object.freeze({
  maxDice: 100,
  maxSides: 1000,
  maxTerms: 20,
  maxExplosions: 50,
  maxConstant: 10000,
});

export const STANDARD_DICE = Object.freeze([4, 6, 8, 10, 12, 20, 100]);

class Cursor {
  constructor(text) {
    this.text = text;
    this.pos = 0;
  }

  peek() {
    return this.text[this.pos];
  }

  eat(ch) {
    if (this.text[this.pos] === ch) {
      this.pos += 1;
      return true;
    }
    return false;
  }

  eatWord(word) {
    if (this.text.startsWith(word, this.pos)) {
      this.pos += word.length;
      return true;
    }
    return false;
  }

  int() {
    const start = this.pos;
    while (this.pos < this.text.length && /[0-9]/.test(this.text[this.pos])) this.pos += 1;
    if (start === this.pos) return null;
    return Number(this.text.slice(start, this.pos));
  }

  skipSpaces() {
    while (this.text[this.pos] === ' ' || this.text[this.pos] === '\t') this.pos += 1;
  }

  get done() {
    return this.pos >= this.text.length;
  }
}

function parseModifiers(cur, term, problems, at) {
  for (;;) {
    const before = cur.pos;
    if (cur.eatWord('kh') || cur.eatWord('kl') || cur.eatWord('dh') || cur.eatWord('dl')) {
      const code = cur.text.slice(before, before + 2);
      const n = cur.int();
      if (n === null) {
        problems.add(at, `"${code}" needs a number, e.g. ${code}1`);
        return;
      }
      if (term.keep) {
        problems.add(at, 'only one keep/drop modifier per dice term');
        continue;
      }
      const mode = code[0] === 'k' ? 'keep' : 'drop';
      const which = code[1] === 'h' ? 'highest' : 'lowest';
      term.keep = mode === 'keep' ? { which, n } : { which: which === 'highest' ? 'lowest' : 'highest', n: term.count - n, dropped: n };
      if (n > term.count) problems.add(at, `cannot ${mode} ${n} of ${term.count} dice`);
      if (mode === 'keep' && n === 0) problems.add(at, 'keeping 0 dice makes no sense');
      continue;
    }
    if (cur.eatWord('ro') || cur.eat('r')) {
      const once = cur.text.slice(before, before + 2) === 'ro';
      const n = cur.int();
      if (n === null) {
        problems.add(at, `"${once ? 'ro' : 'r'}" needs a number, e.g. r1`);
        return;
      }
      if (term.reroll) problems.add(at, 'only one reroll modifier per dice term');
      term.reroll = { atOrBelow: n, once };
      if (n >= term.sides) problems.add(at, `rerolling ${n} or less on a d${term.sides} would never stop`);
      continue;
    }
    if (cur.eat('!')) {
      if (term.explode) problems.add(at, '"!" given twice');
      term.explode = true;
      if (term.sides === 1) problems.add(at, 'a d1 cannot explode');
      continue;
    }
    return;
  }
}

/**
 * Parse a dice expression.
 * @param {string} input
 * @returns {{ source: string, terms: object[], advantage: null|'adv'|'dis' }}
 * @throws ValidationError listing every problem
 */
export function parseDice(input) {
  const problems = new ProblemList();
  if (typeof input !== 'string' || input.trim() === '') {
    throw new ValidationError('empty dice expression', [{ path: '', message: 'give an expression like 2d6+3' }]);
  }
  let text = input.trim().toLowerCase();
  let advantage = null;
  const advMatch = /\s+(adv|advantage|dis|disadvantage)$/.exec(text);
  if (advMatch) {
    advantage = advMatch[1].startsWith('adv') ? 'adv' : 'dis';
    text = text.slice(0, advMatch.index);
  }
  const cur = new Cursor(text);
  const terms = [];
  let sign = 1;
  let expectTerm = true;

  cur.skipSpaces();
  if (cur.eat('-')) sign = -1;
  else cur.eat('+');

  while (!cur.done) {
    cur.skipSpaces();
    const at = `at ${cur.pos + 1}`;
    if (!expectTerm) {
      if (cur.eat('+')) sign = 1;
      else if (cur.eat('-')) sign = -1;
      else {
        problems.add(at, `unexpected "${cur.peek()}"`);
        break;
      }
      expectTerm = true;
      cur.skipSpaces();
      continue;
    }
    const count = cur.int();
    if (cur.eat('d')) {
      let sides;
      if (cur.eat('%')) sides = 100;
      else sides = cur.int();
      if (sides === null) {
        problems.add(at, 'dice need a number of sides, e.g. d6');
        break;
      }
      const term = { type: 'dice', sign, count: count ?? 1, sides };
      if (term.count < 1) problems.add(at, 'roll at least one die');
      if (term.count > LIMITS.maxDice) problems.add(at, `at most ${LIMITS.maxDice} dice per term`);
      if (sides < 1) problems.add(at, 'a die needs at least 1 side');
      if (sides > LIMITS.maxSides) problems.add(at, `at most ${LIMITS.maxSides} sides`);
      parseModifiers(cur, term, problems, at);
      terms.push(term);
    } else if (count !== null) {
      if (count > LIMITS.maxConstant) problems.add(at, `constant ${count} is larger than ${LIMITS.maxConstant}`);
      terms.push({ type: 'const', sign, value: count });
    } else {
      problems.add(at, cur.done ? 'expression ends after an operator' : `unexpected "${cur.peek()}"`);
      break;
    }
    expectTerm = false;
    cur.skipSpaces();
  }
  if (expectTerm && terms.length && problems.ok) problems.add('', 'expression ends after an operator');
  if (!terms.length && problems.ok) problems.add('', 'no dice or numbers found');
  if (terms.length > LIMITS.maxTerms) problems.add('', `at most ${LIMITS.maxTerms} terms`);
  if (advantage) {
    const dice = terms.filter((t) => t.type === 'dice');
    if (dice.length !== 1 || dice[0].count !== 1 || dice[0].sides !== 20 || dice[0].keep) {
      problems.add('', `${advantage} only works with a single d20, e.g. "1d20+5 ${advantage}"`);
    }
  }
  problems.throwIfAny(`bad dice expression "${input}"`);
  return { source: input.trim(), terms, advantage };
}

/** Parse without throwing. */
export function tryParseDice(input) {
  try {
    return { ok: true, expr: parseDice(input) };
  } catch (err) {
    if (err instanceof ValidationError) return { ok: false, problems: err.problems };
    throw err;
  }
}

/** Write a parsed expression back as canonical text: "2d6+3", "4d6kh3". */
export function formatDice(expr) {
  let out = '';
  expr.terms.forEach((t, i) => {
    const op = t.sign < 0 ? '-' : i === 0 ? '' : '+';
    if (t.type === 'const') {
      out += `${op}${t.value}`;
      return;
    }
    let s = `${t.count}d${t.sides}`;
    if (t.keep) s += t.keep.dropped !== undefined ? `d${t.keep.which === 'highest' ? 'l' : 'h'}${t.keep.dropped}` : `k${t.keep.which[0]}${t.keep.n}`;
    if (t.reroll) s += `${t.reroll.once ? 'ro' : 'r'}${t.reroll.atOrBelow}`;
    if (t.explode) s += '!';
    out += `${op}${s}`;
  });
  if (expr.advantage) out += ` ${expr.advantage}`;
  return out;
}
