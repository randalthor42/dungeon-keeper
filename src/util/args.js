// argv parser for the CLI.
//
//   --name value   --name=value   -h   --flag (booleans listed up front)
//   repeated options become arrays: --member a --member b → ['a', 'b']
//   "--" ends option parsing.

import { UsageError } from './errors.js';

/**
 * @param {string[]} argv
 * @param {{ booleans?: string[], aliases?: Record<string,string>, repeatable?: string[] }} spec
 * @returns {{ positionals: string[], options: Record<string, any> }}
 */
export function parseArgv(argv, spec = {}) {
  const booleans = new Set(spec.booleans || []);
  const aliases = spec.aliases || {};
  const repeatable = new Set(spec.repeatable || []);
  const positionals = [];
  const options = {};

  const set = (name, value) => {
    if (name in options) {
      if (repeatable.has(name) || Array.isArray(options[name])) {
        options[name] = [].concat(options[name], value);
      } else if (booleans.has(name)) {
        options[name] = value;
      } else {
        throw new UsageError(`option --${name} given more than once`);
      }
    } else {
      options[name] = repeatable.has(name) ? [value] : value;
    }
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      let name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
      if (!name) throw new UsageError(`bad option "${arg}"`);
      if (name.startsWith('no-') && booleans.has(name.slice(3))) {
        set(name.slice(3), false);
        continue;
      }
      name = aliases[name] || name;
      if (booleans.has(name)) {
        if (eq !== -1) {
          const v = arg.slice(eq + 1);
          if (!['true', 'false'].includes(v)) throw new UsageError(`--${name} takes no value`);
          set(name, v === 'true');
        } else {
          set(name, true);
        }
        continue;
      }
      let value;
      if (eq !== -1) value = arg.slice(eq + 1);
      else if (i + 1 < argv.length && !(argv[i + 1].startsWith('--') && argv[i + 1].length > 2)) {
        value = argv[i + 1];
        i += 1;
      } else throw new UsageError(`option --${name} needs a value`);
      set(name, value);
      continue;
    }
    if (arg.length > 1 && arg.startsWith('-') && !/^-\d/.test(arg)) {
      for (const letter of arg.slice(1)) {
        const name = aliases[letter];
        if (!name) throw new UsageError(`unknown flag -${letter}`);
        set(name, true);
      }
      continue;
    }
    positionals.push(arg);
  }
  return { positionals, options };
}

/** Read an integer option; undefined stays undefined. */
export function intOption(options, name, { min, max } = {}) {
  const raw = options[name];
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string' || !/^-?\d+$/.test(raw.trim())) throw new UsageError(`--${name} must be a whole number`);
  const n = Number(raw);
  if (min !== undefined && n < min) throw new UsageError(`--${name} must be at least ${min}`);
  if (max !== undefined && n > max) throw new UsageError(`--${name} must be at most ${max}`);
  return n;
}

/** Options that may be given once or several times always come back as arrays. */
export function listOption(options, name) {
  const raw = options[name];
  if (raw === undefined) return [];
  return (Array.isArray(raw) ? raw : [raw]).flatMap((v) => String(v).split(',')).map((v) => v.trim()).filter(Boolean);
}

export function requireOption(options, name, hint) {
  const v = options[name];
  if (v === undefined || v === '') throw new UsageError(`missing --${name}${hint ? ` (${hint})` : ''}`);
  return v;
}
