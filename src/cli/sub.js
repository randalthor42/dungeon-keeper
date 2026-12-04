// Subcommand dispatch: `dk character list` → subs.list(args, io).

import { UsageError } from '../util/errors.js';

/**
 * @param {string} command name for messages
 * @param {Record<string, Function>} subs
 * @param {{ positionals: string[], options: object }} args
 * @param {object} io
 */
export async function dispatch(command, subs, { positionals, options }, io) {
  const [sub, ...rest] = positionals;
  if (!sub) throw new UsageError(`dk ${command} needs a subcommand: ${Object.keys(subs).join(', ')}`);
  const fn = subs[sub];
  if (!fn) throw new UsageError(`unknown subcommand "${command} ${sub}" (have: ${Object.keys(subs).join(', ')})`);
  return fn({ positionals: rest, options }, io);
}

/** First positional, required. */
export function needArg(positionals, what) {
  if (!positionals[0]) throw new UsageError(`missing ${what}`);
  return positionals[0];
}

/** Refuse positionals a subcommand doesn't use, so typos aren't silently ignored. */
export function noExtraArgs(positionals, max) {
  if (positionals.length > max) throw new UsageError(`unexpected argument "${positionals[max]}"`);
}
