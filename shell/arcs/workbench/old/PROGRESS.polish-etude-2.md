# PROGRESS

## Status
- Arc: Workbench Polish & Etude Arc 2 (`arcs/workbench`)
- Current milestone: Closed (C0, M1–M5 + follow-up polish complete)
- State: Closed — final `corepack yarn check:workbench` gate passed (292 files, 3414 tests; `old/RECEIPTS.polish-etude-2.md` recorded)

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Draft & Approval | `old/ARC.polish-etude-2.md` drafted & approved 2026-12-10 | not run | Score `┌ ┐` brackets above staff; Arranger grid `Auto/Bar/Beat/1/2..1/16/Off`; playback status in bottom bar; Desk background dropped |
| Wave 0 | Committed `1f30c12c` | 19/19 `arcCli.test.ts` + 5/5 `redrawGuard` | Cleared stale `.git/index.lock`; committed `BACKLOG.md`, `backlog/*.md`, `scripts/arc.mjs`, `arcCli.test.ts` only |
| C0 | Complete 2026-12-10 | n/a (scan) | Active arcs: `interval-placement`, `ratio-rhythm`, `workbench`; 0 locks; `scale-explorer` consumes `src/lib/audio/*`; next ID `W-179`; `old/DIGEST.polish-etude-2.md` refreshed |
| M1 | Committed `782a8594` | 13 files 120/120 + 5/5 `redrawGuard`, `tsc`, `check:boundaries`, `oxfmt`, `oxlint` pass | `W-179`; reviewed by: antigravity-carbon (`PASS-WITH-HUMAN-CHECK`; safety limiter + track-aware preview + persisted `Note preview` headphones toggle in `TransportBar`) |
| M2 | Committed `e10420ac` | 13 files 129/129 + 5/5 `redrawGuard`, `tsc`, `check:boundaries`, `stylelint`, `oxfmt`, `oxlint` pass | `W-180`; reviewed by: antigravity-carbon (`PASS-WITH-HUMAN-CHECK` after 4 fixes incl. Mixer `Pre`/`Post` specificity, `send-pre` prune reset, status bar balance, cyclic wrap symmetry) |
| M3 | Committed `fa7a422e` | 9 files 113/113 + 5/5 `redrawGuard`, `tsc`, `check:boundaries`, `stylelint`, `oxfmt`, `oxlint` pass | `W-181`; reviewed by: antigravity-carbon (`PASS-WITH-HUMAN-CHECK` after 5 fixes incl. lane creation grid/Shift, shared-edge sub-beat min, `timeBandMove` Shift, Arranger `Ctrl+L` guards, clip `loopOn`) |
| M4 | Committed `c74a6981` | 8 files 94/94 + 5/5 `redrawGuard`, `tsc`, `check:boundaries`, `oxfmt`, `oxlint` pass | `W-182`; reviewed by: antigravity-carbon (`PASS-WITH-HUMAN-CHECK` after fixes incl. `applyScorePlaybackFilter`, unpitched skip, count-in guard, `preservedLoopSpanRef` error guard) |
| M5 | Committed `c635d769` + follow-up `42937a1c`, `79a9ae6b` | 9 files 175/175 + 5/5 `redrawGuard`, `tsc`, `check:boundaries`, `stylelint`, `oxfmt`, `oxlint` pass | `W-183`; reviewed by: antigravity-carbon (`PASS-WITH-HUMAN-CHECK` after stacked `::after` hitbox & stem fixes; open-middle `┌ ┐` brackets + marquee + footer chip, beam/stem dimming, tuning-system pitch readout + Display `Sagittal comma names` toggle, stage-space chord notehead selection, Lucide headphones icon, lazy track-aware `ChordAudition`, baked `BravuraAccidentalsInline.woff`, `ScoreSubsetPopover` Collection uncheck/indeterminate) |
| Gate & Close-out | Passed 2026-12-11 (`old/RECEIPTS.polish-etude-2.md`) | `corepack yarn check:workbench`: 292 files / 3414 tests passed, `tsc` + `check:boundaries` + `oxfmt` + `oxlint` 0 errors | Human-approved arc gate recorded in `arcs/workbench/old/RECEIPTS.polish-etude-2.md`; all `old/ARC.polish-etude-2.md` checkboxes ticked |

## Shared touches (locks taken)
- (none active; exact-file locks on `src/theme/fonts.css`, `src/components/PianoRoll/PianoRoll.module.css`, `public/fonts/BravuraAccidentalsInline.woff`, `scripts/build-inline-accidentals-font.mjs` auto-released on `42937a1c`)

## Open questions for human
- (none)

## Next action
Arc closed. Before starting the next workbench arc, archive via `node scripts/arc.mjs archive workbench <topic>`.
