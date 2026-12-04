import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderTable, renderPairs, displayWidth } from '../../src/util/table.js';
import { parseJson, stableStringify, lineCol } from '../../src/util/json.js';
import { isIsoDate, fixedClock, dateOnly } from '../../src/util/clock.js';
import { DkError, ValidationError, NotFoundError, ProblemList, formatProblems, EXIT } from '../../src/util/errors.js';

test('renderTable lines up columns and right-aligns numbers', () => {
  const text = renderTable(
    [{ key: 'name', title: 'Name' }, { key: 'hp', title: 'HP', align: 'right' }],
    [{ name: 'Mira', hp: 12 }, { name: 'Corvin', hp: 7 }],
  );
  assert.equal(text, 'Name    HP\n------  --\nMira    12\nCorvin   7\n');
});

test('renderTable shows the empty message and truncates long cells', () => {
  assert.equal(renderTable([{ key: 'a' }], [], { empty: 'nothing' }), 'nothing\n');
  const text = renderTable([{ key: 'a', title: 'A', max: 5 }], [{ a: 'abcdefghij' }]);
  assert.match(text, /abcd…/);
});

test('wide characters count as two columns', () => {
  assert.equal(displayWidth('ab'), 2);
  assert.equal(displayWidth('龍'), 2);
});

test('renderPairs skips undefined values', () => {
  assert.equal(renderPairs([['A', 1], ['Long key', 'x'], ['Skip', undefined]]), 'A:        1\nLong key: x\n');
});

test('parseJson reports line and column', () => {
  const r = parseJson('{\n  "a": 1,\n  oops\n}', 'file.json');
  assert.equal(r.ok, false);
  assert.match(r.message, /file\.json is not valid JSON \(line 3/);
  assert.deepEqual(parseJson('﻿[1]'), { ok: true, value: [1] });
});

test('lineCol counts from 1', () => {
  assert.deepEqual(lineCol('ab\ncd', 4), { line: 2, col: 2 });
});

test('stableStringify sorts keys deeply', () => {
  assert.equal(stableStringify({ b: 1, a: { d: 2, c: [3, { f: 1, e: 0 }] } }, 0), '{"a":{"c":[3,{"e":0,"f":1}],"d":2},"b":1}');
});

test('isIsoDate rejects impossible dates', () => {
  assert.ok(isIsoDate('2026-02-28'));
  assert.ok(!isIsoDate('2026-02-30'));
  assert.ok(!isIsoDate('2026-2-3'));
  assert.ok(!isIsoDate(20260101));
});

test('fixedClock can step forward', () => {
  const c = fixedClock('2026-12-04T00:00:00.000Z', 1000);
  assert.equal(c.iso(), '2026-12-04T00:00:00.000Z');
  assert.equal(c.iso(), '2026-12-04T00:00:01.000Z');
  assert.equal(dateOnly(c.now()), '2026-12-04');
  assert.throws(() => fixedClock('not a date'));
});

test('error kinds map to exit codes and HTTP statuses', () => {
  const v = new ValidationError('bad', [{ path: 'x', message: 'y' }]);
  assert.equal(v.exitCode, EXIT.VALIDATION);
  assert.equal(v.httpStatus, 422);
  assert.deepEqual(v.toJSON(), { error: 'validation', message: 'bad', details: { problems: [{ path: 'x', message: 'y' }] } });
  const n = new NotFoundError('character', 'zed');
  assert.equal(n.exitCode, EXIT.NOT_FOUND);
  assert.equal(n.message, 'character "zed" not found');
  assert.throws(() => new DkError('nope', 'x'), TypeError);
});

test('ProblemList collects and throws once with a count', () => {
  const p = new ProblemList();
  p.add('a', 'one').addAll('b', [{ path: 'c', message: 'two' }]);
  assert.equal(p.length, 2);
  assert.throws(() => p.throwIfAny('cannot save'), (err) => err.message === 'cannot save: 2 problems' && err.problems[1].path === 'b.c');
  assert.equal(formatProblems([{ path: 'a', message: 'one' }, { path: '', message: 'two' }]), '  a: one\n  two');
});
