// Generate the sample campaign "The Ember Vale" into samples/ember-vale/.
//
//   node scripts/make-sample.js [--seed 42] [--out samples/ember-vale] [--sessions 8]
//
// Same seed → byte-identical files (fixed clock, seeded dice). The default
// output is checked in and verified by scripts/check-sample.js.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgv, intOption } from '../src/util/args.js';
import { loadConfig } from '../src/config.js';
import { createContext } from '../src/services/context.js';
import { fixedClock } from '../src/util/clock.js';
import { createRng } from '../src/dice/rng.js';
import { rollDice } from '../src/dice/roll.js';
import { createCampaignService } from '../src/campaigns/service.js';
import { createCharacterService } from '../src/characters/service.js';
import { createEncounterService } from '../src/encounters/service.js';
import { createSessionService } from '../src/sessions/service.js';
import { createInventoryService } from '../src/inventory/service.js';
import { createImportService } from '../src/io/importService.js';
import { isMain } from '../src/util/main.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export const HEROES = Object.freeze([
  { name: 'Mira Thorn', className: 'warden', player: 'Ana' },
  { name: 'Tobin Reed', className: 'blade', player: 'Luca' },
  { name: 'Sefa Lune', className: 'mender', player: 'Ioana' },
  { name: 'Corvin Ashby', className: 'arcanist', player: 'Dan' },
]);

/** One planned evening per entry: title, place and the monster pool to draw from. */
export const STORY = Object.freeze([
  { title: 'Smoke over Emberford', location: 'Emberford road', pool: ['bandit-cutthroat', 'cinder-imp'] },
  { title: 'The wolf ford', location: 'Grey Ford', pool: ['vale-wolf', 'gloam-bat'] },
  { title: 'Lights in the marsh', location: 'Sallow Marsh', pool: ['lantern-wisp', 'silt-crawler'] },
  { title: 'The drowned chapel', location: 'Sallow Marsh chapel', pool: ['mire-ghoul', 'gloam-bat'] },
  { title: 'Ash on the wind', location: 'Cinder Hills', pool: ['ash-hound', 'cinder-imp'] },
  { title: 'The old guard', location: 'Ruined keep', pool: ['rust-knight', 'amber-ooze'] },
  { title: 'Thornback hunt', location: 'Blackroot wood', pool: ['thornback-boar', 'vale-wolf'] },
  { title: 'The crone in the roots', location: 'Blackroot hollow', pool: ['hollow-crone', 'thornback-boar'] },
  { title: 'Into the cave', location: 'Brute caves', pool: ['cave-brute', 'gloam-bat'] },
  { title: 'The warden stirs', location: 'Ruined keep vault', pool: ['stone-warden', 'rust-knight'] },
]);

const TREASURE = Object.freeze([
  { name: 'Healing draught', kind: 'potion', value: 50, weight: 0.5 },
  { name: 'Silvered dagger', kind: 'weapon', value: 100, weight: 1 },
  { name: 'Map of the marsh', kind: 'quest', value: 0, weight: 0 },
  { name: 'Scroll of warding', kind: 'scroll', value: 75, weight: 0 },
  { name: 'Ember opal', kind: 'treasure', value: 250, weight: 0 },
  { name: 'Climbing kit', kind: 'tool', value: 25, weight: 12 },
  { name: 'Chain shirt', kind: 'armor', value: 50, weight: 20 },
]);

function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Build the sample store in memory.
 * @returns {{ store: object, exportDoc: object, charactersCsv: string }}
 */
export function buildSample({ seed = 42, sessions = 8 } = {}) {
  const config = loadConfig({ env: {} });
  const clock = fixedClock('2026-11-01T18:00:00.000Z', 60_000);
  const ctx = createContext({ config, clock, storeData: null });
  const rng = createRng(seed);

  const campaigns = createCampaignService(ctx);
  const characters = createCharacterService(ctx);
  const encounters = createEncounterService(ctx);
  const sessionSvc = createSessionService(ctx);
  const inventory = createInventoryService(ctx);

  const campaign = campaigns.create({ name: 'The Ember Vale', setting: 'A river valley under smoking hills, where old wards are failing.', startedOn: '2026-09-05' });
  const heroIds = HEROES.map((h) => characters.create({ ...h, campaignId: campaign.id }).id);
  inventory.changeGold({ campaignId: campaign.id, characterId: null, amount: 100, reason: 'starting purse from the reeve' });

  const count = Math.min(sessions, STORY.length);
  for (let i = 0; i < count; i += 1) {
    const beat = STORY[i];
    const store = ctx.store.read();
    const party = store.characters.filter((c) => c.campaignId === campaign.id && c.status === 'active');
    const partyLevel = Math.round(party.reduce((n, c) => n + c.level, 0) / party.length);

    // 1–2 encounters per session, sized to the party level.
    const fights = 1 + (rng.int(1, 3) === 3 ? 1 : 0);
    const encIds = [];
    for (let f = 0; f < fights; f += 1) {
      const lead = beat.pool[f % beat.pool.length];
      const leadCount = Math.max(1, Math.min(6, partyLevel + rng.int(0, 2) - (f ? 1 : 0)));
      const groups = [{ monsterId: lead, count: lead === 'hollow-crone' || lead === 'stone-warden' || lead === 'cave-brute' ? 1 : leadCount }];
      if (rng.int(1, 2) === 2 && beat.pool[1] !== lead) groups.push({ monsterId: beat.pool[1], count: rng.int(1, 3) });
      const enc = encounters.create({
        campaignId: campaign.id,
        name: f === 0 ? beat.title : `${beat.title} (second fight)`,
        location: beat.location,
        monsters: groups,
      });
      encounters.rollInitiative(enc.id, { seed: seed * 100 + i * 10 + f });
      encIds.push(enc.id);
    }

    // Sometimes a hero misses a session.
    const absent = rng.int(1, 4) === 1 ? rng.pick(heroIds) : null;
    const s = sessionSvc.create({
      campaignId: campaign.id,
      date: addDays('2026-09-05', i * 7),
      title: beat.title,
      attendees: heroIds.filter((h) => h !== absent),
    });
    for (const e of encIds) sessionSvc.addEncounter(s.id, e);
    sessionSvc.awardXp(s.id, { amount: 50 * partyLevel, reason: 'story goal', split: false });

    const gold = rollDice(`${partyLevel + 1}d10+${10 * partyLevel}`, rng).total;
    inventory.changeGold({ campaignId: campaign.id, characterId: null, amount: gold, reason: `loot: ${beat.title}`, sessionId: s.id });
    if (rng.int(1, 3) !== 1) {
      const t = rng.pick(TREASURE);
      inventory.addItem({ campaignId: campaign.id, ...t, holder: rng.int(1, 2) === 1 ? null : rng.pick(s.attendees) });
    }
    sessionSvc.update(s.id, { notes: absent ? `${store.characters.find((c) => c.id === absent).name} was away.` : '' });
    sessionSvc.close(s.id);
  }

  const io = createImportService(ctx);
  return {
    store: ctx.store.read(),
    exportDoc: io.exportCampaign(campaign.id),
    charactersCsv: io.exportCharacters({ campaignId: campaign.id }),
  };
}

export function writeSample(outDir, sample) {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'store.json'), `${JSON.stringify(sample.store, null, 2)}\n`);
  writeFileSync(join(outDir, 'campaign-export.json'), `${JSON.stringify(sample.exportDoc, null, 2)}\n`);
  writeFileSync(join(outDir, 'characters.csv'), sample.charactersCsv);
}

function main(argv) {
  const { options } = parseArgv(argv);
  const seed = intOption(options, 'seed', { min: 0 }) ?? 42;
  const sessions = intOption(options, 'sessions', { min: 1, max: STORY.length }) ?? 8;
  const out = resolve(options.out || join(ROOT, 'samples', 'ember-vale'));
  const sample = buildSample({ seed, sessions });
  writeSample(out, sample);
  const s = sample.store;
  process.stdout.write(`wrote ${out}: ${s.characters.length} characters, ${s.sessions.length} sessions, ${s.encounters.length} encounters, ${s.items.length} items\n`);
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`make-sample: ${err.message}\n`);
    process.exitCode = 1;
  }
}
