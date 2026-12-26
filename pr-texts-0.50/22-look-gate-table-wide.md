Title: The look gate judges the table's lines for every character

Branch: `pr/look-gate-table-wide` at `fcf6c0b7`

Depends on: needs PR look-only (branch `pr/look-only`); it is already in this branch as its first commits.

Body:

### What and why

This stacks on the look-only PR (branch `pr/look-only`); its commits are the first commits of this branch. Once it is merged, only the last commit is this change.

After a count line ("Ich öffne meinen Geldbeutel und zähle die Münzen."), the look gate held the gold of the hero whose player wrote it, but let the GM-played companion's +10 and +20 gold go through, and another player's hero too: the gate only judged a character that had a line of its own since the GM spoke, and skipped companions the GM plays. The party's purse grew from a count.

Now `lookedOnly` reads the table's lines whichever character the call names, as `lootLookedOnly` already does: a count by one player pays nobody, neither the companion nor another player's hero.

### How

- `src/lib/dm/player-word.ts`: `lookedOnly` no longer returns early for a companion the GM plays (`aiPlaysSheet`) or for a character with no line of its own; it needs only that there are lines since the GM spoke. A fight, the lead's direction and a person at the console are as before.

### Tests

Changed:

- `test-enforce-look-only.mjs`: new case "A count line holds every character's gold, the companion's and another player's too": a German table, a companion (Murga) and a second hero (Kesh), the first hero's count line; `modify_gold +10 gp` for each is refused ("only looked or asked") and neither purse moves.

Run on this branch alone (`npx tsc --noEmit -p .` is clean):

```
npx vitest run scripts/test-enforce-look-only.mjs scripts/test-enforce-player-word.mjs scripts/test-player-word-logic.mjs
npx vitest run scripts/test-name-lookups.mjs scripts/test-text-comparisons.mjs scripts/test-enforce-sweep-lifecycle-restart.mjs
```

All pass. Red before, green after: with `src/` from the commit before this one, the new case fails (the companion's +10 gp goes through).

Not run here: `npm run lint`, `npm run build` and the full `npm test` (a separate job runs the full suite).

### Test status

The bug was SEEN in a 207-turn German play run (run 38) with a local Qwen3.6-35B-A3B on an earlier version of the fix line. The fix itself was verified by tests only; it has not been replayed in play yet. Nothing was checked with another model or language beyond what the tests script.

### Checks

- [ ] `npm run lint`, `npm test` and `npm run build` pass: the unit's own suites, the two ledger guards, the restart sweep test and `tsc` pass on this branch; lint, build and the full suite were not run in this environment.
- [x] The change has a test that fails without it.
- [x] Nothing a player sees on a screen changes, so there are no screenshots.
- [x] No hostnames, IP addresses, logs, keys, `.env` files or players' names in the code, the tests or this description.

### Settings, options and controls

- [x] This adds no new setting, toggle, option or other control.

Short body:

After a count line, the look gate held the counting player's gold but let the GM-played companion's +10 and +20 gold through, and another player's hero too, because it only judged a character with a line of its own. lookedOnly now reads the table's lines for whichever character the call names. Needs the look-only PR. New case in test-enforce-look-only fails before, passes after. Verified by tests only; seen in a German play run, not replayed yet.
