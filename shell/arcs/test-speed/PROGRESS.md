# PROGRESS

## Status
- Arc: test-speed (`arcs/test-speed`)
- Current milestone: M2a (HFL state seeding & repeat-setup full-page suites)
- State: building

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Setup | Done (`2265ed3`) | typecheck + boundaries + lint green | Human approved ARC.md (waived M1 checkpoint; add extraneous-test audit at Close). Added `check:test-speed`. |
| C0 | Done (`9c2ee25`) | 5 benchmark files green (249/249) | Baselines: `moderoot` 96.8s, `ChordLibrary` 59.0s, `dataBlockOperatorsPanel` 44.6s, `NotesEditor` 33.4s, `CompositionWorkbench.page` 32.9s (266.8s CPU). Wrote `DIGEST.md`. |
| M1 | Done (reviewed by: antigravity Carbon, PASS) | 6 suites 124/124 + tooltips 18/18 green | Lazy `LabTooltip` (`defaultOpened`, `:focus-visible`, `useMergedRef`, outside `pointerdown`) + `test-utils` fast defaults (`TESTSPEED-1`). Speedups: `moderoot` 96.8s->68.7s (-29%), `ChordLibrary` 59.0s->41.4s (-30%), `CompositionWorkbench.page` 32.9s->28.2s (-14%). |

## Shared touches (locks taken)
- `package.json`: taken & released 2026-12-06 (`2265ed3`, `9c2ee25`).
- `test-utils/render.tsx`, `test-utils/index.ts`, `src/pages/harmonic-field-lab/components/ui.tsx`, `src/pages/harmonic-field-lab/components/tooltips.test.tsx`: taken 2026-12-06, `TESTSPEED-1` (released after M1 commit).

## Open questions for human
- None right now.

## Next action
Commit M1, release M1 locks, inspect top HFL repeat-setup test files, lock M2a paths, and build M2a.
