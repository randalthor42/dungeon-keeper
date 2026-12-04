import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { modifier, formatModifier, abilityProblems, parseAbilityList, normalizeAbility, pointBuyCost, ABILITIES } from '../../src/rules/abilities.js';
import { validateClass, loadClassesDir, createClassRegistry } from '../../src/rules/classes.js';
import { validateLevelTable, loadLevelsDir, levelForXp, xpToNext, createLevelRegistry } from '../../src/rules/levels.js';
import { maxHpFor, hpGain, averagePerLevel } from '../../src/rules/hp.js';
import { testConfig, tempDir } from '../helpers/context.js';

const config = testConfig();

test('ability modifiers', () => {
  assert.deepEqual([1, 8, 9, 10, 11, 12, 18, 20, 30].map(modifier), [-5, -1, -1, 0, 0, 1, 4, 5, 10]);
  assert.equal(formatModifier(2), '+2');
  assert.equal(formatModifier(0), '+0');
  assert.equal(formatModifier(-1), '-1');
});

test('ability names', () => {
  assert.equal(normalizeAbility('STR'), 'str');
  assert.equal(normalizeAbility('Dexterity'), 'dex');
  assert.equal(normalizeAbility('luck'), null);
});

test('abilityProblems lists missing, bad and unknown scores', () => {
  const p = abilityProblems({ str: 10, dex: 0, con: 1.5, int: 10, wis: 10, luck: 3 });
  const paths = p.map((x) => x.path);
  assert.ok(paths.includes('abilities.dex'));
  assert.ok(paths.includes('abilities.con'));
  assert.ok(paths.includes('abilities.cha'));
  assert.ok(paths.includes('abilities.luck'));
  assert.deepEqual(abilityProblems(Object.fromEntries(ABILITIES.map((a) => [a, 10]))), []);
});

test('parseAbilityList reads named and ordered forms', () => {
  assert.deepEqual(parseAbilityList('15,14,13,12,10,8').abilities, { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 });
  assert.deepEqual(parseAbilityList('str=15, Dex:12').abilities, { str: 15, dex: 12 });
  assert.equal(parseAbilityList('15,14').ok, false);
  assert.match(parseAbilityList('str=1,str=2').message, /twice/);
  assert.match(parseAbilityList('luck=3').message, /unknown ability/);
  assert.equal(parseAbilityList('').ok, false);
});

test('point-buy cost', () => {
  assert.equal(pointBuyCost({ str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 }), 27);
  assert.equal(pointBuyCost({ str: 18, dex: 8, con: 8, int: 8, wis: 8, cha: 8 }), null);
});

test('built-in classes load and are valid', () => {
  const reg = createClassRegistry(loadClassesDir(config.classesDir));
  assert.deepEqual(reg.ids().sort(), ['arcanist', 'blade', 'mender', 'ranger', 'skald', 'warden']);
  assert.equal(reg.get('warden').hitDie, 10);
  assert.throws(() => reg.get('paladin'), /class "paladin" not found/);
});

test('validateClass finds every problem', () => {
  const p = validateClass({ id: 'Bad', name: '', hitDie: 7, primary: ['str', 'str', 'luck'], role: 'tank' }).map((x) => x.path);
  for (const path of ['id', 'name', 'hitDie', 'primary', 'primary[2]', 'role']) assert.ok(p.includes(path), path);
});

test('class files: file name must match id, all problems reported', (t) => {
  const dir = join(tempDir(t), 'classes');
  mkdirSync(dir);
  writeFileSync(join(dir, 'a.json'), JSON.stringify({ id: 'b', name: 'B', hitDie: 8, primary: ['dex'], role: 'striker' }));
  writeFileSync(join(dir, 'c.json'), '{ broken');
  assert.throws(() => loadClassesDir(dir), (err) => err.problems.length === 2);
});

test('level tables', () => {
  const reg = createLevelRegistry(loadLevelsDir(config.levelsDir));
  const std = reg.get('standard');
  assert.equal(levelForXp(std, 0), 1);
  assert.equal(levelForXp(std, 299), 1);
  assert.equal(levelForXp(std, 300), 2);
  assert.equal(levelForXp(std, 64000), 10);
  assert.equal(levelForXp(std, 999999), 10);
  assert.equal(xpToNext(std, 250), 50);
  assert.equal(xpToNext(std, 70000), null);
  assert.ok(reg.has('quick'));
});

test('validateLevelTable', () => {
  assert.deepEqual(validateLevelTable({ id: 'x', name: 'X', thresholds: [0, 10, 20] }), []);
  const p = validateLevelTable({ id: 'x', name: 'X', thresholds: [5, 10, 10, -1] }).map((x) => x.path);
  assert.ok(p.includes('thresholds[0]'));
  assert.ok(p.includes('thresholds[2]'));
  assert.ok(p.includes('thresholds[3]'));
  assert.match(validateLevelTable({ id: 'x', name: 'X', thresholds: [0] })[0].message, /at least 2/);
});

test('hit points', () => {
  assert.equal(averagePerLevel(8), 5);
  assert.equal(maxHpFor({ hitDie: 10, level: 1, con: 14 }), 12);
  assert.equal(maxHpFor({ hitDie: 10, level: 3, con: 14 }), 12 + 8 + 8);
  assert.equal(maxHpFor({ hitDie: 6, level: 2, con: 1 }), 1 + 1, 'never less than 1 per level');
  assert.equal(hpGain({ hitDie: 8, from: 1, to: 2, con: 12 }), 6);
  assert.equal(maxHpFor({ hitDie: 8, level: 0, con: 10 }), 0);
});
