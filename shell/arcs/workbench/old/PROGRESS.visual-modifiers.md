# PROGRESS

## Status
- Arc: workbench — Visual Modifiers & Live Roll Popovers (`arcs/workbench`)
- Current milestone: CLOSED (2026-12-06)
- State: All milestones (`M1`–`M5` + `W-169..W-174` + `GOVERNANCE-21..22`) shipped and verified across all 4 gates; archiving to `old/`.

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
| W-169 | done | 194/194 theme/roll/velocity/arranger tests + `typecheck`/`stylelint`/`oxfmt`/`oxlint`/`check:boundaries` | Bitwig-vibrant decoupled color planes, WCAG-true `trackPaletteInk`, linked `VelocityLane` pitch-sorted stems, thin Arranger MIDI hairlines, airy Light Mode clips; commit `ed21594`; human approved; reviewed by: antigravity (Carbon findings fixed) |
| W-170 / W-171 | done | 126/126 palette/arranger/preview/seams tests + `typecheck`/`stylelint`/`oxfmt`/`oxlint`/`check:boundaries` | Studio Hardware Icon & Cursor Spec, dark clip lightness floor, 2px velocity-layered MIDI hairlines, unlimited track height, lower-ruler loop bar, topmost sticky headers, click-off deselect; commit `7247ac6`; human approved; reviewed by: antigravity (Carbon findings fixed) |
| W-172 | done | 16/16 `arrangerEditOps` + 13/13 `ArrangerPanel.tools` + 61/61 existing Arranger suites | Arranger tools parity: non-destructive shared-data clip split, Pointer marquee & multi-clip drag, track-scoped Time Selection + Ctrl/Cmd+click track toggle, Knife split, 1px `data-touch-left` grid-aligned join; commit `8db5a64`; human approved; reviewed by: antigravity (Carbon 10 findings fixed) |
| M4 | done | 12/12 `SelectionQuickBar` + 116/116 `NotesEditor` + 8/8 `ModifierChainStrip` + 49/49 `modifiers.scenarios` + 12/12 `notePerformOps` + 2/2 guard | Draggable contextual Selection Quick-Bar (`Strum...` / `Humanize...`) with live ghosts/sweeps/trails, auto-flip, single-undo Apply, unified single-source labels/options in `notePerformOps.ts`, HMR disposal on `scene/modifiers/index.ts`; commit `524290c`; human approved; reviewed by: antigravity (Carbon 7 findings fixed) |
| M5 | done | 8/8 `PitchRing` + 5/5 `PitchSetRing` + 8/8 `ModifierChainStrip` + 2/2 guard + 4/4 `redrawGuard` + 13/13 `ArrangerPanel.tools` + 14/14 `ringMarks` + 60/60 `LibraryRing` + `typecheck`/`stylelint`/`oxfmt`/`oxlint`/`check:boundaries` | `W-173`; promoted HFL `PitchRing` + `ringMarks` + `labelLayout` to `src/components/PitchRing/` with `--ring-highlight` defaulting to `--accent-line`; unified `pitchSetRingModel` + `PitchSetRingControl` powering ModifierPopover inline ring (A), draggable/corner-resizable/click+wheel-opacity `PitchRingRadar` (B), and split `SequenceEditor` (C); fixed 5 pre-existing `ArrangerPanel`/`ArrangerTools` TS errors (`9a72d3f`); commit `c6a4d1b`; human approved; reviewed by: antigravity (Carbon 9 findings fixed) |
| W-174 / GOV-22 | done | 102/102 Escape suites + 20/20 `boundaries.test.ts` + 39/39 `ArrangerTools`/redraw/overlay | `W-174` (`7df7eb3`): maximized `DockStage` exits fullscreen on `Escape` before `data-non-modal-overlay="true"` panels and `PitchRingRadar` uses focus-scoped `Escape`; `GOVERNANCE-22` (`8b1c4f2`): `check-boundaries` catches global `listen(..., 'keydown')` + unclassified JSX `role="dialog"`, plus no self-certifying `FAIL` reviews; `531595f`: derived `ArrangerTools` `selectedIds` in render |
| Arc Close | done | `check:workbench` 270/270 (3,260 passed, 1 skipped); `check:stage` 23/23 (270); `check:foundation` 26/26 (985); `check:hfl` 158/158 (2,508) | All 4 gates exited 0 (`RECEIPTS.md` updated); `DIGEST.md` refreshed; archived to `old/ARC.visual-modifiers.md` & `old/PROGRESS.visual-modifiers.md` |

## Shared touches (locks taken)
- None (all locks released).

## Open questions for human
- None.

## Next action
Arc closed and archived. Start the next workbench arc from `BACKLOG.md` when ready.
