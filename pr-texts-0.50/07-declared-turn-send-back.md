Title: Send a declared, ended fight turn told with no call back to the tools

Branch: `pr/declared-turn-send-back` at `aebead68`

Depends on: independent

Body:

### What and why

In a fight a player wrote "Ich laufe zum Goblin, greife ihn mit dem Langschwert an und beende dann meinen Zug." and the narrator only told the walk falling short ("kommt nur bis auf 25 Fuß heran"), with no call, four turns in a row. Nothing ruled for the character, so the turn could not end and the player's next line went to the same character.

Such a reply is now held back and the model is sent once, while a call is left, to resolve what the player declared with the tools and to end the turn as they said. The send-back text is held among the server's own lines (`SYSTEM_OPENINGS`) so it is never mistaken for story.

### How

- `src/lib/dm/turn.ts`: one send-back (`declaredNudged`) when the player's own words end the turn (`playerEndsTurnInWords`), the reply called no tool and no ruling exists for the character (`ruledFor`).
- `src/lib/dm/turn-end-words-logic.ts`: `declaredTurnPrompt`; `src/lib/dm/tool-text.ts`: its opening is a server line.

### Tests

New or changed tests:

- `test-enforce-turn-handoff.mjs`: "A fight turn the player declared and ended in words, told with no call, is sent back once to the tools"; "A declared action told with no call is not sent back for the tools when the player did not end the turn".

Run on this branch alone (`npx tsc --noEmit -p .` is clean):

```
npx vitest run scripts/test-enforce-turn-handoff.mjs scripts/test-server-line-openings.mjs scripts/test-player-word-logic.mjs scripts/test-enforce-player-word.mjs
npx vitest run scripts/test-name-lookups.mjs scripts/test-text-comparisons.mjs scripts/test-enforce-sweep-lifecycle-restart.mjs
```

All pass. Red before, green after: `test-enforce-turn-handoff.mjs` fails without the change. The test files were taken from this branch onto plain upstream `3e777587` (0.50.0) and run there.

Not run here: `npm run lint`, `npm run build` and the full `npm test` (a separate job runs the full suite).

### Test status

Verified by tests only. The problem was seen in a play run before the fix (a declared walk and blow told with no call, four turns in a row); I have no recorded play run of this path afterwards.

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

In a fight a player wrote "Ich laufe zum Goblin, greife ihn mit dem Langschwert an und beende dann meinen Zug." and the narrator only told the walk falling short ("kommt nur bis auf 25 Fuß heran"), with no call, four turns in a row. Nothing ruled for the character, so the turn could not end and the player's next line went to the same character.

Tests pass on the branch alone; see the files for the new tests.

https://claude.ai/code/session_01UWqjf1SimPPJmGa9JA9495
