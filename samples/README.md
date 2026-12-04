# Samples

`ember-vale/` is a generated campaign, "The Ember Vale": four heroes, eight
closed sessions, eleven encounters with initiative, gold and a few items.

| File | What |
|---|---|
| `store.json` | a complete store, usable with `--store samples/ember-vale/store.json` |
| `characters.csv` | the party as a character CSV (`dk import characters`) |
| `campaign-export.json` | the campaign as `dk export campaign` writes it |

Regenerate with `npm run sample` (same seed → same bytes) and check with
`npm run check:sample`. Don't edit these files by hand; commands that change
data should run on a copy:

```sh
cp samples/ember-vale/store.json runtime/play.json
node src/cli.js session list --store runtime/play.json
```
