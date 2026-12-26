Title: Take no rewrite call for a turn already past its time budget

Branch: `pr/guard-rewrite-budget` at `f6d5028b`

Depends on: independent

Body:

### What and why

When the narration guard finds that the narration contradicts the game state, it asks the model for a whole new generation. On a local model that is 20 to 60 seconds. If the turn is already 30 seconds old, the table waits another 20 to 60 seconds for the rewrite.

Now a turn older than 30 s takes no rewrite call: the contradicting sentences are cut (the same cut a failed or unusable rewrite already ends in) and the reply goes out. The guard outcome is recorded as `kept_late`.

There is no single German play line for this one: it is about waiting time with a local model.

### How

- `src/lib/dm/narration-guard.ts`: `REWRITE_BUDGET_MS` (30 s) and `rewriteFits(startedAt)`; `enforceEngineBoundary` cuts instead of asking for a rewrite when the turn is past it, and returns `kept_late`.
- `src/lib/narrator-quality.ts`: `kept_late` is a known guard outcome and counts as a fired guard.

### Tests

New or changed tests:

- `test-narrator-quality.mjs`: a turn created 45 s ago, the contradicting sentence is cut, outcome `kept_late`, and the model was asked for no rewrite (`model.served() === 0`).

Run on this branch alone (`npx tsc --noEmit -p .` is clean):

```
npx vitest run scripts/test-narrator-quality.mjs scripts/test-enforce-narrator.mjs scripts/test-narration-tidy.mjs
npx vitest run scripts/test-name-lookups.mjs scripts/test-text-comparisons.mjs scripts/test-enforce-sweep-lifecycle-restart.mjs
```

All pass. Red before, green after: `test-narrator-quality.mjs` fails without the change. The test files were taken from this branch onto plain upstream `3e777587` (0.50.0) and run there.

Not run here: `npm run lint`, `npm run build` and the full `npm test` (a separate job runs the full suite).

### Test status

Verified by tests only. I did not observe the late path separately in a play run.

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

When the narration guard finds that the narration contradicts the game state, it asks the model for a whole new generation. On a local model that is 20 to 60 seconds. If the turn is already 30 seconds old, the table waits another 20 to 60 seconds for the rewrite.

Tests pass on the branch alone; see the files for the new tests.

https://claude.ai/code/session_01UWqjf1SimPPJmGa9JA9495
