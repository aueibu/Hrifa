# PROGRESS

## Status
- Arc: workbench — Visual Modifiers & Live Roll Popovers (`arcs/workbench`)
- Current milestone: M2 (Bottom Modifier Chain Strip & Anchored Popovers)
- State: building

## C0 Context Scan (2026-12-04)
- **Other arcs:** `foundation`, `stage`, `structure` closed; `pitch-output` paused; `interval-placement` at M3; `ratio-rhythm` at D1/M3; no active `harmonic-field-lab` arc.
- **Locks (`arcs/LOCKS.md`):** Empty (0 active locks).
- **Cross-arc consumers:** `src/components/PianoRoll/` (lock in M3; opt-in `trails` prop); `src/pages/harmonic-field-lab/components/RingStats.tsx` (`PitchRing`, promote to `src/components/PitchRing/` in M5 with locks on `src/components/` & `src/pages/harmonic-field-lab/`).
- **Key caps:** `NotesEditor.tsx` (~58 KiB) & `noteTransforms.ts` (~63 KiB) capped at +1 KiB/commit (`GOVERNANCE-15`).

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Draft + C0 | done | — | Approved `ARC.md` (`1A, 2A, 3A`, M5 shared `PitchRing` promotion); commit `42b561e` |
| M1 | done | 48/48 targeted + 15/15 `ModifierControlField` + `typecheck`/`oxfmt`/`oxlint` | `W-167`; `traceModifierStack`, `notePerformOps.ts`, `harmonicSolidify`/`strum`/`fingerJitter`; reviewed by: antigravity (Carbon PASS) |

## Shared touches (locks taken)
- None yet.

## Open questions for human
- None (next checkpoint: human look & try on M2 thin slice).

## Next action
Inspect `NotesEditor.tsx` / `PropertiesModifiersSection.tsx` / `ScenePanels.module.css` wiring and launch the M2 builder for `ModifierChainStrip.tsx` + `ModifierPopover.tsx` (thin slice for human look & try).
