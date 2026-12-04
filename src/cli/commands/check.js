// dk check — check the store for broken references and rule problems.

import { checkReferences } from '../../store/schema.js';
import { levelForXp } from '../../rules/levels.js';
import { EXIT } from '../../util/errors.js';
import { printJson, formatOf } from '../output.js';

export const name = 'check';
export const summary = 'check the store for broken links and out-of-date levels';
export const usage = ['dk check'];

export function findProblems(store, ctx) {
  const problems = [...checkReferences(store)];
  const tables = new Map(store.campaigns.map((c) => [c.id, ctx.levels.has(c.levelTable) ? ctx.levels.get(c.levelTable) : null]));
  store.campaigns.forEach((c, i) => {
    if (!tables.get(c.id)) problems.push({ path: `campaigns[${i}].levelTable`, message: `unknown level table "${c.levelTable}"` });
  });
  store.characters.forEach((ch, i) => {
    if (!ctx.classes.has(ch.className)) problems.push({ path: `characters[${i}].className`, message: `unknown class "${ch.className}"` });
    const table = tables.get(ch.campaignId);
    if (table && levelForXp(table, ch.xp) !== ch.level) {
      problems.push({ path: `characters[${i}].level`, message: `${ch.id} is level ${ch.level} but has ${ch.xp} XP (level ${levelForXp(table, ch.xp)})` });
    }
  });
  const registry = ctx.monsters(store);
  store.encounters.forEach((e, i) => {
    for (const g of e.monsters) if (!registry.has(g.monsterId)) problems.push({ path: `encounters[${i}].monsters`, message: `unknown monster "${g.monsterId}"` });
  });
  return problems;
}

export function run({ options }, io) {
  const store = io.ctx.store.read();
  const problems = findProblems(store, io.ctx);
  if (formatOf(options) === 'json') printJson(io, { ok: !problems.length, problems, migrations: io.ctx.store.lastMigrations });
  else {
    for (const m of io.ctx.store.lastMigrations) io.out(`migrated in memory: ${m}\n`);
    if (!problems.length) io.out(`store OK: ${store.campaigns.length} campaign(s), ${store.characters.length} character(s), ${store.sessions.length} session(s)\n`);
    else {
      io.out(`${problems.length} problem(s):\n`);
      for (const p of problems) io.out(`  ${p.path}: ${p.message}\n`);
    }
  }
  return problems.length ? EXIT.VALIDATION : EXIT.OK;
}
