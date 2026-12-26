Title: A local narrator reads a turn's new lines and what the turn changed, not the whole prompt again

Branch: `pr/t3-stable-prompt-start` at `dba0390a`

Depends on: independent (functionally). It edits turn.ts, turn-open.ts, turn-trace-logic.ts and the two ledger files; T1, T2 and T4 touch the same test file or lines, so whichever merges second needs a small textual rebase

Body:

### What and why

The start of a turn's prompt (rules, premise, canon, sheets, the evening so far) should be the same bytes from turn to turn, so a server that keeps the prompt reads only the new lines. It was not: the standing game state sat in the middle of it, the heroes' values and the recent developments changed the text before the transcript, a question to a companion and an out-of-character answer were read from the first word on another slot, and the history cut moved a little every turn.

Now:

- the standing state goes into A / B / round blocks after the rules: what a turn changes is said after the transcript, right before the players' newest lines (in a fight, what every round changes: the order, hit points, places, slots, conditions);
- the heroes' values and the "Recent developments" go after the rules in B, apart from the character sheet text;
- a death, a coin or a new item does not make the narrator read premise, canon and sheets again;
- a question to a companion and an out-of-character answer take the table's own slot the way a turn does, with the first message put back when the slot lost it (`takeTurnHead` in `turn-warmup.ts`);
- the history cut moves in steps of 2048.

### How

- `src/lib/dm/prompt.ts` (the blocks and the cut), `context-budget.ts`, `arc-logic.ts`, `prompt-boundary.ts` (the new headings), `engine-boundary.ts` and `turn-trace-logic.ts` (read the new headings), `turn-open.ts` (the out-of-character answer), `turn-warmup.ts` (`takeTurnHead`), `turn.ts` (the turn, a dialogue question).
- `docs/text-backends.md` says what a fight's round block holds.
- Ledger entries for the new heading comparisons.

### Tests

New: `scripts/test-prompt-cache-prefix.mjs` (the start of the prompt is byte for byte the same across a death, a coin, a new item, a changed fact and the history cut), `scripts/test-fight-turn-prefix.mjs` (a fight's round is a message of its own; the transcript stands before it), and in `scripts/test-enforce-prompt-snapshot.mjs` a case that a question to a companion and an out-of-character answer go to the table's own slot with the same first messages as a turn.

Run on this branch alone (`npx tsc --noEmit -p .` is clean):

```
npx vitest run scripts/test-prompt-cache-prefix.mjs scripts/test-fight-turn-prefix.mjs scripts/test-enforce-prompt-snapshot.mjs
npx vitest run scripts/test-turn-integrity.mjs scripts/test-enforce-sweep-lifecycle-restart.mjs scripts/test-name-lookups.mjs scripts/test-text-comparisons.mjs
```

All pass. Red before, green after: with `src/` from plain upstream `3e777587` (0.50.0) all three fail (`test-prompt-cache-prefix`: "the moment is the next"; `test-fight-turn-prefix`: "the round is a message of its own"; the companion case in `test-enforce-prompt-snapshot`: the question was sent to no slot).

Not run here: `npm run lint`, `npm run build` and the full `npm test` (a separate job runs the full suite).

### Measured and tested

Where this was measured: one Qwen3.6-35B-A3B on a 16 GB card, llama.cpp b12110, a German table, 23-turn arms (a scripted play, the same turns for each arm), in the 10-second-answer play rounds r33 to r36. Nothing was checked with another model or language beyond what the tests script. The numbers below are those runs, not a promise for other hardware.

Measured in play: the tokens a normal turn read again fell from 4.3 to 5.5K to 1.2 to 1.7K, and a fight turn's from 6 to 14K to 1.8 to 2.7K.

Risk: the heroes' values now stand apart from the character sheet text, so a narrator may weigh them differently. Plays 10 and 11 showed nothing wrong; that is too few to call it safe, and I did not compare the narration quality of the two layouts beyond that.

Only tested, not measured in play: the companion-question and out-of-character paths on the table's own slot.

The gain needs a server that keeps the prompt between calls (a local llama-server); a hosted narrator is unaffected. This PR does not change the app's launcher.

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

The prompt start changed every turn (state, hero values, recent developments before the transcript; companion and out-of-character answers read on another slot). Now it is stable: A/B/round blocks, answers on the table's slot, history cut in steps of 2048. Local Qwen3.6, German table: re-read per turn 4.3-5.5K to 1.2-1.7K tokens, fights 6-14K to 1.8-2.7K. Risk: hero values apart from the sheet. Three new tests fail on plain 0.50.0.

Tests pass on the branch alone; see the files for the new tests.

https://claude.ai/code/session_01UWqjf1SimPPJmGa9JA9495
