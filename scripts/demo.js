// A guided tour of the CLI on a copy of the sample store.
//
//   node scripts/demo.js
//
// Runs real `dk` commands against runtime/demo.json (a fresh copy of
// samples/ember-vale/store.json) and prints each command before its output.

import { copyFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCli } from '../src/cli.js';
import { isMain } from '../src/util/main.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STORE = join(ROOT, 'runtime', 'demo.json');

const STEPS = [
  ['Campaigns', ['campaign', 'list']],
  ['The party', ['character', 'list']],
  ['A character sheet (base version)', ['character', 'show', 'mira-thorn']],
  ['Low-challenge monsters', ['monster', 'list', '--max-cr', '1/2']],
  ['A stat block', ['monster', 'show', 'ash-hound']],
  ['Rate a fight before running it', ['encounter', 'rate', '--monsters', 'mire-ghoul:2,gloam-bat:3']],
  ['Plan it', ['encounter', 'create', '--name', 'Bell tower', '--location', 'Drowned chapel', '--monsters', 'mire-ghoul:2,gloam-bat:3']],
  ['Initiative', ['encounter', 'initiative', 'bell-tower', '--seed', '11']],
  ['Sessions so far', ['session', 'list']],
  ['A recap', ['session', 'recap', 'the-ember-vale-s03']],
  ['Gold', ['gold', 'balance']],
  ['Dice', ['roll', '4d6kh3', '--times', '3', '--seed', '5']],
  ['Store check', ['check']],
];

export async function runDemo({ write = (t) => process.stdout.write(t) } = {}) {
  mkdirSync(dirname(STORE), { recursive: true });
  copyFileSync(join(ROOT, 'samples', 'ember-vale', 'store.json'), STORE);
  let failures = 0;
  for (const [title, argv] of STEPS) {
    write(`\n== ${title} ==\n$ dk ${argv.join(' ')}\n`);
    const code = await runCli([...argv, '--store', STORE], { stdout: write, stderr: write });
    if (code !== 0) {
      failures += 1;
      write(`(exit ${code})\n`);
    }
  }
  write(`\n${failures ? `${failures} step(s) failed` : 'demo finished'}; store copy at runtime/demo.json\n`);
  return failures ? 1 : 0;
}

if (isMain(import.meta.url)) {
  runDemo().then((code) => {
    process.exitCode = code;
  });
}
