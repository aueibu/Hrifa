# PROGRESS

## Status
- Arc: test-speed Wave 2 (`arcs/test-speed`, Wave 1 archived in `old/*.wave-1.md`)
- Current milestone: M4a (Replace global `vi.mock('./audio/AudioEngineProvider')` with `<AudioEngineProvider engine={silentAudioEngine()}>`)
- State: building

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| C0 | Done (`e9b0f90`) | Wave 1 gates baseline (`6f10725`) | Archived Wave 1 to `old/*.wave-1.md`. Human approved Wave 2 + consolidation without identical `it(...)` counts. |
| M1 | Done (`ba022e9`, reviewed by: antigravity Carbon, PASS) | `vitest run --project node`: 335/335 files, 5533/5533 tests in **9.43s** | Enabled `isolate: false` on `node` project in `vite.config.mjs` + fixed `dataBlocks/registry.test.ts` (`TESTSPEED-3`). |
| M2a | Done (`ffc348a`, reviewed by: antigravity Carbon, PASS) | 5 files 21/21 tests green | Split & consolidated `LibraryRing` (152.0s -> 19.0s wall, ~8x faster) + `ChordLibrary` (75.7s -> 30.7s, -59%). |
| M2b | Done (`bf0f0f1`, reviewed by: antigravity Carbon, PASS) | 9 HFL files 113/113 tests green | Seeded/panel-scoped/consolidated 9 top HFL suites (531.9s -> 161.7s CPU, **-370s saved!**). |
| M3 | Done (reviewed by: antigravity Carbon, PASS) | 4 WB files 64 passed + 1 skipped | `redrawGuard.page` 64.9s -> **6.5s** tests (13.4s wall, settings 6.3x faster, 0 contract changes!); `ScenePanels` 51.5s -> 9.3s, `ScenePanels.redraw` 26.5s -> 5.3s, `ArrangerPanel` 47.9s -> 9.2s. |

## Shared touches (locks taken)
- M1 (`vite.config.mjs`, `dataBlocks/registry.test.ts`): taken & released 2026-12-07 (`ba022e9`, `TESTSPEED-3`).
- M2a (`LibraryRing*`, `ChordLibrary.test.tsx`): taken & released 2026-12-07 (`ffc348a`).
- M2b (9 HFL test files): taken & released 2026-12-07 (`bf0f0f1`).
- M3 (`redrawGuard.page.test.tsx`, `ScenePanels.test.tsx`, `ScenePanels.redraw.test.tsx`, `ArrangerPanel.test.tsx`): taken 2026-12-07 (released after M3 commit).

## Open questions for human
- None right now (running autonomously through M1–M4b per human 2026-12-07).

## Next action
Commit M3, release M3 locks, create `audioTestUtils.ts` (`silentAudioEngine`), and migrate audio-only `vi.mock('./audio/AudioEngineProvider')` files in parallel batches (M4a).
