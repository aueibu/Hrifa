# PROGRESS

## Status
- Arc: harmonic-field-lab (`arcs/harmonic-field-lab`)
- Current milestone: M4a (`LabLiveStore` extraction)
- State: building

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Setup + C0 | done (`a3528cbe`) | n/a | Plan approved 2026-12-13 (ASD-STE100). Locks: none. Cross-page consumers: workbench (`lib/harmonic-field` 11 files, `components/PitchRing` 1 control). `DIGEST.md` written. |
| M1 | done (`bdb09034`) | typecheck + check:boundaries + oxfmt/oxlint pass; 10 literal vitest files pass (318 + 98 tests) | `customTokens` (`700 c` in `parseCustom`/`genFromPreset`/`generatorKey`), hotkey `tail` + Shelf subtitle, `fromSketch` root (`SketchRow`/`useLabAudio`), `positional2` 30 s. `useLabAudio.ts` -200 B. Reviewed by: antigravity (Carbon) PASS after 1 fix round. |
| M2 | done (`38042204`) | typecheck + check:boundaries + oxfmt/oxlint/stylelint pass; 5 literal vitest files pass (49 tests; keys 15/15) | `FieldPanel` inline chevron, `.modeLine`/`.modesBig` `3.25rem`, `.sketchNotes` `max-height: 5.5rem`, mini `KeyRing` chevron + 16×16 legend icons (`k=0.8`). Reviewed by: antigravity (Carbon) PASS-WITH-HUMAN-CHECK; human approved 2026-12-13. |
| M3 | done (pending commit) | typecheck + check:boundaries + oxfmt/oxlint pass; 5 literal vitest files pass (37 tests incl. `PitchSetRing.test.tsx` 8/8) | Strict circular angular order in `labelLayout.ts`, 4 shift tiers, `lanes: 4` & `RING_PAD + 44` in `PitchRing.tsx`. Reviewed by: antigravity (Carbon) PASS-WITH-HUMAN-CHECK; human approved 2026-12-13. |

## Shared touches (locks taken)
- `src/components/PitchRing/` — taken 2026-12-13 for M3 (dense label layout); releasing on M3 commit.

## Open questions for human
- Step-size label overflow past 26 distinct sizes (`shape.ts:75` uses `fromCharCode(97 + i)` -> `|`, `}`, `~`, control chars): fix now (e.g. `a..z`, `aa..az`) or log to backlog?

## Next action
Commit M3 (auto-releasing `src/components/PitchRing/` lock), answer human's tofu question, and start M4a (`LabLiveStore` extraction).
