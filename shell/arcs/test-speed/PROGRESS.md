# PROGRESS

## Status
- Arc: test-speed (`arcs/test-speed`)
- Current milestone: M2b (Panel-scoped HFL suites)
- State: building

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Setup | Done (`2265ed3`) | typecheck + boundaries + lint green | Human approved ARC.md (waived M1 checkpoint; add extraneous-test audit at Close). Added `check:test-speed`. |
| C0 | Done (`9c2ee25`) | 5 benchmark files green (249/249) | Baselines: `moderoot` 96.8s, `ChordLibrary` 59.0s, `dataBlockOperatorsPanel` 44.6s, `NotesEditor` 33.4s, `CompositionWorkbench.page` 32.9s (266.8s CPU). Wrote `DIGEST.md`. |
| M1 | Done (`b9dd515`, reviewed by: antigravity Carbon, PASS) | 6 suites 124/124 + tooltips 18/18 green | Lazy `LabTooltip` (`defaultOpened`, `:focus-visible`, `useMergedRef`, outside `pointerdown`) + `test-utils` fast defaults (`TESTSPEED-1`). `moderoot` 96.8s->68.7s, `ChordLibrary` 59.0s->41.4s, `CompositionWorkbench.page` 32.9s->28.2s. |
| M2a | Done (reviewed by: antigravity Carbon, PASS) | 6 HFL suites 60/60 green | Added `makeLabState`/`seedLabState` in `testUtils.tsx` (via `browserStorage`/`writeStorageItem`); converted `moderoot` (96.8s->33.5s, -65%), `beats` (11.9s), `keys` (5.1s), `composites2`, `m8i`, `roughness`. |

## Shared touches (locks taken)
- `package.json`: taken & released 2026-12-06 (`2265ed3`, `9c2ee25`).
- M1 files (`test-utils/{render.tsx,index.ts}`, `ui.tsx`, `tooltips.test.tsx`): taken & released 2026-12-06 (`b9dd515`, `TESTSPEED-1`).
- M2a files (`testUtils.tsx`, `HarmonicFieldLab.{moderoot,beats,keys,composites2,m8i,roughness}.test.tsx`): taken 2026-12-06 (released after M2a commit).

## Open questions for human
- None right now.

## Next action
Commit M2a, release M2a locks, inspect M2b single-panel HFL suites, lock M2b paths, and build M2b.
