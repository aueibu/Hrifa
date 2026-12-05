# PROGRESS

## Status
- Arc: workbench — Visual Modifiers & Live Roll Popovers (`arcs/workbench`)
- Current milestone: M3 complete; next: Bitwig-vibrant color & velocity pass, then M4 (Selection Quick-Bar)
- State: ready for M3 commit

## C0 Context Scan (2026-12-04)
- **Other arcs:** `foundation`, `stage`, `structure` closed; `pitch-output` paused; `interval-placement` at M3; `ratio-rhythm` at D1/M3; no active `harmonic-field-lab` arc.
- **Locks (`arcs/LOCKS.md`):** `src/components/PianoRoll/` (held for M3, releasing on M3 commit).
- **Cross-arc consumers:** `src/components/PianoRoll/` (opt-in `trails`/`trailSweeps`/`trailOptions` props); `src/pages/harmonic-field-lab/components/RingStats.tsx` (`PitchRing`, promote to `src/components/PitchRing/` in M5).
- **Key caps:** `NotesEditor.tsx` (~58 KiB) & `noteTransforms.ts` (~63 KiB) capped at +1 KiB/commit (`GOVERNANCE-15`).

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Draft + C0 | done | — | Approved `ARC.md` (`1A, 2A, 3A`, M5 shared `PitchRing` promotion); commit `42b561e` |
| M1 | done | 48/48 targeted + 15/15 `ModifierControlField` + `typecheck`/`oxfmt`/`oxlint` | `W-167`; `traceModifierStack`, `notePerformOps.ts`, `harmonicSolidify`/`strum`/`fingerJitter`; commit `467ee1b`; reviewed by: antigravity (Carbon PASS) |
| M2 | done | 7/7 `ModifierChainStrip` + 2/2 guard + 116/116 `NotesEditor` + `typecheck`/`stylelint`/`oxfmt`/`oxlint` | Left-pinned `Add Modifier ▾`, anchored `ModifierPopover` with `<KitScope propertySplit>`; commit `5492491`; human approved; reviewed by: antigravity (Carbon PASS) |
| M3 | done | All M3/Apply/PianoRoll/ScenePanels/Preferences suites + `typecheck`/`stylelint`/`oxfmt`/`oxlint`/`check:boundaries` | `W-168`; opt-in `PianoRollTrails` + chord sweeps, unified `Preview ▾` popover (`Off \| Focus \| All`), auto-dim, mid-stack `applyModifier` observing mute, `carryView` on Apply; human approved; reviewed by: antigravity (Carbon findings fixed & verified) |

## Shared touches (locks taken)
- `src/components/PianoRoll/` (M3, releasing right after M3 commit).

## Open questions for human
- None.

## Next action
Commit M3, release `src/components/PianoRoll/` lock, run Bitwig-vibrant dark color / velocity recession / Arranger clip pass, then proceed to M4 (Selection Quick-Bar).
