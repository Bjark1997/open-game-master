Title: Keep the fight tool list to the end of the turn when a fight ends

Branch: `pr/keep-fight-tools` at `fa7e9a83`

Depends on: independent

Body:

### What and why

The offered tool list rides in the first message of the prompt. When a fight ended in the middle of a turn (`end_encounter`) the list was swapped for the out-of-fight list mid-turn, and llama.cpp then read the whole prompt again: about 57K tokens, about 75 s on a 64K window with Qwen3.6.

A turn whose calls were sent the fight list now keeps it for the rest of that turn, so the swap happens once, at the start of the next turn. Tools that only the out-of-fight list offers still run by name, because the runnable filter reads the whole catalogue.

### How

- `src/lib/dm/turn-tools.ts` and `src/lib/dm/turn.ts`: the turn remembers which list it was sent and keeps it after the fight ends.
- `scripts/test-enforce-prompt-snapshot.mjs`: the prompt-snapshot test now expects the first message to be swapped ahead of the next turn.

### Tests

New or changed tests:

- `test-enforce-fight-opening.mjs`: "A fight that ends mid-turn keeps the fight's tool list for the rest of the turn."
- `test-enforce-prompt-snapshot.mjs`: a fight's end swaps the first message ahead of the next turn, not inside the turn.

Run on this branch alone (`npx tsc --noEmit -p .` is clean):

```
npx vitest run scripts/test-enforce-fight-opening.mjs scripts/test-enforce-prompt-snapshot.mjs scripts/test-server-line-openings.mjs
npx vitest run scripts/test-name-lookups.mjs scripts/test-text-comparisons.mjs scripts/test-enforce-sweep-lifecycle-restart.mjs
```

All pass. Red before, green after: `test-enforce-fight-opening.mjs` fails without the change; `test-enforce-prompt-snapshot.mjs` fails without the change. The test files were taken from this branch onto plain upstream `3e777587` (0.50.0) and run there.

Not run here: `npm run lint`, `npm run build` and the full `npm test` (a separate job runs the full suite).

### Test status

Seen in play (local Qwen3.6 35B-A3B, 64K window, German table): fight start no longer re-reads the whole prompt.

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

The offered tool list rides in the first message of the prompt. When a fight ended in the middle of a turn (end_encounter) the list was swapped for the out-of-fight list mid-turn, and llama.cpp then read the whole prompt again: about 57K tokens, about 75 s on a 64K window with Qwen3.6.

Tests pass on the branch alone; see the files for the new tests.

https://claude.ai/code/session_01UWqjf1SimPPJmGa9JA9495
