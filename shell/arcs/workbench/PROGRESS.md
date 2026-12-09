# PROGRESS

Orchestrator only; keep <= 60 lines (hard ceiling 75, exactly one `## Next action`, `WORKFLOWV2-1`). Resume via `node scripts/arc.mjs status workbench`.

## Status
- Arc: workbench (`arcs/workbench`) — Score & Microtonal Notation Panel
- Current milestone: M5 (Docs, digest & arc close)
- State: in progress

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Setup | done (`fc99d9b`, `97a250c`) | n/a (no full gate until end) | Archived `pitch-output`, cleared `theme-dark-ramp` lock, created arc + `check:workbench` empty-folder flags |
| C0 | done (`bac3d54`) | n/a (read-only) | `scout` (Hydrogen): 3 active arcs, 0 locks, newest `W-174`, `DIGEST.md` refreshed |
| M1a | done (`60a6804`) | `notation.test.ts` 9/9, `typecheck`, `check:boundaries`, `oxfmt`, `oxlint` PASS | `SpelledPitch` + `spell*Pitch` in `src/lib/pitch-output/`; `W-175`; reviewed by: antigravity-carbon (`PASS`) |
| M1b | done (`1185764`) | 5 suites 23/23, `typecheck`, `check:boundaries`, `oxfmt`, `oxlint` PASS | Pure `src/lib/notation/` IR core (S1–S8); `W-176`; reviewed by: antigravity-carbon (`PASS`) |
| M2 | done (`9dc75dc`) | n/a (static mock) | Human checkpoint 2026-12-08: hide Subset unless Custom, uniform `wcol_menu` triggers, judge real Bravura+VexFlow engraving live at M4b |
| M3a | done (`a49e3b9`) | 5 suites 65/65 (incl. `redrawGuard`), `typecheck`, `check:boundaries`, `oxfmt`, `oxlint` PASS | `TrackData.clef` + `CompositionSettings.keySignature` (`W-177`); reviewed by: antigravity-carbon (`PASS`) |
| M3b | done (`dcc125b`) | 5 suites 47/47 (incl. `redrawGuard`), `typecheck`, `check:boundaries`, `oxfmt`, `oxlint` PASS | `setTrackClef`, union `scorePlaybackFilter`, `buildScoreDocument` (`scoreAdapter.ts`); reviewed by: antigravity-carbon (`PASS`) |
| M4a | done (`334fdbc`) | `vexflowRenderer.test.tsx` 12/12, `typecheck`, `check:boundaries`, `oxfmt`, `oxlint`, `stylelint` PASS | `vexflow@5.11.0`, global `Bravura.woff2`, `ScorePanel/{bravuraMetrics,vexflowModifiers,vexflowRenderer}.ts`; reviewed by: antigravity-carbon (`PASS`) |
| M4b+M4c | done (pending commit) | 12 suites 100/100 (+1 pre-existing skip in `ArrangerPanel.test.tsx`), `typecheck`, `check:boundaries`, `oxfmt`, `oxlint`, `stylelint` PASS | Score panel + dock + virtualization + tuplets + playhead + clef/key UI + pan/zoom + polish (`W-178`); human approved 2026-12-09; reviewed by: antigravity-carbon (`PASS`; 0 High/Medium, 2 Low) |

## Shared touches (locks taken)
- `package.json`: setup (`97a250c`); M4a (`334fdbc`, auto-released).
- `yarn.lock`, `src/theme/fonts.css`, `public/THIRD-PARTY-NOTICES.txt`: M4a (`334fdbc`, auto-released).
- `src/lib/pitch-output/`: M1a (`60a6804`, `W-175`).

## Open questions for human
- (none)

## Next action
Commit M4b+M4c via `arc.mjs commit`, then complete M5 docs/architecture/backlog updates and request permission for end-of-arc gates (`check:workbench`, `check:pitch-output`).
