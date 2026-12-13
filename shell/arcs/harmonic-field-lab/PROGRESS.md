# PROGRESS

## Status
- Arc: harmonic-field-lab (`arcs/harmonic-field-lab`)
- Current milestone: M1 (Parsing, stash & test-hygiene fixes)
- State: building

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Setup + C0 | done | n/a | Plan approved 2026-12-13 (human rule: ASD-STE100). Active arcs: `interval-placement`, `ratio-rhythm`. Locks: none. Consumers: workbench uses `lib/harmonic-field` (11 files, incl. `parseCustom` in `tuningRows.ts`) and `components/PitchRing` (`PitchSetRingControl.tsx`). `useLabAudio.ts` is 42.0 KiB (<= +1 KiB/commit). `DIGEST.md` written. |

## Shared touches (locks taken)
- (none yet — M3 will lock `src/components/PitchRing/`)

## Open questions for human
- None (awaiting M1 scenario confirmation if any ambiguity is found in Shelf subtitle / Split-mode root).

## Next action
Read M1 files (`state/generate.ts`, `state/stashTail.test.ts`, `state/chordShelf.ts`, `components/Positional.tsx`) to verify exact M1 scenarios, then build M1.
