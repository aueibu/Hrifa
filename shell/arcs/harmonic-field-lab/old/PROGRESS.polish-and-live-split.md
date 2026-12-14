# PROGRESS

## Status
- Arc: harmonic-field-lab (`arcs/harmonic-field-lab`)
- Current milestone: Closed (M1–M5 complete)
- State: done

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Setup + C0 | done (`a3528cbe`) | n/a | Plan approved 2026-12-13 (ASD-STE100). Locks: none. Cross-page consumers: workbench (`lib/harmonic-field` 11 files, `components/PitchRing` 1 control). `old/DIGEST.polish-and-live-split.md` written. |
| M1 | done (`bdb09034`) | typecheck + check:boundaries + oxfmt/oxlint pass; 10 literal vitest files pass (318 + 98 tests) | `customTokens` (`700 c` in `parseCustom`/`genFromPreset`/`generatorKey`), hotkey `tail` + Shelf subtitle, `fromSketch` root (`SketchRow`/`useLabAudio`), `positional2` 30 s. `useLabAudio.ts` -200 B. Reviewed by: antigravity (Carbon) PASS after 1 fix round. |
| M2 | done (`38042204`) | typecheck + check:boundaries + oxfmt/oxlint/stylelint pass; 5 literal vitest files pass (49 tests; keys 15/15) | `FieldPanel` inline chevron, `.modeLine`/`.modesBig` `3.25rem`, `.sketchNotes` `max-height: 5.5rem`, mini `KeyRing` chevron + 16×16 legend icons (`k=0.8`). Reviewed by: antigravity (Carbon) PASS-WITH-HUMAN-CHECK; human approved 2026-12-13. |
| M3 | done (`33be3416`) | typecheck + check:boundaries + oxfmt/oxlint pass; 5 literal vitest files pass (37 tests incl. `PitchSetRing.test.tsx` 8/8) | Strict circular angular order in `labelLayout.ts`, 4 shift tiers, `lanes: 4` & `RING_PAD + 44` in `PitchRing.tsx`. Lock auto-released. Reviewed by: antigravity (Carbon) PASS-WITH-HUMAN-CHECK; human approved 2026-12-13. |
| M4a | done (`16facb5f`) | typecheck + check:boundaries + oxfmt/oxlint pass; 6 literal vitest files pass (84 tests; `liveStore.test.tsx` 7/7) | `H-46` (`state/liveStore.ts` via `createStore`, `LabSlowContext` + `LabLiveContext` + granular selectors, `pointerEpoch`, `useLabAudio` +48 B). Reviewed by: antigravity (Carbon) PASS (2 Low nits). |
| M4b | done (`188d0e3f`) | typecheck + check:boundaries + oxfmt/oxlint pass; 8 literal vitest files pass (96 tests; strengthened `redrawGuard` + 3 suites 41/41) | Migrated all 41 production HFL components off `useLab()` onto `useLabSlow()` + granular live selectors; added `state/renderProbe.ts` + exact redraw-guard test; fixed `LabProvider.tsx` preview-clear & `Rail.tsx` `summaryOf`. Reviewed by: antigravity (Carbon) PASS-WITH-HUMAN-CHECK; human approved 2026-12-13. |
| M5 + Close | done (pending commit) | `corepack yarn check:hfl` PASS (163 files, 2435 tests; receipt `7e7cc4920d37d8fb`; 1496 boundaries ok) | Prefix-free case-pair `stepLetter` (`a..z`, `Aa..Zz`, `2.8ch`), dead `data-outside` + `saveSubsets`/`savedToSnapshot` removed, `m8g` 0 warnings, `README`/`ARCHITECTURE`/`DIGEST`/`WORKBENCH-STEERING`/`BACKLOG` synced. Reviewed by: antigravity (Carbon) PASS-WITH-HUMAN-CHECK; human approved 2026-12-13. |

## Shared touches (locks taken)
- `src/components/PitchRing/` — taken 2026-12-13 for M3; released on commit `33be3416`.

## Open questions for human
- None.

## Next action
Arc closed 2026-12-13; archive via `node scripts/arc.mjs archive harmonic-field-lab polish-and-live-split` before starting the next Harmonic Field Lab arc.
