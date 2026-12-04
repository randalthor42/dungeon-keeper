// dk rules … — the built-in classes and level tables.

import { dispatch, needArg, noExtraArgs } from '../sub.js';
import { printList, printJson, formatOf } from '../output.js';
import { renderPairs } from '../../util/table.js';
import { characterThresholds } from '../../encounters/difficulty.js';

export const name = 'rules';
export const summary = 'show classes, level tables and difficulty budgets';
export const usage = ['dk rules classes', 'dk rules levels [<table-id>]', 'dk rules budgets [--max-level N]'];

const subs = {
  classes({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    printList(io, options, [
      { key: 'id', title: 'Id' },
      { key: 'name', title: 'Name' },
      { key: 'hitDieText', title: 'Hit die' },
      { key: 'primaryText', title: 'Primary' },
      { key: 'role', title: 'Role' },
    ], io.ctx.classes.list().map((c) => ({ ...c, hitDieText: `d${c.hitDie}`, primaryText: c.primary.join(', ') })));
  },
  levels({ positionals, options }, io) {
    if (!positionals.length) {
      printList(io, options, [
        { key: 'id', title: 'Id' },
        { key: 'name', title: 'Name' },
        { key: 'max', title: 'Max level', align: 'right' },
      ], io.ctx.levels.list().map((t) => ({ ...t, max: t.thresholds.length })));
      return;
    }
    const t = io.ctx.levels.get(needArg(positionals, 'level table id'));
    if (formatOf(options) === 'json') {
      printJson(io, t);
      return;
    }
    io.out(renderPairs([['Table', `${t.name} (${t.id})`]]));
    t.thresholds.forEach((xp, i) => io.out(`  level ${String(i + 1).padStart(2)}: ${xp} XP\n`));
  },
  budgets({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    const max = Number(options['max-level'] || 10);
    const rows = [];
    for (let l = 1; l <= Math.min(Math.max(1, max), 20); l += 1) rows.push({ level: l, ...characterThresholds(l) });
    printList(io, options, [
      { key: 'level', title: 'Level', align: 'right' },
      { key: 'easy', title: 'Easy', align: 'right' },
      { key: 'medium', title: 'Medium', align: 'right' },
      { key: 'hard', title: 'Hard', align: 'right' },
      { key: 'deadly', title: 'Deadly', align: 'right' },
    ], rows);
  },
};

export function run(args, io) {
  return dispatch(name, subs, args, io);
}
