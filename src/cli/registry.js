// The command list. A command module exports:
//   name, summary, usage: [lines], booleans?: [option names], repeatable?: [option names],
//   run({ positionals, options }, io) → exit code (or undefined for 0)

import * as init from './commands/init.js';
import * as campaign from './commands/campaign.js';
import * as character from './commands/character.js';
import * as monster from './commands/monster.js';
import * as encounter from './commands/encounter.js';
import * as session from './commands/session.js';
import * as item from './commands/item.js';
import * as gold from './commands/gold.js';
import * as roll from './commands/roll.js';
import * as rules from './commands/rules.js';
import * as importCmd from './commands/import.js';
import * as exportCmd from './commands/export.js';
import * as check from './commands/check.js';
import * as serve from './commands/serve.js';

export const COMMANDS = Object.freeze([init, campaign, character, monster, encounter, session, item, gold, roll, rules, importCmd, exportCmd, check, serve]);

export function commandMap() {
  return new Map(COMMANDS.map((c) => [c.name, c]));
}
