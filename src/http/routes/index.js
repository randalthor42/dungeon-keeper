// All API routes. No /api prefix: paths are /campaigns, /characters, ….

import { createCampaignService } from '../../campaigns/service.js';
import { createCharacterService } from '../../characters/service.js';
import { createMonsterService } from '../../monsters/service.js';
import { createEncounterService, parseMonsterList } from '../../encounters/service.js';
import { createSessionService } from '../../sessions/service.js';
import { buildRecap } from '../../sessions/recap.js';
import { createInventoryService } from '../../inventory/service.js';
import { rollDice, explainRoll, diceStats, createRng, parseDice } from '../../dice/index.js';
import { intParam, listParam, boolParam, page } from '../query.js';
import { ValidationError, UsageError } from '../../util/errors.js';
import { CURRENT_SCHEMA_VERSION } from '../../store/schema.js';

const created = (body) => ({ status: 201, body });

function pickBody(body, keys) {
  const out = {};
  for (const k of keys) if (body[k] !== undefined) out[k] = body[k];
  return out;
}

export function registerRoutes(router) {
  // ---- health and rules ----
  router.add('GET', '/health', (req, { ctx }) => {
    const store = ctx.store.read();
    return { ok: true, schemaVersion: CURRENT_SCHEMA_VERSION, campaigns: store.campaigns.length };
  });
  router.add('GET', '/rules/classes', (req, { ctx }) => ctx.classes.list());
  router.add('GET', '/rules/levels', (req, { ctx }) => ctx.levels.list());

  // ---- campaigns ----
  router.add('GET', '/campaigns', (req, { ctx, query }) => createCampaignService(ctx).list({ status: query.status }));
  router.add('POST', '/campaigns', (req, { ctx, body }) => created(createCampaignService(ctx).create(pickBody(body, ['id', 'name', 'setting', 'startedOn', 'levelTable', 'notes']))));
  router.add('GET', '/campaigns/:id', (req, { ctx, params }) => createCampaignService(ctx).get(params.id));
  router.add('PATCH', '/campaigns/:id', (req, { ctx, params, body }) => createCampaignService(ctx).update(params.id, body));

  // ---- characters ----
  router.add('GET', '/characters', (req, { ctx, query }) =>
    page(createCharacterService(ctx).list({ campaignId: query.campaign, status: query.status, className: query.class, player: query.player }), query),
  );
  router.add('POST', '/characters', (req, { ctx, body }) =>
    created(createCharacterService(ctx).create(pickBody(body, ['id', 'campaignId', 'name', 'player', 'className', 'level', 'xp', 'abilities', 'maxHp', 'notes']))),
  );
  router.add('GET', '/characters/:id', (req, { ctx, params }) => createCharacterService(ctx).get(params.id));
  router.add('PATCH', '/characters/:id', (req, { ctx, params, body }) => createCharacterService(ctx).update(params.id, body));
  router.add('GET', '/campaigns/:id/characters', (req, { ctx, params, query }) => createCharacterService(ctx).list({ campaignId: params.id, status: query.status }));

  // ---- monsters ----
  router.add('GET', '/monsters', (req, { ctx, query }) =>
    createMonsterService(ctx).list({ type: query.type, tag: query.tag, minChallenge: query.minCr, maxChallenge: query.maxCr, search: query.search }),
  );
  router.add('GET', '/monsters/:id', (req, { ctx, params }) => createMonsterService(ctx).get(params.id));
  router.add('POST', '/monsters', (req, { ctx, body, query }) => {
    const res = createMonsterService(ctx).add(body, { replace: boolParam(query, 'replace') === true });
    return { status: res.replaced ? 200 : 201, body: res.monster };
  });

  // ---- encounters ----
  router.add('GET', '/encounters', (req, { ctx, query }) => createEncounterService(ctx).list({ campaignId: query.campaign, status: query.status }));
  router.add('GET', '/encounters/:id', (req, { ctx, params, query }) => createEncounterService(ctx).get(params.id, { partyIds: listParam(query, 'party') }));
  router.add('GET', '/rate', (req, { ctx, query }) => {
    const { monsters, problems } = parseMonsterList(query.monsters);
    if (problems.length) throw new ValidationError('bad monsters list', problems);
    if (!monsters.length) throw new UsageError('give ?monsters=vale-wolf:3,ash-hound');
    return createEncounterService(ctx).preview({ campaignId: query.campaign, monsters, partyIds: listParam(query, 'party') });
  });
  router.add('POST', '/encounters', (req, { ctx, body }) => {
    const input = pickBody(body, ['id', 'campaignId', 'name', 'location', 'monsters', 'notes']);
    if (typeof input.monsters === 'string') {
      const parsed = parseMonsterList(input.monsters);
      if (parsed.problems.length) throw new ValidationError('bad monsters list', parsed.problems);
      input.monsters = parsed.monsters;
    }
    return created(createEncounterService(ctx).create(input));
  });
  router.add('POST', '/encounters/:id/initiative', (req, { ctx, params, body }) =>
    createEncounterService(ctx).rollInitiative(params.id, { seed: body.seed, partyIds: body.party, grouped: Boolean(body.grouped) }),
  );

  // ---- sessions ----
  router.add('GET', '/sessions', (req, { ctx, query }) => createSessionService(ctx).list({ campaignId: query.campaign }));
  router.add('POST', '/sessions', (req, { ctx, body }) => created(createSessionService(ctx).create(pickBody(body, ['campaignId', 'date', 'title', 'number', 'attendees', 'notes']))));
  router.add('GET', '/sessions/:id', (req, { ctx, params }) => createSessionService(ctx).get(params.id));
  router.add('GET', '/sessions/:id/recap', (req, { ctx, params }) => {
    createSessionService(ctx).get(params.id);
    const store = ctx.store.read();
    const registry = ctx.monsters(store);
    return buildRecap(store, params.id, { monsterName: (m) => (registry.has(m) ? registry.get(m).name : m) });
  });
  router.add('POST', '/sessions/:id/xp', (req, { ctx, params, body }) => createSessionService(ctx).awardXp(params.id, pickBody(body, ['amount', 'reason', 'to', 'split'])));
  router.add('POST', '/sessions/:id/close', (req, { ctx, params }) => createSessionService(ctx).close(params.id));

  // ---- items and gold ----
  router.add('GET', '/items', (req, { ctx, query }) => createInventoryService(ctx).listItems({ campaignId: query.campaign, holder: query.holder, kind: query.kind }));
  router.add('POST', '/items', (req, { ctx, body }) => created(createInventoryService(ctx).addItem(pickBody(body, ['campaignId', 'name', 'kind', 'value', 'weight', 'quantity', 'holder', 'notes']))));
  router.add('GET', '/gold', (req, { ctx, query }) => createInventoryService(ctx).summary(query.campaign));
  router.add('GET', '/gold/ledger', (req, { ctx, query }) => createInventoryService(ctx).ledger({ campaignId: query.campaign, characterId: query.character }));

  // ---- dice ----
  router.add('GET', '/roll', (req, { query }) => {
    if (!query.dice) throw new UsageError('give ?dice=2d6+3');
    const expr = parseDice(query.dice);
    if (boolParam(query, 'stats')) return { expression: expr.source, ...diceStats(expr) };
    const rng = createRng(intParam(query, 'seed', { min: 0 }));
    const result = rollDice(expr, rng);
    return { seed: rng.seed, total: result.total, natural: result.natural, text: explainRoll(result), result };
  });
}
