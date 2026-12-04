import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCampaignService } from '../../src/campaigns/service.js';
import { createCharacterService, settleLevelAndXp } from '../../src/characters/service.js';
import { defaultAbilities, characterFieldProblems } from '../../src/characters/validate.js';
import { memoryContext, smallParty } from '../helpers/context.js';

function setup() {
  const ctx = memoryContext();
  createCampaignService(ctx).create({ id: 'vale', name: 'Vale' });
  return { ctx, chars: createCharacterService(ctx) };
}

test('create with defaults: level 1, class array, HP from hit die and CON', () => {
  const { chars } = setup();
  const c = chars.create({ name: 'Mira Thorn', className: 'warden' });
  assert.equal(c.id, 'mira-thorn');
  assert.equal(c.campaignId, 'vale', 'the only active campaign is used');
  assert.equal(c.level, 1);
  assert.equal(c.xp, 0);
  assert.deepEqual(c.abilities, { str: 15, dex: 13, con: 14, int: 12, wis: 10, cha: 8 });
  assert.equal(c.maxHp, 12);
});

test('defaultAbilities puts the class primaries first', () => {
  assert.deepEqual(defaultAbilities({ primary: ['int'] }), { str: 14, dex: 13, con: 12, int: 15, wis: 10, cha: 8 });
  assert.deepEqual(defaultAbilities({ primary: ['dex', 'wis'] }), { str: 13, dex: 15, con: 12, int: 10, wis: 14, cha: 8 });
});

test('level and xp agree with the level table', () => {
  const { ctx } = setup();
  const table = ctx.levels.get('standard');
  assert.deepEqual(settleLevelAndXp(table, { xp: 1000 }), { level: 3, xp: 1000 });
  assert.deepEqual(settleLevelAndXp(table, { level: 3 }), { level: 3, xp: 900 });
  assert.deepEqual(settleLevelAndXp(table, {}), { level: 1, xp: 0 });
  assert.throws(() => settleLevelAndXp(table, { level: 2, xp: 10 }), /does not match/);
  assert.throws(() => settleLevelAndXp(table, { level: 15 }), /stops at level 10/);
});

test('every field problem is reported at once', () => {
  const { chars } = setup();
  assert.throws(
    () => chars.create({ name: '', className: 'paladin', level: 0, xp: -1, abilities: { str: 50 } }),
    (err) => {
      const paths = err.problems.map((p) => p.path);
      return ['name', 'className', 'level', 'xp', 'abilities.str', 'abilities.dex'].every((p) => paths.includes(p));
    },
  );
});

test('characterFieldProblems in partial mode only checks given fields', () => {
  const { ctx } = setup();
  assert.deepEqual(characterFieldProblems({ player: 'Ana' }, { classes: ctx.classes, partial: true }), []);
});

test('ids and names: unique ids, no two active characters with the same name', () => {
  const { chars } = setup();
  chars.create({ name: 'Ash', className: 'blade' });
  assert.throws(() => chars.create({ name: 'ash', className: 'mender' }), /already has an active character named "Ash"/);
  chars.retire('ash');
  const again = chars.create({ name: 'Ash', className: 'mender' });
  assert.equal(again.id, 'ash-2');
  assert.throws(() => chars.create({ id: 'ash', name: 'Other', className: 'blade' }), /already exists/);
});

test('campaign must be given when several are active', () => {
  const { ctx, chars } = setup();
  createCampaignService(ctx).create({ id: 'second', name: 'Second' });
  assert.throws(() => chars.create({ name: 'X', className: 'blade' }), /2 active campaigns/);
  assert.equal(chars.create({ name: 'X', className: 'blade', campaignId: 'second' }).campaignId, 'second');
});

test('show adds modifiers and XP to next level', () => {
  const { chars } = setup();
  chars.create({ name: 'Kit', className: 'arcanist', xp: 250 });
  const c = chars.get('kit');
  assert.equal(c.modifiers.int, 2);
  assert.equal(c.xpToNext, 50);
  assert.match(c.modifierText, /INT 15 \(\+2\)/);
});

test('editing CON or class recomputes max HP; class is locked after play', () => {
  const { ctx, services, ids } = smallParty({ levels: [2] });
  const chars = services.characters;
  const before = chars.get(ids[0]).maxHp;
  chars.update(ids[0], { abilities: { con: 18 } });
  assert.ok(chars.get(ids[0]).maxHp > before);
  chars.update(ids[0], { maxHp: 99 });
  assert.equal(chars.get(ids[0]).maxHp, 99);
  services.sessions.create({});
  assert.throws(() => chars.update(ids[0], { className: 'skald' }), /has played sessions/);
  void ctx;
});

test('unknown fields cannot be edited', () => {
  const { chars } = setup();
  chars.create({ name: 'Kit', className: 'blade' });
  assert.throws(() => chars.update('kit', { level: 5 }), /level: cannot be changed here/);
});

test('remove is refused when the character is used, unless forced', () => {
  const { services, ids } = smallParty({ levels: [1, 1] });
  services.sessions.create({});
  services.inventory.addItem({ name: 'Rope', kind: 'gear', holder: ids[0] });
  assert.throws(() => services.characters.remove(ids[0]), /used by 1 session\(s\), 1 item\(s\)/);
  services.characters.remove(ids[0], { force: true });
  assert.equal(services.characters.list().length, 1);
  const store = services.sessions.list()[0];
  assert.ok(!store.attendees.includes(ids[0]));
  assert.equal(services.inventory.listItems()[0].holder, null);
});

test('list filters', () => {
  const { services } = smallParty({ levels: [1, 2, 3] });
  assert.equal(services.characters.list({ className: 'warden' }).length, 1);
  assert.equal(services.characters.list({ status: 'retired' }).length, 0);
  assert.throws(() => services.characters.list({ campaignId: 'nope' }), /campaign "nope" not found/);
});
