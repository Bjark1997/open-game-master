Title: A count line's story is no find or use, so no send-back

Branch: `pr/count-line-no-send-back` at `7ae570a0`

Depends on: needs PR grant-item-look-gate (branch `pr/grant-item-look-gate`), which needs PR look-only (branch `pr/look-only`). Both are already in this branch as its first commits; if they are merged first, only the last commit is new.

Body:

### What and why

This stacks on the look-only PR and on the grant-item-look-gate PR (branches `pr/look-only`, `pr/grant-item-look-gate`); their commits are the first commits of this branch. Once they are merged, only the last commit is this change.

A player counts their money: "Ich öffne meinen Geldbeutel und zähle die Münzen." The narrator answers "Vierzehn Goldmünzen klappern in deiner Hand, und du lässt sie zurück in den Beutel gleiten." The item reader reads that as the character gaining 14 gp, and the purse (an Alms Box) as used up. Both are claims the engine cannot book (the count is no find, a box is no consumable), but each sent the narrator back for another whole call, 60 to 90 seconds on a local model, and the second telling could even credit coin that was never found.

Now:

- While every line since the GM spoke only looks or counts, a "gains" claim of the reader is dropped before the send-back and before the settlement. Coin is judged the way `roll_treasure` already is (a look under the bench may still find three coppers), a thing the way `grant_item` is (the grant-item-look-gate PR). After a search, a taking or a question every claim stands as before.
- A "uses" claim of coin ("Sera zählt vierzehn Goldmünzen" filed as `{uses, 14 gp}`) is dropped: money is paid or found, never used up.
- A "uses" claim of gear that `use_item` would refuse anyway (durable, kept, weapon, armor) is dropped. For that, the item lines the reader is shown carry their tags, and the SRD pack's Alms Box, Censer and Vestments are tagged durable.

### How

- `src/lib/dm/player-word.ts`: `withoutLookedGains(campaignId, actor, claims)`. Coin claims go through `lootLookedOnly`, other gains through `giftLookedOnly`. At a table in another language those gates need the reading of the players' words; it is asked here only when the reader found a gain and no reading is kept yet (one small read, kept per text, so the other gates reuse it).
- `src/lib/dm/turn.ts`: the two places where the reader's claims are used (the nudge that sends the narrator back, and the settlement) go through `withoutLookedGains`.
- `src/lib/dm/item-read-logic.ts`: `checkItemMoves` drops a "uses" of coin and a "uses" of gear `itemUseProblem` refuses. `src/lib/dm/item-claims.ts`: `carriedRefs` hands the line's tags to the checker.
- `src/lib/classes/item-tags.json`, `scripts/lib/item-tag-corrections.mjs`: Alms Box, Censer and Vestments tagged durable.

### Tests

New test file (five tests):

- `test-items-count-not-used.mjs`: the checker drops a purse figure filed as a use (digits or words) while a payment's "gives" and a find's "gains" stay; a use of a container (purse, Alms Box, backpack) is dropped while a potion drunk stays; a purse count read as a use of 14 gp ends in one narrator call, no send-back; a German count line whose story the reader reads as a gain of 14 gp and a use of the Alms Box ends in one narrator call, no send-back, the purse unchanged; a real find after a search line is still credited.

Existing suites that cover the same paths and still pass: `test-items-change-hands.mjs`, `test-enforce-look-only.mjs`, `test-enforce-gift-look.mjs`, `test-enforce-pending-removal-prose.mjs`, `test-enforce-refused-voluntary-handoff.mjs`, `test-told-beside-calls.mjs`.

Run on this branch alone (`npx tsc --noEmit -p .` is clean):

```
npx vitest run scripts/test-items-count-not-used.mjs
npx vitest run scripts/test-items-change-hands.mjs scripts/test-enforce-look-only.mjs scripts/test-enforce-gift-look.mjs
npx vitest run scripts/test-enforce-pending-removal-prose.mjs scripts/test-enforce-refused-voluntary-handoff.mjs scripts/test-told-beside-calls.mjs
npx vitest run scripts/test-name-lookups.mjs scripts/test-text-comparisons.mjs scripts/test-enforce-sweep-lifecycle-restart.mjs
```

All pass. Red before, green after: with `src/` from the commit before this one (the look-only and grant-item-look-gate commits), three of the five tests in `test-items-count-not-used.mjs` fail (the checker case, the container case and the German count line with a gain and a use). The other two (a purse count filed as a use ends in one call; a real find after a search is still credited) pass before and after: they guard that the fix does not over-reach.

Not run here: `npm run lint`, `npm run build` and the full `npm test` (a separate job runs the full suite).

### Test status

The bug was SEEN in a 207-turn German play run (run 38) with a local Qwen3.6-35B-A3B on an earlier version of the fix line. The fix itself was verified by tests only; it has not been replayed in play yet. Nothing was checked with another model or language beyond what the tests script. The German play lines were "Ich öffne meinen Geldbeutel und zähle die Münzen." and "Ich zähle mein Gold."; the test replays those with a scripted model.

### Checks

- [ ] `npm run lint`, `npm test` and `npm run build` pass: the unit's own suites, the two ledger guards, the restart sweep test and `tsc` pass on this branch; lint, build and the full suite were not run in this environment.
- [x] The change has a test that fails without it.
- [x] Nothing a player sees on a screen changes, so there are no screenshots.
- [x] No hostnames, IP addresses, logs, keys, `.env` files or players' names in the code, the tests or this description.

### Settings, options and controls

- [x] This adds no new setting, toggle, option or other control.

Short body:

A player counts their gold; the story says "Vierzehn Goldmünzen klappern in deiner Hand". The item reader read that as +14 gp and the Alms Box as used, and each sent the narrator back for a whole extra call. Now gains after a pure look or count line are dropped (a find after a search stays), and "uses" of coin or of durable gear is dropped. Needs the look-only and grant-item-look-gate PRs. Verified by tests only; seen in a German play run, not replayed yet.
