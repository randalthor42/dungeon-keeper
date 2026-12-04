import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemProblems, balances } from '../../src/inventory/service.js';
import { smallParty } from '../helpers/context.js';

test('itemProblems', () => {
  assert.deepEqual(itemProblems({ name: 'Rope', kind: 'gear' }), []);
  const paths = itemProblems({ name: '', kind: 'sword', value: -1, weight: 'heavy', quantity: 0 }).map((p) => p.path);
  assert.deepEqual(paths, ['name', 'kind', 'value', 'weight', 'quantity']);
});

test('add items to a character or the party', () => {
  const { services, ids } = smallParty();
  const rope = services.inventory.addItem({ name: 'Rope', kind: 'gear', holder: ids[0], weight: 10 });
  const gem = services.inventory.addItem({ name: 'Ember opal', kind: 'treasure', value: 250 });
  assert.equal(rope.holder, ids[0]);
  assert.equal(gem.holder, null);
  assert.equal(services.inventory.listItems({ holder: 'party' }).length, 1);
  assert.throws(() => services.inventory.addItem({ name: 'X', kind: 'gear', holder: 'ghost' }), /not found/);
});

test('give a whole stack or split it', () => {
  const { services, ids } = smallParty();
  const potions = services.inventory.addItem({ name: 'Healing draught', kind: 'potion', quantity: 3 });
  const split = services.inventory.giveItem(potions.id, ids[0], { quantity: 1 });
  assert.notEqual(split.id, potions.id);
  assert.equal(split.quantity, 1);
  assert.equal(services.inventory.getItem(potions.id).quantity, 2);
  const whole = services.inventory.giveItem(potions.id, ids[1]);
  assert.equal(whole.id, potions.id);
  assert.equal(whole.holder, ids[1]);
  assert.throws(() => services.inventory.giveItem(potions.id, ids[1]), /already held/);
  assert.throws(() => services.inventory.giveItem(potions.id, 'party', { quantity: 9 }), /quantity must be 1–2/);
});

test('remove part of a stack or all of it', () => {
  const { services } = smallParty();
  const arrows = services.inventory.addItem({ name: 'Arrows', kind: 'gear', quantity: 20 });
  services.inventory.removeItem(arrows.id, { quantity: 5 });
  assert.equal(services.inventory.getItem(arrows.id).quantity, 15);
  services.inventory.removeItem(arrows.id);
  assert.throws(() => services.inventory.getItem(arrows.id), /not found/);
});

test('gold: add, spend, never below zero, every change has a reason', () => {
  const { services, ids } = smallParty();
  const inv = services.inventory;
  assert.equal(inv.changeGold({ characterId: ids[0], amount: 30, reason: 'reward' }).balance, 30);
  assert.equal(inv.changeGold({ characterId: ids[0], amount: -12.5, reason: 'inn' }).balance, 17.5);
  assert.throws(() => inv.changeGold({ characterId: ids[0], amount: -20, reason: 'too much' }), /has 17.5 gold; cannot spend 20/);
  assert.throws(() => inv.changeGold({ amount: 5, reason: '' }), /reason/);
  assert.throws(() => inv.changeGold({ amount: 0, reason: 'x' }), /non-zero/);
  assert.throws(() => inv.changeGold({ amount: 1.005, reason: 'x' }), /2 decimals/);
  inv.changeGold({ amount: 100, reason: 'party purse' });
  const bal = balances(inv.ledger());
  assert.equal(bal.get(ids[0]), 17.5);
  assert.equal(bal.get(null), 100);
});

test('ledger ids keep counting after entries are removed', () => {
  const { services, ids } = smallParty();
  const inv = services.inventory;
  inv.changeGold({ characterId: ids[0], amount: 5, reason: 'a' });
  inv.changeGold({ characterId: ids[1], amount: 5, reason: 'b' });
  services.characters.remove(ids[0], { force: true });
  const next = inv.changeGold({ amount: 1, reason: 'c' }).entry;
  assert.equal(next.id, 'g0003');
});

test('summary shows gold, item counts and weight per character and the party', () => {
  const { services, ids } = smallParty();
  services.inventory.addItem({ name: 'Rope', kind: 'gear', holder: ids[0], weight: 10, quantity: 2 });
  services.inventory.changeGold({ characterId: ids[0], amount: 7, reason: 'x' });
  const rows = services.inventory.summary();
  assert.deepEqual(rows[0], { id: ids[0], name: 'Ada', gold: 7, items: 2, weight: 20 });
  assert.equal(rows.at(-1).id, 'party');
});
