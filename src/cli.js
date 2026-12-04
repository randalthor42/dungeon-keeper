#!/usr/bin/env node
// dungeon-keeper CLI: `dk <command> [subcommand] [options]`.
//
// Exit codes: 0 ok, 1 usage error, 2 validation/conflict error, 3 not found.

import { resolve } from 'node:path';
import { parseArgv } from './util/args.js';
import { EXIT, isDkError, formatProblems } from './util/errors.js';
import { commandMap } from './cli/registry.js';
import { loadConfig } from './config.js';
import { createContext } from './services/context.js';
import { systemClock } from './util/clock.js';
import { isMain } from './util/main.js';

const GLOBAL_BOOLEANS = ['help', 'force', 'strict', 'dry-run'];
const GLOBAL_REPEATABLE = [];

function mainHelp(commands) {
  const lines = ['dungeon-keeper: tabletop campaign manager (offline, no dependencies)', '', 'Usage:'];
  for (const cmd of commands.values()) for (const u of cmd.usage) lines.push(`  ${u}`);
  lines.push(
    '',
    'Global options:',
    '  --store <path>    store file (default from config/dungeon-keeper.json)',
    '  --config <path>   config file',
    '  --format <fmt>    table | json (list and show commands)',
    '',
    'Exit codes: 0 ok, 1 usage error, 2 validation error or conflict, 3 not found.',
  );
  return `${lines.join('\n')}\n`;
}

function commandHelp(cmd) {
  return `dk ${cmd.name}: ${cmd.summary}\n\nUsage:\n${cmd.usage.map((u) => `  ${u}`).join('\n')}\n`;
}

/**
 * Run the CLI and return the exit code (tests call this directly).
 * @param {string[]} argv
 * @param {{ stdout?: Function, stderr?: Function, cwd?: string, clock?: object, env?: object, context?: object, stdin?: string }} io
 */
export async function runCli(argv, io = {}) {
  const out = io.stdout || ((t) => process.stdout.write(t));
  const err = io.stderr || ((t) => process.stderr.write(t));
  const cwd = io.cwd || process.cwd();
  const commands = commandMap();

  const booleans = new Set(GLOBAL_BOOLEANS);
  const repeatable = new Set(GLOBAL_REPEATABLE);
  for (const c of commands.values()) {
    for (const b of c.booleans || []) booleans.add(b);
    for (const r of c.repeatable || []) repeatable.add(r);
  }
  let parsed;
  try {
    parsed = parseArgv(argv, { booleans: [...booleans], repeatable: [...repeatable], aliases: { h: 'help', n: 'dry-run' } });
  } catch (e) {
    err(`dk: ${e.message}\n`);
    return EXIT.USAGE;
  }
  const [name, ...rest] = parsed.positionals;
  if (!name || name === 'help') {
    const target = rest[0] && commands.get(rest[0]);
    out(target ? commandHelp(target) : mainHelp(commands));
    return name || parsed.options.help ? EXIT.OK : EXIT.USAGE;
  }
  const cmd = commands.get(name);
  if (!cmd) {
    err(`dk: unknown command "${name}". Run "dk help" for the list.\n`);
    return EXIT.USAGE;
  }
  if (parsed.options.help) {
    out(commandHelp(cmd));
    return EXIT.OK;
  }

  let context = io.context;
  const cmdIo = {
    out,
    err,
    cwd,
    stdin: io.stdin,
    clock: io.clock || systemClock(),
    get config() {
      return context ? context.config : this.ctx.config;
    },
    get ctx() {
      if (!context) {
        const config = loadConfig({
          configPath: parsed.options.config ? resolve(cwd, parsed.options.config) : undefined,
          env: io.env || process.env,
          overrides: { store: parsed.options.store ? resolve(cwd, parsed.options.store) : undefined },
        });
        context = createContext({ config, clock: this.clock });
      }
      return context;
    },
  };
  try {
    const code = await cmd.run({ positionals: rest, options: parsed.options }, cmdIo);
    return code ?? EXIT.OK;
  } catch (e) {
    if (isDkError(e)) {
      err(`dk ${name}: ${e.message}\n`);
      const problems = e.details?.problems;
      if (problems?.length && !(problems.length === 1 && e.message.includes(problems[0].message))) err(`${formatProblems(problems)}\n`);
      return e.exitCode;
    }
    err(`dk ${name}: unexpected error: ${e.stack || e.message}\n`);
    return EXIT.VALIDATION;
  }
}

if (isMain(import.meta.url)) {
  runCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
