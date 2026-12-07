# PROGRESS

## Status
- Arc: test-speed Wave 2 (`arcs/test-speed`, Wave 1 archived in `old/*.wave-1.md`)
- Current milestone: M4b (Shared-worker `dom` reuse `isolate: false` with explicit `dom-isolated` allowlist)
- State: building

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| C0 | Done (`e9b0f90`) | Wave 1 gates baseline (`6f10725`) | Archived Wave 1 to `old/*.wave-1.md`. Human approved Wave 2 + consolidation without identical `it(...)` counts. |
| M1 | Done (`ba022e9`, reviewed by: antigravity Carbon, PASS) | `vitest run --project node`: 335/335 files, 5533/5533 tests in **9.43s** | Enabled `isolate: false` on `node` project in `vite.config.mjs` + fixed `dataBlocks/registry.test.ts` (`TESTSPEED-3`). |
| M2a | Done (`ffc348a`, reviewed by: antigravity Carbon, PASS) | 5 files 21/21 tests green | Split & consolidated `LibraryRing` (152.0s -> 19.0s wall, ~8x faster) + `ChordLibrary` (75.7s -> 30.7s, -59%). |
| M2b | Done (`bf0f0f1`, reviewed by: antigravity Carbon, PASS) | 9 HFL files 113/113 tests green | Seeded/panel-scoped/consolidated 9 top HFL suites (531.9s -> 161.7s CPU, **-370s saved!**). |
| M3 | Done (`7ff474e`, reviewed by: antigravity Carbon, PASS) | 4 WB files 64 passed + 1 skipped | `redrawGuard.page` 64.9s -> **6.5s** tests (13.4s wall, settings 6.3x faster); `ScenePanels` 9.3s, `ScenePanels.redraw` 5.3s, `ArrangerPanel` 9.2s. |
| M4a | Done (reviewed by: antigravity Carbon, PASS) | 60 migrated WB test files green (0 audio-only `vi.mock` left) | Added `audio/audioTestUtils.ts` (`silentAudioEngine` preserving getters) and migrated all 60 audio-only `vi.mock` tests + 2 harnesses onto `<AudioEngineProvider engine={...}>`. |

## Shared touches (locks taken)
- M1 (`vite.config.mjs`, `dataBlocks/registry.test.ts`): taken & released 2026-12-07 (`ba022e9`, `TESTSPEED-3`).
- M2a (`LibraryRing*`, `ChordLibrary.test.tsx`): taken & released 2026-12-07 (`ffc348a`).
- M2b (9 HFL test files): taken & released 2026-12-07 (`bf0f0f1`).
- M3 (4 WB test files): taken & released 2026-12-07 (`7ff474e`).
- M4a (`src/pages/composition-workbench/`): taken 2026-12-07 (released after M4a commit).

## Open questions for human
- None right now (running autonomously through M1–M4b per human 2026-12-07).

## Next action
Commit M4a, release M4a lock, lock `vite.config.mjs` and `vitest.setup.mjs` for M4b (`isolate: false` on default `dom` project + `dom-isolated` allowlist + per-test cleanup hygiene), and build & review M4b.
