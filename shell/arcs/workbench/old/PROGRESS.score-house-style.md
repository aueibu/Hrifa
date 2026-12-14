# PROGRESS

## Status
- Arc: workbench (`arcs/workbench`) — Score House Style (Engraving Fonts & Typography)
- Current milestone: M3 (Complete)
- State: done

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Archive | Done | — | Archived `polish-etude-2` (4 files) into `arcs/workbench/old/` |
| C0 | Done | — | Zero active locks; VexFlow 5 `setFonts`/`setTextFonts` + `getFlagPosition()` verified; `old/DIGEST.score-house-style.md` refreshed (38 lines); defaults locked (Serif default, gutter matches style, Bravura dynamics `0.95 sp`) |
| M1 | Done | `houseStyleFonts.test.ts` 3/3 pass; `tsc` 0 | Baked 3 CFF WOFF1 fonts (`BravuraHouseGlyphs` 13g, `BravuraHouseDyn{Serif,Sans}` 19g w/ normalized CCW/CW winding) + 6 SIL-OFL WOFF2s (`671a4a75`, `60373cb6`); reviewed by: antigravity (Carbon) |
| M2 | Done | `houseStyle.test.ts` 7/7, `vexflowRenderer.test.tsx` 18/18, `tsc` 0, boundaries 0 | Pure `houseStyle.ts` (`sp` targets, `25.5pt` dynamics), `houseStyleFonts.ts` `unicodeRange` `FontFace` loader, style-aware VexFlow `setFonts`/`setTextFonts`, `0.50 sp` beams (`bdeb4110`); reviewed by: antigravity (Carbon) |
| M3 | Done | `check:workbench` PASS (`294/294` files, `3426/3426` tests), `old/RECEIPTS.score-house-style.md` exit 0 | Persisted `scoreStyle` (`hrifa.score-session.v1`), Display `Engraving style` switcher (`Serif \| Sans \| Bravura`), gutter typography; live visual check caught DirectWrite CFF XOR overlap on Jost `f`/`p`/`r` & tight `pp`/`ppp` kerning -> fixed with analytical contour union + zero-overlap tests + `ExportWavModal.test.tsx` shared-worker `vi.spyOn` fix; logged `W-184` & updated `ARCHITECTURE.md`; reviewed by: antigravity (Carbon) |

## Shared touches (locks taken)
- None (score fonts load via `FontFace` API in `ScorePanel/houseStyleFonts.ts`; `src/theme/` remains untouched).

## Open questions for human
- None.

## Next action
Arc complete and closed (all milestones M1–M3 committed, Carbon `PASS`, human live visual check approved, and `check:workbench` gate receipt recorded). Ready to archive on next workbench arc start.
