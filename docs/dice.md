# Dice expressions

Used by `dk roll`, `GET /roll`, monster `hp` and attack `damage`.

```
expr     := term (('+' | '-') term)* [' adv' | ' dis']
term     := dice | integer
dice     := [count] 'd' (sides | '%') modifier*
```

| Example | Meaning |
|---|---|
| `2d6+3` | two six-sided dice plus 3 |
| `d20` | one d20 (count defaults to 1) |
| `d%` | d100 |
| `10-1d4` | terms can be subtracted |
| `4d6kh3` | roll 4, keep the highest 3 |
| `2d20kl1` | keep the lowest 1 |
| `4d6dl1` | drop the lowest 1 (same as `kh3`) |
| `2d10r1` | reroll any 1, as often as needed |
| `2d10ro1` | reroll a 1 once, keep the second result |
| `3d8!` | exploding: a die showing its max rolls again and adds |
| `1d20+5 adv` | advantage: roll twice, keep the higher total (`dis` keeps the lower) |

Rules:

- Case and spaces between terms don't matter.
- At most 100 dice per term, 1000 sides, 20 terms, constants up to 10000.
- One keep/drop and one reroll modifier per term; a reroll that covers every face is refused.
- `adv`/`dis` only with a single d20 (plus constants).
- Exploding stops after 50 extra dice.
- All problems in an expression are reported together.

## Output

```
4d6kh3: [6, (1), 5, 2] = 13            dropped dice in brackets
1d6r1: [~1~ 4] = 4                     rerolled faces struck through
1d6!: [6!6!2] = 14                     explosions
1d20+2 adv: [17] + 2 = 19 (advantage; other roll [5] + 2 = 7)
1d20+3: [20] + 3 = 23 — natural 20
```

## Seeds

Every roll uses a seeded generator (mulberry32). The same seed and expression
always give the same result, which is how tests, initiative and the sample
campaign stay repeatable. Without `--seed` a random seed is chosen; `--format
json` shows it so a roll can be repeated.

## Stats

`dk roll <expr> --stats` prints min, max and average. Plain dice (no keep,
reroll, explode or advantage) are computed exactly by convolution; anything
else is estimated from 20,000 seeded rolls and marked as an estimate.
