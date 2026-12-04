import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slugify, uniqueId, isValidId, idProblem, MAX_ID_LENGTH } from '../../src/util/ids.js';
import { parseArgv, intOption, listOption, requireOption } from '../../src/util/args.js';
import { UsageError } from '../../src/util/errors.js';

test('slugify makes lowercase dash ids and folds accents', () => {
  assert.equal(slugify('Mira Thorn'), 'mira-thorn');
  assert.equal(slugify("Élan d'Arc"), 'elan-darc');
  assert.equal(slugify('  The   Ember--Vale!  '), 'the-ember-vale');
  assert.equal(slugify('!!!'), '');
});

test('slugify cuts long names without a trailing dash', () => {
  const id = slugify('a'.repeat(47) + ' b');
  assert.ok(id.length <= MAX_ID_LENGTH);
  assert.ok(!id.endsWith('-'));
});

test('uniqueId adds -2, -3 when taken', () => {
  assert.equal(uniqueId('Goblin', []), 'goblin');
  assert.equal(uniqueId('Goblin', ['goblin']), 'goblin-2');
  assert.equal(uniqueId('Goblin', new Set(['goblin', 'goblin-2'])), 'goblin-3');
  assert.equal(uniqueId('???', []), null);
});

test('id validation', () => {
  assert.ok(isValidId('ash-hound'));
  assert.ok(!isValidId('Ash Hound'));
  assert.ok(!isValidId('-x'));
  assert.ok(!isValidId('a--b'));
  assert.match(idProblem(''), /required/);
  assert.match(idProblem('A'), /a-z/);
  assert.equal(idProblem('ok-1'), null);
});

test('parseArgv: values, = form, booleans, aliases and --', () => {
  const r = parseArgv(['campaign', 'create', '--name', 'Vale', '--id=v', '--force', '-h', '--', '--not-an-option'], {
    booleans: ['force', 'help'],
    aliases: { h: 'help' },
  });
  assert.deepEqual(r.positionals, ['campaign', 'create', '--not-an-option']);
  assert.deepEqual(r.options, { name: 'Vale', id: 'v', force: true, help: true });
});

test('parseArgv: negative numbers are values, not flags', () => {
  const r = parseArgv(['gold', 'add', '--amount', '-5'], {});
  assert.equal(r.options.amount, '-5');
});

test('parseArgv: --no-flag turns a boolean off', () => {
  assert.equal(parseArgv(['--no-award'], { booleans: ['award'] }).options.award, false);
});

test('parseArgv: repeated options need to be declared repeatable', () => {
  assert.throws(() => parseArgv(['--to', 'a', '--to', 'b']), UsageError);
  assert.deepEqual(parseArgv(['--to', 'a', '--to', 'b'], { repeatable: ['to'] }).options.to, ['a', 'b']);
});

test('parseArgv: a value option at the end needs a value', () => {
  assert.throws(() => parseArgv(['--name']), /needs a value/);
  assert.throws(() => parseArgv(['--force=maybe'], { booleans: ['force'] }), /takes no value/);
});

test('intOption checks whole numbers and range', () => {
  assert.equal(intOption({ n: '12' }, 'n'), 12);
  assert.equal(intOption({}, 'n'), undefined);
  assert.throws(() => intOption({ n: '1.5' }, 'n'), /whole number/);
  assert.throws(() => intOption({ n: '0' }, 'n', { min: 1 }), /at least 1/);
  assert.throws(() => intOption({ n: '99' }, 'n', { max: 20 }), /at most 20/);
});

test('listOption splits commas and repeated values', () => {
  assert.deepEqual(listOption({ to: 'a, b,,c' }, 'to'), ['a', 'b', 'c']);
  assert.deepEqual(listOption({ to: ['a', 'b,c'] }, 'to'), ['a', 'b', 'c']);
  assert.deepEqual(listOption({}, 'to'), []);
});

test('requireOption names the missing option', () => {
  assert.throws(() => requireOption({}, 'name', 'campaign name'), /missing --name \(campaign name\)/);
  assert.equal(requireOption({ name: 'x' }, 'name'), 'x');
});
