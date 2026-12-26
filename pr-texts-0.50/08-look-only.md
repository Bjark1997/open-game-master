Title: A line that only looks, asks or counts changes nothing

Branch: `pr/look-only` at `d239892c`

Depends on: independent

Body:

### What and why

The narrator treated "Ich schaue mir das Seil an.", "Ich zähle mein Gold." and "Ich durchsuche das Lager." as deeds: it removed items, booked or paid coin, moved a token, rolled loot ("Ich zähle mein Gold." paid 90 gold each) and moved the whole party.

Now the AI's `remove_item`, `handle_item`, `modify_gold` and `move_token` are refused (retry) while every player line since the GM spoke only looks, asks or counts what the character already holds. `roll_treasure` is refused the same way, and `move_party` is refused while every line only asks, looks or searches where the party stands. English reads the line with fixed verbs; at any other table language the existing player-word reader answers two more flags (`looks`, `moves`), so there is no extra model call. The refusals are made at call time, so the tool list stays fixed.

The server's own calls (found coin, hand-offs, a slotless cast) carry `engine: true` and skip these gates; without that the new gate refused them and `test-items-change-hands` failed.

### How

- `src/lib/dm/ai-gate.ts`: the look gate for the four tools, `roll_treasure`, `move_party`; `GateContext.engine`.
- `src/lib/dm/player-word.ts`, `player-word-logic.ts`: `lookedOnly`, `lootLookedOnly`, `moveUnstated`, `statesNoGoing` (LOOK_LINE, COUNT_LINE, SEARCH_LINE); `player-word-read.ts`: the reader answers `looks` and `moves`.
- `src/lib/dm/invoke-dispatch.ts`, `turn-casts.ts`, `turn-resolve.ts`: the `engine` flag carried by the server's own calls (no word read for them).
- Ledger entries for the new patterns.

### Tests

New or changed tests:

- `test-enforce-look-only.mjs`: what counts as only looking; after a look nothing is given, taken, handled or paid; the world may still hand a hero a thing; a deed or the console change things as before; at a German table the reader's `looks` decides; counting one's purse is a look; a count line pays no loot.
- `test-enforce-move-needs-going.mjs`: a search, a look or a count states no going; `move_party` after a search line is refused and after a going line it moves; German: the reader's `moves=false` refuses.
- `test-player-word-logic.mjs`, `test-reader-call.mjs`: the reading carries `looks` and `moves`.

Run on this branch alone (`npx tsc --noEmit -p .` is clean):

```
npx vitest run scripts/test-enforce-look-only.mjs scripts/test-enforce-move-needs-going.mjs scripts/test-player-word-logic.mjs scripts/test-reader-call.mjs scripts/test-items-change-hands.mjs scripts/test-enforce-arrival-move.mjs
npx vitest run scripts/test-name-lookups.mjs scripts/test-text-comparisons.mjs scripts/test-enforce-sweep-lifecycle-restart.mjs
```

All pass. Red before, green after: `test-enforce-look-only.mjs` fails without the change; `test-enforce-move-needs-going.mjs` fails without the change; `test-player-word-logic.mjs` fails without the change; `test-reader-call.mjs` fails without the change. The test files were taken from this branch onto plain upstream `3e777587` (0.50.0) and run there.

Not run here: `npm run lint`, `npm run build` and the full `npm test` (a separate job runs the full suite).

### Test status

Seen in play over long German runs (r33, 201 turns, and runs 35/36): look-only and count lines. Count lines were clean 16 of 16 in r33. One leak was found later: the server's own credit of found coin after a refused count line; that is fixed in the held-changes PR (13), not here.

Play tests were run with a local Qwen3.6 35B-A3B at a German table. Nothing here was checked with another model or language beyond what the tests script.

### Checks

- [ ] `npm run lint`, `npm test` and `npm run build` pass: the unit's own suites, the two ledger guards, the restart sweep test and `tsc` pass on this branch; lint, build and the full suite were not run in this environment.
- [x] The change has a test that fails without it.
- [x] Nothing a player sees on a screen changes, so there are no screenshots.
- [x] No hostnames, IP addresses, logs, keys, `.env` files or players' names in the code, the tests or this description.

### Settings, options and controls

- [x] This adds no new setting, toggle, option or other control.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01UWqjf1SimPPJmGa9JA9495

Short body:

The narrator treated "Ich schaue mir das Seil an.", "Ich zähle mein Gold." and "Ich durchsuche das Lager." as deeds: it removed items, booked or paid coin, moved a token, rolled loot ("Ich zähle mein Gold." paid 90 gold each) and moved the whole party.

Tests pass on the branch alone; see the files for the new tests.

https://claude.ai/code/session_01UWqjf1SimPPJmGa9JA9495
