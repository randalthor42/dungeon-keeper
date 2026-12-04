// Import/export services used by the CLI and HTTP API.

import { readCharactersCsv, writeCharactersCsv } from './charactersCsv.js';
import { addRowError } from './report.js';
import { validateMonster } from '../monsters/validate.js';
import { createCharacterService } from '../characters/service.js';
import { createMonsterService } from '../monsters/service.js';
import { ValidationError, ConflictError, DkError } from '../util/errors.js';
import { parseJson, isPlainObject } from '../util/json.js';
import { resolveCampaignId, findCampaign } from '../services/lookup.js';
import { COLLECTIONS, CURRENT_SCHEMA_VERSION } from '../store/schema.js';

export const EXPORT_FORMAT = 'dungeon-keeper/campaign';
export const EXPORT_VERSION = 1;

export function createImportService(ctx) {
  const characters = createCharacterService(ctx);
  const monsters = createMonsterService(ctx);

  return {
    /**
     * Import characters from CSV text.
     * @param {{ campaignId?: string, strict?: boolean, dryRun?: boolean, source?: string }} opts
     */
    importCharacters(text, { campaignId, strict = false, dryRun = false, source } = {}) {
      const store = ctx.store.read();
      const cid = resolveCampaignId(store, campaignId);
      const { rows, report, headerProblems } = readCharactersCsv(text, { classes: ctx.classes, source });
      report.dryRun = dryRun;
      if (headerProblems.length) {
        throw new ValidationError(`cannot read ${report.source}`, headerProblems.map((m) => ({ path: 'header', message: m })));
      }
      const existingNames = new Set(store.characters.filter((c) => c.campaignId === cid && c.status === 'active').map((c) => c.name.toLowerCase()));
      const ready = [];
      for (const row of rows) {
        if (existingNames.has(row.input.name.trim().toLowerCase())) addRowError(report, row.line, [{ path: 'name', message: `campaign already has "${row.input.name}"` }]);
        else ready.push(row);
      }
      if (strict && report.skipped.length) {
        report.imported = [];
        report.strictFailed = true;
        return report;
      }
      for (const row of ready) {
        if (dryRun) {
          report.imported.push({ line: row.line, name: row.input.name });
          continue;
        }
        try {
          const ch = characters.create({ ...row.input, campaignId: cid });
          report.imported.push({ line: row.line, id: ch.id, name: ch.name });
        } catch (err) {
          if (!(err instanceof DkError)) throw err;
          addRowError(report, row.line, [{ path: '', message: err.message }]);
        }
      }
      report.skipped.sort((a, b) => a.line - b.line);
      return report;
    },

    exportCharacters({ campaignId } = {}) {
      return writeCharactersCsv(characters.list({ campaignId }));
    },

    /** Import custom monsters from a JSON array (or one object). */
    importMonsters(text, { replace = false, dryRun = false, source = 'monsters.json' } = {}) {
      const parsed = parseJson(text, source);
      if (!parsed.ok) throw new ValidationError(parsed.message, [{ path: '', message: parsed.message }]);
      const list = Array.isArray(parsed.value) ? parsed.value : [parsed.value];
      const report = { source, imported: [], skipped: [], warnings: [], dryRun };
      const ids = new Set();
      list.forEach((m, i) => {
        const problems = validateMonster(m);
        if (m && ids.has(m.id)) problems.push({ path: 'id', message: `"${m.id}" appears twice in the file` });
        if (m?.id) ids.add(m.id);
        if (problems.length) report.skipped.push({ line: i + 1, problems });
      });
      if (dryRun) {
        report.imported = list.filter((_, i) => !report.skipped.some((s) => s.line === i + 1)).map((m) => ({ id: m.id, name: m.name }));
        return report;
      }
      list.forEach((m, i) => {
        if (report.skipped.some((s) => s.line === i + 1)) return;
        try {
          const { monster, replaced } = monsters.add(m, { replace });
          report.imported.push({ id: monster.id, name: monster.name, replaced });
        } catch (err) {
          if (!(err instanceof DkError)) throw err;
          report.skipped.push({ line: i + 1, problems: [{ path: 'id', message: err.message }] });
        }
      });
      return report;
    },

    /** One campaign with everything in it, as a portable JSON document. */
    exportCampaign(campaignId) {
      const store = ctx.store.read();
      const campaign = findCampaign(store, campaignId);
      const pick = (c) => store[c].filter((r) => r.campaignId === campaignId);
      const usedMonsters = new Set(pick('encounters').flatMap((e) => e.monsters.map((g) => g.monsterId)));
      return {
        format: EXPORT_FORMAT,
        formatVersion: EXPORT_VERSION,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        exportedAt: ctx.clock.iso(),
        campaign,
        characters: pick('characters'),
        encounters: pick('encounters'),
        sessions: pick('sessions'),
        items: pick('items'),
        ledger: pick('ledger'),
        monsters: store.monsters.filter((m) => usedMonsters.has(m.id)),
      };
    },

    /**
     * Import a campaign export into this store. Refused if any id already
     * exists (lists them all), so nothing is overwritten.
     */
    importCampaign(text, { dryRun = false, source = 'campaign.json' } = {}) {
      const parsed = parseJson(text, source);
      if (!parsed.ok) throw new ValidationError(parsed.message, [{ path: '', message: parsed.message }]);
      const doc = parsed.value;
      const problems = [];
      if (!isPlainObject(doc) || doc.format !== EXPORT_FORMAT) problems.push({ path: 'format', message: `not a ${EXPORT_FORMAT} file` });
      else {
        if (doc.formatVersion !== EXPORT_VERSION) problems.push({ path: 'formatVersion', message: `expected ${EXPORT_VERSION}, found ${doc.formatVersion}` });
        if (doc.schemaVersion !== CURRENT_SCHEMA_VERSION) problems.push({ path: 'schemaVersion', message: `file is from schemaVersion ${doc.schemaVersion}; this app uses ${CURRENT_SCHEMA_VERSION}` });
        if (!isPlainObject(doc.campaign) || !doc.campaign.id) problems.push({ path: 'campaign', message: 'missing' });
        for (const c of ['characters', 'encounters', 'sessions', 'items', 'ledger', 'monsters']) if (!Array.isArray(doc[c])) problems.push({ path: c, message: 'must be a list' });
      }
      if (problems.length) throw new ValidationError(`cannot import ${source}`, problems);
      const cid = doc.campaign.id;
      for (const c of ['characters', 'encounters', 'sessions', 'items', 'ledger']) {
        doc[c].forEach((r, i) => {
          if (r.campaignId !== cid) problems.push({ path: `${c}[${i}].campaignId`, message: `"${r.campaignId}" is not "${cid}"` });
        });
      }
      doc.monsters.forEach((m, i) => {
        for (const p of validateMonster(m)) problems.push({ path: `monsters[${i}].${p.path}`, message: p.message });
      });
      if (problems.length) throw new ValidationError(`cannot import ${source}`, problems);
      const counts = Object.fromEntries(['characters', 'encounters', 'sessions', 'items', 'ledger', 'monsters'].map((c) => [c, doc[c].length]));
      const clash = (store) => {
        const out = [];
        if (store.campaigns.some((c) => c.id === cid)) out.push(`campaign "${cid}"`);
        for (const c of COLLECTIONS.filter((x) => x !== 'campaigns' && x !== 'monsters')) {
          const ids = new Set(store[c].map((r) => r.id));
          for (const r of doc[c]) if (ids.has(r.id)) out.push(`${c.replace(/s$/, '')} "${r.id}"`);
        }
        const builtIn = ctx.monsters(store);
        for (const m of doc.monsters) {
          const mine = store.monsters.find((x) => x.id === m.id);
          if (builtIn.isBuiltIn(m.id) || (mine && JSON.stringify(mine) !== JSON.stringify(m))) out.push(`monster "${m.id}"`);
        }
        return out;
      };
      if (dryRun) {
        const clashes = clash(ctx.store.read());
        return { campaignId: cid, counts, clashes, dryRun: true };
      }
      return ctx.store.update((store) => {
        const clashes = clash(store);
        if (clashes.length) throw new ConflictError(`${clashes.length} id(s) already exist: ${clashes.slice(0, 10).join(', ')}${clashes.length > 10 ? ', …' : ''}`, { clashes });
        store.campaigns.push(doc.campaign);
        for (const c of ['characters', 'encounters', 'sessions', 'items', 'ledger']) store[c].push(...doc[c]);
        for (const m of doc.monsters) if (!store.monsters.some((x) => x.id === m.id)) store.monsters.push(m);
        return { campaignId: cid, counts, clashes: [] };
      });
    },
  };
}
