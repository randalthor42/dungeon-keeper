// dk item …

import { createInventoryService, ITEM_KINDS } from '../../inventory/service.js';
import { dispatch, needArg, noExtraArgs } from '../sub.js';
import { printList, printRecord } from '../output.js';
import { requireOption, intOption } from '../../util/args.js';
import { numberOption } from '../input.js';

export const name = 'item';
export const summary = 'track items carried by characters or the party';
export const usage = [
  'dk item list [--campaign <id>] [--holder <character-id>|party] [--kind <kind>]',
  'dk item show <id>',
  `dk item add --name <name> --kind ${ITEM_KINDS.join('|')} [--holder <character-id>] [--value N] [--weight N] [--quantity N] [--campaign <id>]`,
  'dk item give <id> <character-id|party> [--quantity N]',
  'dk item remove <id> [--quantity N]',
];

const COLUMNS = [
  { key: 'id', title: 'Id' },
  { key: 'name', title: 'Name', max: 28 },
  { key: 'kind', title: 'Kind' },
  { key: 'quantity', title: 'Qty', align: 'right' },
  { key: 'value', title: 'Value', align: 'right' },
  { key: 'weight', title: 'Wt', align: 'right' },
  { key: 'holderText', title: 'Holder' },
];

const subs = {
  list({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    const rows = createInventoryService(io.ctx)
      .listItems({ campaignId: options.campaign, holder: options.holder, kind: options.kind })
      .map((i) => ({ ...i, holderText: i.holder || 'party' }));
    printList(io, options, COLUMNS, rows, { empty: 'no items' });
  },
  show({ positionals, options }, io) {
    const i = createInventoryService(io.ctx).getItem(needArg(positionals, 'item id'));
    printRecord(io, options, [['Id', i.id], ['Name', i.name], ['Kind', i.kind], ['Quantity', i.quantity], ['Value', `${i.value} gp`], ['Weight', i.weight], ['Holder', i.holder || 'party'], ['Notes', i.notes || '—']], i);
  },
  add({ positionals, options }, io) {
    noExtraArgs(positionals, 0);
    const i = createInventoryService(io.ctx).addItem({
      name: requireOption(options, 'name'),
      kind: requireOption(options, 'kind', ITEM_KINDS.join('|')),
      campaignId: options.campaign,
      holder: options.holder,
      value: numberOption(options, 'value'),
      weight: numberOption(options, 'weight'),
      quantity: intOption(options, 'quantity', { min: 1 }),
      notes: options.notes,
    });
    io.out(`added ${i.id} (${i.quantity}× ${i.name}) to ${i.holder || 'the party'}\n`);
  },
  give({ positionals, options }, io) {
    const [id, to] = positionals;
    needArg(positionals, 'item id');
    needArg(positionals.slice(1), 'who gets it (character id or "party")');
    const i = createInventoryService(io.ctx).giveItem(id, to, { quantity: intOption(options, 'quantity', { min: 1 }) });
    io.out(`${i.quantity}× ${i.name} now held by ${i.holder || 'the party'}\n`);
  },
  remove({ positionals, options }, io) {
    const id = needArg(positionals, 'item id');
    createInventoryService(io.ctx).removeItem(id, { quantity: intOption(options, 'quantity', { min: 1 }) });
    io.out(`removed ${id}\n`);
  },
};

export function run(args, io) {
  return dispatch(name, subs, args, io);
}
