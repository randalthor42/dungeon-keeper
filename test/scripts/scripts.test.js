import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSample, writeSample, STORY, HEROES } from '../../scripts/make-sample.js';
import { checkSample } from '../../scripts/check-sample.js';
import { foldersFor } from '../../scripts/test.js';
import { tempDir } from '../helpers/context.js';

test('the sample is the same every time for the same seed', () => {
  const a = buildSample({ seed: 42 });
  const b = buildSample({ seed: 42 });
  assert.equal(JSON.stringify(a.store), JSON.stringify(b.store));
  assert.notEqual(JSON.stringify(buildSample({ seed: 7 }).store), JSON.stringify(a.store));
});

test('the sample has the heroes, eight closed sessions and some loot', () => {
  const { store } = buildSample();
  assert.deepEqual(store.characters.map((c) => c.name), HEROES.map((h) => h.name));
  assert.equal(store.sessions.length, 8);
  assert.ok(store.sessions.every((s) => s.closed));
  assert.ok(store.encounters.length >= 8);
  assert.ok(store.encounters.every((e) => e.initiative));
  assert.ok(store.ledger.length >= 9);
  assert.ok(store.characters.every((c) => c.level >= 2), 'everyone levelled up at least once');
});

test('session count is limited by the story', () => {
  assert.equal(buildSample({ sessions: 3 }).store.sessions.length, 3);
  assert.equal(buildSample({ sessions: 99 }).store.sessions.length, STORY.length);
});

test('writeSample writes three files', (t) => {
  const dir = tempDir(t);
  writeSample(dir, buildSample({ sessions: 2 }));
  assert.equal(JSON.parse(readFileSync(join(dir, 'store.json'), 'utf8')).sessions.length, 2);
  assert.match(readFileSync(join(dir, 'characters.csv'), 'utf8'), /^id,name,class/);
  assert.equal(JSON.parse(readFileSync(join(dir, 'campaign-export.json'), 'utf8')).format, 'dungeon-keeper/campaign');
});

test('checked-in sample matches the generator', () => {
  assert.deepEqual(checkSample(), []);
});

test('check-sample notices a changed file', (t) => {
  const dir = tempDir(t);
  writeSample(dir, buildSample({ sessions: 2 }));
  const problems = checkSample(dir);
  assert.ok(problems.some((p) => /store.json differs/.test(p)));
});

test('test groups', () => {
  assert.deepEqual(foldersFor('api'), ['api', 'cli']);
  assert.ok(foldersFor('domain').includes('dice'));
  assert.ok(!foldersFor('domain').includes('cli'));
  assert.equal(foldersFor('nope'), null);
});
