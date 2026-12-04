// Clocks are passed in, never read from Date directly in services, so tests
// can fix "now".

export function systemClock() {
  return {
    now: () => new Date(),
    iso: () => new Date().toISOString(),
  };
}

/** A clock that always returns the same time, or steps forward on each call. */
export function fixedClock(isoString, stepMs = 0) {
  let t = Date.parse(isoString);
  if (Number.isNaN(t)) throw new TypeError(`fixedClock: bad date "${isoString}"`);
  return {
    now: () => {
      const d = new Date(t);
      t += stepMs;
      return d;
    },
    iso() {
      return this.now().toISOString();
    },
  };
}

/** "2026-12-04" from a Date, in UTC. */
export function dateOnly(date) {
  return date.toISOString().slice(0, 10);
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar date written as YYYY-MM-DD. */
export function isIsoDate(text) {
  const m = typeof text === 'string' && DATE_RE.exec(text);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

export function compareDates(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
