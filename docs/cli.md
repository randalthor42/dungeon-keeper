# CLI reference

Run `node src/cli.js <command> …` (or `dk` if linked). `dk help` lists every
command; `dk <command> --help` shows one.

Global options:

| Option | Meaning |
|---|---|
| `--store <path>` | store file (default `runtime/campaign.json` from `config/dungeon-keeper.json`, or `DK_STORE`) |
| `--config <path>` | another config file |
| `--format table\|json` | output of list and show commands |
| `--help`, `-h` | help for the command |

When a command needs a campaign and `--campaign` is not given, the only
**active** campaign is used. With none or several active campaigns the command
stops and asks for `--campaign`.

Exit codes: `0` ok, `1` usage error (bad option, missing argument), `2`
validation error or conflict, `3` not found.

## init

```
dk init [--store <path>] [--force]
```

Creates an empty store. Refuses to replace an existing file unless `--force`;
with `--force` the old file is kept as `<file>.bak-<timestamp>`.

## campaign

```
dk campaign list [--status active|paused|archived]
dk campaign show <id>
dk campaign create --name <name> [--id <id>] [--setting <text>] [--started YYYY-MM-DD] [--levels <table>] [--notes <text>]
dk campaign edit <id> [--name …] [--setting …] [--notes …] [--status …] [--levels …] [--started …]
dk campaign archive <id>
dk campaign remove <id> [--force]
```

- The id is made from the name (`The Ember Vale` → `the-ember-vale`) unless `--id` is given.
- The level table can't change once the campaign has sessions.
- `remove` deletes the campaign and everything in it; it needs `--force` when there are sessions.

## character

```
dk character list [--campaign <id>] [--status active|retired|dead] [--class <id>] [--player <name>]
dk character show <id>
dk character create --name <name> --class <id> [--campaign <id>] [--id <id>] [--player <name>]
                    [--level N | --xp N] [--abilities str=15,dex=14,… | 15,14,13,12,10,8] [--hp N] [--notes …]
dk character edit <id> [--name …] [--player …] [--notes …] [--abilities …] [--hp N] [--class <id>]
dk character retire <id> [--dead]
dk character remove <id> [--force]
```

- Without `--abilities` the class's default array is used (primary abilities get the highest scores).
- `--level` alone sets XP to that level's threshold; `--xp` alone computes the level; both must agree.
- Max HP is computed (see `docs/rules.md`) unless `--hp` is given. Changing CON or class recomputes it.
- Class can't change after the character has played a session.
- `remove` is refused while sessions, items or ledger entries point at the character; retire them instead, or `--force`.

## monster

```
dk monster list [--type <type>] [--tag <tag>] [--min-cr <cr>] [--max-cr <cr>] [--search <text>]
dk monster show <id>
dk monster add <file.json> [--replace]
dk monster remove <id>
```

Built-in monsters can't be replaced or removed. A custom monster used by an
encounter can't be removed. File format: `docs/data-model.md#monsters`.

## encounter

```
dk encounter list [--campaign <id>] [--status planned|run|skipped]
dk encounter show <id> [--party a,b,c]
dk encounter rate --monsters vale-wolf:3,ash-hound [--campaign <id>] [--party a,b]
dk encounter create --name <name> --monsters <id[:n],…> [--campaign <id>] [--location <text>] [--id <id>]
dk encounter add <id> --monsters <id[:n],…>
dk encounter drop <id> <monster-id> [--count N]
dk encounter initiative <id> [--seed N] [--party a,b] [--grouped]
dk encounter status <id> planned|run|skipped
dk encounter remove <id>
```

- `--monsters` takes `id`, `id:count` or `id x count`, comma-separated. The same monster twice is merged.
- The party is every active character of the campaign unless `--party` lists some.
- `rate` saves nothing.
- Only planned encounters can change; changing monsters clears stored initiative.
- `--grouped` gives all monsters of one kind a single initiative roll.

## session

```
dk session list [--campaign <id>]
dk session show <id>
dk session create [--campaign <id>] [--date YYYY-MM-DD] [--title <text>] [--number N] [--attendees a,b,c]
dk session attendees <id> a,b,c
dk session encounter <id> <encounter-id> [--no-award]
dk session xp <id> --amount N --reason <text> [--to a,b] [--split]
dk session close <id>
dk session reopen <id>
dk session edit <id> [--title …] [--date …] [--notes …]
dk session recap <id>
dk session remove <id>
```

- Session ids are `<campaign>-s<NN>`, numbered from 1.
- Attendees default to every active character.
- `encounter` marks the encounter as run and splits its monster XP between attendees (`--no-award` to skip).
- `xp` gives the amount to each target, or shares it with `--split`. Targets must be attendees.
- `close` applies all XP awards, records level-ups and recomputes max HP for those who levelled.
- `reopen` takes the XP back. Only the latest closed session of a campaign can be reopened.
- A closed session can't be removed; reopen it first.

## item

```
dk item list [--campaign <id>] [--holder <character-id>|party] [--kind <kind>]
dk item show <id>
dk item add --name <name> --kind weapon|armor|potion|scroll|tool|gear|treasure|quest
            [--holder <character-id>] [--value N] [--weight N] [--quantity N] [--campaign <id>]
dk item give <id> <character-id|party> [--quantity N]
dk item remove <id> [--quantity N]
```

Giving part of a stack splits it into a new item.

## gold

```
dk gold balance [--campaign <id>]
dk gold add --amount N --reason <text> [--to <character-id>|party] [--session <id>] [--campaign <id>]
dk gold spend --amount N --reason <text> [--from <character-id>|party] [--campaign <id>]
dk gold ledger [--campaign <id>] [--character <id>|party]
```

Amounts may have up to 2 decimals. A balance never goes below zero.

## roll

```
dk roll <expression> [--times N] [--seed N] [--stats]
```

See `docs/dice.md`. `--stats` prints min, max and average (exact for plain
dice, estimated for keep/drop, rerolls, explosions and advantage).

## rules

```
dk rules classes
dk rules levels [<table-id>]
dk rules budgets [--max-level N]
```

## import / export

```
dk import characters <file.csv|-> [--campaign <id>] [--strict] [--dry-run]
dk import monsters <file.json> [--replace] [--dry-run]
dk import campaign <file.json> [--dry-run]
dk export characters [--campaign <id>] [--out <file>] [--force]
dk export campaign <id> [--out <file>] [--force]
```

- Character import checks every row first. Without `--strict`, good rows are
  imported and bad rows are listed by line; with `--strict`, nothing is
  imported if any row is bad. Exit code is 2 when any row was skipped.
- Campaign import is refused if any id in the file already exists in the
  store; the message lists them. `--dry-run` shows what would happen.
- `--out` refuses to overwrite a file unless `--force`.

CSV format: `docs/data-model.md#character-csv`.

## check

```
dk check
```

Reports records that point at missing campaigns, characters, encounters or
sessions; unknown classes, level tables and monsters; and characters whose
level doesn't match their XP. Exit code 2 when anything is found. If the
store is from an older version, the migrations it needs are listed (the file
is only rewritten on the next change).

## serve

```
dk serve [--port N] [--host <addr>]
```

Starts the HTTP API (default `127.0.0.1:3200`). See `docs/http-api.md`.
