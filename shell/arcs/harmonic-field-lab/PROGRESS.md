# PROGRESS

## Status
- Arc: harmonic-field-lab (`arcs/harmonic-field-lab`)
- Current milestone: M3 (Pitch Ring dense label layout)
- State: building

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Setup + C0 | done (`a3528cbe`) | n/a | Plan approved 2026-12-13 (ASD-STE100). Locks: none. Cross-page consumers: workbench (`lib/harmonic-field` 11 files, `components/PitchRing` 1 control). `DIGEST.md` written. |
| M1 | done (`bdb09034`) | typecheck + check:boundaries + oxfmt/oxlint pass; 10 literal vitest files pass (318 + 98 tests) | `customTokens` (`700 c` in `parseCustom`/`genFromPreset`/`generatorKey`), hotkey `tail` + Shelf subtitle, `fromSketch` root (`SketchRow`/`useLabAudio`), `positional2` 30 s. `useLabAudio.ts` -200 B. Reviewed by: antigravity (Carbon) PASS after 1 fix round. |
| M2 | done (pending commit) | typecheck + check:boundaries + oxfmt/oxlint/stylelint pass; 5 literal vitest files pass (49 tests; keys 15/15) | `FieldPanel` inline chevron, `.modeLine`/`.modesBig` `3.25rem`, `.sketchNotes` `max-height: 5.5rem`, mini `KeyRing` chevron + 16×16 legend icons (`k=0.8`). Reviewed by: antigravity (Carbon) PASS-WITH-HUMAN-CHECK; human approved 2026-12-13. |

## Shared touches (locks taken)
- (none yet — M3 locking `src/components/PitchRing/` next)

## Open questions for human
- None (M3 ends with human visual check on dense fields).

## Next action
Commit M2, lock `src/components/PitchRing/`, then brief and run Neon builder for M3 (`labelLayout.ts` order-preserving shifts + dense-field non-overlap).
