import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createFileStore } from '../../src/store/fileStore.js';
import { createMemoryStore } from '../../src/store/memoryStore.js';
import { emptyStore, checkShape, checkReferences, CURRENT_SCHEMA_VERSION, COLLECTIONS } from '../../src/store/schema.js';
import { migrate, plan, versionOf } from '../../src/store/migrations/index.js';
import { StoreError, NotFoundError } from '../../src/util/errors.js';
import { testClock, tempDir, fixture } from '../helpers/context.js';

const clock = testClock();

test('empty store has every collection at the current version', () => {
  const s = emptyStore(clock.iso());
  assert.equal(s.schemaVersion, CURRENT_SCHEMA_VERSION);
  for (const c of COLLECTIONS) assert.deepEqual(s[c], []);
  assert.deepEqual(checkShape(s), []);
});

test('checkShape finds missing collections and duplicate ids', () => {
  const s = emptyStore(clock.iso());
  delete s.items;
  s.characters.push({ id: 'a' }, { id: 'a' }, {});
  const problems = checkShape(s);
  assert.ok(problems.some((p) => p.path === 'items'));
  assert.ok(problems.some((p) => /duplicate id "a"/.test(p.message)));
  assert.ok(problems.some((p) => p.path === 'characters[2].id'));
});

test('checkReferences finds records pointing nowhere', () => {
  const s = emptyStore(clock.iso());
  s.characters.push({ id: 'c', campaignId: 'nope' });
  s.sessions.push({ id: 's', campaignId: 'nope', attendees: ['ghost'], encounterIds: ['gone'] });
  const msgs = checkReferences(s).map((p) => p.message);
  assert.ok(msgs.includes('unknown campaign "nope"'));
  assert.ok(msgs.includes('unknown character "ghost"'));
  assert.ok(msgs.includes('unknown encounter "gone"'));
});

test('v0 file migrates to current: class → className, gold → ledger', () => {
  const raw = JSON.parse(fixture('store-v0.json'));
  assert.equal(versionOf(raw), 0);
  assert.equal(plan(raw).length, 2);
  const { store, applied } = migrate(raw, { nowIso: clock.iso() });
  assert.equal(applied.length, 2);
  assert.equal(store.schemaVersion, CURRENT_SCHEMA_VERSION);
  const brin = store.characters.find((c) => c.id === 'brin');
  assert.equal(brin.className, 'warden');
  assert.ok(!('class' in brin));
  assert.ok(!('gold' in brin));
  assert.deepEqual(store.ledger.map((l) => [l.characterId, l.amount]), [['brin', 37]]);
  assert.deepEqual(store.items, []);
  assert.deepEqual(checkShape(store), []);
});

test('a store from a newer app is refused, not downgraded', () => {
  assert.throws(() => plan(JSON.parse(fixture('store-future.json'))), (err) => err instanceof StoreError && /newer than this/.test(err.message));
  assert.throws(() => plan({ schemaVersion: 'two' }), /invalid schemaVersion/);
});

test('file store: init, update, read', (t) => {
  const dir = tempDir(t);
  const path = join(dir, 'campaign.json');
  const store = createFileStore(path, { clock });
  assert.equal(store.exists(), false);
  assert.throws(() => store.read(), NotFoundError);
  store.init();
  assert.throws(() => store.init(), /already exists/);
  const result = store.update((s) => {
    s.campaigns.push({ id: 'x', name: 'X' });
    return 'done';
  });
  assert.equal(result, 'done');
  assert.equal(store.read().campaigns[0].id, 'x');
  assert.ok(!existsSync(`${path}.tmp`));
  assert.ok(!existsSync(`${path}.lock`));
});

test('file store: init --force keeps a backup of the old file', (t) => {
  const dir = tempDir(t);
  const path = join(dir, 'campaign.json');
  const store = createFileStore(path, { clock });
  store.init();
  store.init({ force: true });
  assert.ok(readdirSync(dir).some((f) => f.startsWith('campaign.json.bak-')));
});

test('file store: a failing update writes nothing', (t) => {
  const dir = tempDir(t);
  const path = join(dir, 'campaign.json');
  const store = createFileStore(path, { clock });
  store.init();
  const before = readFileSync(path, 'utf8');
  assert.throws(() => store.update((s) => {
    s.campaigns.push({ id: 'half' });
    throw new Error('boom');
  }), /boom/);
  assert.equal(readFileSync(path, 'utf8'), before);
  assert.ok(!existsSync(`${path}.lock`), 'lock is released after an error');
});

test('file store: old file is backed up before the first migrated save', (t) => {
  const dir = tempDir(t);
  const path = join(dir, 'old.json');
  writeFileSync(path, fixture('store-v0.json'));
  const store = createFileStore(path, { clock });
  assert.equal(store.read().schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(store.lastMigrations.length, 2);
  assert.equal(JSON.parse(readFileSync(path, 'utf8')).schemaVersion, undefined, 'reading alone does not rewrite the file');
  store.update(() => {});
  assert.equal(JSON.parse(readFileSync(path, 'utf8')).schemaVersion, CURRENT_SCHEMA_VERSION);
  const backups = readdirSync(dir).filter((f) => f.startsWith('old.json.bak-'));
  assert.equal(backups.length, 1);
  assert.equal(JSON.parse(readFileSync(join(dir, backups[0]), 'utf8')).schemaVersion, undefined);
});

test('file store: a lock held by another process blocks writes', (t) => {
  const dir = tempDir(t);
  const path = join(dir, 'campaign.json');
  const store = createFileStore(path, { clock });
  store.init();
  writeFileSync(`${path}.lock`, '12345');
  assert.throws(() => store.update(() => {}), /locked by another process/);
});

test('file store: broken JSON is reported with a position', (t) => {
  const dir = tempDir(t);
  const path = join(dir, 'broken.json');
  writeFileSync(path, '{ "campaigns": [ }');
  assert.throws(() => createFileStore(path, { clock }).read(), /broken\.json is not valid JSON/);
});

test('memory store: reads are copies and writes are counted', () => {
  const store = createMemoryStore(null, { clock });
  const a = store.read();
  a.campaigns.push({ id: 'sneaky' });
  assert.equal(store.read().campaigns.length, 0);
  store.update((s) => s.campaigns.push({ id: 'real' }));
  assert.equal(store.writes, 1);
  assert.equal(store.read().campaigns[0].id, 'real');
});

test('memory store: a failing update leaves data unchanged', () => {
  const store = createMemoryStore(null, { clock });
  assert.throws(() => store.update((s) => {
    s.campaigns.push({ id: 'x' });
    throw new Error('no');
  }));
  assert.equal(store.read().campaigns.length, 0);
  assert.equal(store.writes, 0);
});
