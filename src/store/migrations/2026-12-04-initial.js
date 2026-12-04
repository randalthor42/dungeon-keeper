// v0 → v1: the first stored format.
//
// Early files (before schemaVersion existed) had campaigns, characters,
// encounters and sessions but no monsters collection, and characters stored
// "class" instead of "className".

export const from = 0;
export const to = 1;
export const description = 'add schemaVersion and meta, monsters collection, rename character.class to className';

export function up(store, { nowIso }) {
  const out = { ...store };
  out.schemaVersion = 1;
  out.meta = { app: 'dungeon-keeper', createdAt: store.meta?.createdAt || nowIso, updatedAt: nowIso };
  for (const c of ['campaigns', 'characters', 'encounters', 'sessions']) {
    if (!Array.isArray(out[c])) out[c] = [];
  }
  if (!Array.isArray(out.monsters)) out.monsters = [];
  out.characters = out.characters.map((ch) => {
    if (ch && 'class' in ch && !('className' in ch)) {
      const { class: className, ...rest } = ch;
      return { ...rest, className };
    }
    return ch;
  });
  return out;
}
