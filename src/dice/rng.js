// Seeded random numbers. Every roll in the app goes through an rng object so
// tests and sample data can be repeated exactly.
//
//   const rng = createRng(42);
//   rng.int(1, 20)   // same sequence for the same seed

const UINT32 = 0x100000000;

/** String or number seed → 32-bit unsigned int (FNV-1a for strings). */
export function seedToInt(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) return Math.floor(Math.abs(seed)) >>> 0;
  const text = String(seed);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** mulberry32: small, fast, good enough for dice. */
function mulberry32(a) {
  let state = a >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / UINT32;
  };
}

/**
 * @param {number|string} [seed] omitted = random seed from Math.random
 */
export function createRng(seed) {
  const start = seed === undefined || seed === null ? Math.floor(Math.random() * UINT32) : seedToInt(seed);
  const next = mulberry32(start);
  let calls = 0;
  return {
    seed: start,
    /** float in [0, 1) */
    next() {
      calls += 1;
      return next();
    },
    /** integer in [min, max], both included */
    int(min, max) {
      if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) throw new RangeError(`rng.int: bad range ${min}..${max}`);
      calls += 1;
      return min + Math.floor(next() * (max - min + 1));
    },
    /** one item from a non-empty array */
    pick(list) {
      if (!list.length) throw new RangeError('rng.pick: empty list');
      return list[this.int(0, list.length - 1)];
    },
    /** shuffled copy (Fisher–Yates) */
    shuffle(list) {
      const out = [...list];
      for (let i = out.length - 1; i > 0; i -= 1) {
        const j = this.int(0, i);
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
    get calls() {
      return calls;
    },
  };
}

/** An rng that returns fixed values in order; for tests. Values are die results. */
export function scriptedRng(values) {
  const queue = [...values];
  return {
    seed: 'scripted',
    next() {
      throw new Error('scriptedRng only supports int()');
    },
    int(min, max) {
      if (!queue.length) throw new Error('scriptedRng: no values left');
      const v = queue.shift();
      if (v < min || v > max) throw new RangeError(`scriptedRng: ${v} outside ${min}..${max}`);
      return v;
    },
    pick(list) {
      return list[this.int(0, list.length - 1)];
    },
    shuffle(list) {
      return [...list];
    },
    get remaining() {
      return queue.length;
    },
  };
}
