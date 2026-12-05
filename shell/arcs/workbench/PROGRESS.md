# PROGRESS

## Status
- Arc: workbench — Visual Modifiers & Live Roll Popovers (`arcs/workbench`)
- Current milestone: M3 + `W-169` color pass done; next: M4 (Contextual Selection Quick-Bar)
- State: committing `W-169`, ready for M4

## C0 Context Scan (2026-12-04)
- **Other arcs:** `foundation`, `stage`, `structure` closed; `pitch-output` paused; `interval-placement` at M3; `ratio-rhythm` at D1/M3; no active `harmonic-field-lab` arc.
- **Locks (`arcs/LOCKS.md`):** `src/theme/`, `src/components/PianoRoll/` (releasing right after `W-169` commit).
- **Cross-arc consumers:** `src/components/PianoRoll/` (opt-in `trails`/`trailSweeps`/`trailOptions` props + linked `VelocityLane` coloring); `src/pages/harmonic-field-lab/components/RingStats.tsx` (`PitchRing`, promote to `src/components/PitchRing/` in M5).
- **Key caps:** `NotesEditor.tsx` (~59 KiB), `VelocityLane.tsx` (~53 KiB), `noteTransforms.ts` (~63 KiB) capped at +1 KiB/commit (`GOVERNANCE-15`).

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Draft + C0 | done | — | Approved `ARC.md` (`1A, 2A, 3A`, M5 shared `PitchRing` promotion); commit `42b561e` |
| M1 | done | 48/48 targeted + 15/15 `ModifierControlField` + `typecheck`/`oxfmt`/`oxlint` | `W-167`; `traceModifierStack`, `notePerformOps.ts`, `harmonicSolidify`/`strum`/`fingerJitter`; commit `467ee1b`; reviewed by: antigravity (Carbon PASS) |
| M2 | done | 7/7 `ModifierChainStrip` + 2/2 guard + 116/116 `NotesEditor` + `typecheck`/`stylelint`/`oxfmt`/`oxlint` | Left-pinned `Add Modifier ▾`, anchored `ModifierPopover` with `<KitScope propertySplit>`; commit `5492491`; human approved; reviewed by: antigravity (Carbon PASS) |
| M3 | done | 147/147 targeted + `typecheck`/`stylelint`/`oxfmt`/`oxlint`/`check:boundaries` | `W-168`; opt-in `PianoRollTrails` + chord sweeps, unified `Preview ▾` popover (`Off \| Focus \| All`), auto-dim, mid-stack `applyModifier` observing mute, `carryView` on Apply; commit `79a56da`; human approved; reviewed by: antigravity (Carbon findings fixed) |
| W-169 | done | 194/194 theme/roll/velocity/arranger tests + `typecheck`/`stylelint`/`oxfmt`/`oxlint`/`check:boundaries` | Bitwig-vibrant decoupled color planes, WCAG-true `trackPaletteInk`, linked `VelocityLane` pitch-sorted stems, thin Arranger MIDI hairlines, airy Light Mode clips; human approved; reviewed by: antigravity (Carbon findings fixed) |

## Shared touches (locks taken)
- `src/theme/`, `src/components/PianoRoll/` (`W-169`, releasing right after commit).

## Open questions for human
- None.

## Next action
Commit `W-169`, release `src/theme/` and `src/components/PianoRoll/` locks, then start M4 (Contextual Selection Quick-Bar for one-shot live-preview `Strum...` and `Finger Jitter...`).
