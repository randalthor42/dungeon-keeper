import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitXp, applyXp } from '../../src/sessions/xp.js';
import { buildRecap } from '../../src/sessions/recap.js';
import { smallParty } from '../helpers/context.js';

const table = { id: 't', thresholds: [0, 300, 900, 2700] };

test('splitXp shares evenly and gives the remainder in id order', () => {
  assert.deepEqual(splitXp(10, ['c', 'a', 'b']), [
    { characterId: 'a', xp: 4 },
    { characterId: 'b', xp: 3 },
    { characterId: 'c', xp: 3 },
  ]);
  assert.deepEqual(splitXp(10, []), []);
  assert.equal(splitXp(-7, ['a', 'b']).reduce((n, s) => n + s.xp, 0), -7);
});

test('applyXp levels up across several thresholds and never goes below 0', () => {
  const chars = [{ id: 'a', xp: 250, level: 1 }, { id: 'b', xp: 100, level: 1 }];
  const ups = applyXp(chars, [{ characterId: 'a', xp: 700 }, { characterId: 'b', xp: -500 }, { characterId: 'ghost', xp: 5 }], table);
  assert.deepEqual(ups, [{ characterId: 'a', from: 1, to: 3 }]);
  assert.equal(chars[0].xp, 950);
  assert.equal(chars[1].xp, 0);
});

test('create: numbers in order, everyone active attends by default', () => {
  const { services, ids } = smallParty({ levels: [1, 1, 1] });
  const s1 = services.sessions.create({ date: '2026-12-01' });
  const s2 = services.sessions.create({ attendees: [ids[0]] });
  assert.equal(s1.id, 'vale-s01');
  assert.equal(s2.number, 2);
  assert.deepEqual(s1.attendees, ids);
  assert.deepEqual(s2.attendees, [ids[0]]);
  assert.throws(() => services.sessions.create({ number: 1 }), /already has session 1/);
  assert.throws(() => services.sessions.create({ date: '2026-13-01' }), /YYYY-MM-DD/);
});

test('attendees must be real, alive, in the campaign and listed once', () => {
  const { services, ids } = smallParty({ levels: [1, 1] });
  services.characters.retire(ids[1], { dead: true });
  assert.throws(() => services.sessions.create({ attendees: ['ghost', ids[1], ids[0], ids[0]] }), (err) => err.problems.length === 3);
});

test('encounter XP is split between attendees; an encounter is played once', () => {
  const { services } = smallParty({ levels: [1, 1, 1] });
  services.encounters.create({ name: 'Ford', monsters: [{ monsterId: 'vale-wolf', count: 3 }] });
  const s = services.sessions.create({});
  services.sessions.addEncounter(s.id, 'ford');
  const got = services.sessions.get(s.id);
  assert.equal(got.totalXp, 150);
  assert.deepEqual(got.xpAwards.map((x) => x.xp), [50, 50, 50]);
  assert.throws(() => services.sessions.addEncounter(s.id, 'ford'), /already in session/);
  const s2 = services.sessions.create({});
  assert.throws(() => services.sessions.addEncounter(s2.id, 'ford'), /already played in session/);
});

test('addEncounter with awardXp false adds no XP', () => {
  const { services } = smallParty();
  services.encounters.create({ name: 'Ford', monsters: [{ monsterId: 'vale-wolf', count: 1 }] });
  const s = services.sessions.create({});
  services.sessions.addEncounter(s.id, 'ford', { awardXp: false });
  assert.equal(services.sessions.get(s.id).totalXp, 0);
});

test('manual XP: each, split, or to chosen attendees only', () => {
  const { services, ids } = smallParty({ levels: [1, 1, 1] });
  const s = services.sessions.create({ attendees: ids.slice(0, 2) });
  services.sessions.awardXp(s.id, { amount: 100, reason: 'story' });
  services.sessions.awardXp(s.id, { amount: 101, reason: 'puzzle', split: true });
  services.sessions.awardXp(s.id, { amount: 25, reason: 'good idea', to: [ids[1]] });
  assert.equal(services.sessions.get(s.id).totalXp, 326);
  assert.throws(() => services.sessions.awardXp(s.id, { amount: 10, reason: 'x', to: [ids[2]] }), /not at session/);
  assert.throws(() => services.sessions.awardXp(s.id, { amount: 0, reason: 'x' }), /non-zero/);
  assert.throws(() => services.sessions.awardXp(s.id, { amount: 5, reason: ' ' }), /reason/);
});

test('changing attendees drops XP of people who left', () => {
  const { services, ids } = smallParty({ levels: [1, 1] });
  const s = services.sessions.create({});
  services.sessions.awardXp(s.id, { amount: 50, reason: 'x' });
  services.sessions.setAttendees(s.id, [ids[0]]);
  assert.deepEqual(services.sessions.get(s.id).xpAwards.map((x) => x.characterId), [ids[0]]);
});

test('close applies XP, records level-ups and updates HP; closed sessions are locked', () => {
  const { services, ids } = smallParty({ levels: [1, 1] });
  const hpBefore = services.characters.get(ids[0]).maxHp;
  const s = services.sessions.create({});
  services.sessions.awardXp(s.id, { amount: 300, reason: 'boss', to: [ids[0]] });
  const closed = services.sessions.close(s.id);
  assert.deepEqual(closed.levelUps, [{ characterId: ids[0], from: 1, to: 2 }]);
  const c = services.characters.get(ids[0]);
  assert.equal(c.level, 2);
  assert.ok(c.maxHp > hpBefore);
  assert.throws(() => services.sessions.awardXp(s.id, { amount: 1, reason: 'late' }), /closed/);
  assert.throws(() => services.sessions.remove(s.id), /reopen it first/);
});

test('reopen takes the XP back; only the latest closed session can be reopened', () => {
  const { services, ids } = smallParty({ levels: [1] });
  const s1 = services.sessions.create({});
  services.sessions.awardXp(s1.id, { amount: 300, reason: 'a' });
  services.sessions.close(s1.id);
  const s2 = services.sessions.create({});
  services.sessions.awardXp(s2.id, { amount: 50, reason: 'b' });
  services.sessions.close(s2.id);
  assert.throws(() => services.sessions.reopen(s1.id), /reopen it first/);
  services.sessions.reopen(s2.id);
  services.sessions.reopen(s1.id);
  const c = services.characters.get(ids[0]);
  assert.equal(c.xp, 0);
  assert.equal(c.level, 1);
  assert.throws(() => services.sessions.reopen(s1.id), /not closed/);
});

test('recap lists party, encounters, XP and gold', () => {
  const { ctx, services } = smallParty({ levels: [1, 1] });
  services.encounters.create({ name: 'Ford', location: 'Grey Ford', monsters: [{ monsterId: 'vale-wolf', count: 2 }] });
  const s = services.sessions.create({ title: 'Wet feet', date: '2026-12-01' });
  services.sessions.addEncounter(s.id, 'ford');
  services.inventory.changeGold({ amount: 12, reason: 'wolf pelts', sessionId: s.id });
  services.sessions.close(s.id);
  const text = buildRecap(ctx.store.read(), s.id, { monsterName: (id) => (id === 'vale-wolf' ? 'Vale Wolf' : id) });
  assert.match(text, /^Vale — Wet feet \(#1, 2026-12-01\)\n/);
  assert.match(text, /Party: Ada, Bram/);
  assert.match(text, /Ford at Grey Ford: 2× Vale Wolf/);
  assert.match(text, /party: \+12 \(wolf pelts\)/);
  assert.equal(buildRecap(ctx.store.read(), 'nope'), null);
});

test('removing an open session unlinks its gold entries', () => {
  const { services } = smallParty();
  const s = services.sessions.create({});
  services.inventory.changeGold({ amount: 5, reason: 'x', sessionId: s.id });
  services.sessions.remove(s.id);
  assert.equal(services.inventory.ledger()[0].sessionId, null);
});
