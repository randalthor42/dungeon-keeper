import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDice, tryParseDice, formatDice, LIMITS } from '../../src/dice/parse.js';
import { ValidationError } from '../../src/util/errors.js';

test('plain dice and constants', () => {
  const e = parseDice('2d6+3');
  assert.deepEqual(e.terms, [
    { type: 'dice', sign: 1, count: 2, sides: 6 },
    { type: 'const', sign: 1, value: 3 },
  ]);
  assert.equal(e.advantage, null);
});

test('count defaults to 1, d% is d100, case and spaces are ignored', () => {
  assert.equal(parseDice('d8').terms[0].count, 1);
  assert.equal(parseDice('D%').terms[0].sides, 100);
  assert.equal(parseDice(' 1d4 + 1d6 - 2 ').terms.length, 3);
  assert.equal(parseDice('1d4 - 2').terms[1].sign, -1);
});

test('a leading minus applies to the first term', () => {
  assert.equal(parseDice('-1d4+10').terms[0].sign, -1);
});

test('keep and drop modifiers', () => {
  assert.deepEqual(parseDice('4d6kh3').terms[0].keep, { which: 'highest', n: 3 });
  assert.deepEqual(parseDice('2d20kl1').terms[0].keep, { which: 'lowest', n: 1 });
  assert.deepEqual(parseDice('4d6dl1').terms[0].keep, { which: 'highest', n: 3, dropped: 1 });
  assert.deepEqual(parseDice('4d6dh1').terms[0].keep, { which: 'lowest', n: 3, dropped: 1 });
});

test('reroll and explode modifiers', () => {
  assert.deepEqual(parseDice('2d10r1').terms[0].reroll, { atOrBelow: 1, once: false });
  assert.deepEqual(parseDice('2d10ro2').terms[0].reroll, { atOrBelow: 2, once: true });
  assert.equal(parseDice('3d8!').terms[0].explode, true);
  const all = parseDice('4d6kh3r1!').terms[0];
  assert.ok(all.keep && all.reroll && all.explode);
});

test('advantage and disadvantage on a single d20', () => {
  assert.equal(parseDice('1d20+5 adv').advantage, 'adv');
  assert.equal(parseDice('d20 disadvantage').advantage, 'dis');
  assert.throws(() => parseDice('2d6 adv'), /single d20/);
  assert.throws(() => parseDice('2d20kh1 adv'), /single d20/);
});

test('every problem is reported at once', () => {
  try {
    parseDice('0d6kh9');
    assert.fail('should throw');
  } catch (err) {
    assert.ok(err instanceof ValidationError);
    const msgs = err.problems.map((p) => p.message);
    assert.ok(msgs.some((m) => /at least one die/.test(m)));
    assert.ok(msgs.some((m) => /cannot keep 9 of 0/.test(m)));
  }
});

test('bad expressions', () => {
  for (const bad of ['', '   ', '2d', 'd', '2d6+', '2d6++1', '2x6', 'kh3', '2d6 3', '2d6kh', '2d6r']) {
    assert.equal(tryParseDice(bad).ok, false, `"${bad}" should be rejected`);
  }
});

test('limits', () => {
  assert.throws(() => parseDice(`${LIMITS.maxDice + 1}d6`), /at most/);
  assert.throws(() => parseDice(`1d${LIMITS.maxSides + 1}`), /at most/);
  assert.throws(() => parseDice('1d6r6'), /never stop/);
  assert.throws(() => parseDice('1d1!'), /cannot explode/);
  assert.throws(() => parseDice(Array(LIMITS.maxTerms + 1).fill('1').join('+')), /terms/);
});

test('formatDice writes canonical text', () => {
  for (const [input, out] of [
    ['2d6+3', '2d6+3'],
    ['d20 + 5 ADV', '1d20+5 adv'],
    ['4d6dl1', '4d6dl1'],
    ['4d6kh3', '4d6kh3'],
    ['-1d4+10', '-1d4+10'],
    ['2d10ro1!', '2d10ro1!'],
  ]) {
    assert.equal(formatDice(parseDice(input)), out);
  }
});
