// Campaigns: the top-level container. Everything else belongs to one.

import { ProblemList, ConflictError, ValidationError } from '../util/errors.js';
import { uniqueId, idProblem } from '../util/ids.js';
import { isIsoDate, dateOnly } from '../util/clock.js';
import { findCampaign, idsOf } from '../services/lookup.js';

export const CAMPAIGN_STATUSES = Object.freeze(['active', 'paused', 'archived']);
const EDITABLE = ['name', 'setting', 'notes', 'startedOn', 'levelTable', 'status'];

function checkFields(input, ctx, problems, { partial }) {
  if (!partial || 'name' in input) {
    if (typeof input.name !== 'string' || !input.name.trim()) problems.add('name', 'required');
    else if (input.name.length > 80) problems.add('name', 'at most 80 characters');
  }
  if ('setting' in input && input.setting !== undefined && typeof input.setting !== 'string') problems.add('setting', 'must be text');
  if ('notes' in input && input.notes !== undefined && typeof input.notes !== 'string') problems.add('notes', 'must be text');
  if ('startedOn' in input && input.startedOn !== undefined && !isIsoDate(input.startedOn)) problems.add('startedOn', 'must be a date YYYY-MM-DD');
  if ('levelTable' in input && input.levelTable !== undefined && !ctx.levels.has(input.levelTable)) {
    problems.add('levelTable', `unknown level table "${input.levelTable}" (have: ${ctx.levels.list().map((t) => t.id).join(', ')})`);
  }
  if ('status' in input && input.status !== undefined && !CAMPAIGN_STATUSES.includes(input.status)) problems.add('status', `must be one of ${CAMPAIGN_STATUSES.join(', ')}`);
}

export function createCampaignService(ctx) {
  return {
    list({ status } = {}) {
      const store = ctx.store.read();
      let out = store.campaigns;
      if (status) out = out.filter((c) => c.status === status);
      return out.map((c) => ({
        ...c,
        characters: store.characters.filter((ch) => ch.campaignId === c.id && ch.status === 'active').length,
        sessions: store.sessions.filter((s) => s.campaignId === c.id).length,
      }));
    },

    get(id) {
      return findCampaign(ctx.store.read(), id);
    },

    create(input) {
      const problems = new ProblemList();
      checkFields(input, ctx, problems, { partial: false });
      if (input.id !== undefined) {
        const err = idProblem(input.id);
        if (err) problems.add('id', err);
      }
      problems.throwIfAny('cannot create campaign');
      return ctx.store.update((store) => {
        const taken = idsOf(store, 'campaigns');
        if (input.id && taken.has(input.id)) throw new ConflictError(`campaign "${input.id}" already exists`);
        const id = input.id || uniqueId(input.name, taken);
        if (!id) throw new ValidationError('cannot make an id from that name; pass --id', [{ path: 'id', message: 'required' }]);
        const campaign = {
          id,
          name: input.name.trim(),
          setting: input.setting?.trim() || '',
          status: 'active',
          startedOn: input.startedOn || dateOnly(ctx.clock.now()),
          levelTable: input.levelTable || ctx.config.defaultLevelTable,
          notes: input.notes || '',
          createdAt: ctx.clock.iso(),
        };
        store.campaigns.push(campaign);
        return campaign;
      });
    },

    update(id, changes) {
      const unknown = Object.keys(changes).filter((k) => !EDITABLE.includes(k));
      const problems = new ProblemList();
      for (const k of unknown) problems.add(k, 'cannot be changed');
      checkFields(changes, ctx, problems, { partial: true });
      problems.throwIfAny(`cannot update campaign "${id}"`);
      return ctx.store.update((store) => {
        const c = findCampaign(store, id);
        if (changes.levelTable && changes.levelTable !== c.levelTable && store.sessions.some((s) => s.campaignId === id)) {
          throw new ConflictError(`campaign "${id}" already has sessions; changing the level table would change past level-ups`);
        }
        for (const k of EDITABLE) if (changes[k] !== undefined) c[k] = typeof changes[k] === 'string' ? changes[k].trim() : changes[k];
        return c;
      });
    },

    archive(id) {
      return this.update(id, { status: 'archived' });
    },

    /**
     * Delete a campaign and everything in it. Refused when it has sessions
     * unless force, so a typo can't wipe a long campaign.
     */
    remove(id, { force = false } = {}) {
      return ctx.store.update((store) => {
        findCampaign(store, id);
        const sessions = store.sessions.filter((s) => s.campaignId === id).length;
        if (sessions && !force) throw new ConflictError(`campaign "${id}" has ${sessions} session(s); use --force to delete it with everything in it`);
        const counts = {};
        for (const col of ['characters', 'encounters', 'sessions', 'items', 'ledger']) {
          const before = store[col].length;
          store[col] = store[col].filter((r) => r.campaignId !== id);
          counts[col] = before - store[col].length;
        }
        store.campaigns = store.campaigns.filter((c) => c.id !== id);
        return { id, removed: counts };
      });
    },
  };
}
