Title: Cut runs of a foreign script out of the narration

Branch: `pr/foreign-script-cut` at `23fb736e`

Depends on: independent

Body:

### What and why

A local model (Qwen) leaked Chinese words into German narration, in the middle of a sentence. Nothing in the narration tidy looked for it, so the table read it.

The tidy now removes a run of Han, Kana, Hangul, Arabic, Hebrew, Thai or Devanagari letters (and Cyrillic except at a Russian table) together with the space or hyphen it leaves, drops a sentence that is mostly foreign, and keeps a name the sheets themselves spell in such a script.

### How

- `src/lib/dm/narration-tidy-logic.ts`: `withoutForeignScript` (Unicode script classes), with a cache of the sheet names that are written in such a script (`foreignScriptCache`).
- `scripts/test-enforce-sweep-lifecycle-restart.mjs`: the new cache class is part of the restart sweep.
- Ledger entries for the new Unicode-script patterns.

### Tests

New or changed tests:

- `test-narration-tidy.mjs`: "a run of a foreign script goes, in any sentence and any table language; names, Russian tables and other text stay" (Chinese, Korean and Cyrillic runs in German, English, French and Spanish sentences, a mostly foreign sentence dropped, a sheet name written in Chinese kept, Cyrillic kept at a Russian table).
- `test-enforce-sweep-lifecycle-restart.mjs`: the new cache class is part of the restart sweep.

Run on this branch alone (`npx tsc --noEmit -p .` is clean):

```
npx vitest run scripts/test-narration-tidy.mjs scripts/test-claims.mjs scripts/test-enforce-sweep-lifecycle-restart.mjs
npx vitest run scripts/test-name-lookups.mjs scripts/test-text-comparisons.mjs scripts/test-enforce-sweep-lifecycle-restart.mjs
```

All pass. Red before, green after: `test-narration-tidy.mjs` fails without the change; `test-enforce-sweep-lifecycle-restart.mjs` fails without the change. The test files were taken from this branch onto plain upstream `3e777587` (0.50.0) and run there.

Not run here: `npm run lint`, `npm run build` and the full `npm test` (a separate job runs the full suite).

### Test status

Verified by tests only. The leak was seen in a play run before the fix (Chinese words in German narration); I have no recorded play run of the cut afterwards.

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

A local model (Qwen) leaked Chinese words into German narration, in the middle of a sentence. Nothing in the narration tidy looked for it, so the table read it.

Tests pass on the branch alone; see the files for the new tests.

https://claude.ai/code/session_01UWqjf1SimPPJmGa9JA9495
