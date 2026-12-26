Title: Calibration learns both ways; the planner packs by the same estimate

Branch: `pr/calibration-both-ways` at `9c0041d6`

Depends on: independent

Body:

### What and why

A turn of about 50,000 real tokens was refused as 65,830 tokens on a 65,536 window. The per-route token ratio had been pushed up (small calls whose fixed template overhead doubles them shared the ratio of the 18,000-token transcript, and a refusal pushed it a step further) and was only ever eased down slowly, so every later request was over-estimated. Separately, the planner packed rules, state and history by the raw characters/4 estimate and took the tool definitions off the window raw, while the whole-request fit multiplies both by the learned ratio (up to 1.6): the blocks the fit cannot cut then added up to more than it allows and the call was refused for size.

The ratio now follows the latest big real usage down, ignores requests under 1,000 estimated tokens, and is forgotten when unconfirmed for 30 minutes. A request estimated at 90% of its budget or more on a llama-server is counted exactly (one render, one tokenize) and fitted by that count; the server's own overflow refusal is handled as before. The planner divides the window by the same ratio (`promptWindowTokens`).

### How

- `src/lib/dm/token-calibration.ts`: ratio learning both ways, small-request filter, 30-minute expiry.
- `src/lib/dm/request-fit.ts`, `src/lib/dm/model.ts`, `src/lib/dm/tool-cost.ts`: exact count near the budget.
- `src/lib/dm/context-budget.ts`, `context-retrieval.ts`, `turn-open.ts`: the planner uses the calibrated window.

### Tests

New or changed tests:

- `test-context-budget.mjs`: a prompt packed to the limit and scaled by the ratio fits the window, and room was taken for it.
- `test-request-fit.mjs`: near-budget request is counted by the server once.
- `test-model-calls.mjs`: the ratio drops to the latest real usage, ignores small calls, one render for the exact count.

Run on this branch alone (`npx tsc --noEmit -p .` is clean):

```
npx vitest run scripts/test-context-budget.mjs scripts/test-model-calls.mjs scripts/test-request-fit.mjs scripts/test-tool-cost.mjs
npx vitest run scripts/test-name-lookups.mjs scripts/test-text-comparisons.mjs scripts/test-enforce-sweep-lifecycle-restart.mjs
```

All pass. Red before, green after: `test-context-budget.mjs` fails without the change; `test-model-calls.mjs` fails without the change; `test-request-fit.mjs` fails without the change. The test files were taken from this branch onto plain upstream `3e777587` (0.50.0) and run there.

Not run here: `npm run lint`, `npm run build` and the full `npm test` (a separate job runs the full suite).

### Test status

Seen in play: in the 201-turn German run (r33) there was no 413 and no capacity error on the 64K window.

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

A turn of about 50,000 real tokens was refused as 65,830 tokens on a 65,536 window. The per-route token ratio had been pushed up (small calls whose fixed template overhead doubles them shared the ratio of the 18,000-token transcript, and a refusal pushed it a step further) and was only ever eased down slowly, so every later request was over-estimated. Separately, the planner packed rules, state and history by the raw characters/4 estimate and took the tool definitions…

Tests pass on the branch alone; see the files for the new tests.

https://claude.ai/code/session_01UWqjf1SimPPJmGa9JA9495
