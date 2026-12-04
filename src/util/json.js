// JSON helpers: stable output (sorted keys where asked) and readable parse
// errors with line/column.

export function stableStringify(value, space = 2) {
  return JSON.stringify(sortKeysDeep(value), null, space);
}

export function sortKeysDeep(value) {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value && typeof value === 'object' && value.constructor === Object) {
    const out = {};
    for (const k of Object.keys(value).sort()) out[k] = sortKeysDeep(value[k]);
    return out;
  }
  return value;
}

/** Line and column (1-based) for a character offset. */
export function lineCol(text, offset) {
  let line = 1;
  let col = 1;
  for (let i = 0; i < offset && i < text.length; i += 1) {
    if (text[i] === '\n') {
      line += 1;
      col = 1;
    } else col += 1;
  }
  return { line, col };
}

/**
 * JSON.parse that reports where the problem is.
 * @returns {{ ok: true, value: any } | { ok: false, message: string }}
 */
export function parseJson(text, label = 'JSON') {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  try {
    return { ok: true, value: JSON.parse(src) };
  } catch (err) {
    const m = /position (\d+)/.exec(err.message);
    if (m) {
      const { line, col } = lineCol(src, Number(m[1]));
      return { ok: false, message: `${label} is not valid JSON (line ${line}, column ${col})` };
    }
    return { ok: false, message: `${label} is not valid JSON (${err.message})` };
  }
}

export function deepClone(value) {
  return structuredClone(value);
}

export function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
