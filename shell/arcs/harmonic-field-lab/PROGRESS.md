# PROGRESS

## Status
- Arc: harmonic-field-lab (`arcs/harmonic-field-lab`)
- Current milestone: M2 (Visual & panel polish sweep)
- State: building

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Setup + C0 | done (`a3528cbe`) | n/a | Plan approved 2026-12-13 (ASD-STE100). Locks: none. Cross-page consumers: workbench (`lib/harmonic-field` 11 files, `components/PitchRing` 1 control). `DIGEST.md` written. |
| M1 | done (pending commit) | typecheck + check:boundaries + oxfmt/oxlint pass; 10 literal vitest files pass (318 + 98 tests) | `customTokens` (`700 c` in `parseCustom`/`genFromPreset`/`generatorKey`), hotkey `tail` + Shelf subtitle, `fromSketch` root (`SketchRow`/`useLabAudio`), `positional2` 30 s. `useLabAudio.ts` -200 B. Reviewed by: antigravity (Carbon) PASS after 1 fix round. |

## Shared touches (locks taken)
- (none yet — M3 will lock `src/components/PitchRing/`)

## Open questions for human
- None (M2 ends with human visual check on dev server).

## Next action
Commit M1, then brief and run Neon builder for M2 (FieldPanel chevron, ModesPanel `.modeTotalCol`, SketchRow height cap, KeysPanel mini ring chevrons & 1:1 legend icons).
