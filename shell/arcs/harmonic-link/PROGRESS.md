# PROGRESS

## Status
- Arc: harmonic-link (`arcs/harmonic-link`)
- Current milestone: M2 (Native Workbench Harmonic Field panel & per-project field/shelf state)
- State: awaiting human (M2 static mock)

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Archive | Done | — | Archived closed `harmonic-field-lab` (`7f7e307c`) and `workbench` (`e3239efa`) into `old/`. |
| Setup + C0 | Done (`6ca0ad74`) | `typecheck` + `check:boundaries` (1496) PASS | Option 3 approved 2026-12-13 (per-project chord shelf + cross-project/Lab read-only browsing, M5 Option A, M6 Option A, shared `src/lib/consonance/` OK). Added `check:harmonic-link`; `DIGEST.md` written. |
| M1 | Done (committing) | `typecheck` + `check:boundaries` (1503) + `oxfmt`/`oxlint` PASS; 11 vitest files (133 tests incl. `labSeams`, `harmonicParity`, `redrawGuard`, `shelf`) PASS | `HARMONICLINK-1`, `HARMONICLINK-2`. Moved `generateField`/`deriveBase`/`chordShelf` to `src/lib/harmonic-field/`, deduplicated `tuningRows`/`labHandoff`, created `src/lib/pitch-output/seams.ts` (`PitchContext`, `PreviewConnector` w/ target-guarded `clearHover`, `EmitConnector`), wired HFL `LabProvider` + `ShelfPanel`. Reviewed by: antigravity (Carbon) PASS after 1 fix round. |

## Shared touches (locks taken)
- `package.json` — taken 2026-12-13 for Setup (`check:harmonic-link`); released on `6ca0ad74`.

## Open questions for human
- Review M2 static HTML mock (`C:\Data Files\Projects\Hrifa-Design-Hub\mocks\37-workbench-harmonic-field-panel.html`, Design Hub `#37`) before building M2 live UI.

## Next action
Present Design Hub mock `#37` (`37-workbench-harmonic-field-panel.html`) for human approval, then build M2a (per-project field & chord shelf stores + cross-project IndexedDB reader + `'project-field'` tuning rows) and M2b (Workbench `harmonic-field` DockStage panel).
