// Ids are lowercase slugs ("mira-thorn", "the-ember-vale"). They are made from
// names, stay stable after creation and never contain spaces.

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const MAX_ID_LENGTH = 48;

export function isValidId(id) {
  return typeof id === 'string' && id.length > 0 && id.length <= MAX_ID_LENGTH && ID_RE.test(id);
}

/** "Mira Thorn" → "mira-thorn". Accents are folded ("Élan" → "elan"). */
export function slugify(name) {
  if (typeof name !== 'string') return '';
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_ID_LENGTH)
    .replace(/-+$/g, '');
}

/**
 * Make an id from a name that is not in `taken`. When the slug is taken a
 * number is added: "goblin", "goblin-2", "goblin-3".
 * @param {string} name
 * @param {Set<string>|string[]} taken
 */
export function uniqueId(name, taken = []) {
  const used = taken instanceof Set ? taken : new Set(taken);
  const base = slugify(name);
  if (!base) return null;
  if (!used.has(base)) return base;
  for (let n = 2; n < 10000; n += 1) {
    const suffix = `-${n}`;
    const candidate = `${base.slice(0, MAX_ID_LENGTH - suffix.length).replace(/-+$/g, '')}${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
  return null;
}

/** Check an id given by the user; returns a problem message or null. */
export function idProblem(id) {
  if (typeof id !== 'string' || id === '') return 'id is required';
  if (id.length > MAX_ID_LENGTH) return `id is longer than ${MAX_ID_LENGTH} characters`;
  if (!ID_RE.test(id)) return 'id may only use a-z, 0-9 and single dashes';
  return null;
}
