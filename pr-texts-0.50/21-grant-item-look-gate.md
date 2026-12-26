Title: grant_item is refused after a pure look or count line

Branch: `pr/grant-item-look-gate` at `1d8b5968`

Depends on: needs PR look-only (branch `pr/look-only`); it is already in this branch as its first commits.

Body:

### What and why

This stacks on the look-only PR (branch `pr/look-only`); its commits are the first commits of this branch. Once it is merged, only the last commit is this change.

The look-only PR holds coin and state changes after a line that only looks or counts, but leaves `grant_item` free ("the world may hand a hero a thing whatever the player wrote"). In a German run a player wrote "Ich zähle nach, wie viel Gold ich habe." and the GM granted a silver amulet to two heroes.

Now `grant_item` is refused (with retry) while every line since the GM spoke only looks or counts. A question stays free, so an NPC can still hand something over ("Was hast du für mich?"), and so does a search ("Ich durchsuche die Truhe.") or a taking.

One behaviour change to the look-only PR's own test: it said the world may hand a hero a thing after "I look at the hole." Under this change that line is a pure look and the grant is refused; the same test now asks "What is in the hole?" and the grant still goes through. If the maintainers want a look to stay free for `grant_item`, narrow `onlyLooksNotAsks` to count lines.

### How

- `src/lib/dm/player-word-logic.ts`: `onlyLooksNotAsks` (the narrower reading of `onlyLooks`: every line a look or a count, never a question; at another table language the reader's own "looks" reading) and `lookedGiftRefusal`.
- `src/lib/dm/player-word.ts`: `giftLookedOnly`, built like `lootLookedOnly`. It uses only a reading of the players' words that the turn already kept; an unknown reading allows, like the other gates, so a turn that grants an item adds no model call.
- `src/lib/dm/ai-gate.ts`: `grant_item` goes through `giftLookedOnly`.
- `scripts/name-lookups.json`: the new sites of the look words are classified (counts +2 for the look and count words, +1 for the "asks leave" words).

### Tests

New test file:

- `test-enforce-gift-look.mjs`: `onlyLooksNotAsks` (looks and counts yes, questions and deeds no, English and German); a German count line refuses the amulet for both heroes with retry and no pack changes; a question to someone stays free; a search line allows it.

Changed:

- `test-enforce-look-only.mjs`: the "the world may still hand a hero a thing" case now follows a question instead of a look (see above).

Run on this branch alone (`npx tsc --noEmit -p .` is clean):

```
npx vitest run scripts/test-enforce-gift-look.mjs scripts/test-enforce-look-only.mjs
npx vitest run scripts/test-enforce-player-word.mjs scripts/test-player-word-logic.mjs scripts/test-reader-call.mjs
npx vitest run scripts/test-name-lookups.mjs scripts/test-text-comparisons.mjs scripts/test-enforce-sweep-lifecycle-restart.mjs
```

All pass. Red before, green after: with `src/` from the commit before this one, `test-enforce-gift-look.mjs` fails (`onlyLooksNotAsks is not a function`, and the amulet is granted after the count line).

Not run here: `npm run lint`, `npm run build` and the full `npm test` (a separate job runs the full suite).

### Test status

The bug was SEEN in a 207-turn German play run (run 38) with a local Qwen3.6-35B-A3B on an earlier version of the fix line. The fix itself was verified by tests only; it has not been replayed in play yet. Nothing was checked with another model or language beyond what the tests script. The play line was "Ich zähle nach, wie viel Gold ich habe."; the test replays it with a scripted model and a scripted reading of the words.

### Checks

- [ ] `npm run lint`, `npm test` and `npm run build` pass: the unit's own suites, the two ledger guards, the restart sweep test and `tsc` pass on this branch; lint, build and the full suite were not run in this environment.
- [x] The change has a test that fails without it.
- [x] Nothing a player sees on a screen changes, so there are no screenshots.
- [x] No hostnames, IP addresses, logs, keys, `.env` files or players' names in the code, the tests or this description.

### Settings, options and controls

- [x] This adds no new setting, toggle, option or other control.

Short body:

After "Ich zähle nach, wie viel Gold ich habe." the GM granted a silver amulet to two heroes. grant_item is now refused (with retry) while every line since the GM spoke only looks or counts; a question or a search stays free. Needs the look-only PR. It changes the look-only test "the world may still hand a hero a thing after a look" to "after a question". Verified by tests only; seen in a German play run, not replayed yet.
