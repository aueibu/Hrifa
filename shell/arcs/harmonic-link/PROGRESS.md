# PROGRESS

## Status
- Arc: harmonic-link (`arcs/harmonic-link`)
- Current milestone: M1 (Shared field/shelf core & `PitchContext` / `Preview` / `Emit` connectors)
- State: building

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Archive | Done | — | Archived closed `harmonic-field-lab` (`7f7e307c`) and `workbench` (`e3239efa`) into `old/`. |
| Setup + C0 | Done | `typecheck` + `check:boundaries` (1496 files) PASS | Option 3 approved 2026-12-13 (per-project chord shelf + cross-project/Lab read-only browsing, M5 Option A, M6 Option A, shared `src/lib/consonance/` OK). Added `check:harmonic-link`; noted `projects.ts:82` skips `settingsStorageKey` when `includeSettings: false`, so M2 uses dedicated workbench keys; `DIGEST.md` written (33 lines). |

## Shared touches (locks taken)
- `package.json` — taken 2026-12-13 for Setup (`check:harmonic-link`); auto-released on Setup commit.

## Open questions for human
- None.

## Next action
Scout M1 exact file/line targets and launch M1 builder (shared `generateField`/`deriveBase`/`ShelfChord` in `src/lib/harmonic-field/`, `PitchContext`/`Preview`/`Emit` in `src/lib/pitch-output/seams.ts`, HFL `ShelfPanel` proof, and parity tests).
