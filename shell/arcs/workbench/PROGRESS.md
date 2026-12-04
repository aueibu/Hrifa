# PROGRESS

## Status
- Arc: workbench — Visual Modifiers & Live Roll Popovers (`arcs/workbench`)
- Current milestone: M1 (confirming musical scenario table before builder)
- State: awaiting human

## C0 Context Scan (2026-12-04)
- **Other arcs:** `foundation`, `stage`, `structure` closed; `pitch-output` paused; `interval-placement` at M3; `ratio-rhythm` at D1/M3; no active `harmonic-field-lab` arc.
- **Locks (`arcs/LOCKS.md`):** Empty (0 active locks).
- **Cross-arc consumers:**
  - `src/components/PianoRoll/` (shared, lock in M3): consumed by `NotesEditor`, `RhythmRollEditor`, `MelodicizationModule`, `MixerNode` (all workbench). New `trails` prop must be opt-in and inert when omitted (`W-11`, `W-90`, `W-91`, `W-98`).
  - `src/pages/harmonic-field-lab/components/RingStats.tsx` (`PitchRing`) & `ringMarks.tsx` (promote to `src/components/PitchRing/` in M5, locks on `src/components/` & `src/pages/harmonic-field-lab/`): consumed by Harmonic Field Lab main ring and `LibraryRing.tsx`; `check:hfl` verifies zero regressions at close.
- **Key contracts & caps:** `ModifierDef.controls` (`W-151`, zero per-type branches in `PropertiesModifiersSection.tsx`), canonical `Pitch` (`monzo`/`edo`/`cents` via `pitchAddMonzo`), exact `Rational` quarter-note time, `NotesEditor.tsx` (~58 KiB) & `noteTransforms.ts` (~63 KiB) capped at +1 KiB/commit (`GOVERNANCE-15`).

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Draft + C0 | done | — | Human approved `ARC.md` (`1A, 2A, 3A`, M5 shared `PitchRing` promotion); C0 context scan complete |

## Shared touches (locks taken)
- None yet.

## Open questions for human
- Confirm M1 musical scenario table (Harmonic Solidify, Strum, Finger Jitter) before launching M1 builder.

## Next action
Get human confirmation on the M1 musical scenario table, then launch the M1 builder (pure stage trace, `notePerformOps.ts`, and 3 new modifiers).
