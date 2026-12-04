# HTTP API

Start it with `dk serve` (default `http://127.0.0.1:3200`). JSON in, JSON out.
There is **no `/api` prefix**: paths start at `/`.

## Errors

Every error has the same shape and a status from its kind:

```json
{ "error": "validation", "message": "cannot create character: 2 problems", "details": { "problems": [ { "path": "name", "message": "required" } ] } }
```

| Status | `error` | When |
|---|---|---|
| 400 | `usage` | bad query parameter, missing `dice`, body that isn't JSON content |
| 404 | `notFound` | unknown id, unknown route |
| 405 | `methodNotAllowed` | route exists for another method (`Allow` header lists them) |
| 409 | `conflict` | id already exists, closed session, record in use |
| 422 | `validation` | the body or values break the rules (every problem listed) |
| 500 | `store` / `internal` | damaged store or a bug |

Request bodies must be JSON (`content-type: application/json`) and at most 1 MB.

## Routes

### Health and rules

| Method | Path | Returns |
|---|---|---|
| GET | `/health` | `{ ok, schemaVersion, campaigns }` |
| GET | `/rules/classes` | class list |
| GET | `/rules/levels` | level tables |

### Campaigns

| Method | Path | Notes |
|---|---|---|
| GET | `/campaigns?status=active` | with character and session counts |
| POST | `/campaigns` | body: `name` (required), `id`, `setting`, `startedOn`, `levelTable`, `notes` → 201 |
| GET | `/campaigns/:id` | |
| PATCH | `/campaigns/:id` | `name`, `setting`, `notes`, `startedOn`, `levelTable`, `status` |
| GET | `/campaigns/:id/characters?status=` | |

### Characters

| Method | Path | Notes |
|---|---|---|
| GET | `/characters?campaign=&status=&class=&player=&limit=&offset=` | paged: `{ total, offset, limit, items }` |
| POST | `/characters` | body: `name`, `className` (required), `campaignId`, `id`, `player`, `level`, `xp`, `abilities`, `maxHp`, `notes` → 201 |
| GET | `/characters/:id` | adds `modifiers`, `modifierText`, `xpToNext` |
| PATCH | `/characters/:id` | `name`, `player`, `notes`, `abilities` (some or all), `status`, `maxHp`, `className` |

### Monsters

| Method | Path | Notes |
|---|---|---|
| GET | `/monsters?type=&tag=&minCr=&maxCr=&search=` | adds `averageHp`, `xp`, `initiativeBonus`, `source` |
| GET | `/monsters/:id` | |
| POST | `/monsters?replace=true` | a custom stat block → 201 (200 when replaced) |

### Encounters

| Method | Path | Notes |
|---|---|---|
| GET | `/encounters?campaign=&status=` | each with `party`, `groups` and `difficulty` |
| GET | `/encounters/:id?party=a,b` | |
| GET | `/rate?monsters=vale-wolf:3,ash-hound&party=a,b&campaign=` | rates without saving |
| POST | `/encounters` | body: `name`, `monsters` (array of `{ monsterId, count }` or a `"id:n,…"` string), `campaignId`, `location`, `id`, `notes` → 201 |
| POST | `/encounters/:id/initiative` | body: `seed`, `party` (ids), `grouped` |

### Sessions

| Method | Path | Notes |
|---|---|---|
| GET | `/sessions?campaign=` | |
| POST | `/sessions` | body: `campaignId`, `date`, `title`, `number`, `attendees`, `notes` → 201 |
| GET | `/sessions/:id` | adds `attendeeNames`, `totalXp` |
| GET | `/sessions/:id/recap` | **plain text** recap |
| POST | `/sessions/:id/xp` | body: `amount`, `reason`, `to` (ids), `split` |
| POST | `/sessions/:id/close` | applies XP, returns the session with `levelUps` |

### Items and gold

| Method | Path | Notes |
|---|---|---|
| GET | `/items?campaign=&holder=&kind=` | `holder=party` for party items |
| POST | `/items` | body: `name`, `kind` (required), `campaignId`, `holder`, `value`, `weight`, `quantity`, `notes` → 201 |
| GET | `/gold?campaign=` | balance, item count and weight per character, last row is the party |
| GET | `/gold/ledger?campaign=&character=` | |

### Dice

| Method | Path | Notes |
|---|---|---|
| GET | `/roll?dice=2d6%2B3&seed=5` | `{ seed, total, natural, text, result }` (encode `+` as `%2B`) |
| GET | `/roll?dice=4d6kh3&stats=true` | `{ expression, min, max, mean, exact }` |

## Examples

```sh
curl -s localhost:3200/health
curl -s 'localhost:3200/characters?campaign=the-ember-vale&limit=2'
curl -s -X POST localhost:3200/characters -H 'content-type: application/json' \
  -d '{"name":"Nell Brook","className":"skald"}'
curl -s 'localhost:3200/rate?monsters=mire-ghoul:2,gloam-bat:3'
curl -s localhost:3200/sessions/the-ember-vale-s02/recap
curl -s 'localhost:3200/roll?dice=1d20%2B5%20adv&seed=1'
```
