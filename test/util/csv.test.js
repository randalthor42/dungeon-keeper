import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, parseCsvRows, toCsv } from '../../src/util/csv.js';

test('parses a header and rows, trimming values and lowercasing headers', () => {
  const { header, records } = parseCsv('Name, Class\nMira , warden\nTobin,blade\n');
  assert.deepEqual(header, ['name', 'class']);
  assert.deepEqual(records.map((r) => r.values), [
    { name: 'Mira', class: 'warden' },
    { name: 'Tobin', class: 'blade' },
  ]);
  assert.deepEqual(records.map((r) => r.line), [2, 3]);
});

test('handles quotes, doubled quotes, commas and newlines inside quotes', () => {
  const { rows } = parseCsvRows('a,b\n"x, y","he said ""hi"""\n"two\nlines",z\n');
  assert.deepEqual(rows, [
    ['a', 'b'],
    ['x, y', 'he said "hi"'],
    ['two\nlines', 'z'],
  ]);
});

test('line numbers account for newlines inside quoted fields', () => {
  const { records } = parseCsv('a,b\n"two\nlines",z\nnext,row\n');
  assert.deepEqual(records.map((r) => r.line), [2, 4]);
});

test('CRLF line ends and a BOM are accepted', () => {
  const { header, records } = parseCsv('﻿name,class\r\nMira,warden\r\n');
  assert.deepEqual(header, ['name', 'class']);
  assert.equal(records[0].values.class, 'warden');
});

test('blank lines are skipped and short rows get empty strings', () => {
  const { records } = parseCsv('a,b,c\n\n1,2\n\n');
  assert.equal(records.length, 1);
  assert.deepEqual(records[0].values, { a: '1', b: '2', c: '' });
});

test('extra values are kept aside so callers can report them', () => {
  const { records } = parseCsv('a,b\n1,2,3,4\n');
  assert.deepEqual(records[0].values.__extra, ['3', '4']);
});

test('an unclosed quote is an error with the line it started on', () => {
  assert.throws(() => parseCsvRows('a\n"oops\nmore'), (err) => err.line === 2);
});

test('empty text has no header and no records', () => {
  assert.deepEqual(parseCsv(''), { header: [], records: [] });
  assert.deepEqual(parseCsv('\n\n'), { header: [], records: [] });
});

test('toCsv quotes only when needed and round-trips', () => {
  const text = toCsv(['name', 'notes'], [
    { name: 'Mira', notes: 'plain' },
    { name: 'Tobin', notes: 'has, comma' },
    { name: 'Sefa', notes: 'says "hi"' },
    { name: 'Corvin', notes: null },
  ]);
  assert.equal(text, 'name,notes\nMira,plain\nTobin,"has, comma"\nSefa,"says ""hi"""\nCorvin,\n');
  const back = parseCsv(text).records.map((r) => r.values.notes);
  assert.deepEqual(back, ['plain', 'has, comma', 'says "hi"', '']);
});
