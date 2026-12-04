import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { cli, tempDir, SAMPLE_STORE, FIXTURES } from '../helpers/context.js';
import { COMMANDS } from '../../src/cli/registry.js';

function sampleCopy(t) {
  const dir = tempDir(t);
  const store = join(dir, 'store.json');
  copyFileSync(SAMPLE_STORE, store);
  return { dir, store };
}

test('help and unknown commands', async () => {
  const help = await cli(['help']);
  assert.equal(help.code, 0);
  for (const c of COMMANDS) assert.match(help.out, new RegExp(`dk ${c.name}`));
  assert.equal((await cli([])).code, 1);
  const bad = await cli(['fly']);
  assert.equal(bad.code, 1);
  assert.match(bad.err, /unknown command "fly"/);
  assert.match((await cli(['character', '--help'])).out, /dk character create/);
  assert.match((await cli(['help', 'roll'])).out, /dk roll <expression>/);
});

test('subcommand errors', async () => {
  const none = await cli(['character']);
  assert.equal(none.code, 1);
  assert.match(none.err, /needs a subcommand/);
  const bad = await cli(['character', 'fly']);
  assert.match(bad.err, /unknown subcommand "character fly"/);
});

test('init creates a store and refuses to overwrite', async (t) => {
  const store = join(tempDir(t), 'new.json');
  assert.equal((await cli(['init', '--store', store])).code, 0);
  assert.ok(existsSync(store));
  const again = await cli(['init', '--store', store]);
  assert.equal(again.code, 2);
  assert.match(again.err, /already exists/);
  assert.equal((await cli(['init', '--store', store, '--force'])).code, 0);
});

test('a missing store is "not found" (exit 3)', async (t) => {
  const r = await cli(['campaign', 'list', '--store', join(tempDir(t), 'nope.json')]);
  assert.equal(r.code, 3);
  assert.match(r.err, /store file .* not found/);
});

test('full flow on a new store', async (t) => {
  const store = join(tempDir(t), 's.json');
  const run = (...args) => cli([...args, '--store', store]);
  assert.equal((await run('init')).code, 0);
  assert.match((await run('campaign', 'create', '--name', 'Test Vale')).out, /created campaign test-vale/);
  assert.match((await run('character', 'create', '--name', 'Ada', '--class', 'warden', '--abilities', 'str=16,dex=12,con=15,int=8,wis=10,cha=10')).out, /level 1 warden, 12 HP/);
  assert.match((await run('character', 'create', '--name', 'Bram', '--class', 'blade', '--xp', '300')).out, /level 2 blade/);
  assert.match((await run('encounter', 'create', '--name', 'Ford', '--monsters', 'vale-wolf:2')).out, /created encounter ford/);
  assert.match((await run('session', 'create', '--date', '2026-12-01')).out, /created session test-vale-s01 \(2 attending\)/);
  assert.match((await run('session', 'encounter', 'test-vale-s01', 'ford')).out, /XP so far 100/);
  assert.match((await run('session', 'xp', 'test-vale-s01', '--amount', '250', '--reason', 'rescue', '--to', 'ada')).out, /XP so far 350/);
  const closed = await run('session', 'close', 'test-vale-s01');
  assert.match(closed.out, /ada: level 1 → 2/);
  const show = await run('character', 'show', 'ada', '--format', 'json');
  assert.equal(JSON.parse(show.out).level, 2);
  assert.match((await run('session', 'recap', 'test-vale-s01')).out, /Ada reached level 2!/);
  assert.equal((await run('check')).code, 0);
});

test('validation errors print every problem and exit 2', async (t) => {
  const { store } = sampleCopy(t);
  const r = await cli(['character', 'create', '--name', 'X', '--class', 'paladin', '--level', '3', '--abilities', 'str=99', '--store', store]);
  assert.equal(r.code, 2);
  assert.match(r.err, /className: unknown class "paladin"/);
  assert.match(r.err, /abilities\.str: must be 1–30/);
});

test('usage errors exit 1', async (t) => {
  const { store } = sampleCopy(t);
  assert.equal((await cli(['character', 'create', '--class', 'blade', '--store', store])).code, 1);
  assert.equal((await cli(['character', 'create', '--name', 'X', '--class', 'blade', '--level', 'two', '--store', store])).code, 1);
  assert.equal((await cli(['character', 'list', 'extra', '--store', store])).code, 1);
  assert.equal((await cli(['campaign', 'list', '--format', 'xml', '--store', store])).code, 1);
});

test('list commands on the sample, table and JSON', async (t) => {
  const { store } = sampleCopy(t);
  const chars = await cli(['character', 'list', '--store', store]);
  assert.match(chars.out, /^Id\s+Name\s+Class\s+Lvl/);
  assert.equal(chars.out.trim().split('\n').length, 6);
  const json = JSON.parse((await cli(['session', 'list', '--format', 'json', '--store', store])).out);
  assert.equal(json.length, 8);
  assert.match((await cli(['monster', 'list', '--max-cr', '1/4', '--store', store])).out, /Vale Wolf/);
  assert.match((await cli(['gold', 'balance', '--store', store])).out, /\(party fund\)/);
  assert.match((await cli(['item', 'list', '--store', store])).out, /Holder/);
  assert.match((await cli(['encounter', 'list', '--store', store])).out, /The drowned chapel/);
  assert.match((await cli(['rules', 'classes'])).out, /warden\s+Warden\s+d10/);
  assert.match((await cli(['rules', 'levels', 'standard'])).out, /level  2: 300 XP/);
  assert.match((await cli(['rules', 'budgets', '--max-level', '2'])).out, /2\s+125\s+250\s+375\s+563/);
});

test('encounter rate, initiative with a seed is repeatable', async (t) => {
  const { store } = sampleCopy(t);
  const rate = await cli(['encounter', 'rate', '--monsters', 'cave-brute', '--store', store]);
  assert.match(rate.out, /Difficulty: (EASY|MEDIUM|HARD|DEADLY)/);
  await cli(['encounter', 'create', '--name', 'Gate', '--monsters', 'rust-knight:2', '--store', store]);
  const a = await cli(['encounter', 'initiative', 'gate', '--seed', '4', '--store', store]);
  const b = await cli(['encounter', 'initiative', 'gate', '--seed', '4', '--store', store]);
  assert.equal(a.out, b.out);
  assert.match(a.out, /Rust Knight 2/);
  const bad = await cli(['encounter', 'rate', '--monsters', 'Rust Knight', '--store', store]);
  assert.equal(bad.code, 2);
});

test('roll: seeded, times, stats, json', async () => {
  const a = await cli(['roll', '2d6+3', '--seed', '9']);
  assert.equal(a.out, (await cli(['roll', '2d6+3', '--seed', '9'])).out);
  assert.match(a.out, /^2d6\+3: \[\d, \d\] \+ 3 = \d+\n$/);
  const many = await cli(['roll', '1d4', '--times', '3', '--seed', '1']);
  assert.match(many.out, /total of 3 rolls/);
  assert.match((await cli(['roll', '4d6kh3', '--stats'])).out, /estimated from 20000 rolls/);
  assert.equal(JSON.parse((await cli(['roll', '1d20', 'adv', '--seed', '2', '--format', 'json'])).out).results[0].advantage, 'adv');
  const bad = await cli(['roll', '2d']);
  assert.equal(bad.code, 2);
  assert.match(bad.err, /bad dice expression/);
  assert.equal((await cli(['roll'])).code, 1);
});

test('import characters: exit 2 when rows are skipped, --strict imports nothing', async (t) => {
  const { store } = sampleCopy(t);
  const strict = await cli(['import', 'characters', join(FIXTURES, 'characters-bad.csv'), '--strict', '--store', store]);
  assert.equal(strict.code, 2);
  assert.match(strict.err, /nothing imported because of --strict/);
  const loose = await cli(['import', 'characters', join(FIXTURES, 'characters-bad.csv'), '--store', store]);
  assert.equal(loose.code, 2);
  assert.match(loose.out, /imported 1 character, skipped 6/);
  assert.match(loose.out, /line 4: className: unknown class "paladin"/);
  const good = await cli(['import', 'characters', join(FIXTURES, 'characters-good.csv'), '--dry-run', '--store', store]);
  assert.equal(good.code, 0);
  assert.match(good.out, /would import 3 characters/);
});

test('import characters from stdin', async (t) => {
  const { store } = sampleCopy(t);
  const r = await cli(['import', 'characters', '-', '--store', store], { stdin: 'name,class\nNell,skald\n' });
  assert.equal(r.code, 0);
  assert.match(r.out, /imported 1 character/);
});

test('monster add/remove via the CLI', async (t) => {
  const { store } = sampleCopy(t);
  const add = await cli(['monster', 'add', join(FIXTURES, 'monster-custom.json'), '--store', store]);
  assert.match(add.out, /added custom monster reed-stalker \(CR 1, 200 XP\)/);
  assert.match((await cli(['monster', 'show', 'reed-stalker', '--store', store])).out, /Hooked claw: \+5 to hit, 1d10\+3 slashing/);
  assert.equal((await cli(['monster', 'add', join(FIXTURES, 'monster-custom.json'), '--store', store])).code, 2);
  assert.equal((await cli(['monster', 'remove', 'reed-stalker', '--store', store])).code, 0);
  assert.equal((await cli(['monster', 'show', 'reed-stalker', '--store', store])).code, 3);
});

test('export: stdout, --out refuses to overwrite without --force', async (t) => {
  const { dir, store } = sampleCopy(t);
  const csv = await cli(['export', 'characters', '--store', store]);
  assert.match(csv.out, /^id,name,class/);
  const out = join(dir, 'camp.json');
  assert.equal((await cli(['export', 'campaign', 'the-ember-vale', '--out', out, '--store', store])).code, 0);
  assert.equal(JSON.parse(readFileSync(out, 'utf8')).campaign.id, 'the-ember-vale');
  assert.equal((await cli(['export', 'campaign', 'the-ember-vale', '--out', out, '--store', store])).code, 1);
  const dry = await cli(['import', 'campaign', out, '--dry-run', '--store', store]);
  assert.equal(dry.code, 2);
  assert.match(dry.out, /would be refused/);
});

test('gold and items via the CLI', async (t) => {
  const { store } = sampleCopy(t);
  assert.match((await cli(['gold', 'add', '--amount', '20', '--to', 'mira-thorn', '--reason', 'bounty', '--store', store])).out, /\+20 to mira-thorn \(balance 20\)/);
  const spend = await cli(['gold', 'spend', '--amount', '50', '--from', 'mira-thorn', '--reason', 'horse', '--store', store]);
  assert.equal(spend.code, 2);
  assert.match(spend.err, /has 20 gold; cannot spend 50/);
  assert.match((await cli(['item', 'add', '--name', 'Lantern', '--kind', 'gear', '--holder', 'tobin-reed', '--store', store])).out, /added lantern/);
  assert.match((await cli(['item', 'give', 'lantern', 'party', '--store', store])).out, /held by the party/);
  assert.match((await cli(['gold', 'ledger', '--character', 'mira-thorn', '--store', store])).out, /bounty/);
});

test('check reports problems in a damaged store', async (t) => {
  const { store } = sampleCopy(t);
  const data = JSON.parse(readFileSync(store, 'utf8'));
  data.characters[0].level = 9;
  data.sessions[0].attendees.push('ghost');
  writeFileSync(store, JSON.stringify(data));
  const r = await cli(['check', '--store', store]);
  assert.equal(r.code, 2);
  assert.match(r.out, /unknown character "ghost"/);
  assert.match(r.out, /is level 9 but has/);
});

test('check migrates an old store in memory and says so', async (t) => {
  const store = join(tempDir(t), 'old.json');
  copyFileSync(join(FIXTURES, 'store-v0.json'), store);
  const r = await cli(['check', '--store', store]);
  assert.match(r.out, /migrated in memory: 0 → 1/);
  assert.match(r.out, /migrated in memory: 1 → 2/);
});
