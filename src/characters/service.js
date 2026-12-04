// Characters: create, list, show, edit, retire, remove.
//
// Level and XP always agree with the campaign's level table:
//   - given xp only    → level is computed
//   - given level only → xp is the threshold for that level
//   - given both       → they must match
// Max HP is computed from class hit die, level and CON unless given.

import { ProblemList, ConflictError, ValidationError } from '../util/errors.js';
import { uniqueId } from '../util/ids.js';
import { ABILITIES, modifier, formatModifier } from '../rules/abilities.js';
import { levelForXp, xpToNext } from '../rules/levels.js';
import { maxHpFor } from '../rules/hp.js';
import { findCampaign, findInCampaign, resolveCampaignId, idsOf } from '../services/lookup.js';
import { characterFieldProblems, defaultAbilities } from './validate.js';

const EDITABLE = ['name', 'player', 'notes', 'abilities', 'status', 'maxHp', 'className'];

function levelTableFor(ctx, store, campaignId) {
  return ctx.levels.get(findCampaign(store, campaignId).levelTable);
}

/** Work out level and xp from what the user gave. Throws on a mismatch. */
export function settleLevelAndXp(table, { level, xp }) {
  if (xp !== undefined && level !== undefined) {
    const expected = levelForXp(table, xp);
    if (expected !== level) {
      throw new ValidationError(`level ${level} does not match ${xp} XP (that is level ${expected} on "${table.id}")`, [{ path: 'level', message: `expected ${expected}` }]);
    }
    return { level, xp };
  }
  if (xp !== undefined) return { level: levelForXp(table, xp), xp };
  if (level !== undefined) {
    if (level > table.thresholds.length) {
      throw new ValidationError(`level table "${table.id}" stops at level ${table.thresholds.length}`, [{ path: 'level', message: `at most ${table.thresholds.length}` }]);
    }
    return { level, xp: table.thresholds[level - 1] };
  }
  return { level: 1, xp: 0 };
}

/** Extra read-only fields for show/list. */
export function describeCharacter(ch, { table }) {
  const mods = Object.fromEntries(ABILITIES.map((a) => [a, modifier(ch.abilities[a])]));
  return {
    ...ch,
    modifiers: mods,
    modifierText: ABILITIES.map((a) => `${a.toUpperCase()} ${ch.abilities[a]} (${formatModifier(mods[a])})`).join('  '),
    xpToNext: table ? xpToNext(table, ch.xp) : null,
  };
}

export function createCharacterService(ctx) {
  return {
    list({ campaignId, status, className, player } = {}) {
      const store = ctx.store.read();
      let out = store.characters;
      if (campaignId) {
        findCampaign(store, campaignId);
        out = out.filter((c) => c.campaignId === campaignId);
      }
      if (status) out = out.filter((c) => c.status === status);
      if (className) out = out.filter((c) => c.className === className);
      if (player) out = out.filter((c) => (c.player || '').toLowerCase() === player.toLowerCase());
      return [...out].sort((a, b) => a.campaignId.localeCompare(b.campaignId) || a.name.localeCompare(b.name));
    },

    get(id) {
      const store = ctx.store.read();
      const ch = store.characters.find((c) => c.id === id);
      if (!ch) return findInCampaign(store, 'characters', id, null, 'character');
      return describeCharacter(ch, { table: levelTableFor(ctx, store, ch.campaignId) });
    },

    create(input) {
      const problems = new ProblemList();
      for (const p of characterFieldProblems(input, { classes: ctx.classes })) problems.add(p.path, p.message);
      problems.throwIfAny('cannot create character');
      return ctx.store.update((store) => {
        const campaignId = resolveCampaignId(store, input.campaignId);
        const table = levelTableFor(ctx, store, campaignId);
        const cls = ctx.classes.get(input.className);
        const { level, xp } = settleLevelAndXp(table, input);
        const abilities = input.abilities ? { ...input.abilities } : defaultAbilities(cls);
        const taken = idsOf(store, 'characters');
        if (input.id && taken.has(input.id)) throw new ConflictError(`character "${input.id}" already exists`);
        const id = input.id || uniqueId(input.name, taken);
        if (!id) throw new ValidationError('cannot make an id from that name; pass --id', [{ path: 'id', message: 'required' }]);
        const nameClash = store.characters.find((c) => c.campaignId === campaignId && c.status === 'active' && c.name.toLowerCase() === input.name.trim().toLowerCase());
        if (nameClash) throw new ConflictError(`campaign "${campaignId}" already has an active character named "${nameClash.name}" (${nameClash.id})`);
        const character = {
          id,
          campaignId,
          name: input.name.trim(),
          player: input.player?.trim() || '',
          className: cls.id,
          level,
          xp,
          abilities: Object.fromEntries(ABILITIES.map((a) => [a, abilities[a]])),
          maxHp: input.maxHp ?? maxHpFor({ hitDie: cls.hitDie, level, con: abilities.con }),
          status: 'active',
          notes: input.notes || '',
          createdAt: ctx.clock.iso(),
        };
        store.characters.push(character);
        return character;
      });
    },

    update(id, changes) {
      const problems = new ProblemList();
      for (const k of Object.keys(changes)) if (!EDITABLE.includes(k) && changes[k] !== undefined) problems.add(k, 'cannot be changed here');
      for (const p of characterFieldProblems(changes, { classes: ctx.classes, partial: true })) problems.add(p.path, p.message);
      problems.throwIfAny(`cannot update character "${id}"`);
      return ctx.store.update((store) => {
        const ch = findInCampaign(store, 'characters', id, null, 'character');
        if (changes.abilities) ch.abilities = { ...ch.abilities, ...changes.abilities };
        for (const k of ['name', 'player', 'notes', 'status', 'maxHp']) if (changes[k] !== undefined) ch[k] = typeof changes[k] === 'string' ? changes[k].trim() : changes[k];
        if (changes.className && changes.className !== ch.className) {
          const attended = store.sessions.some((s) => s.attendees.includes(id));
          if (attended) throw new ConflictError(`character "${id}" has played sessions; create a new character instead of changing class`);
          ch.className = changes.className;
          if (changes.maxHp === undefined) ch.maxHp = maxHpFor({ hitDie: ctx.classes.get(ch.className).hitDie, level: ch.level, con: ch.abilities.con });
        } else if (changes.abilities?.con !== undefined && changes.maxHp === undefined) {
          ch.maxHp = maxHpFor({ hitDie: ctx.classes.get(ch.className).hitDie, level: ch.level, con: ch.abilities.con });
        }
        return ch;
      });
    },

    retire(id, { dead = false } = {}) {
      return this.update(id, { status: dead ? 'dead' : 'retired' });
    },

    /** Delete a character. Refused if they appear in sessions, items or the ledger unless force. */
    remove(id, { force = false } = {}) {
      return ctx.store.update((store) => {
        findInCampaign(store, 'characters', id, null, 'character');
        const sessions = store.sessions.filter((s) => s.attendees.includes(id)).length;
        const items = store.items.filter((i) => i.holder === id).length;
        const ledger = store.ledger.filter((l) => l.characterId === id).length;
        if ((sessions || items || ledger) && !force) {
          throw new ConflictError(`character "${id}" is used by ${sessions} session(s), ${items} item(s), ${ledger} ledger entr${ledger === 1 ? 'y' : 'ies'}; retire them instead, or use --force`);
        }
        for (const s of store.sessions) {
          s.attendees = s.attendees.filter((a) => a !== id);
          s.xpAwards = s.xpAwards.filter((x) => x.characterId !== id);
          s.levelUps = (s.levelUps || []).filter((l) => l.characterId !== id);
        }
        for (const it of store.items) if (it.holder === id) it.holder = null;
        store.ledger = store.ledger.filter((l) => l.characterId !== id);
        store.characters = store.characters.filter((c) => c.id !== id);
        return { id, sessions, items, ledger };
      });
    },
  };
}
