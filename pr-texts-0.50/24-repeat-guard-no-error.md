Title: A repeated passage answers the table, never with an error

Branch: `pr/repeat-guard-no-error` at `ee39fb68`

Depends on: independent (applies to plain upstream 0.50.0). It edits the same rescue (`narrateAfterToolLeak`) and the same ledger line as `pr/cut-keeps-answer`; the source merges cleanly with it, only `scripts/name-lookups.json` needs a hand merge of one line.

Body:

### What and why

After a rest and a Constitution roll the narrator repeated an earlier narration. The repeat guard asked once more, the rescue copied the passage again, and the turn stopped with a message the player reads on screen: "The GM ran into a problem: The Game Master repeated an earlier passage instead of narrating this turn, so it was stopped. Retry the turn." Nothing was wrong with the game; the table only needed an answer.

Now a second copy is never an error. The paragraphs of it that are new (at least 15 words together, none of them a repeat on its own) stand as the narration. If nothing new is left, the turn ends empty and the table reads the line its tools' results make (the existing empty-turn line). No extra model call.

### How

- `src/lib/dm/narration-tidy-logic.ts`: `freshPartOfRepeat(text, earlier)`, the new paragraphs of a reply that repeats an earlier passage.
- `src/lib/dm/turn.ts`: in `narrateAfterToolLeak`, a rescue that repeated twice keeps `freshPartOfRepeat` instead of failing the turn; `REPEATED_RESCUE_FAILURE` is removed.
- `scripts/name-lookups.json`: the new text lookup is classified.

### Tests

Changed or new:

- `test-arc-markers-and-repeats.mjs`: new "freshPartOfRepeat keeps a new tail of a copy and nothing of a whole copy"; the former case "a rescue that copies twice stops the turn for a retry" now says the opposite: the copy is never posted, no error banner is posted, and the table reads a plain line, the turn done.
- `test-halted-turn-banner-language.mjs`: the removed message is gone from its list of banner texts.

Run on this branch alone (`npx tsc --noEmit -p .` is clean):

```
npx vitest run scripts/test-arc-markers-and-repeats.mjs scripts/test-halted-turn-banner-language.mjs
npx vitest run scripts/test-name-lookups.mjs scripts/test-text-comparisons.mjs scripts/test-enforce-sweep-lifecycle-restart.mjs
```

All pass. Red before, green after: with `src/` from plain upstream `3e777587` (0.50.0) and these test files, `test-arc-markers-and-repeats.mjs` fails.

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

When the narrator's rescue copied an earlier passage twice, the repeat guard stopped the turn with the visible error "The Game Master repeated an earlier passage ... Retry the turn". Now the second copy keeps whatever new paragraphs it has, or the turn ends empty and the table reads the line its tools' results make. No extra call, never an error for a repeat. Verified by tests only; seen in a German play run, not replayed yet.
