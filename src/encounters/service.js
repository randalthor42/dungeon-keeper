// Encounters: a named group of monsters planned for a campaign.
//
// { id, campaignId, name, location, monsters: [{ monsterId, count }],
//   status: 'planned' | 'run' | 'skipped', initiative: null | { seed, rolledAt, grouped, order },
//   notes, createdAt }
//
// Running the fight itself (turns, damage, conditions) is not part of the base app.

import { ProblemList, ConflictError, ValidationError, NotFoundError } from '../util/errors.js';
import { uniqueId, idProblem } from '../util/ids.js';
import { findInCampaign, resolveCampaignId, idsOf } from '../services/lookup.js';
import { rateEncounter } from './difficulty.js';
import { buildCombatants, rollInitiative } from './initiative.js';
import { createRng } from '../dice/rng.js';

export const ENCOUNTER_STATUSES = Object.freeze(['planned', 'run', 'skipped']);
export const MAX_PER_GROUP = 30;

/** Parse "vale-wolf:3,ash-hound" → [{ monsterId, count }]. */
export function parseMonsterList(text) {
  const problems = [];
  const out = [];
  for (const raw of String(text || '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = /^([a-z0-9-]+)(?:\s*[:x×*]\s*(\d+))?$/.exec(raw);
    if (!m) {
      problems.push({ path: 'monsters', message: `cannot read "${raw}" (use id or id:count)` });
      continue;
    }
    out.push({ monsterId: m[1], count: m[2] ? Number(m[2]) : 1 });
  }
  return { monsters: out, problems };
}

function mergeGroups(list) {
  const map = new Map();
  for (const g of list) map.set(g.monsterId, (map.get(g.monsterId) || 0) + g.count);
  return [...map.entries()].map(([monsterId, count]) => ({ monsterId, count }));
}

function checkGroups(groups, registry, problems) {
  groups.forEach((g, i) => {
    if (!registry.has(g.monsterId)) problems.add(`monsters[${i}]`, `unknown monster "${g.monsterId}"`);
    if (!Number.isInteger(g.count) || g.count < 1 || g.count > MAX_PER_GROUP) problems.add(`monsters[${i}].count`, `must be 1–${MAX_PER_GROUP}`);
  });
}

export function createEncounterService(ctx) {
  function partyFor(store, enc, partyIds) {
    if (partyIds && partyIds.length) {
      return partyIds.map((id) => findInCampaign(store, 'characters', id, enc.campaignId, 'character'));
    }
    return store.characters.filter((c) => c.campaignId === enc.campaignId && c.status === 'active');
  }

  function summarize(store, enc, partyIds) {
    const registry = ctx.monsters(store);
    const party = partyFor(store, enc, partyIds);
    const groups = enc.monsters.map((g) => ({ ...g, monster: registry.has(g.monsterId) ? registry.get(g.monsterId) : null }));
    const missing = groups.filter((g) => !g.monster).map((g) => g.monsterId);
    const difficulty = missing.length
      ? null
      : rateEncounter({ monsters: groups.map((g) => ({ challenge: g.monster.challenge, count: g.count })), partyLevels: party.map((c) => c.level) });
    return {
      ...enc,
      party: party.map((c) => ({ id: c.id, name: c.name, level: c.level })),
      groups: groups.map((g) => ({ monsterId: g.monsterId, count: g.count, name: g.monster?.name ?? '(missing)', challenge: g.monster?.challenge ?? null })),
      missingMonsters: missing,
      difficulty,
    };
  }

  return {
    list({ campaignId, status } = {}) {
      const store = ctx.store.read();
      let out = store.encounters;
      if (campaignId) out = out.filter((e) => e.campaignId === campaignId);
      if (status) out = out.filter((e) => e.status === status);
      return out.map((e) => summarize(store, e));
    },

    get(id, { partyIds } = {}) {
      const store = ctx.store.read();
      return summarize(store, findInCampaign(store, 'encounters', id, null, 'encounter'), partyIds);
    },

    /** Rate a monster list against a party without saving anything. */
    preview({ campaignId, monsters, partyIds }) {
      const store = ctx.store.read();
      const cid = resolveCampaignId(store, campaignId);
      const problems = new ProblemList();
      const groups = mergeGroups(monsters);
      checkGroups(groups, ctx.monsters(store), problems);
      problems.throwIfAny('cannot rate encounter');
      return summarize(store, { id: '(preview)', campaignId: cid, name: 'Preview', monsters: groups, status: 'planned', initiative: null }, partyIds);
    },

    create(input) {
      const problems = new ProblemList();
      if (typeof input.name !== 'string' || !input.name.trim()) problems.add('name', 'required');
      if (input.id !== undefined) {
        const err = idProblem(input.id);
        if (err) problems.add('id', err);
      }
      if (!Array.isArray(input.monsters) || !input.monsters.length) problems.add('monsters', 'add at least one monster');
      problems.throwIfAny('cannot create encounter');
      return ctx.store.update((store) => {
        const campaignId = resolveCampaignId(store, input.campaignId);
        const groups = mergeGroups(input.monsters);
        const more = new ProblemList();
        checkGroups(groups, ctx.monsters(store), more);
        more.throwIfAny('cannot create encounter');
        const taken = idsOf(store, 'encounters');
        if (input.id && taken.has(input.id)) throw new ConflictError(`encounter "${input.id}" already exists`);
        const enc = {
          id: input.id || uniqueId(input.name, taken),
          campaignId,
          name: input.name.trim(),
          location: input.location?.trim() || '',
          monsters: groups,
          status: 'planned',
          initiative: null,
          notes: input.notes || '',
          createdAt: ctx.clock.iso(),
        };
        store.encounters.push(enc);
        return summarize(store, enc);
      });
    },

    /** Add monsters to a planned encounter (counts are added up). */
    addMonsters(id, monsters) {
      return ctx.store.update((store) => {
        const enc = findInCampaign(store, 'encounters', id, null, 'encounter');
        if (enc.status !== 'planned') throw new ConflictError(`encounter "${id}" is ${enc.status}; only planned encounters can change`);
        const groups = mergeGroups([...enc.monsters, ...monsters]);
        const problems = new ProblemList();
        checkGroups(groups, ctx.monsters(store), problems);
        problems.throwIfAny(`cannot change encounter "${id}"`);
        enc.monsters = groups;
        enc.initiative = null;
        return summarize(store, enc);
      });
    },

    /** Remove `count` of a monster (all of them when count is omitted). */
    removeMonster(id, monsterId, count) {
      return ctx.store.update((store) => {
        const enc = findInCampaign(store, 'encounters', id, null, 'encounter');
        if (enc.status !== 'planned') throw new ConflictError(`encounter "${id}" is ${enc.status}; only planned encounters can change`);
        const g = enc.monsters.find((m) => m.monsterId === monsterId);
        if (!g) throw new NotFoundError(`monster in encounter "${id}"`, monsterId);
        if (count === undefined || count >= g.count) enc.monsters = enc.monsters.filter((m) => m !== g);
        else g.count -= count;
        if (!enc.monsters.length) throw new ValidationError(`encounter "${id}" would have no monsters left; remove the encounter instead`, [{ path: 'monsters', message: 'empty' }]);
        enc.initiative = null;
        return summarize(store, enc);
      });
    },

    /**
     * Roll and store initiative for the encounter.
     * @param {{ seed?: number|string, partyIds?: string[], grouped?: boolean }} opts
     */
    rollInitiative(id, { seed, partyIds, grouped = false } = {}) {
      return ctx.store.update((store) => {
        const enc = findInCampaign(store, 'encounters', id, null, 'encounter');
        const registry = ctx.monsters(store);
        const party = partyFor(store, enc, partyIds);
        if (!party.length) throw new ValidationError(`campaign "${enc.campaignId}" has no active characters to roll for`, [{ path: 'party', message: 'empty' }]);
        const rng = createRng(seed);
        const combatants = buildCombatants(party, enc.monsters.map((g) => ({ monster: registry.get(g.monsterId), count: g.count })));
        const order = rollInitiative(combatants, rng, { grouped });
        enc.initiative = { seed: rng.seed, grouped, rolledAt: ctx.clock.iso(), order };
        return { ...summarize(store, enc), initiative: enc.initiative };
      });
    },

    setStatus(id, status) {
      if (!ENCOUNTER_STATUSES.includes(status)) throw new ValidationError(`status must be one of ${ENCOUNTER_STATUSES.join(', ')}`, [{ path: 'status', message: 'unknown' }]);
      return ctx.store.update((store) => {
        const enc = findInCampaign(store, 'encounters', id, null, 'encounter');
        enc.status = status;
        return summarize(store, enc);
      });
    },

    remove(id) {
      return ctx.store.update((store) => {
        findInCampaign(store, 'encounters', id, null, 'encounter');
        const used = store.sessions.filter((s) => s.encounterIds.includes(id));
        if (used.length) throw new ConflictError(`encounter "${id}" is part of session(s) ${used.map((s) => s.id).join(', ')}`);
        store.encounters = store.encounters.filter((e) => e.id !== id);
        return { id };
      });
    },
  };
}
