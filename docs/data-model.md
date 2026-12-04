# Data model

The store is one JSON document (default `runtime/campaign.json`). Current
`schemaVersion` is **2**.

```json
{
  "schemaVersion": 2,
  "meta": { "app": "dungeon-keeper", "createdAt": "…", "updatedAt": "…" },
  "campaigns": [], "characters": [], "monsters": [],
  "encounters": [], "sessions": [], "items": [], "ledger": []
}
```

Ids are lowercase slugs (`a-z`, `0-9`, single dashes, at most 48 characters),
unique within their collection. Dates are `YYYY-MM-DD`; timestamps are ISO 8601
in UTC.

## campaigns

| Field | Type | Notes |
|---|---|---|
| `id` | id | made from the name unless given |
| `name` | text | 1–80 characters |
| `setting` | text | free text |
| `status` | `active` \| `paused` \| `archived` | commands default to the single active campaign |
| `startedOn` | date | |
| `levelTable` | id | a table from `config/levels/`; locked once there are sessions |
| `notes` | text | |
| `createdAt` | timestamp | |

## characters

| Field | Type | Notes |
|---|---|---|
| `id`, `campaignId` | id | |
| `name` | text | 1–60 characters; unique among **active** characters of a campaign |
| `player` | text | |
| `className` | id | a class from `config/classes/` |
| `level` | 1–20 | always `levelForXp(table, xp)` |
| `xp` | integer ≥ 0 | |
| `abilities` | `{ str, dex, con, int, wis, cha }` | each 1–30 |
| `maxHp` | 1–999 | computed unless set by hand |
| `status` | `active` \| `retired` \| `dead` | dead characters can't attend sessions |
| `notes` | text | |
| `createdAt` | timestamp | |

## monsters

The store holds **custom** monsters only; built-ins live in
`config/monsters/<id>.json` with the same shape.

| Field | Type | Notes |
|---|---|---|
| `id`, `name` | | |
| `size` | `tiny` … `gargantuan` | |
| `type` | `aberration`, `beast`, `construct`, `elemental`, `fey`, `fiend`, `giant`, `humanoid`, `monstrosity`, `ooze`, `plant`, `undead` | |
| `challenge` | text | `0`, `1/8`, `1/4`, `1/2`, `1` … `20` |
| `armor` | 1–30 | |
| `hp` | dice | plain dice only, e.g. `4d8+4`; the average is used |
| `speed` | 0–200 | feet |
| `abilities` | six scores | |
| `attacks` | list | `{ name, bonus (-5–20), damage (dice), type (damage type) }`; names unique |
| `traits` | list of text | |
| `tags` | list of lowercase words | used by `monster list --tag` |

Damage types: slashing, piercing, bludgeoning, fire, cold, lightning, acid,
poison, necrotic, radiant, psychic, thunder, force.

## encounters

| Field | Type | Notes |
|---|---|---|
| `id`, `campaignId`, `name`, `location`, `notes` | | |
| `monsters` | `[{ monsterId, count }]` | one entry per monster kind, count 1–30 |
| `status` | `planned` \| `run` \| `skipped` | becomes `run` when added to a session |
| `initiative` | `null` or `{ seed, grouped, rolledAt, order }` | `order` items: `{ key, kind, refId, label, dex, roll, bonus, total, position }` |
| `createdAt` | timestamp | |

## sessions

| Field | Type | Notes |
|---|---|---|
| `id` | `<campaignId>-sNN` | |
| `campaignId`, `number`, `date`, `title`, `notes` | | number unique per campaign |
| `attendees` | character ids | |
| `encounterIds` | encounter ids | an encounter belongs to at most one session |
| `xpAwards` | `[{ characterId, xp, reason }]` | applied on close |
| `levelUps` | `[{ characterId, from, to }]` | filled on close |
| `closed` | boolean | |

## items

| Field | Type | Notes |
|---|---|---|
| `id`, `campaignId`, `name`, `notes` | | |
| `kind` | `weapon`, `armor`, `potion`, `scroll`, `tool`, `gear`, `treasure`, `quest` | |
| `value` | number ≥ 0 | gold pieces, per item |
| `weight` | number ≥ 0 | per item |
| `quantity` | integer ≥ 1 | |
| `holder` | character id or `null` | `null` = the party |
| `createdAt` | timestamp | |

## ledger

Gold never changes without an entry.

| Field | Type | Notes |
|---|---|---|
| `id` | `gNNNN` | counts up, never reused |
| `campaignId` | id | |
| `characterId` | character id or `null` | `null` = party fund |
| `amount` | number | positive = received, negative = spent; at most 2 decimals |
| `reason` | text | required |
| `sessionId` | session id or `null` | |
| `at` | timestamp | |

## Migrations

| From → to | File | Change |
|---|---|---|
| 0 → 1 | `src/store/migrations/2026-12-04-initial.js` | adds `schemaVersion`, `meta`, `monsters`; renames `character.class` to `className` |
| 1 → 2 | `src/store/migrations/2026-12-04-inventory.js` | adds `items` and `ledger`; moves `character.gold` into "opening balance" ledger entries |

Reading an old store migrates it in memory. The first change saved after that
writes `<file>.bak-<timestamp>` (the old file) before writing the new one. A
store with a `schemaVersion` newer than the app is refused.

## Character CSV

Used by `dk import characters` and `dk export characters`.

| Column | Required | Notes |
|---|---|---|
| `name` | yes | |
| `class` | yes | class id |
| `player` | | |
| `level`, `xp` | | whole numbers; must agree if both are given |
| `str`, `dex`, `con`, `int`, `wis`, `cha` | | all six or none |
| `hp` | | max HP; computed when empty |
| `notes` | | |
| `id` | | made from the name when empty |

Headers are case-insensitive and may come in any order; unknown columns are
ignored with a warning. Quoted fields may contain commas and newlines.

## Campaign export

`dk export campaign <id>` writes:

```json
{
  "format": "dungeon-keeper/campaign",
  "formatVersion": 1,
  "schemaVersion": 2,
  "exportedAt": "…",
  "campaign": { … },
  "characters": [], "encounters": [], "sessions": [], "items": [], "ledger": [],
  "monsters": [ custom monsters used by the encounters ]
}
```
