// Items and gold. Kept small: items belong to a character or to the party
// (holder null), gold moves through ledger entries so every change has a
// reason. Loot tables and splitting treasure are not part of the base app.
//
// item:   { id, campaignId, name, kind, value, weight, quantity, holder, notes, createdAt }
// ledger: { id, campaignId, characterId, amount, reason, sessionId, at }

import { ProblemList, ConflictError, ValidationError } from '../util/errors.js';
import { uniqueId } from '../util/ids.js';
import { findCampaign, findInCampaign, resolveCampaignId, idsOf } from '../services/lookup.js';

export const ITEM_KINDS = Object.freeze(['weapon', 'armor', 'potion', 'scroll', 'tool', 'gear', 'treasure', 'quest']);
export const MAX_GOLD_CHANGE = 1_000_000;

export function itemProblems(input, { partial = false } = {}) {
  const problems = [];
  const has = (k) => !partial || (k in input && input[k] !== undefined);
  if (has('name') && (typeof input.name !== 'string' || !input.name.trim())) problems.push({ path: 'name', message: 'required' });
  if (has('kind') && !ITEM_KINDS.includes(input.kind)) problems.push({ path: 'kind', message: `must be one of ${ITEM_KINDS.join(', ')}` });
  if ('value' in input && input.value !== undefined && (typeof input.value !== 'number' || !Number.isFinite(input.value) || input.value < 0)) problems.push({ path: 'value', message: 'must be a number ≥ 0 (gold)' });
  if ('weight' in input && input.weight !== undefined && (typeof input.weight !== 'number' || !Number.isFinite(input.weight) || input.weight < 0)) problems.push({ path: 'weight', message: 'must be a number ≥ 0' });
  if ('quantity' in input && input.quantity !== undefined && (!Number.isInteger(input.quantity) || input.quantity < 1)) problems.push({ path: 'quantity', message: 'must be a whole number ≥ 1' });
  return problems;
}

/** Gold balance per character (and the party, key null) from ledger entries. */
export function balances(ledger, campaignId) {
  const out = new Map();
  for (const l of ledger) {
    if (campaignId && l.campaignId !== campaignId) continue;
    out.set(l.characterId, (out.get(l.characterId) || 0) + l.amount);
  }
  return out;
}

export function createInventoryService(ctx) {
  function checkHolder(store, campaignId, holder) {
    if (holder === null || holder === undefined || holder === 'party') return null;
    findInCampaign(store, 'characters', holder, campaignId, 'character');
    return holder;
  }

  return {
    listItems({ campaignId, holder, kind } = {}) {
      const store = ctx.store.read();
      let out = store.items;
      if (campaignId) out = out.filter((i) => i.campaignId === campaignId);
      if (holder === 'party') out = out.filter((i) => i.holder === null);
      else if (holder) out = out.filter((i) => i.holder === holder);
      if (kind) out = out.filter((i) => i.kind === kind);
      return [...out].sort((a, b) => a.name.localeCompare(b.name));
    },

    getItem(id) {
      return findInCampaign(ctx.store.read(), 'items', id, null, 'item');
    },

    addItem(input) {
      const problems = new ProblemList();
      for (const p of itemProblems(input)) problems.add(p.path, p.message);
      problems.throwIfAny('cannot add item');
      return ctx.store.update((store) => {
        const campaignId = resolveCampaignId(store, input.campaignId);
        const holder = checkHolder(store, campaignId, input.holder);
        const item = {
          id: uniqueId(input.name, idsOf(store, 'items')),
          campaignId,
          name: input.name.trim(),
          kind: input.kind,
          value: input.value ?? 0,
          weight: input.weight ?? 0,
          quantity: input.quantity ?? 1,
          holder,
          notes: input.notes || '',
          createdAt: ctx.clock.iso(),
        };
        store.items.push(item);
        return item;
      });
    },

    /** Hand an item (or part of a stack) to someone else. */
    giveItem(id, to, { quantity } = {}) {
      return ctx.store.update((store) => {
        const item = findInCampaign(store, 'items', id, null, 'item');
        const holder = checkHolder(store, item.campaignId, to);
        if (holder === item.holder) throw new ConflictError(`"${item.name}" is already held by ${holder || 'the party'}`);
        const n = quantity ?? item.quantity;
        if (!Number.isInteger(n) || n < 1 || n > item.quantity) throw new ValidationError(`quantity must be 1–${item.quantity}`, [{ path: 'quantity', message: 'out of range' }]);
        if (n === item.quantity) {
          item.holder = holder;
          return item;
        }
        item.quantity -= n;
        const split = { ...item, id: uniqueId(item.name, idsOf(store, 'items')), quantity: n, holder, createdAt: ctx.clock.iso() };
        store.items.push(split);
        return split;
      });
    },

    removeItem(id, { quantity } = {}) {
      return ctx.store.update((store) => {
        const item = findInCampaign(store, 'items', id, null, 'item');
        if (quantity !== undefined && quantity < item.quantity) {
          item.quantity -= quantity;
          return item;
        }
        store.items = store.items.filter((i) => i.id !== id);
        return { id, removed: true };
      });
    },

    /** Add (positive) or spend (negative) gold. characterId null = party fund. */
    changeGold({ campaignId, characterId = null, amount, reason, sessionId = null }) {
      if (typeof amount !== 'number' || !Number.isFinite(amount) || amount === 0 || Math.abs(amount) > MAX_GOLD_CHANGE) {
        throw new ValidationError(`amount must be a non-zero number up to ${MAX_GOLD_CHANGE}`, [{ path: 'amount', message: 'bad amount' }]);
      }
      if (Math.round(amount * 100) !== amount * 100) throw new ValidationError('amount has more than 2 decimals', [{ path: 'amount', message: 'too precise' }]);
      if (typeof reason !== 'string' || !reason.trim()) throw new ValidationError('give a reason', [{ path: 'reason', message: 'required' }]);
      return ctx.store.update((store) => {
        const cid = resolveCampaignId(store, campaignId);
        const who = checkHolder(store, cid, characterId);
        if (sessionId) findInCampaign(store, 'sessions', sessionId, cid, 'session');
        const balance = balances(store.ledger, cid).get(who) || 0;
        if (balance + amount < 0) throw new ConflictError(`${who || 'the party'} has ${balance} gold; cannot spend ${-amount}`);
        const lastNumber = store.ledger.reduce((n, l) => {
          const m = /^g(\d+)$/.exec(l.id);
          return m ? Math.max(n, Number(m[1])) : n;
        }, 0);
        const entry = {
          id: `g${String(lastNumber + 1).padStart(4, '0')}`,
          campaignId: cid,
          characterId: who,
          amount,
          reason: reason.trim(),
          sessionId,
          at: ctx.clock.iso(),
        };
        store.ledger.push(entry);
        return { entry, balance: balance + amount };
      });
    },

    /** Balances and item counts for everyone in a campaign. */
    summary(campaignId) {
      const store = ctx.store.read();
      const cid = resolveCampaignId(store, campaignId);
      findCampaign(store, cid);
      const bal = balances(store.ledger, cid);
      const rows = store.characters
        .filter((c) => c.campaignId === cid)
        .map((c) => {
          const items = store.items.filter((i) => i.holder === c.id);
          return {
            id: c.id,
            name: c.name,
            gold: bal.get(c.id) || 0,
            items: items.reduce((n, i) => n + i.quantity, 0),
            weight: items.reduce((n, i) => n + i.weight * i.quantity, 0),
          };
        });
      const partyItems = store.items.filter((i) => i.campaignId === cid && i.holder === null);
      rows.push({
        id: 'party',
        name: '(party fund)',
        gold: bal.get(null) || 0,
        items: partyItems.reduce((n, i) => n + i.quantity, 0),
        weight: partyItems.reduce((n, i) => n + i.weight * i.quantity, 0),
      });
      return rows;
    },

    ledger({ campaignId, characterId } = {}) {
      const store = ctx.store.read();
      let out = store.ledger;
      if (campaignId) out = out.filter((l) => l.campaignId === campaignId);
      if (characterId) out = out.filter((l) => l.characterId === (characterId === 'party' ? null : characterId));
      return out;
    },
  };
}
