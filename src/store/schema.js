// Store layout. The whole campaign database is one JSON document:
//
// {
//   schemaVersion: 2,
//   meta:       { app, createdAt, updatedAt },
//   campaigns:  [{ id, name, setting, status, startedOn, levelTable, notes, createdAt }],
//   characters: [{ id, campaignId, name, player, className, level, xp, abilities, maxHp, status, notes, createdAt }],
//   monsters:   [custom monster stat blocks; built-ins live in config/monsters],
//   encounters: [{ id, campaignId, name, location, monsters: [{ monsterId, count }], status, initiative, createdAt }],
//   sessions:   [{ id, campaignId, number, date, title, attendees, encounterIds, xpAwards, levelUps, notes }],
//   items:      [{ id, campaignId, name, kind, value, weight, quantity, holder, notes, createdAt }],
//   ledger:     [{ id, campaignId, characterId, amount, reason, sessionId, at }]
// }
//
// See docs/data-model.md for every field.

export const CURRENT_SCHEMA_VERSION = 2;

export const COLLECTIONS = Object.freeze(['campaigns', 'characters', 'monsters', 'encounters', 'sessions', 'items', 'ledger']);

/** A brand-new, empty store at the current version. */
export function emptyStore(nowIso) {
  const store = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    meta: { app: 'dungeon-keeper', createdAt: nowIso, updatedAt: nowIso },
  };
  for (const c of COLLECTIONS) store[c] = [];
  return store;
}

/**
 * Shape check after loading and migrating. Returns problems; does not check
 * references between records (see checkReferences).
 */
export function checkShape(store) {
  const problems = [];
  if (!store || typeof store !== 'object' || Array.isArray(store)) {
    return [{ path: '', message: 'store must be a JSON object' }];
  }
  if (store.schemaVersion !== CURRENT_SCHEMA_VERSION) {
    problems.push({ path: 'schemaVersion', message: `expected ${CURRENT_SCHEMA_VERSION}, found ${JSON.stringify(store.schemaVersion)}` });
  }
  for (const c of COLLECTIONS) {
    if (!Array.isArray(store[c])) problems.push({ path: c, message: 'must be an array' });
  }
  for (const c of COLLECTIONS) {
    if (!Array.isArray(store[c])) continue;
    const seen = new Set();
    store[c].forEach((rec, i) => {
      if (!rec || typeof rec !== 'object') {
        problems.push({ path: `${c}[${i}]`, message: 'must be an object' });
        return;
      }
      if (typeof rec.id !== 'string' || !rec.id) problems.push({ path: `${c}[${i}].id`, message: 'missing id' });
      else if (seen.has(rec.id)) problems.push({ path: `${c}[${i}].id`, message: `duplicate id "${rec.id}"` });
      else seen.add(rec.id);
    });
  }
  return problems;
}

/** Records pointing at things that do not exist. */
export function checkReferences(store) {
  const problems = [];
  const ids = (c) => new Set((store[c] || []).map((r) => r.id));
  const campaigns = ids('campaigns');
  const characters = ids('characters');
  const encounters = ids('encounters');
  const sessions = ids('sessions');
  for (const c of ['characters', 'encounters', 'sessions', 'items', 'ledger']) {
    (store[c] || []).forEach((rec, i) => {
      if (!campaigns.has(rec.campaignId)) problems.push({ path: `${c}[${i}].campaignId`, message: `unknown campaign "${rec.campaignId}"` });
    });
  }
  (store.sessions || []).forEach((s, i) => {
    for (const a of s.attendees || []) if (!characters.has(a)) problems.push({ path: `sessions[${i}].attendees`, message: `unknown character "${a}"` });
    for (const e of s.encounterIds || []) if (!encounters.has(e)) problems.push({ path: `sessions[${i}].encounterIds`, message: `unknown encounter "${e}"` });
  });
  (store.items || []).forEach((it, i) => {
    if (it.holder && !characters.has(it.holder)) problems.push({ path: `items[${i}].holder`, message: `unknown character "${it.holder}"` });
  });
  (store.ledger || []).forEach((l, i) => {
    if (l.characterId && !characters.has(l.characterId)) problems.push({ path: `ledger[${i}].characterId`, message: `unknown character "${l.characterId}"` });
    if (l.sessionId && !sessions.has(l.sessionId)) problems.push({ path: `ledger[${i}].sessionId`, message: `unknown session "${l.sessionId}"` });
  });
  return problems;
}
