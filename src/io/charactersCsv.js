// Character CSV import/export.
//
// Columns (header names, any order, case-insensitive):
//   name (required), class (required), player, level, xp,
//   str, dex, con, int, wis, cha   (all six or none → class default array),
//   hp, notes, id
//
// Every row is checked before anything is saved. Without --strict, good rows
// are imported and bad rows are listed; with --strict nothing is imported if
// any row is bad.

import { parseCsv, toCsv } from '../util/csv.js';
import { ABILITIES } from '../rules/abilities.js';
import { characterFieldProblems } from '../characters/validate.js';
import { createReport, addRowError } from './report.js';

export const CHARACTER_COLUMNS = Object.freeze(['id', 'name', 'class', 'player', 'level', 'xp', ...ABILITIES, 'hp', 'notes']);
const KNOWN = new Set(CHARACTER_COLUMNS);

function intField(values, key, problems) {
  const raw = values[key];
  if (raw === undefined || raw === '') return undefined;
  if (!/^-?\d+$/.test(raw)) {
    problems.push({ path: key, message: `"${raw}" is not a whole number` });
    return undefined;
  }
  return Number(raw);
}

/**
 * Turn CSV text into character inputs plus a report of bad rows. Does not
 * touch the store.
 * @returns {{ rows: Array<{ line: number, input: object }>, report: object, headerProblems: string[] }}
 */
export function readCharactersCsv(text, { classes, source = 'characters.csv' }) {
  const report = createReport(source);
  let parsed;
  try {
    parsed = parseCsv(text);
  } catch (err) {
    return { rows: [], report, headerProblems: [err.message] };
  }
  const headerProblems = [];
  for (const need of ['name', 'class']) if (!parsed.header.includes(need)) headerProblems.push(`missing column "${need}"`);
  const unknown = parsed.header.filter((h) => h && !KNOWN.has(h));
  if (unknown.length) report.warnings.push(`ignored column(s): ${unknown.join(', ')}`);
  const dupHeaders = parsed.header.filter((h, i) => h && parsed.header.indexOf(h) !== i);
  if (dupHeaders.length) headerProblems.push(`column(s) listed twice: ${[...new Set(dupHeaders)].join(', ')}`);
  const abilityCols = ABILITIES.filter((a) => parsed.header.includes(a));
  if (abilityCols.length && abilityCols.length !== ABILITIES.length) {
    headerProblems.push(`give all six ability columns or none (missing: ${ABILITIES.filter((a) => !abilityCols.includes(a)).join(', ')})`);
  }
  if (headerProblems.length) return { rows: [], report, headerProblems };

  const rows = [];
  const seenNames = new Map();
  for (const rec of parsed.records) {
    const v = rec.values;
    const problems = [];
    if (v.__extra) problems.push({ path: '', message: `${v.__extra.length} more value(s) than columns` });
    const input = {
      name: v.name,
      className: (v.class || '').toLowerCase(),
      player: v.player || undefined,
      level: intField(v, 'level', problems),
      xp: intField(v, 'xp', problems),
      maxHp: intField(v, 'hp', problems),
      notes: v.notes || undefined,
      id: v.id || undefined,
    };
    if (abilityCols.length) {
      const abilities = {};
      for (const a of ABILITIES) abilities[a] = intField(v, a, problems);
      if (ABILITIES.some((a) => abilities[a] === undefined)) {
        if (!problems.length) problems.push({ path: 'abilities', message: 'all six scores are needed when the columns are present' });
      } else input.abilities = abilities;
    }
    problems.push(...characterFieldProblems(input, { classes }));
    const key = (v.name || '').trim().toLowerCase();
    if (key) {
      if (seenNames.has(key)) problems.push({ path: 'name', message: `same name as line ${seenNames.get(key)}` });
      else seenNames.set(key, rec.line);
    }
    if (problems.length) addRowError(report, rec.line, problems);
    else rows.push({ line: rec.line, input });
  }
  return { rows, report, headerProblems };
}

export function writeCharactersCsv(characters) {
  return toCsv(
    CHARACTER_COLUMNS,
    characters.map((c) => ({
      id: c.id,
      name: c.name,
      class: c.className,
      player: c.player,
      level: c.level,
      xp: c.xp,
      ...c.abilities,
      hp: c.maxHp,
      notes: c.notes,
    })),
  );
}
