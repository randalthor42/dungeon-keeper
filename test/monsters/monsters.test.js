import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateMonster, normalizeMonster, challengeValue, CHALLENGES } from '../../src/monsters/validate.js';
import { loadMonstersDir, createMonsterRegistry, averageHp } from '../../src/monsters/registry.js';
import { xpForChallenge, compareChallenge, XP_BY_CHALLENGE } from '../../src/monsters/challenge.js';
import { createMonsterService } from '../../src/monsters/service.js';
import { testConfig, memoryContext, fixture } from '../helpers/context.js';

const builtIns = loadMonstersDir(testConfig().monstersDir);

test('every built-in monster is valid and named after its file', () => {
  assert.equal(builtIns.length, 15);
  for (const m of builtIns) assert.deepEqual(validateMonster(m), [], m.id);
});

test('challenge values and XP', () => {
  assert.equal(challengeValue('1/4'), 0.25);
  assert.equal(challengeValue('3'), 3);
  assert.equal(challengeValue('1/3'), null);
  assert.equal(xpForChallenge('1/2'), 100);
  assert.throws(() => xpForChallenge('21'), RangeError);
  assert.ok(compareChallenge('1/8', '1') < 0);
  for (const c of CHALLENGES) assert.ok(XP_BY_CHALLENGE[c] > 0, `XP for ${c}`);
});

test('XP grows with challenge', () => {
  const values = CHALLENGES.map((c) => XP_BY_CHALLENGE[c]);
  for (let i = 1; i < values.length; i += 1) assert.ok(values[i] > values[i - 1]);
});

test('validateMonster lists every problem in a bad stat block', () => {
  const paths = validateMonster(JSON.parse(fixture('monster-bad.json'))).map((p) => p.path);
  for (const p of ['id', 'name', 'size', 'type', 'challenge', 'armor', 'hp', 'speed', 'abilities.cha', 'attacks[0].bonus', 'attacks[0].damage', 'attacks[0].type']) {
    assert.ok(paths.includes(p), `expected a problem at ${p}, got ${paths.join(', ')}`);
  }
});

test('hp must be plain dice', () => {
  const m = { ...JSON.parse(fixture('monster-custom.json')), hp: '4d8kh2' };
  assert.match(validateMonster(m).find((p) => p.path === 'hp').message, /plain dice/);
});

test('duplicate attack names are refused', () => {
  const m = JSON.parse(fixture('monster-custom.json'));
  m.attacks.push({ ...m.attacks[0], name: 'hooked CLAW' });
  assert.ok(validateMonster(m).some((p) => /duplicate attack/.test(p.message)));
});

test('normalizeMonster keeps known keys in order', () => {
  const m = normalizeMonster({ ...JSON.parse(fixture('monster-custom.json')), extra: 1, challenge: 1 });
  assert.equal(m.challenge, '1');
  assert.ok(!('extra' in m));
  assert.deepEqual(Object.keys(m), ['id', 'name', 'size', 'type', 'challenge', 'armor', 'hp', 'speed', 'abilities', 'attacks', 'traits', 'tags']);
});

test('averageHp uses the dice average rounded down', () => {
  assert.equal(averageHp({ hp: '4d8+4' }), 22);
  assert.equal(averageHp({ hp: '1d4' }), 2);
});

test('registry filters and sorts by challenge then name', () => {
  const reg = createMonsterRegistry(builtIns);
  const low = reg.list({ maxChallenge: '1/4' });
  assert.ok(low.every((m) => challengeValue(m.challenge) <= 0.25));
  assert.equal(low[0].id, 'gloam-bat');
  assert.ok(reg.list({ tag: 'boss' }).every((m) => m.tags.includes('boss')));
  assert.deepEqual(reg.list({ search: 'wolf' }).map((m) => m.id), ['vale-wolf']);
  assert.deepEqual(reg.list({ type: 'undead' }).map((m) => m.id), ['mire-ghoul']);
});

test('custom monsters: add, refuse built-in ids, replace, remove', () => {
  const ctx = memoryContext();
  const svc = createMonsterService(ctx);
  const custom = JSON.parse(fixture('monster-custom.json'));
  const { monster } = svc.add(custom);
  assert.equal(monster.source, 'custom');
  assert.equal(monster.xp, 200);
  assert.equal(svc.get('reed-stalker').averageHp, 27);
  assert.throws(() => svc.add(custom), /already exists/);
  assert.equal(svc.add({ ...custom, armor: 15 }, { replace: true }).replaced, true);
  assert.throws(() => svc.add({ ...custom, id: 'vale-wolf' }), /built-in/);
  assert.throws(() => svc.remove('vale-wolf'), /built-in/);
  svc.remove('reed-stalker');
  assert.throws(() => svc.get('reed-stalker'), /not found/);
});

test('a custom monster used by an encounter cannot be removed', async () => {
  const { createCampaignService } = await import('../../src/campaigns/service.js');
  const { createEncounterService } = await import('../../src/encounters/service.js');
  const ctx = memoryContext();
  createCampaignService(ctx).create({ name: 'Vale' });
  createMonsterService(ctx).add(JSON.parse(fixture('monster-custom.json')));
  createEncounterService(ctx).create({ name: 'Reeds', monsters: [{ monsterId: 'reed-stalker', count: 2 }] });
  assert.throws(() => createMonsterService(ctx).remove('reed-stalker'), /used by encounter/);
});
