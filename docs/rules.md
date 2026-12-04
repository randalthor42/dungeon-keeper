# Rules

dungeon-keeper uses its own small d20-style rule set. Everything that is
data lives in `config/` and can be edited; the formulas are in `src/rules/`
and `src/encounters/difficulty.js`.

## Abilities

Six scores, 1–30: `str`, `dex`, `con`, `int`, `wis`, `cha`.
Modifier = `floor((score - 10) / 2)`.

New characters without scores get the standard array `15, 14, 13, 12, 10, 8`,
with the class's primary abilities first.

## Classes (`config/classes/*.json`)

| Id | Hit die | Primary | Role |
|---|---|---|---|
| warden | d10 | str, con | defender |
| blade | d8 | dex | striker |
| mender | d8 | wis, con | support |
| arcanist | d6 | int | controller |
| ranger | d10 | dex, wis | striker |
| skald | d8 | cha | support |

A class file needs `id` (same as the file name), `name`, `hitDie` (6, 8, 10
or 12), `primary` (abilities) and `role` (defender, striker, support,
controller).

## Hit points

- Level 1: hit die + CON modifier.
- Each later level: half the hit die + 1 (d8 → 5) + CON modifier.
- A level always adds at least 1.

## Levels (`config/levels/*.json`)

`thresholds[i]` is the XP needed for level `i + 1`. `standard`:

| Level | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| XP | 0 | 300 | 900 | 2700 | 6500 | 14000 | 23000 | 34000 | 48000 | 64000 |

`quick` is about half that, for short campaigns.

## Monster XP

| Challenge | 0 | 1/8 | 1/4 | 1/2 | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|---|---|---|---|
| XP | 10 | 25 | 50 | 100 | 200 | 450 | 700 | 1100 | 1800 | 2300 |

Full table up to 20 in `src/monsters/challenge.js`.

## Encounter difficulty

1. Each character adds a budget that grows with level:
   `base(L) = round(50 × L × (1 + (L − 1) / 4))`;
   easy = base, medium = 2×, hard = 3×, deadly = 4.5×.
2. The encounter's XP is the sum of monster XP, multiplied for group size:
   1 monster ×1, 2 ×1.4, 3–5 ×1.8, 6–9 ×2.2, 10+ ×2.6.
   Parties of 1–2 take another ×1.25; parties of 6+ ×0.8.
3. The rating is the highest budget the adjusted XP reaches (below easy =
   trivial).

XP handed out after the fight is the **unadjusted** monster XP, split evenly
between attendees (remainder to the first ids alphabetically).

`dk rules budgets` prints the per-character budgets.

## Initiative

Each combatant rolls d20 + DEX modifier. Ties: higher DEX score, then
characters before monsters, then name. With `--grouped`, all monsters of one
kind share a roll.
