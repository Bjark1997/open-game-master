# New pull requests for upstream 0.50.0 (second batch, numbers 20 to 24)

Base is upstream `main` (3e777587, 0.50.0). Compare links: base `main` of Lebbitheplow/open-game-master, head `Bjark1997:open-game-master:<branch>`. Every branch is pushed to the fork; no PR is open. A stacked branch holds the prerequisite commits first and exactly one new commit last, so open the prerequisites first (the PR then shows only the new commit once they are merged, or say "stacked on" in the text).

Open in this order: 21, 22, 20, 24, 23 (20 needs 21; 21 and 22 need the already submitted look-only PR; 23 needs the already submitted guard-rewrite-budget PR).

| No | Branch | SHA | Title | Prerequisites | Text file |
|----|--------|-----|-------|---------------|-----------|
| 20 | `pr/count-line-no-send-back` | 7ae570a0 | A count line's story is no find or use, so no send-back | PR 21 (`pr/grant-item-look-gate`) and the look-only PR (`pr/look-only`, submitted); both are the first commits of this branch | `20-count-line-no-send-back.md` |
| 21 | `pr/grant-item-look-gate` | 1d8b5968 | grant_item is refused after a pure look or count line | the look-only PR (`pr/look-only`, submitted); first commits of this branch | `21-grant-item-look-gate.md` |
| 22 | `pr/look-gate-table-wide` | fcf6c0b7 | The look gate judges the table's lines for every character | the look-only PR (`pr/look-only`, submitted); first commits of this branch | `22-look-gate-table-wide.md` |
| 23 | `pr/reply-cap-and-runaway` | 9082a6a7 | Cap a local story reply and cut one that thinks aloud | the guard-rewrite-budget PR (`pr/guard-rewrite-budget`, submitted, for `rewriteFits`); first commits of this branch. Touches the same files as T1 to T3; conflicts with `pr/t2-calls-only-append` in `turn.ts` | `23-reply-cap-and-runaway.md` |
| 24 | `pr/repeat-guard-no-error` | ee39fb68 | A repeated passage answers the table, never with an error | independent (plain upstream 0.50.0). Same rescue and ledger line as `pr/cut-keeps-answer`: source merges cleanly, `scripts/name-lookups.json` needs a one-line hand merge | `24-repeat-guard-no-error.md` |

Notes

- The `pr/look-only`, `pr/guard-rewrite-budget` bases are the fork's current branches (including the maintainer's follow-up commits on them), not the older local copies.
- 21 changes one test of the look-only PR ("the world may still hand a hero a thing after a look" becomes "after a question"); the text says so.
- All five: verified by tests only, the bugs were seen in the 207-turn German play run 38 and the fixes were not replayed in play.
