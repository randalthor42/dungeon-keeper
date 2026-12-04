import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCampaignService } from '../../src/campaigns/service.js';
import { resolveCampaignId, findInCampaign } from '../../src/services/lookup.js';
import { loadConfig, validateConfig, DEFAULTS } from '../../src/config.js';
import { memoryContext, smallParty, testConfig, tempDir } from '../helpers/context.js';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

test('create campaign: id from name, defaults for date and level table', () => {
  const ctx = memoryContext();
  const c = createCampaignService(ctx).create({ name: '  The Ember Vale ' });
  assert.equal(c.id, 'the-ember-vale');
  assert.equal(c.name, 'The Ember Vale');
  assert.equal(c.startedOn, '2026-12-04');
  assert.equal(c.levelTable, 'standard');
  assert.equal(c.status, 'active');
});

test('create campaign: problems are listed together', () => {
  const ctx = memoryContext();
  assert.throws(
    () => createCampaignService(ctx).create({ name: '', id: 'Bad Id', startedOn: '2026-02-31', levelTable: 'epic' }),
    (err) => err.problems.length === 4,
  );
});

test('duplicate explicit id is a conflict; generated ids get a suffix', () => {
  const svc = createCampaignService(memoryContext());
  svc.create({ name: 'Vale' });
  assert.equal(svc.create({ name: 'Vale' }).id, 'vale-2');
  assert.throws(() => svc.create({ id: 'vale', name: 'Other' }), (err) => err.kind === 'conflict');
});

test('list counts active characters and sessions', () => {
  const { services } = smallParty({ levels: [1, 1, 1] });
  services.sessions.create({});
  const [row] = services.campaigns.list();
  assert.equal(row.characters, 3);
  assert.equal(row.sessions, 1);
  assert.equal(services.campaigns.list({ status: 'archived' }).length, 0);
});

test('update: only known fields; level table locked once sessions exist', () => {
  const { services } = smallParty();
  assert.throws(() => services.campaigns.update('vale', { id: 'x' }), /id: cannot be changed/);
  services.campaigns.update('vale', { levelTable: 'quick', setting: ' Marshes ' });
  assert.equal(services.campaigns.get('vale').setting, 'Marshes');
  services.sessions.create({});
  assert.throws(() => services.campaigns.update('vale', { levelTable: 'standard' }), /already has sessions/);
});

test('archive then remove; removing a campaign with sessions needs force', () => {
  const { services, ctx } = smallParty();
  services.sessions.create({});
  services.campaigns.archive('vale');
  assert.equal(services.campaigns.get('vale').status, 'archived');
  assert.throws(() => services.campaigns.remove('vale'), /use --force/);
  const res = services.campaigns.remove('vale', { force: true });
  assert.deepEqual(res.removed, { characters: 2, encounters: 0, sessions: 1, items: 0, ledger: 0 });
  assert.equal(ctx.store.read().characters.length, 0);
});

test('resolveCampaignId', () => {
  const ctx = memoryContext();
  const svc = createCampaignService(ctx);
  assert.throws(() => resolveCampaignId(ctx.store.read(), undefined), /no active campaign/);
  svc.create({ id: 'a', name: 'A' });
  assert.equal(resolveCampaignId(ctx.store.read(), undefined), 'a');
  svc.create({ id: 'b', name: 'B' });
  assert.throws(() => resolveCampaignId(ctx.store.read(), undefined), /pass --campaign \(a, b\)/);
  svc.archive('b');
  assert.equal(resolveCampaignId(ctx.store.read(), undefined), 'a');
  assert.throws(() => resolveCampaignId(ctx.store.read(), 'zzz'), /not found/);
});

test('findInCampaign checks ownership', () => {
  const { ctx, ids } = smallParty();
  assert.throws(() => findInCampaign(ctx.store.read(), 'characters', ids[0], 'other', 'character'), /belongs to campaign "vale"/);
});

test('config: defaults, file, env and overrides', (t) => {
  const cfg = testConfig();
  assert.equal(cfg.port, DEFAULTS.port);
  assert.ok(cfg.store.endsWith(join('runtime', 'campaign.json')));
  const env = loadConfig({ env: { DK_PORT: '4000', DK_STORE: 'x.json' } });
  assert.equal(env.port, 4000);
  assert.ok(env.store.endsWith('x.json'));
  const dir = tempDir(t);
  const file = join(dir, 'my.json');
  writeFileSync(file, JSON.stringify({ port: 5000, colour: 'red' }));
  assert.throws(() => loadConfig({ configPath: file, env: {} }), /colour: unknown setting/);
  writeFileSync(file, JSON.stringify({ port: 5000, store: 'data/c.json' }));
  const fromFile = loadConfig({ configPath: file, env: {} });
  assert.equal(fromFile.port, 5000);
  assert.equal(fromFile.store, join(dir, 'data', 'c.json'));
  assert.throws(() => loadConfig({ configPath: join(dir, 'missing.json'), env: {} }), /not found/);
  assert.equal(validateConfig({ ...DEFAULTS, port: -1 }).length, 1);
});
