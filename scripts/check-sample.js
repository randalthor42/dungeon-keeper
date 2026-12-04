// Check that the checked-in sample matches what make-sample.js generates and
// that the sample store passes `dk check`.
//
//   node scripts/check-sample.js

import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSample } from './make-sample.js';
import { loadConfig } from '../src/config.js';
import { createContext } from '../src/services/context.js';
import { fixedClock } from '../src/util/clock.js';
import { findProblems } from '../src/cli/commands/check.js';
import { isMain } from '../src/util/main.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'samples', 'ember-vale');

export function checkSample(dir = DIR) {
  const problems = [];
  const sample = buildSample();
  const expected = {
    'store.json': `${JSON.stringify(sample.store, null, 2)}\n`,
    'campaign-export.json': `${JSON.stringify(sample.exportDoc, null, 2)}\n`,
    'characters.csv': sample.charactersCsv,
  };
  for (const [file, text] of Object.entries(expected)) {
    const path = join(dir, file);
    if (!existsSync(path)) problems.push(`${file} is missing (run npm run sample)`);
    else if (readFileSync(path, 'utf8').replace(/\r\n/g, '\n') !== text) problems.push(`${file} differs from the generator output (run npm run sample)`);
  }
  const ctx = createContext({ config: loadConfig({ env: {} }), clock: fixedClock('2026-12-01T00:00:00Z'), storeData: sample.store });
  for (const p of findProblems(ctx.store.read(), ctx)) problems.push(`store: ${p.path}: ${p.message}`);
  return problems;
}

if (isMain(import.meta.url)) {
  const problems = checkSample();
  if (problems.length) {
    for (const p of problems) process.stderr.write(`check-sample: ${p}\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write('sample OK\n');
  }
}
