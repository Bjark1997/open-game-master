Title: Cap a local story reply and cut one that thinks aloud

Branch: `pr/reply-cap-and-runaway` at `9082a6a7`

Depends on: needs PR guard-rewrite-budget (branch `pr/guard-rewrite-budget`) for `rewriteFits`; its commits are already in this branch as the first two. Otherwise independent of the correctness PRs. Touches the same files as the T1 to T3 PRs (mainly `src/lib/dm/turn.ts` and `src/lib/dm/turn-fit.ts`); a merge with `pr/t2-calls-only-append` conflicts in `turn.ts` and needs a hand merge.

Body:

### What and why

This stacks on the guard-rewrite-budget PR (branch `pr/guard-rewrite-budget`), for the time budget helper `rewriteFits`; its commits are the first commits of this branch. It touches the same files as the T1 to T3 PRs (`src/lib/dm/turn.ts`, `src/lib/dm/turn-fit.ts`), so whichever lands second may need a small hand merge in `turn.ts`.

Two things made one German turn last 430 seconds ("Ich kaufe das Seil"):

1. A story reply on a local narrator had no cap of its own. A reply that never found its end wrote the backend's whole output cap (16,384 tokens) before anything went on.
2. When llama-server's reasoning budget ran out, the model sometimes went on thinking in the story itself: English talk of what to do next at a German table, streamed to the table, to the cap. Then the table waited for the reply after it.

Now:

- A story reply on the host's own narrator (local or unpaid) stops at 3,072 tokens. The longest narration a table asks for is about 600 tokens and the largest tool call about 1,000, so that holds both with room to spare. A call that thinks gets 2,048 more, because its reasoning counts against the same cap. A paid backend is left alone.
- A thinking call that fills its cap and says nothing is asked again without thinking, instead of thinking as long again.
- A tool call cut by the cap is asked again once with the backend's own cap while the turn is within its time budget; the turn's later calls then go out uncapped.
- The reply is read as it streams. A few hundred tokens of English at a table of another language (by the two languages' own stop words), or some 1,000 words at any table with no tool call begun, stop it. The draft goes back to what the turn has told, and the same call is asked once more without thinking. The second reply is not watched, so a narrator that really has that much to say is read. English item names or an English letter inside German narration are no runaway.

### How

- `src/lib/dm/turn-fit.ts`: `storyReplyCap` and `narratorIsOwn`; `turnCallOptions` takes whether the call thinks and sets the cap. `turn-open.ts`, `turn-tools.ts`, `continue-scene.ts`, `delegate.ts`, `renarrate.ts` pass it on.
- `src/lib/dm/runaway-reply-logic.ts` (new, pure): the stream watch. `src/lib/dm/delta-buffer.ts`: `discard`. `src/lib/model-client.ts`: the stream is stopped on the watch's verdict and the call returns what it has.
- `src/lib/dm/turn.ts`: `thinking` is decided before the call (not after a thought that filled the cap), the draft restart (`runawayWatch`), the one re-ask of a cut tool call, and the same watch on the tools-closed rescue.
- `docs/text-backends.md`: the cap and the watch.
- `scripts/lib/enforce-narrator.mjs`: the fake server's `reply()` takes a `finish` reason ("length" for a cut reply) and `piece`, which streams the prose in pieces until the client hangs up.

### Tests

New test files:

- `test-story-reply-cap.mjs`: a local narrator's calls are capped, with room to think on the ones that do, and a paid backend's are not; the largest call the tools take fits the cap with half of it to spare; the cap is in the requests a turn sends; a call that thought until the cap and said nothing is asked again without thinking, while an empty reply that simply stopped is asked again as it was; a tool call cut by the cap is asked again once with the backend's own cap without telling its prose twice, and later calls stay uncapped.
- `test-runaway-reply.mjs`: English at a table of another language is told within a few hundred tokens, at every table language; German narration is no runaway up to three times the longest one asked for, and an English table has the length alone; English names, items and spells inside German narration are no English run; reasoning left in the reply and a call written as text are not the story; a German table's English runaway is cut early, asked again without thinking, and nothing of it stays; a runaway after a tool call sends the draft back to what the turn has told; the rescue of an empty turn is watched as well; a German narration of 500 tokens is told as it was written, in one call; an English table is told a long reply whole, and only its length can cut one, once.

Related suites that still pass: `test-delta-buffer.mjs`, `test-model-calls.mjs`, `test-turn-fit-boundary.mjs`, `test-request-fit.mjs`, `test-reasoning-tags.mjs`, `test-model-tuning.mjs`, `test-halted-turn-banner-language.mjs`, `test-enforce-sweep-modelio-errors.mjs`.

Run on this branch alone (`npx tsc --noEmit -p .` is clean):

```
npx vitest run scripts/test-story-reply-cap.mjs scripts/test-runaway-reply.mjs
npx vitest run scripts/test-delta-buffer.mjs scripts/test-model-calls.mjs scripts/test-turn-fit-boundary.mjs scripts/test-request-fit.mjs
npx vitest run scripts/test-name-lookups.mjs scripts/test-text-comparisons.mjs scripts/test-enforce-sweep-lifecycle-restart.mjs
```

All pass. Red before, green after: with `src/` from the commit before this one, both new test files fail (`storyReplyCap is not a function`, and the runaway is not cut).

Not run here: `npm run lint`, `npm run build` and the full `npm test` (a separate job runs the full suite).

### Test status

The bug was SEEN in a 207-turn German play run (run 38) with a local Qwen3.6-35B-A3B on an earlier version of the fix line. The fix itself was verified by tests only; it has not been replayed in play yet. Nothing was checked with another model or language beyond what the tests script. In that run the 3,072 cap was not in place yet, so the cap's effect on real turn lengths (and the margin over real tool calls) is untested in play.

### Checks

- [ ] `npm run lint`, `npm test` and `npm run build` pass: the unit's own suites, the two ledger guards, the restart sweep test and `tsc` pass on this branch; lint, build and the full suite were not run in this environment.
- [x] The change has a test that fails without it.
- [x] Nothing a player sees on a screen changes, so there are no screenshots.
- [x] No hostnames, IP addresses, logs, keys, `.env` files or players' names in the code, the tests or this description.

### Settings, options and controls

- [x] This adds no new setting, toggle, option or other control.

Short body:

A local narrator's story reply had no cap of its own: a reply that never ended wrote the backend's 16,384 tokens, and one that went on thinking in English at a German table took 430 s. Now the host's own narrator stops at 3,072 tokens (+2,048 for a thinking call), and a reply that thinks aloud is cut as it streams and asked again once without thinking. Needs guard-rewrite-budget; touches the T1-T3 files. Verified by tests only; not replayed in play.
