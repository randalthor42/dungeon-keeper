// Request body reading: JSON only, with a size limit.

import { DkError, ValidationError } from '../util/errors.js';
import { parseJson } from '../util/json.js';

export const MAX_BODY_BYTES = 1_000_000;

export function readBody(req, { limit = MAX_BODY_BYTES } = {}) {
  return new Promise((resolveBody, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new DkError('usage', `request body is larger than ${limit} bytes`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** Parse a JSON body. Empty body → {} for POST endpoints that have only optional fields. */
export async function readJson(req) {
  const type = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  const text = await readBody(req);
  if (!text.trim()) return {};
  if (type && type !== 'application/json') throw new DkError('usage', `send JSON (content-type application/json), not ${type}`);
  const parsed = parseJson(text, 'request body');
  if (!parsed.ok) throw new ValidationError(parsed.message, [{ path: 'body', message: parsed.message }]);
  return parsed.value;
}
