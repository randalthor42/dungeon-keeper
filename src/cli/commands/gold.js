// dk gold …

import { createInventoryService } from '../../inventory/service.js';
import { dispatch, noExtraArgs } from '../sub.js';
import { printList } from '../output.js';
import { requireOption } from '../../util/args.js';
import { numberOption } from '../input.js';

export const name = 'gold';
export const summary = 'gold balances and the ledger';
export const usage = [
  'dk gold balance [--campaign <id>]',
  'dk gold add --amount N --reason <text> [--to <character-id>|party] [--session <id>] [--campaign <id>]',
  'dk gold spend --amount N --reason <text> [--from <character-id>|party] [--campaign <id>]',
  'dk gold ledger [--campaign <id>] [--character <id>|party]',
];

const subs = {
  balance({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    const rows = createInventoryService(io.ctx).summary(options.campaign);
    printList(io, options, [
      { key: 'name', title: 'Who' },
      { key: 'gold', title: 'Gold', align: 'right' },
      { key: 'items', title: 'Items', align: 'right' },
      { key: 'weight', title: 'Weight', align: 'right' },
    ], rows);
  },
  add({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    const { entry, balance } = createInventoryService(io.ctx).changeGold({
      campaignId: options.campaign,
      characterId: options.to === 'party' ? null : options.to,
      amount: numberOption(options, 'amount') ?? Number.NaN,
      reason: requireOption(options, 'reason'),
      sessionId: options.session,
    });
    io.out(`${entry.id}: +${entry.amount} to ${entry.characterId || 'party'} (balance ${balance})\n`);
  },
  spend({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    const amount = numberOption(options, 'amount') ?? Number.NaN;
    const { entry, balance } = createInventoryService(io.ctx).changeGold({
      campaignId: options.campaign,
      characterId: options.from === 'party' ? null : options.from,
      amount: -Math.abs(amount),
      reason: requireOption(options, 'reason'),
      sessionId: options.session,
    });
    io.out(`${entry.id}: ${entry.amount} from ${entry.characterId || 'party'} (balance ${balance})\n`);
  },
  ledger({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    const rows = createInventoryService(io.ctx)
      .ledger({ campaignId: options.campaign, characterId: options.character })
      .map((l) => ({ ...l, who: l.characterId || 'party', date: l.at.slice(0, 10) }));
    printList(io, options, [
      { key: 'id', title: 'Id' },
      { key: 'date', title: 'Date' },
      { key: 'who', title: 'Who' },
      { key: 'amount', title: 'Amount', align: 'right' },
      { key: 'reason', title: 'Reason', max: 40 },
      { key: 'sessionId', title: 'Session' },
    ], rows, { empty: 'no gold entries' });
  },
};

export function run(args, io) {
  return dispatch(name, subs, args, io);
}
