# PROGRESS

## Status
- Arc: Workbench Polish & Etude Arc 2 (`arcs/workbench`)
- Current milestone: M5 complete — awaiting combined M1–M5 desktop check & explicit `check:workbench` gate permission
- State: M1–M5 built, verified on named tests, and Carbon-reviewed (`PASS-WITH-HUMAN-CHECK`); stopped before final end-of-arc gate

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Draft & Approval | `ARC.md` drafted & approved 2026-12-10 | not run | Score `┌ ┐` brackets above staff; Arranger grid `Auto/Bar/Beat/1/2..1/16/Off`; playback status in bottom bar; Desk background dropped |
| Wave 0 | Committed `1f30c12c` | 19/19 `arcCli.test.ts` + 5/5 `redrawGuard` | Cleared stale `.git/index.lock`; committed `BACKLOG.md`, `backlog/*.md`, `scripts/arc.mjs`, `arcCli.test.ts` only |
| C0 | Complete 2026-12-10 | n/a (scan) | Active arcs: `interval-placement`, `ratio-rhythm`, `workbench`; 0 locks; `scale-explorer` consumes `src/lib/audio/*`; next ID `W-179`; `DIGEST.md` refreshed |
| M1 | Committed `782a8594` (ear check deferred to arc end) | 13 files 120/120 + 5/5 `redrawGuard`, `tsc`, `check:boundaries`, `oxfmt`, `oxlint` pass | `W-179`; reviewed by: antigravity-carbon (`PASS-WITH-HUMAN-CHECK`; safety limiter + track-aware preview + persisted `Note preview` headphones toggle in `TransportBar`) |
| M2 | Committed `e10420ac` (visual check deferred to arc end) | 13 files 129/129 + 5/5 `redrawGuard`, `tsc`, `check:boundaries`, `stylelint`, `oxfmt`, `oxlint` pass | `W-180`; reviewed by: antigravity-carbon (`PASS-WITH-HUMAN-CHECK` after 4 fixes incl. Mixer `Pre`/`Post` specificity, `send-pre` prune reset, status bar balance, cyclic wrap symmetry) |
| M3 | Committed `fa7a422e` (visual check deferred to arc end) | 9 files 113/113 + 5/5 `redrawGuard`, `tsc`, `check:boundaries`, `stylelint`, `oxfmt`, `oxlint` pass | `W-181`; reviewed by: antigravity-carbon (`PASS-WITH-HUMAN-CHECK` after 5 fixes incl. lane creation grid/Shift, shared-edge sub-beat min, `timeBandMove` Shift, Arranger `Ctrl+L` guards, clip `loopOn`) |
| M4 | Committed `c74a6981` (visual check deferred to arc end) | 8 files 94/94 + 5/5 `redrawGuard`, `tsc`, `check:boundaries`, `oxfmt`, `oxlint` pass | `W-182`; reviewed by: antigravity-carbon (`PASS-WITH-HUMAN-CHECK` after fixes incl. `applyScorePlaybackFilter`, unpitched skip, count-in guard, `preservedLoopSpanRef` error guard) |
| M5 | Committing (visual check & gate permission pending) | `ScorePanel.test.tsx` 14/14 + 5/5 `redrawGuard`, `tsc`, `check:boundaries`, `stylelint`, `oxfmt`, `oxlint` pass | `W-183`; reviewed by: antigravity-carbon (`PASS-WITH-HUMAN-CHECK`; above-staff `┌ ┐` brackets, `ScoreSubsetPopover` Collection uncheck & indeterminate, 18 shipped items removed from `backlog/workbench.md`) |

## Shared touches (locks taken)
- (none active)

## Open questions for human
- Combined M1–M5 desktop ear & visual check, plus explicit permission to run the final `corepack yarn check:workbench` gate and record `RECEIPTS.md` to close the arc.

## Next action
Await human combined M1–M5 desktop check and explicit permission to run `corepack yarn check:workbench` + `node scripts/gate-receipt.mjs check:workbench --arc workbench`, tick `ARC.md` boxes, and close the arc.
