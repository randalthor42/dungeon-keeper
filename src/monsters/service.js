// Custom monsters stored in the campaign store. Built-ins are read-only.

import { ProblemList, ConflictError, ValidationError, NotFoundError } from '../util/errors.js';
import { validateMonster, normalizeMonster } from './validate.js';
import { averageHp } from './registry.js';
import { xpForChallenge } from './challenge.js';
import { modifier } from '../rules/abilities.js';

export function describeMonster(m) {
  return {
    ...m,
    averageHp: averageHp(m),
    xp: xpForChallenge(m.challenge),
    initiativeBonus: modifier(m.abilities.dex),
  };
}

export function createMonsterService(ctx) {
  return {
    list(filters = {}) {
      return ctx.monsters().list(filters).map(describeMonster);
    },

    get(id) {
      return describeMonster(ctx.monsters().get(id));
    },

    /** Add one custom monster. Refuses ids used by built-ins or other custom monsters. */
    add(input, { replace = false } = {}) {
      const problems = new ProblemList();
      problems.addAll('', validateMonster(input));
      problems.throwIfAny('cannot add monster');
      const monster = normalizeMonster(input);
      return ctx.store.update((store) => {
        const registry = ctx.monsters(store);
        if (registry.isBuiltIn(monster.id)) throw new ConflictError(`"${monster.id}" is a built-in monster; choose another id`);
        const index = store.monsters.findIndex((m) => m.id === monster.id);
        if (index !== -1 && !replace) throw new ConflictError(`custom monster "${monster.id}" already exists (use --replace)`);
        if (index !== -1) store.monsters[index] = monster;
        else store.monsters.push(monster);
        return { monster: describeMonster({ ...monster, source: 'custom' }), replaced: index !== -1 };
      });
    },

    remove(id) {
      return ctx.store.update((store) => {
        const registry = ctx.monsters(store);
        if (registry.isBuiltIn(id)) throw new ConflictError(`"${id}" is a built-in monster and cannot be removed`);
        if (!store.monsters.some((m) => m.id === id)) throw new NotFoundError('custom monster', id);
        const used = store.encounters.filter((e) => e.monsters.some((g) => g.monsterId === id));
        if (used.length) {
          throw new ValidationError(`monster "${id}" is used by encounter(s) ${used.map((e) => e.id).join(', ')}`, [{ path: 'id', message: 'in use' }]);
        }
        store.monsters = store.monsters.filter((m) => m.id !== id);
        return { id };
      });
    },
  };
}
