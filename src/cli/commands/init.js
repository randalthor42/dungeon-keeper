// dk init: create an empty store.

import { relative } from 'node:path';

export const name = 'init';
export const summary = 'create an empty store file';
export const usage = ['dk init [--store <path>] [--force]'];

export function run({ options }, io) {
  const store = io.ctx.store;
  store.init({ force: Boolean(options.force) });
  io.out(`created ${relative(io.cwd, store.path) || store.path}\n`);
}
