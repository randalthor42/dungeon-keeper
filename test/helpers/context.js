// Test helpers: a context on a memory store with a fixed clock, plus the
// loaded sample store.

import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../../src/config.js';
import { createContext } from '../../src/services/context.js';
import { fixedClock } from '../../src/util/clock.js';
import { createCampaignService } from '../../src/campaigns/service.js';
import { createCharacterService } from '../../src/characters/service.js';
import { createEncounterService } from '../../src/encounters/service.js';
import { createSessionService } from '../../src/sessions/service.js';
import { createInventoryService } from '../../src/inventory/service.js';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const FIXTURES = join(ROOT, 'test', 'fixtures');
export const SAMPLE_STORE = join(ROOT, 'samples', 'ember-vale', 'store.json');

export function testConfig(overrides = {}) {
  return loadConfig({ env: {}, overrides });
}

export function testClock(iso = '2026-12-04T12:00:00.000Z') {
  return fixedClock(iso);
}

/** Context on an empty (or given) memory store. */
export function memoryContext(storeData = null, { clock = testClock() } = {}) {
  return createContext({ config: testConfig(), clock, storeData });
}

export function sampleData() {
  return JSON.parse(readFileSync(SAMPLE_STORE, 'utf8'));
}

export function sampleContext() {
  return memoryContext(sampleData());
}

export function fixture(name) {
  return readFileSync(join(FIXTURES, name), 'utf8');
}

/** A temp folder removed after the test. */
export function tempDir(t, prefix = 'dk-test-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Run the CLI and capture output. */
export async function cli(argv, io = {}) {
  let out = '';
  let err = '';
  const { runCli } = await import('../../src/cli.js');
  const code = await runCli(argv, {
    stdout: (t) => {
      out += t;
    },
    stderr: (t) => {
      err += t;
    },
    clock: testClock(),
    env: {},
    ...io,
  });
  return { code, out, err };
}

/**
 * A context with one campaign ("vale") and characters at the given levels.
 * @returns {{ ctx, services, campaignId: string, ids: string[] }}
 */
export function smallParty({ levels = [1, 1], classes = ['warden', 'blade', 'mender', 'arcanist'] } = {}) {
  const ctx = memoryContext();
  const services = {
    campaigns: createCampaignService(ctx),
    characters: createCharacterService(ctx),
    encounters: createEncounterService(ctx),
    sessions: createSessionService(ctx),
    inventory: createInventoryService(ctx),
  };
  const campaign = services.campaigns.create({ id: 'vale', name: 'Vale' });
  const names = ['Ada', 'Bram', 'Cora', 'Dov', 'Eli', 'Fen'];
  const ids = levels.map((level, i) => services.characters.create({ name: names[i], className: classes[i % classes.length], level }).id);
  return { ctx, services, campaignId: campaign.id, ids };
}
