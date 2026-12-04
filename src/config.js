// App config: config/dungeon-keeper.json, then environment overrides.
//
//   DK_STORE   store file
//   DK_PORT    HTTP port
//
// Relative paths are resolved against the project root (or the folder of a
// config file given with --config).

import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseJson } from './util/json.js';
import { ProblemList, UsageError } from './util/errors.js';

export const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_CONFIG_PATH = join(PROJECT_ROOT, 'config', 'dungeon-keeper.json');

export const DEFAULTS = Object.freeze({
  store: 'runtime/campaign.json',
  port: 3200,
  host: '127.0.0.1',
  classesDir: 'config/classes',
  levelsDir: 'config/levels',
  monstersDir: 'config/monsters',
  defaultLevelTable: 'standard',
  partyLevelCap: 10,
});

const PATH_KEYS = ['store', 'classesDir', 'levelsDir', 'monstersDir'];

export function validateConfig(cfg) {
  const problems = new ProblemList();
  for (const k of Object.keys(cfg)) if (!(k in DEFAULTS)) problems.add(k, 'unknown setting');
  for (const k of PATH_KEYS) if (typeof cfg[k] !== 'string' || !cfg[k]) problems.add(k, 'must be a path');
  if (!Number.isInteger(cfg.port) || cfg.port < 0 || cfg.port > 65535) problems.add('port', 'must be 0–65535');
  if (typeof cfg.host !== 'string' || !cfg.host) problems.add('host', 'required');
  if (typeof cfg.defaultLevelTable !== 'string') problems.add('defaultLevelTable', 'must be a level table id');
  if (!Number.isInteger(cfg.partyLevelCap) || cfg.partyLevelCap < 1 || cfg.partyLevelCap > 20) problems.add('partyLevelCap', 'must be 1–20');
  return problems;
}

/**
 * @param {{ configPath?: string, env?: Record<string,string>, overrides?: object }} opts
 */
export function loadConfig({ configPath, env = process.env, overrides = {} } = {}) {
  const path = configPath ? resolve(configPath) : DEFAULT_CONFIG_PATH;
  let fromFile = {};
  if (existsSync(path)) {
    const parsed = parseJson(readFileSync(path, 'utf8'), path);
    if (!parsed.ok) throw new UsageError(parsed.message);
    fromFile = parsed.value;
  } else if (configPath) {
    throw new UsageError(`config file ${configPath} not found`);
  }
  const base = configPath ? dirname(path) : PROJECT_ROOT;
  const cfg = { ...DEFAULTS, ...fromFile };
  if (env.DK_STORE) cfg.store = env.DK_STORE;
  if (env.DK_PORT) cfg.port = Number(env.DK_PORT);
  Object.assign(cfg, Object.fromEntries(Object.entries(overrides).filter(([, v]) => v !== undefined)));
  const problems = validateConfig(cfg);
  problems.throwIfAny(`config ${path}`);
  for (const k of PATH_KEYS) {
    if (k === 'store' && (env.DK_STORE || overrides.store)) cfg[k] = resolve(cfg[k]);
    else if (!isAbsolute(cfg[k])) cfg[k] = join(base, cfg[k]);
  }
  return Object.freeze(cfg);
}
