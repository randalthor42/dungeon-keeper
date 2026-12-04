// True when the module at `moduleUrl` is the script node was started with.
// Works on Windows paths too (pathToFileURL normalises drive letters).

import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function isMain(moduleUrl) {
  if (!process.argv[1]) return false;
  return pathToFileURL(resolve(process.argv[1])).href.toLowerCase() === moduleUrl.toLowerCase();
}
