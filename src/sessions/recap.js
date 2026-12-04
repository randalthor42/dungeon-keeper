// Plain-text session recap (used by `dk session recap` and GET /sessions/:id/recap).

export function buildRecap(store, sessionId, { monsterName = (id) => id } = {}) {
  const s = store.sessions.find((x) => x.id === sessionId);
  if (!s) return null;
  const campaign = store.campaigns.find((c) => c.id === s.campaignId);
  const chars = new Map(store.characters.map((c) => [c.id, c]));
  const encounters = s.encounterIds.map((id) => store.encounters.find((e) => e.id === id)).filter(Boolean);
  const xpBy = new Map();
  for (const x of s.xpAwards) xpBy.set(x.characterId, (xpBy.get(x.characterId) || 0) + x.xp);
  const gold = store.ledger.filter((l) => l.sessionId === s.id);

  const lines = [];
  lines.push(`${campaign ? campaign.name : s.campaignId} — ${s.title} (#${s.number}, ${s.date})${s.closed ? '' : ' [open]'}`);
  lines.push('');
  lines.push(`Party: ${s.attendees.map((a) => chars.get(a)?.name || a).join(', ') || '(nobody)'}`);
  if (encounters.length) {
    lines.push('');
    lines.push('Encounters:');
    for (const e of encounters) {
      const foes = e.monsters.map((g) => `${g.count}× ${monsterName(g.monsterId)}`).join(', ');
      lines.push(`  - ${e.name}${e.location ? ` at ${e.location}` : ''}: ${foes}`);
    }
  }
  if (xpBy.size) {
    lines.push('');
    lines.push('XP:');
    for (const [id, xp] of [...xpBy.entries()].sort((a, b) => a[0].localeCompare(b[0]))) lines.push(`  ${chars.get(id)?.name || id}: ${xp}`);
  }
  if (gold.length) {
    lines.push('');
    lines.push('Gold:');
    for (const g of gold) lines.push(`  ${g.characterId ? chars.get(g.characterId)?.name || g.characterId : 'party'}: ${g.amount > 0 ? '+' : ''}${g.amount} (${g.reason})`);
  }
  if (s.levelUps?.length) {
    lines.push('');
    for (const lu of s.levelUps) lines.push(`${chars.get(lu.characterId)?.name || lu.characterId} reached level ${lu.to}!`);
  }
  if (s.notes) {
    lines.push('');
    lines.push(s.notes);
  }
  return `${lines.join('\n')}\n`;
}
