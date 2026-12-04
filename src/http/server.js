// HTTP API server. JSON in, JSON out, no framework.
//
// Errors are { error, message, details? } with the status from the error kind
// (400 usage, 404 not found, 409 conflict, 422 validation, 500 store).

import { createServer } from 'node:http';
import { createRouter } from './router.js';
import { readJson } from './body.js';
import { isDkError } from '../util/errors.js';
import { registerRoutes } from './routes/index.js';

export function buildRouter() {
  const router = createRouter();
  registerRoutes(router);
  return router;
}

function send(res, status, body, extraHeaders = {}) {
  const text = body === undefined ? '' : `${JSON.stringify(body, null, 2)}\n`;
  res.writeHead(status, {
    'content-type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...extraHeaders,
  });
  res.end(typeof body === 'string' ? body : text);
}

/** The request handler, exported so tests can call it without a socket. */
export function createHandler(ctx, router = buildRouter()) {
  return async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const match = router.match(req.method, url.pathname);
    if (!match) {
      send(res, 404, { error: 'notFound', message: `no route for ${req.method} ${url.pathname}` });
      return;
    }
    if (match.methodNotAllowed) {
      send(res, 405, { error: 'methodNotAllowed', message: `${req.method} not allowed here`, details: { allowed: match.methodNotAllowed } }, { allow: match.methodNotAllowed.join(', ') });
      return;
    }
    try {
      const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readJson(req) : undefined;
      const query = Object.fromEntries(url.searchParams.entries());
      const result = await match.handler(req, { params: match.params, query, body, ctx });
      if (result && typeof result === 'object' && 'status' in result && 'body' in result) send(res, result.status, result.body);
      else send(res, 200, result);
    } catch (err) {
      if (isDkError(err)) send(res, err.httpStatus, err.toJSON());
      else {
        send(res, 500, { error: 'internal', message: 'unexpected error' });
        if (process.env.DK_DEBUG) process.stderr.write(`${err.stack}\n`);
      }
    }
  };
}

export function startServer(ctx, { port = 3200, host = '127.0.0.1' } = {}) {
  const server = createServer(createHandler(ctx));
  return new Promise((resolveStart, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolveStart(server));
  });
}
