# dungeon-keeper

A campaign manager for tabletop role-playing games, for the person running the
table. It keeps the party, the bestiary, planned encounters, play sessions,
XP, items and gold in one JSON file, and gives you a CLI and a small HTTP API
over it.

- Offline, no dependencies: Node.js 22.2 or newer, nothing to install.
- Its own generic d20-style rules (six abilities, classes, XP levels, encounter
  budgets) and an original bestiary, all in editable JSON under `config/`.
- Seeded dice everywhere, so rolls in tests and sample data repeat exactly.

## Quick start

```sh
node src/cli.js init
node src/cli.js campaign create --name "The Ember Vale"
node src/cli.js character create --name "Mira Thorn" --class warden --player Ana
node src/cli.js character create --name "Tobin Reed" --class blade
node src/cli.js encounter rate --monsters vale-wolf:3,ash-hound
node src/cli.js encounter create --name "Wolves at the ford" --monsters vale-wolf:3
node src/cli.js encounter initiative wolves-at-the-ford --seed 7
node src/cli.js session create
node src/cli.js session encounter the-ember-vale-s01 wolves-at-the-ford
node src/cli.js session close the-ember-vale-s01
node src/cli.js roll 4d6kh3
```

The store is `runtime/campaign.json` by default (see `config/dungeon-keeper.json`);
use `--store <file>` for another one. `npm run dk -- <args>` works too.

To look around without typing anything, run the demo on a copy of the sample
campaign:

```sh
node scripts/demo.js
```

## What it does

| Area | Commands | Notes |
|---|---|---|
| Campaigns | `dk campaign list/show/create/edit/archive/remove` | one store can hold several campaigns |
| Characters | `dk character list/show/create/edit/retire/remove` | level and XP always agree with the campaign's level table; max HP from class and CON |
| Monsters | `dk monster list/show/add/remove` | 15 built-in stat blocks in `config/monsters/`, custom ones in the store |
| Encounters | `dk encounter rate/create/add/drop/initiative/status/remove` | difficulty rating against the party, seeded initiative |
| Sessions | `dk session create/attendees/encounter/xp/close/reopen/recap` | XP is applied when a session is closed; reopening takes it back |
| Items and gold | `dk item …`, `dk gold balance/add/spend/ledger` | gold only moves through ledger entries with a reason |
| Dice | `dk roll <expr>` | `2d6+3`, `4d6kh3`, `4d6dl1`, `1d20+5 adv`, `3d8!`, `2d10r1`, `--stats` |
| Import/export | `dk import characters/monsters/campaign`, `dk export …` | CSV for characters, JSON for monsters and whole campaigns |
| Checks | `dk check` | broken links, unknown classes, levels that don't match XP |
| HTTP API | `dk serve` | JSON on port 3200, see `docs/http-api.md` |

What it does **not** do yet: run a fight turn by turn (damage, conditions),
derived character-sheet stats beyond ability modifiers, loot tables and
random generators.

## Exit codes

`0` ok · `1` usage error · `2` validation error or conflict · `3` not found.

## Project layout

```
config/           classes, level tables, monsters, app settings
src/cli.js        CLI entry; commands in src/cli/commands/
src/http/         HTTP server, router and routes
src/dice/         parser, roller, stats, seeded rng
src/store/        JSON file store, schema, migrations
src/rules/        abilities, classes, levels, hit points
src/campaigns/ characters/ monsters/ encounters/ sessions/ inventory/   services
src/io/           CSV/JSON import and export
scripts/          test runner, sample generator, sample check, demo
samples/          the generated "Ember Vale" campaign
test/             node:test suites, grouped by folder
docs/             reference documentation
```

## Development

```sh
npm test               # everything
npm run test:domain    # pure modules
npm run test:services  # services and scripts
npm run test:api       # CLI and HTTP
npm run sample         # regenerate samples/ember-vale
npm run check:sample   # sample matches the generator and passes dk check
```

See `docs/development.md` for conventions.

## Licence

MIT, see `LICENSE`.
