import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, buildRouter } from '../../src/http/server.js';
import { compilePattern } from '../../src/http/router.js';
import { page } from '../../src/http/query.js';
import { sampleContext, fixture } from '../helpers/context.js';

let server;
let base;

before(async () => {
  server = await startServer(sampleContext(), { port: 0, host: '127.0.0.1' });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((done) => server.close(done)));

async function call(method, path, body, headers = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: body === undefined ? headers : { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, body: json, headers: res.headers };
}

test('router patterns', () => {
  const { regex, keys } = compilePattern('/sessions/:id/recap');
  assert.deepEqual(keys, ['id']);
  assert.ok(regex.test('/sessions/a-s01/recap'));
  assert.ok(regex.test('/sessions/a-s01/recap/'));
  assert.ok(!regex.test('/sessions/a/b/recap'));
  assert.ok(buildRouter().routes.includes('GET /characters/:id'));
});

test('paging helper', () => {
  assert.deepEqual(page([1, 2, 3, 4], { limit: '2', offset: '1' }), { total: 4, offset: 1, limit: 2, items: [2, 3] });
  assert.throws(() => page([], { limit: '0' }), /limit/);
});

test('GET /health', async () => {
  const r = await call('GET', '/health');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, schemaVersion: 2, campaigns: 1 });
  assert.equal(r.headers.get('content-type'), 'application/json; charset=utf-8');
});

test('unknown routes 404, wrong method 405 with Allow', async () => {
  assert.equal((await call('GET', '/api/characters')).status, 404);
  const r = await call('DELETE', '/campaigns');
  assert.equal(r.status, 405);
  assert.match(r.headers.get('allow'), /GET/);
});

test('characters: list with paging and filters, show', async () => {
  const list = await call('GET', '/characters?limit=2');
  assert.equal(list.body.total, 4);
  assert.equal(list.body.items.length, 2);
  assert.equal((await call('GET', '/characters?class=warden')).body.items[0].id, 'mira-thorn');
  const one = await call('GET', '/characters/mira-thorn');
  assert.equal(one.body.modifiers.str, 2);
  const missing = await call('GET', '/characters/ghost');
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.body, { error: 'notFound', message: 'character "ghost" not found', details: { what: 'character', id: 'ghost' } });
  assert.equal((await call('GET', '/campaigns/the-ember-vale/characters')).body.length, 4);
});

test('POST /characters: 201, 422 with every problem, 400 for bad JSON', async () => {
  const ok = await call('POST', '/characters', { name: 'Nell Brook', className: 'skald' });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.id, 'nell-brook');
  const bad = await call('POST', '/characters', { name: '', className: 'paladin' });
  assert.equal(bad.status, 422);
  assert.equal(bad.body.details.problems.length, 2);
  const broken = await call('POST', '/characters', '{"name":');
  assert.equal(broken.status, 422);
  const wrongType = await call('POST', '/characters', 'name=x', { 'content-type': 'text/plain' });
  assert.equal(wrongType.status, 400);
});

test('PATCH /characters/:id', async () => {
  const r = await call('PATCH', '/characters/tobin-reed', { notes: 'owes the ferryman' });
  assert.equal(r.status, 200);
  assert.equal(r.body.notes, 'owes the ferryman');
});

test('conflicts are 409', async () => {
  const r = await call('POST', '/campaigns', { id: 'the-ember-vale', name: 'Again' });
  assert.equal(r.status, 409);
  assert.equal(r.body.error, 'conflict');
});

test('monsters: list, show, add custom', async () => {
  const list = await call('GET', '/monsters?maxCr=1/4');
  assert.ok(list.body.every((m) => ['0', '1/8', '1/4'].includes(m.challenge)));
  assert.equal((await call('GET', '/monsters/ash-hound')).body.averageHp, 22);
  const add = await call('POST', '/monsters', JSON.parse(fixture('monster-custom.json')));
  assert.equal(add.status, 201);
  assert.equal((await call('POST', '/monsters', JSON.parse(fixture('monster-custom.json')))).status, 409);
  assert.equal((await call('POST', '/monsters?replace=true', JSON.parse(fixture('monster-custom.json')))).status, 200);
});

test('encounters: rate, create from a string list, initiative', async () => {
  const rate = await call('GET', '/rate?monsters=vale-wolf:4&party=mira-thorn,tobin-reed');
  assert.equal(rate.body.party.length, 2);
  assert.ok(rate.body.difficulty.rating);
  assert.equal((await call('GET', '/rate')).status, 400);
  const created = await call('POST', '/encounters', { name: 'Bridge', monsters: 'bandit-cutthroat:4' });
  assert.equal(created.status, 201);
  const init = await call('POST', '/encounters/bridge/initiative', { seed: 3 });
  assert.equal(init.body.initiative.order.filter((c) => c.kind === 'monster').length, 4);
  assert.ok(init.body.initiative.order.filter((c) => c.kind === 'character').length >= 4);
  assert.equal((await call('GET', '/encounters/bridge')).body.initiative.seed, 3);
});

test('sessions: list, show, recap as text, xp and close', async () => {
  assert.equal((await call('GET', '/sessions')).body.length, 8);
  const recap = await call('GET', '/sessions/the-ember-vale-s02/recap');
  assert.equal(recap.headers.get('content-type'), 'text/plain; charset=utf-8');
  assert.match(recap.body, /The wolf ford/);
  const s = await call('POST', '/sessions', { date: '2026-12-05' });
  assert.equal(s.status, 201);
  assert.equal((await call('POST', `/sessions/${s.body.id}/xp`, { amount: 40, reason: 'scouting' })).status, 200);
  const closed = await call('POST', `/sessions/${s.body.id}/close`);
  assert.equal(closed.body.closed, true);
  assert.equal((await call('POST', `/sessions/${s.body.id}/close`)).status, 409);
});

test('items and gold', async () => {
  assert.equal((await call('POST', '/items', { name: 'Torch', kind: 'gear', quantity: 5 })).status, 201);
  const gold = await call('GET', '/gold');
  assert.equal(gold.body.at(-1).id, 'party');
  assert.ok((await call('GET', '/gold/ledger')).body.length >= 9);
});

test('dice: seeded roll and stats', async () => {
  const a = await call('GET', '/roll?dice=3d6&seed=5');
  const b = await call('GET', '/roll?dice=3d6&seed=5');
  assert.equal(a.body.total, b.body.total);
  assert.match(a.body.text, /^3d6: \[/);
  assert.deepEqual((await call('GET', '/roll?dice=2d6&stats=true')).body, { expression: '2d6', min: 2, max: 12, mean: 7, exact: true });
  assert.equal((await call('GET', '/roll?dice=2d')).status, 422);
  assert.equal((await call('GET', '/roll?dice=1d6&seed=x')).status, 400);
});

test('rules endpoints', async () => {
  assert.equal((await call('GET', '/rules/classes')).body.length, 6);
  assert.ok((await call('GET', '/rules/levels')).body.some((t) => t.id === 'quick'));
});
