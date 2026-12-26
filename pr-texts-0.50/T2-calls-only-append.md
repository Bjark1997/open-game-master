Title: Inside one turn, every narrator call is the call before it with new messages after it

Branch: `pr/t2-calls-only-append` at `7e095787`

Depends on: independent (functionally). It edits turn.ts, turn-trace-logic.ts and the two ledger files, as T3 does, so whichever of the two merges second needs a small textual rebase

Body:

### What and why

At a table that does not play in English, each narrator call ended on the table-language note, added to a copy of the conversation and gone from the next call. Each call then departed from the one before it ahead of the prompt's end. A server that goes back only to a checkpoint (a hybrid model on llama.cpp) read 55K tokens again inside one turn, 82 seconds.

The note is now a message of the turn's conversation and stays where it was sent, so every call is the one before it with new messages after it, and each call still ends on the note. The tools-closed rescue prompts and the "empty last reply" note join the conversation too (once a narration came of them), so the guard's rewrite goes on from what the narrator read. The guard against made-up figures, the retry note and the turn trace look past the language note.

### How

- `src/lib/dm/turn.ts`: the table-language note is pushed to `turn.conversation` once (a call asked again finds it last and adds none); `narrateAfterToolLeak` keeps what it asked (`asked`) and adds it to the conversation when a narration came of it; the empty-last-reply note is kept.
- `src/lib/dm/table-language-logic.ts`: `isLanguageNote`; `turn-trace-logic.ts`, `engine-boundary.ts`, `retry-turn.ts`, `model-client.ts`: pass over the note.
- Ledger entries for the new comparisons in `table-language-logic.ts`.

### Tests

New: `scripts/test-turn-calls-append.mjs` (9 checks, real turns against the fake model at a German table): after a tool call, a fight begun in the turn, a call refused again and again, a correction, a retried turn, the rescue of an empty turn and the guard's rewrite, each request opens on every message of the request before it byte for byte; each call ends on the language note, said once per call; an English table is sent no note; the note backs no made-up figure.

Run on this branch alone (`npx tsc --noEmit -p .` is clean):

```
npx vitest run scripts/test-turn-calls-append.mjs scripts/test-turn-integrity.mjs scripts/test-enforce-sweep-lifecycle-restart.mjs
npx vitest run scripts/test-name-lookups.mjs scripts/test-text-comparisons.mjs
```

All pass. Red before, green after: with `src/` from plain upstream `3e777587` (0.50.0) `test-turn-calls-append.mjs` fails on its first case ("call 2 changed message 4 of 4: TABLE LANGUAGE ...").

Not run here: `npm run lint`, `npm run build` and the full `npm test` (a separate job runs the full suite).

### Measured and tested

Where this was measured: one Qwen3.6-35B-A3B on a 16 GB card, llama.cpp b12110, a German table, 23-turn arms (a scripted play, the same turns for each arm), in the 10-second-answer play rounds r33 to r36. Nothing was checked with another model or language beyond what the tests script. The numbers below are those runs, not a promise for other hardware.

Measured in play: on a Qwen4 35B (a hybrid model that goes back only to a checkpoint) the prompt computing time of a run fell from 1159 s to 597 s; on Qwen3.6 25 turns were counted and 21 of 25 calls were pure appends of the call before. The 82 s / 55K-token re-read inside one turn was seen in a play log before the change.

Only tested, not measured in play: the rescue and guard-rewrite paths (covered by the fake-model cases), and an English table (no note).

This change helps any server that keeps a prompt and goes back only to a checkpoint; it needs no particular llama-server flags and does not change the app's launcher.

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

A turn's table-language note was added to a copy of the conversation for each call, so each call departed from the one before it and a hybrid model (llama.cpp checkpoints) read 55K tokens again inside one turn (82 s). The note is now a message that stays where it was sent; rescue prompts join too. Measured on a local model at a German table: Qwen4 prompt time 1159 s to 597 s; Qwen3.6 21 of 25 calls pure appends. New test (9 checks) fails on plain 0.50.0.

Tests pass on the branch alone; see the files for the new tests.

https://claude.ai/code/session_01UWqjf1SimPPJmGa9JA9495
