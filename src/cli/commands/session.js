// dk session …

import { createSessionService } from '../../sessions/service.js';
import { buildRecap } from '../../sessions/recap.js';
import { dispatch, needArg, noExtraArgs } from '../sub.js';
import { printList, printJson, formatOf } from '../output.js';
import { renderPairs } from '../../util/table.js';
import { requireOption, intOption } from '../../util/args.js';
import { splitList } from '../input.js';

export const name = 'session';
export const summary = 'log play sessions, award XP and close them';
export const usage = [
  'dk session list [--campaign <id>]',
  'dk session show <id>',
  'dk session create [--campaign <id>] [--date YYYY-MM-DD] [--title <text>] [--number N] [--attendees a,b,c]',
  'dk session attendees <id> a,b,c',
  'dk session encounter <id> <encounter-id> [--no-award]',
  'dk session xp <id> --amount N --reason <text> [--to a,b] [--split]',
  'dk session close <id>',
  'dk session reopen <id>',
  'dk session edit <id> [--title …] [--date …] [--notes …]',
  'dk session recap <id>',
  'dk session remove <id>',
];
export const booleans = ['split', 'award'];

const COLUMNS = [
  { key: 'id', title: 'Id' },
  { key: 'number', title: '#', align: 'right' },
  { key: 'date', title: 'Date' },
  { key: 'title', title: 'Title', max: 32 },
  { key: 'players', title: 'Party', align: 'right' },
  { key: 'xp', title: 'XP', align: 'right' },
  { key: 'state', title: 'State' },
];

const subs = {
  list({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    const rows = createSessionService(io.ctx)
      .list({ campaignId: options.campaign })
      .map((s) => ({ ...s, players: s.attendees.length, xp: s.xpAwards.reduce((n, x) => n + x.xp, 0), state: s.closed ? 'closed' : 'open' }));
    printList(io, options, COLUMNS, rows, { empty: 'no sessions' });
  },
  show({ positionals, options }, io) {
    const s = createSessionService(io.ctx).get(needArg(positionals, 'session id'));
    if (formatOf(options) === 'json') {
      printJson(io, s);
      return;
    }
    io.out(renderPairs([
      ['Session', `${s.title} (${s.id})`],
      ['Date', s.date],
      ['State', s.closed ? 'closed' : 'open'],
      ['Party', s.attendeeNames.join(', ') || '—'],
      ['Encounters', s.encounterIds.join(', ') || '—'],
      ['XP awarded', s.totalXp],
      ['Level-ups', s.levelUps.length ? s.levelUps.map((l) => `${l.characterId} ${l.from}→${l.to}`).join(', ') : '—'],
    ]));
    for (const x of s.xpAwards) io.out(`  ${x.characterId}: ${x.xp > 0 ? '+' : ''}${x.xp} (${x.reason})\n`);
  },
  create({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    const s = createSessionService(io.ctx).create({
      campaignId: options.campaign,
      date: options.date,
      title: options.title,
      number: intOption(options, 'number', { min: 1 }),
      attendees: options.attendees === undefined ? undefined : splitList(options.attendees),
      notes: options.notes,
    });
    io.out(`created session ${s.id} (${s.attendees.length} attending)\n`);
  },
  attendees({ positionals }, io) {
    const [id, list] = positionals;
    needArg(positionals, 'session id');
    const s = createSessionService(io.ctx).setAttendees(id, splitList(list));
    io.out(`${s.id}: ${s.attendees.join(', ') || '(nobody)'}\n`);
  },
  encounter({ positionals, options }, io) {
    const [id, encounterId] = positionals;
    needArg(positionals, 'session id');
    needArg(positionals.slice(1), 'encounter id');
    const s = createSessionService(io.ctx).addEncounter(id, encounterId, { awardXp: options.award !== false });
    io.out(`${s.id}: added ${encounterId}; XP so far ${s.xpAwards.reduce((n, x) => n + x.xp, 0)}\n`);
  },
  xp({ positionals, options }, io) {
    const id = needArg(positionals, 'session id');
    const s = createSessionService(io.ctx).awardXp(id, {
      amount: intOption(options, 'amount') ?? Number.NaN,
      reason: requireOption(options, 'reason'),
      to: splitList(options.to),
      split: Boolean(options.split),
    });
    io.out(`${s.id}: XP so far ${s.xpAwards.reduce((n, x) => n + x.xp, 0)}\n`);
  },
  close({ positionals }, io) {
    const s = createSessionService(io.ctx).close(needArg(positionals, 'session id'));
    io.out(`closed ${s.id}\n`);
    for (const l of s.levelUps) io.out(`  ${l.characterId}: level ${l.from} → ${l.to}\n`);
  },
  reopen({ positionals }, io) {
    const s = createSessionService(io.ctx).reopen(needArg(positionals, 'session id'));
    io.out(`reopened ${s.id}; its XP was taken back\n`);
  },
  edit({ positionals, options }, io) {
    const id = needArg(positionals, 'session id');
    const changes = { title: options.title, date: options.date, notes: options.notes };
    for (const k of Object.keys(changes)) if (changes[k] === undefined) delete changes[k];
    if (!Object.keys(changes).length) {
      io.err('nothing to change\n');
      return 1;
    }
    createSessionService(io.ctx).update(id, changes);
    io.out(`updated ${id}\n`);
  },
  recap({ positionals }, io) {
    const id = needArg(positionals, 'session id');
    createSessionService(io.ctx).get(id);
    const store = io.ctx.store.read();
    const registry = io.ctx.monsters(store);
    io.out(buildRecap(store, id, { monsterName: (m) => (registry.has(m) ? registry.get(m).name : m) }));
  },
  remove({ positionals }, io) {
    const id = needArg(positionals, 'session id');
    createSessionService(io.ctx).remove(id);
    io.out(`removed ${id}\n`);
  },
};

export function run(args, io) {
  return dispatch(name, subs, args, io);
}
