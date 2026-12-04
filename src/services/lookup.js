// Small helpers shared by services to find records and check ownership.

import { NotFoundError, ValidationError } from '../util/errors.js';

export function findById(store, collection, id, what) {
  const rec = store[collection].find((r) => r.id === id);
  if (!rec) throw new NotFoundError(what, id);
  return rec;
}

export function findCampaign(store, id) {
  return findById(store, 'campaigns', id, 'campaign');
}

/** Find a record and check it belongs to the campaign. */
export function findInCampaign(store, collection, id, campaignId, what) {
  const rec = findById(store, collection, id, what);
  if (campaignId && rec.campaignId !== campaignId) {
    throw new ValidationError(`${what} "${id}" belongs to campaign "${rec.campaignId}", not "${campaignId}"`, [
      { path: 'campaignId', message: `${what} is in another campaign` },
    ]);
  }
  return rec;
}

/**
 * When a command does not say which campaign, use the only active one.
 * Fails with a clear message when there are none or several.
 */
export function resolveCampaignId(store, given) {
  if (given) {
    findCampaign(store, given);
    return given;
  }
  const active = store.campaigns.filter((c) => c.status === 'active');
  if (active.length === 1) return active[0].id;
  if (!active.length) throw new ValidationError('no active campaign; create one or pass --campaign', [{ path: 'campaign', message: 'required' }]);
  throw new ValidationError(`${active.length} active campaigns; pass --campaign (${active.map((c) => c.id).join(', ')})`, [{ path: 'campaign', message: 'ambiguous' }]);
}

export function idsOf(store, collection) {
  return new Set(store[collection].map((r) => r.id));
}
