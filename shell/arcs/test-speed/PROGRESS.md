# PROGRESS

## Status
- Arc: test-speed (`arcs/test-speed`)
- Current milestone: M1 (Lazy `LabTooltip` & test-harness fast-paths)
- State: building

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Setup | Done (`2265ed3`) | typecheck + boundaries + lint green | Human approved ARC.md (waived M1 checkpoint; add extraneous-test audit at Close). Added `check:test-speed`. |
| C0 | Done | 5 benchmark files green (249/249 tests) | Active lock: `src/theme/` (`theme-dark-ramp`, untouched). Active arcs: `interval-placement` (M3), `ratio-rhythm` (D1), `pitch-output` (paused); HFL & Workbench unowned. Cross-page: none on HFL `ui.tsx`; only `CompositionWorkbench.page.tsx` imports `DeskProvider`. Baselines: `moderoot` 96.8s (14), `ChordLibrary` 59.0s (20), `dataBlockOperatorsPanel` 44.6s (77), `NotesEditor` 33.4s (116), `CompositionWorkbench.page` 32.9s (22) = 266.8s CPU. Fixed `ChordLibrary.test.tsx` path in `package.json`. Wrote `DIGEST.md`. |

## Shared touches (locks taken)
- `package.json`: taken 2026-12-06, released 2026-12-06 (`2265ed3`, add `check:test-speed`); re-locked 2026-12-06 for `ChordLibrary.test.tsx` path fix (released after C0 commit).

## Open questions for human
- None right now.

## Next action
Take M1 locks (`test-utils/render.tsx`, `test-utils/index.ts`, `src/pages/harmonic-field-lab/components/ui.tsx`, `src/pages/harmonic-field-lab/components/tooltips.test.tsx`), build M1 via builder (Neon, 100k tokens), and review via reviewer (Carbon).
