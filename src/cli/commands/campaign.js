// dk campaign …

import { createCampaignService } from '../../campaigns/service.js';
import { dispatch, needArg, noExtraArgs } from '../sub.js';
import { printList, printRecord, plural } from '../output.js';
import { requireOption } from '../../util/args.js';

export const name = 'campaign';
export const summary = 'create and manage campaigns';
export const usage = [
  'dk campaign list [--status active|paused|archived]',
  'dk campaign show <id>',
  'dk campaign create --name <name> [--id <id>] [--setting <text>] [--started <date>] [--levels <table>]',
  'dk campaign edit <id> [--name …] [--setting …] [--notes …] [--status …] [--levels …]',
  'dk campaign archive <id>',
  'dk campaign remove <id> [--force]',
];

const COLUMNS = [
  { key: 'id', title: 'Id' },
  { key: 'name', title: 'Name', max: 32 },
  { key: 'status', title: 'Status' },
  { key: 'levelTable', title: 'Levels' },
  { key: 'characters', title: 'Chars', align: 'right' },
  { key: 'sessions', title: 'Sessions', align: 'right' },
  { key: 'startedOn', title: 'Started' },
];

const subs = {
  list({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    printList(io, options, COLUMNS, createCampaignService(io.ctx).list({ status: options.status }), { empty: 'no campaigns yet (dk campaign create --name …)' });
  },
  show({ positionals, options }, io) {
    const c = createCampaignService(io.ctx).get(needArg(positionals, 'campaign id'));
    printRecord(io, options, [['Id', c.id], ['Name', c.name], ['Setting', c.setting || '—'], ['Status', c.status], ['Started', c.startedOn], ['Level table', c.levelTable], ['Notes', c.notes || '—']], c);
  },
  create({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    const c = createCampaignService(io.ctx).create({
      name: requireOption(options, 'name'),
      id: options.id,
      setting: options.setting,
      startedOn: options.started,
      levelTable: options.levels,
      notes: options.notes,
    });
    io.out(`created campaign ${c.id} ("${c.name}")\n`);
  },
  edit({ positionals, options }, io) {
    const id = needArg(positionals, 'campaign id');
    const changes = { name: options.name, setting: options.setting, notes: options.notes, status: options.status, levelTable: options.levels, startedOn: options.started };
    for (const k of Object.keys(changes)) if (changes[k] === undefined) delete changes[k];
    if (!Object.keys(changes).length) {
      io.err('nothing to change\n');
      return 1;
    }
    createCampaignService(io.ctx).update(id, changes);
    io.out(`updated campaign ${id}\n`);
  },
  archive({ positionals }, io) {
    const id = needArg(positionals, 'campaign id');
    createCampaignService(io.ctx).archive(id);
    io.out(`archived campaign ${id}\n`);
  },
  remove({ positionals, options }, io) {
    const id = needArg(positionals, 'campaign id');
    const res = createCampaignService(io.ctx).remove(id, { force: Boolean(options.force) });
    const r = res.removed;
    io.out(`removed campaign ${id} with ${plural(r.characters, 'character')}, ${plural(r.sessions, 'session')}, ${plural(r.encounters, 'encounter')}, ${plural(r.items, 'item')}\n`);
  },
};

export function run(args, io) {
  return dispatch(name, subs, args, io);
}
