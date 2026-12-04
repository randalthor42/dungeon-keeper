// dk encounter …

import { createEncounterService, parseMonsterList } from '../../encounters/service.js';
import { dispatch, needArg, noExtraArgs } from '../sub.js';
import { printList, printJson, formatOf } from '../output.js';
import { renderTable, renderPairs } from '../../util/table.js';
import { requireOption, intOption } from '../../util/args.js';
import { splitList } from '../input.js';
import { ValidationError } from '../../util/errors.js';
import { formatModifier } from '../../rules/abilities.js';

export const name = 'encounter';
export const summary = 'plan encounters, rate their difficulty and roll initiative';
export const usage = [
  'dk encounter list [--campaign <id>] [--status planned|run|skipped]',
  'dk encounter show <id> [--party a,b,c]',
  'dk encounter rate --monsters vale-wolf:3,ash-hound [--campaign <id>] [--party a,b]',
  'dk encounter create --name <name> --monsters <id[:n],…> [--campaign <id>] [--location <text>] [--id <id>]',
  'dk encounter add <id> --monsters <id[:n],…>',
  'dk encounter drop <id> <monster-id> [--count N]',
  'dk encounter initiative <id> [--seed N] [--party a,b] [--grouped]',
  'dk encounter status <id> planned|run|skipped',
  'dk encounter remove <id>',
];
export const booleans = ['grouped'];

const LIST_COLUMNS = [
  { key: 'id', title: 'Id' },
  { key: 'name', title: 'Name', max: 28 },
  { key: 'foes', title: 'Monsters', max: 40 },
  { key: 'rating', title: 'Rating' },
  { key: 'xp', title: 'XP', align: 'right' },
  { key: 'status', title: 'Status' },
];

function monstersOption(options) {
  const { monsters, problems } = parseMonsterList(requireOption(options, 'monsters', 'e.g. vale-wolf:3,ash-hound'));
  if (problems.length) throw new ValidationError('bad --monsters list', problems);
  return monsters;
}

function printSummary(io, options, enc) {
  if (formatOf(options) === 'json') {
    printJson(io, enc);
    return;
  }
  const d = enc.difficulty;
  io.out(renderPairs([
    ['Encounter', enc.id === '(preview)' ? '(preview, not saved)' : `${enc.name} (${enc.id})`],
    ['Location', enc.location || undefined],
    ['Monsters', enc.groups.map((g) => `${g.count}× ${g.name} (CR ${g.challenge})`).join(', ')],
    ['Party', enc.party.length ? enc.party.map((p) => `${p.name} L${p.level}`).join(', ') : '(no active characters)'],
    ['Difficulty', d ? `${d.rating.toUpperCase()} — ${d.adjustedXp} adjusted XP (${d.baseXp} × ${d.factor})` : `unknown (missing monsters: ${enc.missingMonsters.join(', ')})`],
    ['Thresholds', d ? `easy ${d.thresholds.easy} · medium ${d.thresholds.medium} · hard ${d.thresholds.hard} · deadly ${d.thresholds.deadly}` : undefined],
    ['XP each', d ? d.xpPerCharacter : undefined],
    ['Status', enc.status],
  ]));
}

function printInitiative(io, options, enc) {
  if (formatOf(options) === 'json') {
    printJson(io, enc.initiative);
    return;
  }
  io.out(`Initiative for ${enc.name} (seed ${enc.initiative.seed}${enc.initiative.grouped ? ', grouped' : ''}):\n`);
  io.out(renderTable(
    [
      { key: 'position', title: '#', align: 'right' },
      { key: 'label', title: 'Combatant' },
      { key: 'kind', title: 'Kind' },
      { key: 'roll', title: 'd20', align: 'right' },
      { key: 'bonusText', title: 'Bonus', align: 'right' },
      { key: 'total', title: 'Total', align: 'right' },
    ],
    enc.initiative.order.map((c) => ({ ...c, bonusText: formatModifier(c.bonus) })),
  ));
}

const subs = {
  list({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    const rows = createEncounterService(io.ctx)
      .list({ campaignId: options.campaign, status: options.status })
      .map((e) => ({
        ...e,
        foes: e.groups.map((g) => `${g.count}× ${g.name}`).join(', '),
        rating: e.difficulty?.rating ?? '?',
        xp: e.difficulty?.baseXp ?? '',
      }));
    printList(io, options, LIST_COLUMNS, rows, { empty: 'no encounters' });
  },
  show({ positionals, options }, io) {
    const enc = createEncounterService(io.ctx).get(needArg(positionals, 'encounter id'), { partyIds: splitList(options.party) });
    printSummary(io, options, enc);
    if (enc.initiative && formatOf(options) !== 'json') printInitiative(io, options, enc);
  },
  rate({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    const enc = createEncounterService(io.ctx).preview({ campaignId: options.campaign, monsters: monstersOption(options), partyIds: splitList(options.party) });
    printSummary(io, options, enc);
  },
  create({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    const enc = createEncounterService(io.ctx).create({
      name: requireOption(options, 'name'),
      id: options.id,
      campaignId: options.campaign,
      location: options.location,
      monsters: monstersOption(options),
      notes: options.notes,
    });
    io.out(`created encounter ${enc.id}: ${enc.difficulty ? enc.difficulty.rating : 'unrated'} for ${enc.party.length} character(s)\n`);
  },
  add({ positionals, options }, io) {
    const enc = createEncounterService(io.ctx).addMonsters(needArg(positionals, 'encounter id'), monstersOption(options));
    io.out(`${enc.id}: ${enc.groups.map((g) => `${g.count}× ${g.name}`).join(', ')} — now ${enc.difficulty?.rating ?? 'unrated'}\n`);
  },
  drop({ positionals, options }, io) {
    const [id, monsterId] = positionals;
    needArg(positionals, 'encounter id');
    if (!monsterId) throw new ValidationError('missing monster id', [{ path: 'monster', message: 'required' }]);
    const enc = createEncounterService(io.ctx).removeMonster(id, monsterId, intOption(options, 'count', { min: 1 }));
    io.out(`${enc.id}: ${enc.groups.map((g) => `${g.count}× ${g.name}`).join(', ')} — now ${enc.difficulty?.rating ?? 'unrated'}\n`);
  },
  initiative({ positionals, options }, io) {
    const seed = options.seed === undefined ? undefined : intOption(options, 'seed', { min: 0 });
    const enc = createEncounterService(io.ctx).rollInitiative(needArg(positionals, 'encounter id'), {
      seed,
      partyIds: splitList(options.party),
      grouped: Boolean(options.grouped),
    });
    printInitiative(io, options, enc);
  },
  status({ positionals }, io) {
    const [id, status] = positionals;
    needArg(positionals, 'encounter id');
    const enc = createEncounterService(io.ctx).setStatus(id, status);
    io.out(`${enc.id} is now ${enc.status}\n`);
  },
  remove({ positionals }, io) {
    const id = needArg(positionals, 'encounter id');
    createEncounterService(io.ctx).remove(id);
    io.out(`removed encounter ${id}\n`);
  },
};

export function run(args, io) {
  return dispatch(name, subs, args, io);
}
