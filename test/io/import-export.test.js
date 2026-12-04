import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCharactersCsv, writeCharactersCsv } from '../../src/io/charactersCsv.js';
import { createImportService } from '../../src/io/importService.js';
import { formatReport } from '../../src/io/report.js';
import { createCampaignService } from '../../src/campaigns/service.js';
import { memoryContext, sampleContext, fixture } from '../helpers/context.js';

function ctxWithCampaign() {
  const ctx = memoryContext();
  createCampaignService(ctx).create({ id: 'vale', name: 'Vale' });
  return ctx;
}

test('readCharactersCsv: good file', () => {
  const ctx = ctxWithCampaign();
  const { rows, report, headerProblems } = readCharactersCsv(fixture('characters-good.csv'), { classes: ctx.classes });
  assert.deepEqual(headerProblems, []);
  assert.equal(rows.length, 3);
  assert.equal(report.skipped.length, 0);
  assert.equal(rows[0].input.notes, 'Tracker, quiet');
  assert.equal(rows[1].input.level, undefined);
});

test('readCharactersCsv: each bad row is reported with its line', () => {
  const ctx = ctxWithCampaign();
  const { rows, report } = readCharactersCsv(fixture('characters-bad.csv'), { classes: ctx.classes });
  assert.deepEqual(rows.map((r) => r.input.name), ['Good One', 'Mismatch']);
  const byLine = Object.fromEntries(report.skipped.map((s) => [s.line, s.problems.map((p) => p.message).join('; ')]));
  assert.match(byLine[3], /required/);
  assert.match(byLine[4], /unknown class "paladin"/);
  assert.match(byLine[5], /"two" is not a whole number/);
  assert.match(byLine[7], /same name as line 2/);
  assert.match(byLine[8], /more value\(s\) than columns/);
});

test('readCharactersCsv: header problems stop the import', () => {
  const ctx = ctxWithCampaign();
  assert.deepEqual(readCharactersCsv('player\nx\n', { classes: ctx.classes }).headerProblems, ['missing column "name"', 'missing column "class"']);
  assert.match(readCharactersCsv('name,class,str,dex\nA,blade,1,2\n', { classes: ctx.classes }).headerProblems[0], /all six ability columns/);
  assert.match(readCharactersCsv('name,class,name\n', { classes: ctx.classes }).headerProblems[0], /listed twice/);
  const r = readCharactersCsv('name,class,colour\nA,blade,red\n', { classes: ctx.classes });
  assert.match(r.report.warnings[0], /ignored column\(s\): colour/);
});

test('importCharacters: good rows go in, bad rows are listed; level/xp mismatch caught at save', () => {
  const ctx = ctxWithCampaign();
  const report = createImportService(ctx).importCharacters(fixture('characters-bad.csv'));
  assert.deepEqual(report.imported.map((r) => r.name), ['Good One']);
  assert.ok(report.skipped.some((s) => s.line === 6 && /does not match/.test(s.problems[0].message)));
  assert.deepEqual(report.skipped.map((s) => s.line), [...report.skipped.map((s) => s.line)].sort((a, b) => a - b));
  const text = formatReport(report, 'character');
  assert.match(text, /imported 1 character, skipped 6/);
});

test('importCharacters --strict imports nothing when any row is bad', () => {
  const ctx = ctxWithCampaign();
  const report = createImportService(ctx).importCharacters(fixture('characters-bad.csv'), { strict: true });
  assert.equal(report.imported.length, 0);
  assert.equal(report.strictFailed, true);
  assert.equal(ctx.store.read().characters.length, 0);
});

test('importCharacters --dry-run writes nothing', () => {
  const ctx = ctxWithCampaign();
  const writes = ctx.store.writes;
  const report = createImportService(ctx).importCharacters(fixture('characters-good.csv'), { dryRun: true });
  assert.equal(report.imported.length, 3);
  assert.equal(ctx.store.writes, writes);
  assert.match(formatReport(report), /would import 3 rows/);
});

test('importCharacters refuses names already in the campaign', () => {
  const ctx = ctxWithCampaign();
  const io = createImportService(ctx);
  io.importCharacters(fixture('characters-good.csv'));
  const again = io.importCharacters(fixture('characters-good.csv'));
  assert.equal(again.imported.length, 0);
  assert.equal(again.skipped.length, 3);
});

test('character CSV export → import round trip', () => {
  const sample = sampleContext();
  const csv = createImportService(sample).exportCharacters({ campaignId: 'the-ember-vale' });
  const ctx = memoryContext();
  createCampaignService(ctx).create({ id: 'copy', name: 'Copy' });
  const report = createImportService(ctx).importCharacters(csv);
  assert.equal(report.imported.length, 4);
  const rows = (store) => store.characters.map((c) => [c.name, c.className, c.level, c.xp, c.maxHp]).sort((x, y) => x[0].localeCompare(y[0]));
  const a = rows(sample.store.read());
  const b = rows(ctx.store.read());
  assert.deepEqual(b, a);
  assert.equal(writeCharactersCsv([]), 'id,name,class,player,level,xp,str,dex,con,int,wis,cha,hp,notes\n');
});

test('importMonsters: valid ones are added, invalid ones listed by position', () => {
  const ctx = memoryContext();
  const text = JSON.stringify([JSON.parse(fixture('monster-custom.json')), JSON.parse(fixture('monster-bad.json'))]);
  const report = createImportService(ctx).importMonsters(text);
  assert.deepEqual(report.imported.map((m) => m.id), ['reed-stalker']);
  assert.equal(report.skipped[0].line, 2);
  const dup = createImportService(ctx).importMonsters(fixture('monster-custom.json'));
  assert.match(dup.skipped[0].problems[0].message, /already exists/);
  assert.equal(createImportService(ctx).importMonsters(fixture('monster-custom.json'), { replace: true }).imported[0].replaced, true);
  assert.throws(() => createImportService(ctx).importMonsters('[oops'), /not valid JSON/);
});

test('campaign export → import into an empty store gives the same records', () => {
  const sample = sampleContext();
  const doc = createImportService(sample).exportCampaign('the-ember-vale');
  assert.equal(doc.format, 'dungeon-keeper/campaign');
  assert.equal(doc.characters.length, 4);
  const ctx = memoryContext();
  const res = createImportService(ctx).importCampaign(JSON.stringify(doc));
  assert.equal(res.counts.sessions, 8);
  const src = sample.store.read();
  const dst = ctx.store.read();
  for (const c of ['campaigns', 'characters', 'encounters', 'sessions', 'items', 'ledger']) assert.deepEqual(dst[c], src[c], c);
});

test('campaign import refuses clashes and lists them; dry run reports them', () => {
  const sample = sampleContext();
  const text = JSON.stringify(createImportService(sample).exportCampaign('the-ember-vale'));
  const dry = createImportService(sample).importCampaign(text, { dryRun: true });
  assert.ok(dry.clashes.includes('campaign "the-ember-vale"'));
  assert.ok(dry.clashes.length > 20);
  assert.throws(() => createImportService(sample).importCampaign(text), (err) => err.kind === 'conflict' && err.details.clashes.length === dry.clashes.length);
});

test('campaign import checks format, versions and campaign ids', () => {
  const ctx = memoryContext();
  const io = createImportService(ctx);
  assert.throws(() => io.importCampaign('{"format":"other"}'), /cannot import/);
  const doc = createImportService(sampleContext()).exportCampaign('the-ember-vale');
  assert.throws(() => io.importCampaign(JSON.stringify({ ...doc, schemaVersion: 1 })), (err) => err.problems.some((p) => p.path === 'schemaVersion'));
  doc.characters[0].campaignId = 'elsewhere';
  assert.throws(() => io.importCampaign(JSON.stringify(doc)), (err) => err.problems.some((p) => p.path === 'characters[0].campaignId'));
});
