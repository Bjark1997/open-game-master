Title: A cut of the narration never takes the answer; repeats are cut once

Branch: `pr/cut-keeps-answer` at `0583d8ae`

Depends on: independent

Body:

### What and why

A hand-off claim that quoted every sentence of an answer made `cutHandOff` drop the whole answer, so the table got no reply at all (GM had no answer). Separately, the narrator sometimes repeated a whole paragraph it had already told.

Every cut of sentences the reader called wrong now keeps enough of the story (`cutKeepingEnough`, one shared rule): all of the quote, else only its last sentence, else the narration whole; a reply that is the hand-off alone is still cut. A paragraph of six words or more that repeats an earlier paragraph of the same message, or of the GM's last 40 messages, is cut (never emptying the message); quotations and short lines stay.

### How

- `src/lib/dm/claims-logic.ts`: `enoughLeft` / `cutKeepingEnough`, used by every cut (`narration-guard.ts`, `turn-context.ts`, `turn-finalize.ts`).
- `src/lib/dm/narration-tidy-logic.ts`: `withoutRepeatedParagraphs`.

### Tests

New or changed tests:

- `test-enforce-turn-handoff.mjs`: "A hand-off claim that quotes the whole answer leaves the table the answer, less its closing hand-off sentence".
- `test-narration-tidy.mjs`: "a paragraph repeated word for word is cut, whatever the window, and nothing short or spoken is" and "a cut that would take the answer leaves it, or only the hand-off's last sentence" (`cutKeepingEnough`, `enoughLeft`).

Run on this branch alone (`npx tsc --noEmit -p .` is clean):

```
npx vitest run scripts/test-narration-tidy.mjs scripts/test-enforce-turn-handoff.mjs scripts/test-claims.mjs
npx vitest run scripts/test-name-lookups.mjs scripts/test-text-comparisons.mjs scripts/test-enforce-sweep-lifecycle-restart.mjs
```

All pass. Red before, green after: `test-narration-tidy.mjs` fails without the change; `test-enforce-turn-handoff.mjs` fails without the change. The test files were taken from this branch onto plain upstream `3e777587` (0.50.0) and run there.

Not run here: `npm run lint`, `npm run build` and the full `npm test` (a separate job runs the full suite).

### Test status

Tests only. The cause was reproduced from a play log in the test; the fix itself was not separately observed in a later play run.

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

A hand-off claim that quoted every sentence of an answer made cutHandOff drop the whole answer, so the table got no reply at all (GM had no answer). Separately, the narrator sometimes repeated a whole paragraph it had already told.

Tests pass on the branch alone; see the files for the new tests.

https://claude.ai/code/session_01UWqjf1SimPPJmGa9JA9495
