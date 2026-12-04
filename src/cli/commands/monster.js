// dk monster …

import { createMonsterService } from '../../monsters/service.js';
import { dispatch, needArg, noExtraArgs } from '../sub.js';
import { printList, printJson, formatOf } from '../output.js';
import { renderPairs } from '../../util/table.js';
import { readInputFile } from '../input.js';
import { parseJson } from '../../util/json.js';
import { ABILITIES, modifier, formatModifier } from '../../rules/abilities.js';
import { ValidationError } from '../../util/errors.js';

export const name = 'monster';
export const summary = 'browse the bestiary and manage custom monsters';
export const usage = [
  'dk monster list [--type <type>] [--tag <tag>] [--min-cr <cr>] [--max-cr <cr>] [--search <text>]',
  'dk monster show <id>',
  'dk monster add <file.json> [--replace]',
  'dk monster remove <id>',
];
export const booleans = ['replace'];

const COLUMNS = [
  { key: 'id', title: 'Id' },
  { key: 'name', title: 'Name' },
  { key: 'challenge', title: 'CR', align: 'right' },
  { key: 'xp', title: 'XP', align: 'right' },
  { key: 'armor', title: 'AC', align: 'right' },
  { key: 'averageHp', title: 'HP', align: 'right' },
  { key: 'type', title: 'Type' },
  { key: 'source', title: 'Source' },
];

const subs = {
  list({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    const rows = createMonsterService(io.ctx).list({
      type: options.type,
      tag: options.tag,
      minChallenge: options['min-cr'],
      maxChallenge: options['max-cr'],
      search: options.search,
    });
    printList(io, options, COLUMNS, rows, { empty: 'no monsters match' });
  },
  show({ positionals, options }, io) {
    const m = createMonsterService(io.ctx).get(needArg(positionals, 'monster id'));
    if (formatOf(options) === 'json') {
      printJson(io, m);
      return;
    }
    io.out(renderPairs([
      ['Name', `${m.name} (${m.id}, ${m.source})`],
      ['Kind', `${m.size} ${m.type}`],
      ['Challenge', `${m.challenge} (${m.xp} XP)`],
      ['Armor', m.armor],
      ['HP', `${m.averageHp} (${m.hp})`],
      ['Speed', `${m.speed} ft`],
      ['Abilities', ABILITIES.map((a) => `${a.toUpperCase()} ${m.abilities[a]} (${formatModifier(modifier(m.abilities[a]))})`).join('  ')],
      ['Tags', m.tags.length ? m.tags.join(', ') : '—'],
    ]));
    if (m.attacks.length) {
      io.out('Attacks:\n');
      for (const a of m.attacks) io.out(`  ${a.name}: ${formatModifier(a.bonus)} to hit, ${a.damage} ${a.type}\n`);
    }
    for (const t of m.traits) io.out(`  • ${t}\n`);
  },
  add({ positionals, options }, io) {
    const file = needArg(positionals, 'monster JSON file');
    const parsed = parseJson(readInputFile(file, io), file);
    if (!parsed.ok) throw new ValidationError(parsed.message, [{ path: '', message: parsed.message }]);
    const { monster, replaced } = createMonsterService(io.ctx).add(parsed.value, { replace: Boolean(options.replace) });
    io.out(`${replaced ? 'replaced' : 'added'} custom monster ${monster.id} (CR ${monster.challenge}, ${monster.xp} XP)\n`);
  },
  remove({ positionals }, io) {
    const id = needArg(positionals, 'monster id');
    createMonsterService(io.ctx).remove(id);
    io.out(`removed custom monster ${id}\n`);
  },
};

export function run(args, io) {
  return dispatch(name, subs, args, io);
}
