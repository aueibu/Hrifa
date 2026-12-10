# PROGRESS

## Status
- Arc: Workbench Polish & Etude Arc 2 (`arcs/workbench`)
- Current milestone: M2 (Pre/Post fader sends & paused `fixes-2` sweep)
- State: M1 reviewed (`PASS-WITH-HUMAN-CHECK`, ear check deferred by human until arc close-out); starting M2

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Draft & Approval | `ARC.md` drafted & approved 2026-12-10 | not run | Score `┌ ┐` brackets above staff; Arranger grid `Auto/Bar/Beat/1/2..1/16/Off`; playback status in bottom bar; Desk background dropped |
| Wave 0 | Committed `1f30c12c` | 19/19 `arcCli.test.ts` + 5/5 `redrawGuard` | Cleared stale `.git/index.lock`; committed `BACKLOG.md`, `backlog/*.md`, `scripts/arc.mjs`, `arcCli.test.ts` only |
| C0 | Complete 2026-12-10 | n/a (scan) | Active arcs: `interval-placement`, `ratio-rhythm`, `workbench`; 0 locks; `scale-explorer` consumes `src/lib/audio/*`; next ID `W-179`; `DIGEST.md` refreshed |
| M1 | Built & reviewed (ear check deferred to arc end) | 13 files 120/120 + 5/5 `redrawGuard`, `tsc`, `check:boundaries`, `oxfmt`, `oxlint` pass | `W-179`; reviewed by: antigravity-carbon (`PASS-WITH-HUMAN-CHECK`; safety limiter + track-aware preview + persisted `Note preview` headphones toggle in `TransportBar`) |

## Shared touches (locks taken)
- `src/lib/audio/` — releasing on M1 commit

## Open questions for human
- M1 ear check deferred by human ("mobile rn") until before finalizing the arc.

## Next action
Commit M1 via `node scripts/arc.mjs commit workbench`, refresh `DIGEST.md` for M2, then scout, build, and review M2 (`Pre/Post fader sends & paused fixes-2 sweep`).
