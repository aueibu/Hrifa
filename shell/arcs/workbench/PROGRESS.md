# PROGRESS

Orchestrator only; keep <= 60 lines (hard ceiling 75, exactly one `## Next action`, `WORKFLOWV2-1`). Resume via `node scripts/arc.mjs status workbench`.

## Status
- Arc: workbench (`arcs/workbench`) — Score & Microtonal Notation Panel
- Current milestone: M3a (Track clef & Key Signature schema, validation & settings)
- State: building

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Setup | done (`fc99d9b`, `97a250c`) | n/a (no full gate until end) | Archived `pitch-output`, cleared `theme-dark-ramp` lock, created arc + `check:workbench` empty-folder flags |
| C0 | done (`bac3d54`) | n/a (read-only) | `scout` (Hydrogen): 3 active arcs, 0 locks, newest `W-174`, `DIGEST.md` refreshed |
| M1a | done (`60a6804`) | `notation.test.ts` 9/9, `typecheck`, `check:boundaries`, `oxfmt`, `oxlint` PASS | `SpelledPitch` + `spell*Pitch` in `src/lib/pitch-output/`; `W-175`; reviewed by: antigravity-carbon (`PASS`) |
| M1b | done (`1185764`) | 5 suites 23/23, `typecheck`, `check:boundaries`, `oxfmt`, `oxlint` PASS | Pure `src/lib/notation/` IR core (S1–S8); `W-176`; reviewed by: antigravity-carbon (`PASS`) |
| M2 | done (pending commit) | n/a (static mock) | Human checkpoint 2026-12-08: hide Subset unless Custom, uniform `wcol_menu` triggers, judge real Bravura+VexFlow engraving live at M4b |

## Shared touches (locks taken)
- `package.json`: taken & auto-released 2026-12-08 after `97a250c` (setup).
- `src/lib/pitch-output/`: taken & auto-released 2026-12-08 after `60a6804` (`W-175`).

## Open questions for human
- (none)

## Next action
Commit M2, then delegate M3a (TrackData.clef + CompositionSettings.keySignature schema/validation/views) to a Neon builder + orchestrator `redrawGuard` update + Carbon review.
