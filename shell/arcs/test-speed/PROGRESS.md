# PROGRESS

## Status
- Arc: test-speed (`arcs/test-speed`)
- Current milestone: M3b (Split workbench long-pole test files & adopt fast desk seeding)
- State: building

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Setup | Done (`2265ed3`) | typecheck + boundaries + lint green | Human approved ARC.md (waived M1 checkpoint; add extraneous-test audit at Close). Added `check:test-speed`. |
| C0 | Done (`9c2ee25`) | 5 benchmark files green (249/249) | Baselines: `moderoot` 96.8s, `ChordLibrary` 59.0s, `dataBlockOperatorsPanel` 44.6s, `NotesEditor` 33.4s, `CompositionWorkbench.page` 32.9s (266.8s CPU). Wrote `DIGEST.md`. |
| M1 | Done (`b9dd515`, reviewed by: antigravity Carbon, PASS) | 6 suites 124/124 + tooltips 18/18 green | Lazy `LabTooltip` + `test-utils` fast defaults (`TESTSPEED-1`). `moderoot` 96.8s->68.7s, `ChordLibrary` 59.0s->41.4s, `CompositionWorkbench.page` 32.9s->28.2s. |
| M2a | Done (`7fec239`, reviewed by: antigravity Carbon, PASS) | 6 HFL suites 60/60 green | Added `makeLabState`/`seedLabState` in `testUtils.tsx`; converted `moderoot` (96.8s->33.5s, -65%), `beats`, `keys`, `composites2`, `m8i`, `roughness`. |
| M2b | Done (`7b8cf4f`, reviewed by: antigravity Carbon, PASS) | 6 HFL suites 37/37 green | Panel-scoped `reach` (2.1s), `roughness2` (2.4s), `positional` (5.1s) and seeded `positional2` (9.6s), `sendmode` (13.6s), `shelf` (27.7s). |
| M3a | Done (reviewed by: antigravity Carbon, PASS) | 3 desk suites 50/50 green | Added synchronous in-memory `DeskProvider initialDataBlocks` (`TESTSPEED-2`) + 3 tests; all existing desk persistence tests untouched. |

## Shared touches (locks taken)
- `package.json`: taken & released 2026-12-06 (`2265ed3`, `9c2ee25`).
- M1 (`test-utils/{render.tsx,index.ts}`, `ui.tsx`, `tooltips.test.tsx`): taken & released 2026-12-06 (`b9dd515`, `TESTSPEED-1`).
- M2a (`testUtils.tsx`, 6 HFL tests): taken & released 2026-12-06 (`7fec239`).
- M2b (6 HFL tests): taken & released 2026-12-06 (`7b8cf4f`).
- M3a (`desk.tsx`, `desk.test.tsx`): taken 2026-12-06, `TESTSPEED-2` (released after M3a commit).

## Open questions for human
- None right now.

## Next action
Commit M3a, release M3a locks, inspect `describe` sections of `dataBlockOperatorsPanel.test.tsx` and `NotesEditor.test.tsx`, lock M3b paths, and build M3b.
