# PROGRESS

## Status
- Arc: workbench (`arcs/workbench`) — Score House Style (Engraving Fonts & Typography)
- Current milestone: M2
- State: building

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Archive | Done | — | Archived `polish-etude-2` (4 files) into `arcs/workbench/old/` |
| C0 | Done | — | Zero active locks; VexFlow 5 `setFonts`/`setTextFonts` + `getFlagPosition()` verified; `DIGEST.md` refreshed (38 lines); defaults locked (Serif default, gutter matches style, Bravura dynamics `0.95 sp`) |
| M1 | Done | `houseStyleFonts.test.ts` 3/3 pass; `tsc` 0 | Baked 3 CFF WOFF1 fonts (`BravuraHouseGlyphs` 13g, `BravuraHouseDyn{Serif,Sans}` 19g w/ normalized CCW/CW winding) + 6 SIL-OFL WOFF2s; Carbon caught missing `pf`/`rf`/`rfz` & Jost winding -> fixed & re-verified; reviewed by: antigravity (Carbon) |

## Shared touches (locks taken)
- None (score fonts load via `FontFace` API in `ScorePanel/houseStyleFonts.ts`; `src/theme/` remains untouched).

## Open questions for human
- None (all 3 defaults locked 2026-12-12).

## Next action
Execute M2: implement `ScorePanel/houseStyle.ts`, `ScorePanel/houseStyleFonts.ts`, wire VexFlow fonts & `0.95 sp` dynamic rendering in `bravuraMetrics.ts`, `vexflowModifiers.ts`, `vexflowRenderer.ts`, `scoreChunks.ts`, test in `houseStyle.test.ts` & `vexflowRenderer.test.tsx`, and run independent Carbon review.
