// Sessions: one evening of play.
//
// { id, campaignId, number, date, title, attendees: [characterId],
//   encounterIds: [], xpAwards: [{ characterId, xp, reason }],
//   levelUps: [{ characterId, from, to }], notes, closed }
//
// While a session is open, attendees, encounters and XP can change. Closing
// it applies the XP to the characters (and records level-ups). A closed
// session can be reopened, which takes its XP back off.

import { ProblemList, ConflictError, ValidationError } from '../util/errors.js';
import { isIsoDate, dateOnly } from '../util/clock.js';
import { findCampaign, findInCampaign, resolveCampaignId } from '../services/lookup.js';
import { splitXp, applyXp } from './xp.js';
import { maxHpFor } from '../rules/hp.js';
import { rateEncounter } from '../encounters/difficulty.js';

export const MAX_SESSION_XP = 100000;

function sessionId(campaignId, number) {
  return `${campaignId}-s${String(number).padStart(2, '0')}`;
}

export function createSessionService(ctx) {
  function openSession(store, id) {
    const s = findInCampaign(store, 'sessions', id, null, 'session');
    if (s.closed) throw new ConflictError(`session "${id}" is closed; reopen it first`);
    return s;
  }

  function checkAttendees(store, campaignId, ids) {
    const problems = new ProblemList();
    for (const id of ids) {
      const ch = store.characters.find((c) => c.id === id);
      if (!ch) problems.add('attendees', `unknown character "${id}"`);
      else if (ch.campaignId !== campaignId) problems.add('attendees', `character "${id}" is in campaign "${ch.campaignId}"`);
      else if (ch.status === 'dead') problems.add('attendees', `character "${id}" is dead`);
    }
    if (new Set(ids).size !== ids.length) problems.add('attendees', 'lists a character twice');
    problems.throwIfAny('bad attendee list');
  }

  /** Recompute max HP after a level change, keeping manual overrides out of scope. */
  function refreshHp(ch) {
    const cls = ctx.classes.get(ch.className);
    ch.maxHp = maxHpFor({ hitDie: cls.hitDie, level: ch.level, con: ch.abilities.con });
  }

  return {
    list({ campaignId } = {}) {
      const store = ctx.store.read();
      let out = store.sessions;
      if (campaignId) {
        findCampaign(store, campaignId);
        out = out.filter((s) => s.campaignId === campaignId);
      }
      return [...out].sort((a, b) => a.campaignId.localeCompare(b.campaignId) || a.number - b.number);
    },

    get(id) {
      const store = ctx.store.read();
      const s = findInCampaign(store, 'sessions', id, null, 'session');
      const names = new Map(store.characters.map((c) => [c.id, c.name]));
      return {
        ...s,
        attendeeNames: s.attendees.map((a) => names.get(a) || a),
        totalXp: s.xpAwards.reduce((n, x) => n + x.xp, 0),
      };
    },

    create(input = {}) {
      const problems = new ProblemList();
      if (input.date !== undefined && !isIsoDate(input.date)) problems.add('date', 'must be YYYY-MM-DD');
      if (input.title !== undefined && typeof input.title !== 'string') problems.add('title', 'must be text');
      if (input.number !== undefined && (!Number.isInteger(input.number) || input.number < 1)) problems.add('number', 'must be 1 or more');
      problems.throwIfAny('cannot create session');
      return ctx.store.update((store) => {
        const campaignId = resolveCampaignId(store, input.campaignId);
        const existing = store.sessions.filter((s) => s.campaignId === campaignId);
        const number = input.number ?? existing.reduce((n, s) => Math.max(n, s.number), 0) + 1;
        if (existing.some((s) => s.number === number)) throw new ConflictError(`campaign "${campaignId}" already has session ${number}`);
        const attendees = input.attendees ?? store.characters.filter((c) => c.campaignId === campaignId && c.status === 'active').map((c) => c.id);
        checkAttendees(store, campaignId, attendees);
        const session = {
          id: sessionId(campaignId, number),
          campaignId,
          number,
          date: input.date || dateOnly(ctx.clock.now()),
          title: input.title?.trim() || `Session ${number}`,
          attendees,
          encounterIds: [],
          xpAwards: [],
          levelUps: [],
          notes: input.notes || '',
          closed: false,
        };
        store.sessions.push(session);
        return session;
      });
    },

    setAttendees(id, attendees) {
      return ctx.store.update((store) => {
        const s = openSession(store, id);
        checkAttendees(store, s.campaignId, attendees);
        s.attendees = [...attendees];
        s.xpAwards = s.xpAwards.filter((x) => attendees.includes(x.characterId));
        return s;
      });
    },

    /** Link an encounter that was played. With `awardXp`, its XP is split between attendees. */
    addEncounter(id, encounterId, { awardXp = true } = {}) {
      return ctx.store.update((store) => {
        const s = openSession(store, id);
        const enc = findInCampaign(store, 'encounters', encounterId, s.campaignId, 'encounter');
        if (s.encounterIds.includes(encounterId)) throw new ConflictError(`encounter "${encounterId}" is already in session "${id}"`);
        const elsewhere = store.sessions.find((o) => o.id !== id && o.encounterIds.includes(encounterId));
        if (elsewhere) throw new ConflictError(`encounter "${encounterId}" was already played in session "${elsewhere.id}"`);
        s.encounterIds.push(encounterId);
        enc.status = 'run';
        if (awardXp && s.attendees.length) {
          const registry = ctx.monsters(store);
          const rating = rateEncounter({
            monsters: enc.monsters.map((g) => ({ challenge: registry.get(g.monsterId).challenge, count: g.count })),
            partyLevels: s.attendees.map((a) => store.characters.find((c) => c.id === a).level),
          });
          for (const share of splitXp(rating.baseXp, s.attendees)) {
            s.xpAwards.push({ characterId: share.characterId, xp: share.xp, reason: `encounter: ${enc.name}` });
          }
        }
        return s;
      });
    },

    /**
     * Give XP by hand. `to` is a list of character ids, or empty for every
     * attendee. With `split`, the amount is shared; otherwise each gets it.
     */
    awardXp(id, { amount, reason, to = [], split = false }) {
      if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > MAX_SESSION_XP) {
        throw new ValidationError(`XP amount must be a non-zero whole number up to ${MAX_SESSION_XP}`, [{ path: 'amount', message: 'bad amount' }]);
      }
      if (typeof reason !== 'string' || !reason.trim()) throw new ValidationError('give a reason for the XP', [{ path: 'reason', message: 'required' }]);
      return ctx.store.update((store) => {
        const s = openSession(store, id);
        const targets = to.length ? to : s.attendees;
        const outsiders = targets.filter((t) => !s.attendees.includes(t));
        if (outsiders.length) throw new ValidationError(`not at session "${id}": ${outsiders.join(', ')}`, [{ path: 'to', message: 'not an attendee' }]);
        if (!targets.length) throw new ValidationError(`session "${id}" has no attendees`, [{ path: 'attendees', message: 'empty' }]);
        const shares = split ? splitXp(amount, targets) : targets.map((t) => ({ characterId: t, xp: amount }));
        for (const sh of shares) s.xpAwards.push({ characterId: sh.characterId, xp: sh.xp, reason: reason.trim() });
        return s;
      });
    },

    /** Close the session: apply XP, record level-ups, recompute max HP for those who levelled. */
    close(id) {
      return ctx.store.update((store) => {
        const s = openSession(store, id);
        const table = ctx.levels.get(findCampaign(store, s.campaignId).levelTable);
        const chars = store.characters.filter((c) => c.campaignId === s.campaignId);
        const levelUps = applyXp(chars, s.xpAwards, table);
        for (const lu of levelUps) refreshHp(chars.find((c) => c.id === lu.characterId));
        s.levelUps = levelUps;
        s.closed = true;
        return s;
      });
    },

    /** Reopen a closed session: its XP is taken back and levels recomputed. */
    reopen(id) {
      return ctx.store.update((store) => {
        const s = findInCampaign(store, 'sessions', id, null, 'session');
        if (!s.closed) throw new ConflictError(`session "${id}" is not closed`);
        const later = store.sessions.find((o) => o.campaignId === s.campaignId && o.closed && o.number > s.number);
        if (later) throw new ConflictError(`session "${later.id}" was closed after this one; reopen it first`);
        const table = ctx.levels.get(findCampaign(store, s.campaignId).levelTable);
        const chars = store.characters.filter((c) => c.campaignId === s.campaignId);
        const levelDowns = applyXp(chars, s.xpAwards.map((x) => ({ ...x, xp: -x.xp })), table);
        for (const ld of levelDowns) refreshHp(chars.find((c) => c.id === ld.characterId));
        s.levelUps = [];
        s.closed = false;
        return s;
      });
    },

    update(id, changes) {
      const problems = new ProblemList();
      for (const k of Object.keys(changes)) if (!['title', 'date', 'notes'].includes(k)) problems.add(k, 'cannot be changed here');
      if (changes.date !== undefined && !isIsoDate(changes.date)) problems.add('date', 'must be YYYY-MM-DD');
      problems.throwIfAny(`cannot update session "${id}"`);
      return ctx.store.update((store) => {
        const s = findInCampaign(store, 'sessions', id, null, 'session');
        for (const k of ['title', 'date', 'notes']) if (changes[k] !== undefined) s[k] = changes[k];
        return s;
      });
    },

    remove(id) {
      return ctx.store.update((store) => {
        const s = findInCampaign(store, 'sessions', id, null, 'session');
        if (s.closed) throw new ConflictError(`session "${id}" is closed; reopen it first so its XP is taken back`);
        store.sessions = store.sessions.filter((o) => o.id !== id);
        for (const l of store.ledger) if (l.sessionId === id) l.sessionId = null;
        return { id };
      });
    },
  };
}
