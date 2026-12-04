// dk character …

import { createCharacterService } from '../../characters/service.js';
import { dispatch, needArg, noExtraArgs } from '../sub.js';
import { printList, printRecord, printJson, formatOf } from '../output.js';
import { requireOption, intOption } from '../../util/args.js';
import { parseAbilityList, ABILITIES, formatModifier } from '../../rules/abilities.js';
import { UsageError } from '../../util/errors.js';

export const name = 'character';
export const summary = 'create and manage player characters';
export const usage = [
  'dk character list [--campaign <id>] [--status active|retired|dead] [--class <id>] [--player <name>]',
  'dk character show <id>',
  'dk character create --name <name> --class <id> [--campaign <id>] [--player <name>] [--level N | --xp N] [--abilities str=15,…] [--hp N]',
  'dk character edit <id> [--name …] [--player …] [--notes …] [--abilities …] [--hp N] [--class <id>]',
  'dk character retire <id> [--dead]',
  'dk character remove <id> [--force]',
];
export const booleans = ['dead'];

const COLUMNS = [
  { key: 'id', title: 'Id' },
  { key: 'name', title: 'Name', max: 24 },
  { key: 'className', title: 'Class' },
  { key: 'level', title: 'Lvl', align: 'right' },
  { key: 'xp', title: 'XP', align: 'right' },
  { key: 'maxHp', title: 'HP', align: 'right' },
  { key: 'player', title: 'Player' },
  { key: 'status', title: 'Status' },
];

function abilitiesOption(options) {
  if (options.abilities === undefined) return undefined;
  const parsed = parseAbilityList(options.abilities);
  if (!parsed.ok) throw new UsageError(`--abilities: ${parsed.message}`);
  return parsed.abilities;
}

const subs = {
  list({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    const rows = createCharacterService(io.ctx).list({ campaignId: options.campaign, status: options.status, className: options.class, player: options.player });
    printList(io, options, COLUMNS, rows, { empty: 'no characters' });
  },
  show({ positionals, options }, io) {
    const c = createCharacterService(io.ctx).get(needArg(positionals, 'character id'));
    if (formatOf(options) === 'json') {
      printJson(io, c);
      return;
    }
    printRecord(io, options, [
      ['Id', c.id],
      ['Name', c.name],
      ['Campaign', c.campaignId],
      ['Player', c.player || '—'],
      ['Class', c.className],
      ['Level', c.level],
      ['XP', c.xpToNext === null ? `${c.xp} (max level)` : `${c.xp} (${c.xpToNext} to next level)`],
      ['Max HP', c.maxHp],
      ...ABILITIES.map((a) => [a.toUpperCase(), `${c.abilities[a]} (${formatModifier(c.modifiers[a])})`]),
      ['Status', c.status],
      ['Notes', c.notes || '—'],
    ], c);
  },
  create({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    const c = createCharacterService(io.ctx).create({
      name: requireOption(options, 'name'),
      className: requireOption(options, 'class', `one of ${io.ctx.classes.ids().join(', ')}`),
      campaignId: options.campaign,
      id: options.id,
      player: options.player,
      level: intOption(options, 'level', { min: 1, max: 20 }),
      xp: intOption(options, 'xp', { min: 0 }),
      maxHp: intOption(options, 'hp', { min: 1 }),
      abilities: abilitiesOption(options),
      notes: options.notes,
    });
    io.out(`created ${c.id}: ${c.name}, level ${c.level} ${c.className}, ${c.maxHp} HP (campaign ${c.campaignId})\n`);
  },
  edit({ positionals, options }, io) {
    const id = needArg(positionals, 'character id');
    const changes = {
      name: options.name,
      player: options.player,
      notes: options.notes,
      abilities: abilitiesOption(options),
      maxHp: intOption(options, 'hp', { min: 1 }),
      className: options.class,
    };
    for (const k of Object.keys(changes)) if (changes[k] === undefined) delete changes[k];
    if (!Object.keys(changes).length) {
      io.err('nothing to change\n');
      return 1;
    }
    const c = createCharacterService(io.ctx).update(id, changes);
    io.out(`updated ${c.id} (${c.maxHp} HP)\n`);
  },
  retire({ positionals, options }, io) {
    const id = needArg(positionals, 'character id');
    const c = createCharacterService(io.ctx).retire(id, { dead: Boolean(options.dead) });
    io.out(`${c.id} is now ${c.status}\n`);
  },
  remove({ positionals, options }, io) {
    const id = needArg(positionals, 'character id');
    createCharacterService(io.ctx).remove(id, { force: Boolean(options.force) });
    io.out(`removed ${id}\n`);
  },
};

export function run(args, io) {
  return dispatch(name, subs, args, io);
}
