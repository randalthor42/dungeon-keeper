// v1 → v2: items and a gold ledger.
//
// v1 kept a plain `gold` number on each character. v2 moves gold into ledger
// entries (one "opening balance" entry per character with gold) so every
// change of gold has a reason, and adds the items collection.

export const from = 1;
export const to = 2;
export const description = 'add items and ledger; move character.gold into ledger entries';

export function up(store, { nowIso }) {
  const out = { ...store, schemaVersion: 2 };
  out.items = Array.isArray(store.items) ? store.items : [];
  const ledger = Array.isArray(store.ledger) ? [...store.ledger] : [];
  out.characters = (store.characters || []).map((ch) => {
    if (!ch || !('gold' in ch)) return ch;
    const { gold, ...rest } = ch;
    const amount = Number(gold);
    if (Number.isFinite(amount) && amount !== 0) {
      ledger.push({
        id: `opening-${ch.id}`,
        campaignId: ch.campaignId,
        characterId: ch.id,
        amount,
        reason: 'opening balance (migrated)',
        sessionId: null,
        at: nowIso,
      });
    }
    return rest;
  });
  out.ledger = ledger;
  return out;
}
