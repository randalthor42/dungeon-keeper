import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rateEncounter, characterThresholds, partyThresholds, groupFactor, partySizeFactor, levelBase } from '../../src/encounters/difficulty.js';
import { buildCombatants, rollInitiative, compareInitiative } from '../../src/encounters/initiative.js';
import { parseMonsterList } from '../../src/encounters/service.js';
import { scriptedRng } from '../../src/dice/rng.js';
import { smallParty } from '../helpers/context.js';

test('character thresholds grow with level', () => {
  assert.equal(levelBase(1), 50);
  assert.deepEqual(characterThresholds(1), { easy: 50, medium: 100, hard: 150, deadly: 225 });
  assert.deepEqual(characterThresholds(4), { easy: 350, medium: 700, hard: 1050, deadly: 1575 });
  assert.deepEqual(partyThresholds([1, 1]), { easy: 100, medium: 200, hard: 300, deadly: 450 });
});

test('group and party size factors', () => {
  assert.deepEqual([0, 1, 2, 3, 5, 6, 9, 10, 30].map(groupFactor), [0, 1, 1.4, 1.8, 1.8, 2.2, 2.2, 2.6, 2.6]);
  assert.deepEqual([1, 2, 3, 5, 6].map(partySizeFactor), [1.25, 1.25, 1, 1, 0.8]);
});

test('rating a fight for four level-1 characters', () => {
  const r = rateEncounter({ monsters: [{ challenge: '1/4', count: 3 }], partyLevels: [1, 1, 1, 1] });
  assert.equal(r.baseXp, 150);
  assert.equal(r.adjustedXp, 270);
  assert.equal(r.rating, 'easy');
  assert.equal(r.xpPerCharacter, 37);
  const hard = rateEncounter({ monsters: [{ challenge: '1', count: 2 }], partyLevels: [1, 1, 1, 1] });
  assert.equal(hard.rating, 'medium');
  const big = rateEncounter({ monsters: [{ challenge: '3', count: 1 }], partyLevels: [1, 1, 1, 1] });
  assert.equal(big.rating, 'hard');
  assert.equal(rateEncounter({ monsters: [{ challenge: '4', count: 1 }], partyLevels: [1, 1, 1, 1] }).rating, 'deadly');
  assert.equal(rateEncounter({ monsters: [{ challenge: '0', count: 1 }], partyLevels: [3, 3] }).rating, 'trivial');
});

test('rating at the exact threshold reaches that rating', () => {
  const r = rateEncounter({ monsters: [{ challenge: '1/2', count: 1 }], partyLevels: [1, 1] });
  assert.equal(r.adjustedXp, 125);
  assert.equal(r.thresholds.easy, 100);
  assert.equal(r.rating, 'easy');
});

test('no party: any monsters are deadly, none is trivial', () => {
  assert.equal(rateEncounter({ monsters: [{ challenge: '1/8', count: 1 }], partyLevels: [] }).rating, 'deadly');
  assert.equal(rateEncounter({ monsters: [], partyLevels: [1] }).rating, 'trivial');
});

test('parseMonsterList', () => {
  assert.deepEqual(parseMonsterList('vale-wolf:3, ash-hound,gloam-bat x2').monsters, [
    { monsterId: 'vale-wolf', count: 3 },
    { monsterId: 'ash-hound', count: 1 },
    { monsterId: 'gloam-bat', count: 2 },
  ]);
  assert.equal(parseMonsterList('Vale Wolf').problems.length, 1);
});

const monster = (id, name, dex) => ({ id, name, abilities: { dex } });
const hero = (id, name, dex) => ({ id, name, abilities: { dex } });

test('initiative: d20 + DEX modifier, highest first', () => {
  const combatants = buildCombatants([hero('a', 'Ada', 14)], [{ monster: monster('wolf', 'Wolf', 15), count: 2 }]);
  assert.deepEqual(combatants.map((c) => c.label), ['Ada', 'Wolf 1', 'Wolf 2']);
  const order = rollInitiative(combatants, scriptedRng([10, 5, 18]));
  assert.deepEqual(order.map((c) => [c.label, c.total]), [['Wolf 2', 20], ['Ada', 12], ['Wolf 1', 7]]);
  assert.deepEqual(order.map((c) => c.position), [1, 2, 3]);
});

test('initiative ties: DEX score, then characters, then label', () => {
  const tie = [
    { kind: 'monster', label: 'B', dex: 12, total: 10 },
    { kind: 'character', label: 'Z', dex: 12, total: 10 },
    { kind: 'monster', label: 'A', dex: 12, total: 10 },
    { kind: 'monster', label: 'C', dex: 16, total: 10 },
  ].sort(compareInitiative);
  assert.deepEqual(tie.map((c) => c.label), ['C', 'Z', 'A', 'B']);
});

test('grouped initiative: one roll per monster kind', () => {
  const combatants = buildCombatants([hero('a', 'Ada', 10)], [{ monster: monster('wolf', 'Wolf', 12), count: 3 }]);
  const order = rollInitiative(combatants, scriptedRng([7, 15]), { grouped: true });
  const wolves = order.filter((c) => c.kind === 'monster');
  assert.ok(wolves.every((w) => w.roll === 15));
});

test('encounter service: create merges duplicate monsters and rates against the party', () => {
  const { services } = smallParty({ levels: [1, 1, 1, 1] });
  const enc = services.encounters.create({ name: 'Ford', monsters: [{ monsterId: 'vale-wolf', count: 2 }, { monsterId: 'vale-wolf', count: 1 }] });
  assert.deepEqual(enc.monsters, [{ monsterId: 'vale-wolf', count: 3 }]);
  assert.equal(enc.difficulty.rating, 'easy');
  assert.equal(enc.party.length, 4);
});

test('encounter service: unknown monsters and bad counts are refused together', () => {
  const { services } = smallParty();
  assert.throws(
    () => services.encounters.create({ name: 'Bad', monsters: [{ monsterId: 'dragon', count: 1 }, { monsterId: 'vale-wolf', count: 0 }] }),
    (err) => err.problems.length === 2,
  );
  assert.throws(() => services.encounters.create({ name: 'Empty', monsters: [] }), /at least one monster/);
});

test('encounter service: add and drop monsters, initiative is cleared on change', () => {
  const { services } = smallParty();
  services.encounters.create({ name: 'Ford', monsters: [{ monsterId: 'vale-wolf', count: 3 }] });
  services.encounters.rollInitiative('ford', { seed: 1 });
  assert.ok(services.encounters.get('ford').initiative);
  services.encounters.addMonsters('ford', [{ monsterId: 'ash-hound', count: 1 }]);
  assert.equal(services.encounters.get('ford').initiative, null);
  services.encounters.removeMonster('ford', 'vale-wolf', 2);
  assert.deepEqual(services.encounters.get('ford').monsters, [{ monsterId: 'vale-wolf', count: 1 }, { monsterId: 'ash-hound', count: 1 }]);
  assert.throws(() => services.encounters.removeMonster('ford', 'cave-brute'), /not found/);
  services.encounters.removeMonster('ford', 'vale-wolf');
  assert.throws(() => services.encounters.removeMonster('ford', 'ash-hound'), /no monsters left/);
});

test('encounter service: initiative with a seed is repeatable', () => {
  const { services } = smallParty({ levels: [1, 1, 1] });
  services.encounters.create({ name: 'Ford', monsters: [{ monsterId: 'vale-wolf', count: 3 }] });
  const a = services.encounters.rollInitiative('ford', { seed: 99 }).initiative.order.map((c) => c.key);
  const b = services.encounters.rollInitiative('ford', { seed: 99 }).initiative.order.map((c) => c.key);
  assert.deepEqual(a, b);
  assert.equal(a.length, 6);
});

test('encounter service: preview saves nothing and party can be chosen', () => {
  const { ctx, services, ids } = smallParty({ levels: [1, 5] });
  const before = ctx.store.writes;
  const p = services.encounters.preview({ monsters: [{ monsterId: 'mire-ghoul', count: 2 }], partyIds: [ids[0]] });
  assert.equal(p.party.length, 1);
  assert.equal(ctx.store.writes, before);
});

test('encounter service: only planned encounters change; played ones cannot be removed', () => {
  const { services } = smallParty();
  services.encounters.create({ name: 'Ford', monsters: [{ monsterId: 'vale-wolf', count: 1 }] });
  const s = services.sessions.create({});
  services.sessions.addEncounter(s.id, 'ford');
  assert.throws(() => services.encounters.addMonsters('ford', [{ monsterId: 'vale-wolf', count: 1 }]), /is run/);
  assert.throws(() => services.encounters.remove('ford'), /part of session/);
  assert.throws(() => services.encounters.setStatus('ford', 'won'), /status must be one of/);
});
