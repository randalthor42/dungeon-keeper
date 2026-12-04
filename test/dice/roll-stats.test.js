import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rollDice, explainRoll, rollMany } from '../../src/dice/roll.js';
import { diceStats, exactDistribution, chanceAtLeast, sumDistribution } from '../../src/dice/stats.js';
import { createRng, scriptedRng, seedToInt } from '../../src/dice/rng.js';

test('same seed, same rolls', () => {
  const a = rollMany('4d6kh3', 20, createRng(7)).map((r) => r.total);
  const b = rollMany('4d6kh3', 20, createRng(7)).map((r) => r.total);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, rollMany('4d6kh3', 20, createRng(8)).map((r) => r.total));
});

test('string seeds hash to the same number each time', () => {
  assert.equal(seedToInt('ember'), seedToInt('ember'));
  assert.notEqual(seedToInt('ember'), seedToInt('embers'));
  assert.equal(seedToInt(12.9), 12);
});

test('rng.int stays in range and rejects bad ranges', () => {
  const rng = createRng(1);
  for (let i = 0; i < 1000; i += 1) {
    const v = rng.int(1, 6);
    assert.ok(v >= 1 && v <= 6);
  }
  assert.throws(() => rng.int(5, 1), RangeError);
  assert.throws(() => rng.pick([]), RangeError);
});

test('scripted rolls: 2d6+3', () => {
  const r = rollDice('2d6+3', scriptedRng([4, 2]));
  assert.equal(r.total, 9);
  assert.equal(explainRoll(r), '2d6+3: [4, 2] + 3 = 9');
});

test('keep highest marks dropped dice', () => {
  const r = rollDice('4d6kh3', scriptedRng([6, 1, 5, 2]));
  assert.equal(r.total, 13);
  assert.equal(explainRoll(r), '4d6kh3: [6, (1), 5, 2] = 13');
});

test('keep ties are broken by position', () => {
  const r = rollDice('3d6kh1', scriptedRng([4, 4, 4]));
  assert.deepEqual(r.terms[0].dice.map((d) => d.kept), [true, false, false]);
});

test('reroll ones (always) and once', () => {
  const always = rollDice('1d6r1', scriptedRng([1, 1, 3]));
  assert.equal(always.total, 3);
  assert.deepEqual(always.terms[0].dice[0].rerolled, [1, 1]);
  const once = rollDice('1d6ro1', scriptedRng([1, 1]));
  assert.equal(once.total, 1);
});

test('exploding dice add the extra rolls', () => {
  const r = rollDice('1d6!', scriptedRng([6, 6, 2]));
  assert.equal(r.total, 14);
  assert.equal(explainRoll(r), '1d6!: [6!6!2] = 14');
});

test('advantage keeps the higher roll and reports the other', () => {
  const r = rollDice('1d20+2 adv', scriptedRng([5, 17]));
  assert.equal(r.total, 19);
  assert.equal(r.other.total, 7);
  assert.equal(r.natural, 17);
  const d = rollDice('1d20+2 dis', scriptedRng([5, 17]));
  assert.equal(d.total, 7);
});

test('natural 20 and 1 are noted', () => {
  assert.match(explainRoll(rollDice('1d20+3', scriptedRng([20]))), /natural 20/);
  assert.match(explainRoll(rollDice('1d20', scriptedRng([1]))), /natural 1/);
  assert.equal(rollDice('2d20', scriptedRng([1, 1])).natural, null);
});

test('negative terms subtract', () => {
  assert.equal(rollDice('10-1d4', scriptedRng([3])).total, 7);
});

test('exact stats for plain dice', () => {
  assert.deepEqual(diceStats('2d6+3'), { min: 5, max: 15, mean: 10, exact: true });
  assert.deepEqual(diceStats('1d20-1'), { min: 0, max: 19, mean: 9.5, exact: true });
  const dist = exactDistribution('2d6');
  assert.ok(Math.abs(dist.get(7) - 6 / 36) < 1e-12);
  assert.equal([...dist.values()].reduce((a, b) => a + b, 0).toFixed(10), '1.0000000000');
});

test('estimated stats for keep/drop are close to the known average', () => {
  const s = diceStats('4d6kh3');
  assert.equal(s.exact, false);
  assert.equal(s.min, 3);
  assert.equal(s.max, 18);
  assert.ok(Math.abs(s.mean - 12.24) < 0.15, `mean ${s.mean}`);
});

test('chanceAtLeast', () => {
  assert.equal(chanceAtLeast('1d20', 11), 0.5);
  assert.equal(chanceAtLeast('1d20+5', 26), 0);
  assert.equal(chanceAtLeast('4d6kh3', 10), null);
});

test('sumDistribution has the right size', () => {
  assert.equal(sumDistribution(3, 6).size, 16);
});
