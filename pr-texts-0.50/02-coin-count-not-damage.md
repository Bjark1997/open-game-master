Title: A coin count is no damage or healing figure

Branch: `pr/coin-count-not-damage` at `55e34531`

Depends on: independent

Body:

### What and why

The narrator counted a purse ("Es sind zehn Goldstücke.") and the claims reader took the figure for ten points of damage or healing. The guard then sent the narrator back in the middle of the turn, and in one case the party had already left the scene.

A quote that names coin and no word of harm or healing is now a purse count, not a wound figure. A blow beside coin ("The spider bites for 6") and a word that only begins like a coin code ("gold-hilted blade hits for 9 damage") are still read as damage.

### How

- `src/lib/dm/claims-logic.ts`: `experienceFigure` (the check that a figure is not a wound figure) also accepts a quote that holds a coin word (`COIN_WORDS`: Gold, Münz, Silber, gp, coins, pièces, monedas ...) and no harm or healing stem (`HARM_STEMS`). The figure may be a word the reader turned into a number ("zehn"), so the coin word is looked for in the quote, not next to the digit.
- The two ledger files (`scripts/name-lookups.json`, `scripts/text-comparisons.json`) classify the new lookups.

### Tests

New or changed tests:

- `test-claims.mjs`: "A figure the narration gives as coins is no damage or healing, in any language." (German, English, French, Spanish coin counts for both `damage` and `healing`; a bite for 6 and a gold-hilted blade still count.)

Run on this branch alone (`npx tsc --noEmit -p .` is clean):

```
npx vitest run scripts/test-claims.mjs scripts/test-enforce-currency.mjs scripts/test-narration-tidy.mjs
npx vitest run scripts/test-name-lookups.mjs scripts/test-text-comparisons.mjs scripts/test-enforce-sweep-lifecycle-restart.mjs
```

All pass. Red before, green after: `test-claims.mjs` fails without the change. The test files were taken from this branch onto plain upstream `3e777587` (0.50.0) and run there.

Not run here: `npm run lint`, `npm run build` and the full `npm test` (a separate job runs the full suite).

### Test status

Seen and verified in play over long German runs (the 201-turn r33 run): a coin count no longer sent the narrator back. Also covered by the test.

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

The narrator counted a purse ("Es sind zehn Goldstücke.") and the claims reader took the figure for ten points of damage or healing. The guard then sent the narrator back in the middle of the turn, and in one case the party had already left the scene.

Tests pass on the branch alone; see the files for the new tests.

https://claude.ai/code/session_01UWqjf1SimPPJmGa9JA9495
