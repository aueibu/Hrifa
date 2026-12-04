# PROGRESS

## Status
- Arc: workbench — Visual Modifiers & Live Roll Popovers (`arcs/workbench`)
- Current milestone: M3 (Live Ghosts, Displacement Trails & "Show Output" Toggle)
- State: building

## C0 Context Scan (2026-12-04)
- **Other arcs:** `foundation`, `stage`, `structure` closed; `pitch-output` paused; `interval-placement` at M3; `ratio-rhythm` at D1/M3; no active `harmonic-field-lab` arc.
- **Locks (`arcs/LOCKS.md`):** Empty (taking `src/components/PianoRoll/` lock for M3).
- **Cross-arc consumers:** `src/components/PianoRoll/` (opt-in `trails` prop); `src/pages/harmonic-field-lab/components/RingStats.tsx` (`PitchRing`, promote to `src/components/PitchRing/` in M5).
- **Key caps:** `NotesEditor.tsx` (~58 KiB) & `noteTransforms.ts` (~63 KiB) capped at +1 KiB/commit (`GOVERNANCE-15`).

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Draft + C0 | done | — | Approved `ARC.md` (`1A, 2A, 3A`, M5 shared `PitchRing` promotion); commit `42b561e` |
| M1 | done | 48/48 targeted + 15/15 `ModifierControlField` + `typecheck`/`oxfmt`/`oxlint` | `W-167`; `traceModifierStack`, `notePerformOps.ts`, `harmonicSolidify`/`strum`/`fingerJitter`; commit `467ee1b`; reviewed by: antigravity (Carbon PASS) |
| M2 | done | 7/7 `ModifierChainStrip` + 2/2 guard + 116/116 `NotesEditor` + `typecheck`/`stylelint`/`oxfmt`/`oxlint` | Left-pinned `Add Modifier ▾`, anchored `ModifierPopover` with `<KitScope propertySplit>`; human approved; reviewed by: antigravity (Carbon PASS) |

## Shared touches (locks taken)
- None yet (`src/components/PianoRoll/` lock to be taken for M3).

## Open questions for human
- None (next checkpoint: human look & try on M3 thin slice).

## Next action
Take lock on `src/components/PianoRoll/`, inspect `PianoRollLayers.tsx` & `NotesEditorHeader.tsx`, and launch M3 builder for `PianoRoll` opt-in `trails` overlay + `useModifierRollOverlay.ts` + Ghosts/Trails/Show Output header toggles.
