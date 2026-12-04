// dk roll <expression> — roll dice, no store needed.

import { rollDice, explainRoll, diceStats, createRng, parseDice } from '../../dice/index.js';
import { intOption } from '../../util/args.js';
import { printJson, formatOf } from '../output.js';
import { UsageError } from '../../util/errors.js';

export const name = 'roll';
export const summary = 'roll dice: 2d6+3, 4d6kh3, 1d20+5 adv, 3d8!, 2d10r1';
export const usage = ['dk roll <expression> [--times N] [--seed N] [--stats]'];
export const booleans = ['stats'];

export function run({ positionals, options }, io) {
  if (!positionals.length) throw new UsageError('give a dice expression, e.g. dk roll 2d6+3');
  const text = positionals.join(' ');
  const expr = parseDice(text);
  if (options.stats) {
    const s = diceStats(expr);
    if (formatOf(options) === 'json') printJson(io, { expression: expr.source, ...s });
    else io.out(`${expr.source}: min ${s.min}, max ${s.max}, average ${s.mean}${s.exact ? '' : ` (estimated from ${s.samples} rolls)`}\n`);
    return;
  }
  const times = intOption(options, 'times', { min: 1, max: 100 }) ?? 1;
  const seed = options.seed === undefined ? undefined : intOption(options, 'seed', { min: 0 });
  const rng = createRng(seed);
  const results = [];
  for (let i = 0; i < times; i += 1) results.push(rollDice(expr, rng));
  if (formatOf(options) === 'json') {
    printJson(io, { seed: rng.seed, results });
    return;
  }
  for (const r of results) io.out(`${explainRoll(r)}\n`);
  if (times > 1) io.out(`total of ${times} rolls: ${results.reduce((n, r) => n + r.total, 0)}\n`);
}
