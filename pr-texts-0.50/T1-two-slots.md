Title: A server with several slots keeps the turn's prompt off the helper calls, with or without --slot-save-path

Branch: `pr/t1-two-slots` at `7901c0c4`

Depends on: independent

Body:

### What and why

A local narrator reads the whole prompt again when a call lands on the slot that holds the turn's prompt. With two or more slots, the turn can keep slot 0 while the helper calls (the claims reader and the other small reads, the guard's rewrite) take the others. The app only did that for a server that offers slot save and restore, which needs `--slot-save-path`; for any other server it left the slots to the server. Left to it, a helper call took whichever slot was free and threw the turn's 50K-token prompt away (3 of 11 turns in the night test of 2026-12-23), so the next turn read it again.

Now the slots are used the same way on a server with several slots whether or not it saves snapshots. On such a server nothing is saved or restored (the server answers 501 to a slot action), and a server that later gets `--slot-save-path` is judged afresh.

### How

- `src/lib/dm/prompt-snapshot.ts`: the narrator record separates `offered` (the app drives the slots: actions exist, or there are two slots or more) from `actions` (save and restore work); the slot count is read from `/props` either way; save, restore and the "forgets" bookkeeping run only when `actions` is true; `keepsPromptSnapshots` is true only then.
- `scripts/lib/enforce-narrator.mjs`: the fake llama-server takes `noSlotSave: true` and answers 501 to a slot action, as a real one does.

### Tests

New or changed tests:

- `test-enforce-prompt-snapshot.mjs`: "2 slots and no --slot-save-path" and "3 slots and no --slot-save-path": a turn's calls all leave slot 0, the claims reader's calls go to slots 1 and up, and no save or restore is tried.

Run on this branch alone (`npx tsc --noEmit -p .` is clean):

```
npx vitest run scripts/test-enforce-prompt-snapshot.mjs
npx vitest run scripts/test-name-lookups.mjs scripts/test-text-comparisons.mjs
```

All pass. Red before, green after: with `src/` from plain upstream `3e777587` (0.50.0) and this test file, both new cases fail ("a save or a restore was tried on a server that has none").

Not run here: `npm run lint`, `npm run build` and the full `npm test` (a separate job runs the full suite).

### Measured and tested

Where this was measured: one Qwen3.6-35B-A3B on a 16 GB card, llama.cpp b12110, a German table, 23-turn arms (a scripted play, the same turns for each arm), in the 10-second-answer play rounds r33 to r36. Nothing was checked with another model or language beyond what the tests script. The numbers below are those runs, not a promise for other hardware.

Measured in play (round 33 to 36, 23-turn arms): helper calls taking the turn's prompt away, full re-reads of the prompt in a turn went from 3 of 11 to 0 of 11, and the time to the first text from 14.3 s to 11.2 s. Together with the short tool list of the T4 PR, a fight's start went from 126 s to 52 to 54 s; that figure is the two changes together and was not measured for this one alone.

Only tested, not measured in play: three slots (the fake server covers 2 and 3), and a server that gets `--slot-save-path` later.

The speed gain depends on how llama-server is started: two slots and a window of 131072 (`-np 2 -c 131072`, or the tested equivalent). This PR does not change the app's local-AI launcher or its start hints (`src/app/setup/StartHints.tsx`); a server started with one slot gets the correct behaviour but not the gain.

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

With two or more slots the turn keeps slot 0 and helper calls take the others, now also without --slot-save-path (before, a helper could throw the turn's prompt away). Local Qwen3.6-35B-A3B, 16 GB, German table: full re-reads 3/11 to 0/11, first text 14.3 s to 11.2 s. Needs llama-server with 2 slots; the launcher is not changed. New tests fail on plain 0.50.0.

Tests pass on the branch alone; see the files for the new tests.

https://claude.ai/code/session_01UWqjf1SimPPJmGa9JA9495
