// Test runner: node scripts/test.js [all|domain|services|api] [--list]
//
// Groups come from the folders in test/:
//   services = test/services, test/scripts
//   api      = test/api, test/cli
//   domain   = every other folder (util, dice, store, rules, …)

import { readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isMain } from '../src/util/main.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TEST_DIR = join(ROOT, 'test');
const NOT_TESTS = new Set(['fixtures', 'helpers']);
const NAMED = { services: ['services', 'scripts'], api: ['api', 'cli'] };

function findTests(dir) {
  const out = [];
  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...findTests(full));
    else if (entry.endsWith('.test.js')) out.push(full);
  }
  return out;
}

export function foldersFor(group) {
  const all = readdirSync(TEST_DIR).filter((n) => statSync(join(TEST_DIR, n)).isDirectory() && !NOT_TESTS.has(n)).sort();
  if (group === 'all') return all;
  if (NAMED[group]) return all.filter((f) => NAMED[group].includes(f));
  if (group === 'domain') {
    const named = new Set(Object.values(NAMED).flat());
    return all.filter((f) => !named.has(f));
  }
  return null;
}

function main(argv) {
  const group = argv.find((a) => !a.startsWith('--')) || 'all';
  const folders = foldersFor(group);
  if (!folders) {
    process.stderr.write(`unknown test group "${group}" (all, domain, services, api)\n`);
    return Promise.resolve(1);
  }
  const files = folders.flatMap((f) => findTests(join(TEST_DIR, f)));
  if (argv.includes('--list')) {
    for (const f of files) process.stdout.write(`${relative(ROOT, f)}\n`);
    return Promise.resolve(0);
  }
  if (!files.length) {
    process.stderr.write(`no tests in group "${group}"\n`);
    return Promise.resolve(1);
  }
  return new Promise((done) => {
    const child = spawn(process.execPath, ['--test', ...files.map((f) => relative(ROOT, f))], { cwd: ROOT, stdio: 'inherit' });
    child.on('exit', (code) => done(code ?? 1));
  });
}

if (isMain(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
