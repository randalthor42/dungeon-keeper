// dk serve — start the HTTP API.

import { startServer } from '../../http/server.js';
import { intOption } from '../../util/args.js';

export const name = 'serve';
export const summary = 'start the HTTP API (JSON)';
export const usage = ['dk serve [--port N] [--host <addr>]'];

export async function run({ options }, io) {
  const ctx = io.ctx;
  const port = intOption(options, 'port', { min: 0, max: 65535 }) ?? ctx.config.port;
  const host = options.host || ctx.config.host;
  const server = await startServer(ctx, { port, host });
  const addr = server.address();
  io.out(`dungeon-keeper API on http://${addr.address}:${addr.port} (Ctrl+C to stop)\n`);
  await new Promise((resolveDone) => {
    const stop = () => server.close(() => resolveDone());
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
}
