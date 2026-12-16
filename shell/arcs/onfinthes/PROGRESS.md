# PROGRESS

## Status
- Arc: onfinthes (`arcs/onfinthes`) — Arc 1 (Playable Interactive Workbench Slice)
- Current milestone: M3 (density declaration & static adherence lock-down complete; awaiting human trial & end-of-arc gate)
- State: awaiting human

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Arc 0 | archived | `check:onfinthes` exit 0 (7 files, 34 tests) | Closed `e3e73bf5`, archived to `arcs/onfinthes/old/*.arc0-engine-port.md`. |
| Setup | done | caps pass | Human approved Arc 1 `ARC.md` (2026-12-15); committed `b4549560`. |
| M1 | done | 12/12 vitest (2 files), typecheck, boundaries, lint | `src/lib/audio/onfinthesAudio.ts` + `src/pages/onfinthes/onfinthesStore.ts` + `ONFINTHES-4`; committed `736b795e` (`src/lib/audio/` lock released); reviewed by: antigravity (Carbon, PASS). |
| M2 | done | 7/7 vitest, typecheck, boundaries (1536 files), oxfmt, oxlint, stylelint | Full playable workbench (`ChamberBar`, `InventoryPanel`, `SquareAndFanPanel`, `VoiceInspectorPanel`, `XyTransitionPlot`, lower-1/3 `WalkTimelineDock`); live trial fixes `9953d20c` (labels/units) & `3f94a65e`; reviewed by: antigravity (Carbon, re-review PASS-WITH-HUMAN-CHECK). |
| M3 | done | 69/69 vitest (6 files), typecheck, boundaries (1538 files), oxfmt, oxlint, full stylelint | Mandatory typed route density across all 15 routes (`src/Router.tsx`), `<DensityScope>` + `densityFontPx`/`densityCanvasFont` + committed `src/theme/` density & Deep Subtle Warm dark ramp, AST guards (`oxc-parser` + `postcss` in `scripts/density-guard.mjs` + frozen `scripts/density-baseline.json`), `.stylelintrc.json` tightening, Onfinthes 100% `--type-*` / `densityFontPx` migration, `GOVERNANCE-23`; reviewed by: antigravity (Carbon, re-review PASS-WITH-HUMAN-CHECK). |

## Shared touches (locks taken)
- `src/lib/audio/`: taken 2026-12-15 (`ONFINTHES-4`), released 2026-12-15 (`736b795e`).
- `src/theme/`, `src/Router.tsx`, `scripts/check-boundaries.mjs`, `scripts/density-guard.mjs`, `scripts/density-baseline.json`, `.stylelintrc.json`, `src/lib/core/boundaries.test.ts`: taken 2026-12-15 (`GOVERNANCE-23`), auto-released on M3 commit.

## Open questions for human
- Spot-check `/onfinthes` (`daw`), `/` (`general`), and a 404 route (`reader`) live in Dark & Light modes, and approve running `node scripts/gate-receipt.mjs check:onfinthes --arc onfinthes` (plus `check:governance` if desired) to close Arc 1.

## Next action
Await human live verification of `/onfinthes` & route densities and explicit permission to run `node scripts/gate-receipt.mjs check:onfinthes --arc onfinthes` and close Arc 1.
