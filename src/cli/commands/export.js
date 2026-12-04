// dk export …

import { writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { createImportService } from '../../io/importService.js';
import { dispatch, needArg } from '../sub.js';
import { UsageError } from '../../util/errors.js';

export const name = 'export';
export const summary = 'export characters (CSV) or a whole campaign (JSON)';
export const usage = ['dk export characters [--campaign <id>] [--out <file>] [--force]', 'dk export campaign <id> [--out <file>] [--force]'];

function write(io, options, text) {
  if (!options.out) {
    io.out(text);
    return;
  }
  const path = resolve(io.cwd, options.out);
  if (existsSync(path) && !options.force) throw new UsageError(`${options.out} exists (use --force to overwrite)`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  io.err(`wrote ${options.out}\n`);
}

const subs = {
  characters({ options }, io) {
    write(io, options, createImportService(io.ctx).exportCharacters({ campaignId: options.campaign }));
  },
  campaign({ positionals, options }, io) {
    const id = needArg(positionals, 'campaign id');
    write(io, options, `${JSON.stringify(createImportService(io.ctx).exportCampaign(id), null, 2)}\n`);
  },
};

export function run(args, io) {
  return dispatch(name, subs, args, io);
}
