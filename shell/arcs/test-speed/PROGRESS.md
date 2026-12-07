# PROGRESS

## Status
- Arc: test-speed Wave 2 (`arcs/test-speed`, Wave 1 archived in `old/*.wave-1.md`)
- Current milestone: Close (awaiting human permission for final gates per GOVERNANCE-14)
- State: awaiting human

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| C0 | Done (`e9b0f90`) | Wave 1 gates baseline (`6f10725`) | Archived Wave 1 to `old/*.wave-1.md`. Human approved Wave 2 + consolidation without identical `it(...)` counts. |
| M1 | Done (`ba022e9`, reviewed by: antigravity Carbon, PASS) | `vitest run --project node`: 335/335 files, 5533/5533 tests in **9.43s** | Enabled `isolate: false` on `node` project in `vite.config.mjs` + fixed `dataBlocks/registry.test.ts` (`TESTSPEED-3`). |
| M2a | Done (`ffc348a`, reviewed by: antigravity Carbon, PASS) | 5 files 21/21 tests green | Split & consolidated `LibraryRing` (152.0s -> 19.0s wall, ~8x faster) + `ChordLibrary` (75.7s -> 30.7s, -59%). |
| M2b | Done (`bf0f0f1`, reviewed by: antigravity Carbon, PASS) | 9 HFL files 113/113 tests green | Seeded/panel-scoped/consolidated 9 top HFL suites (531.9s -> 161.7s CPU, **-370s saved!**). |
| M3 | Done (`7ff474e`, reviewed by: antigravity Carbon, PASS) | 4 WB files 64 passed + 1 skipped | `redrawGuard.page` 64.9s -> **6.5s** tests (13.4s wall, settings 6.3x faster); `ScenePanels` 9.3s, `ScenePanels.redraw` 5.3s, `ArrangerPanel` 9.2s. |
| M4a | Done (`83b5746`, reviewed by: antigravity Carbon, PASS) | 60 migrated WB test files green (0 audio-only `vi.mock` left) | Added `audio/audioTestUtils.ts` (`silentAudioEngine` preserving getters) and migrated all 60 audio-only `vi.mock` tests + 2 harnesses onto `<AudioEngineProvider engine={...}>`. |
| M4b | Done (`ec76968`, reviewed by: antigravity Carbon, PASS) | Disjoint partition (`node`: 336, `dom`: 188, `dom-isolated`: 17); all subset `dom` & `dom-isolated` runs green (`components/ui` 22 files / 10.76s, Workbench `dom` 96 files / 44.90s, HFL `dom` 63 files / 111.28s, top-level/remaining `dom` 7 files, `dom-isolated` 17 files / 32.41s); full gates deferred to Close | Enabled `isolate: false` on `dom` in `vite.config.mjs`, added `dom-isolated` (`ISOLATED_DOM_TESTS`, 17 files, `isolate: true`), added shared-worker hygiene in `vitest.setup.mjs` (`IS_REACT_ACT_ENVIRONMENT`, `IDBFactory`, `cleanup`, `vi.useRealTimers`, `afterAll` resets, `matchMedia` `configurable: true`, guarded `getComputedStyle`), and logged `TESTSPEED-4` in `DECISIONS.md`. |

## Shared touches (locks taken)
- M1 (`vite.config.mjs`, `dataBlocks/registry.test.ts`): taken & released 2026-12-07 (`ba022e9`, `TESTSPEED-3`).
- M2a (`LibraryRing*`, `ChordLibrary.test.tsx`): taken & released 2026-12-07 (`ffc348a`).
- M2b (9 HFL test files): taken & released 2026-12-07 (`bf0f0f1`).
- M3 (4 WB test files): taken & released 2026-12-07 (`7ff474e`).
- M4a (`src/pages/composition-workbench/`): taken & released 2026-12-07 (`83b5746`).
- M4b (`vite.config.mjs`, `vitest.setup.mjs`): taken & released 2026-12-07 (`TESTSPEED-4`).

## Open questions for human
- Permission requested (GOVERNANCE-14) to run final arc-close gates: `node scripts/gate-receipt.mjs check:test-speed --arc test-speed`, `corepack yarn check:hfl`, `corepack yarn check:workbench`, and `corepack yarn check:stage`.

## Next action
Await human permission to run the final arc-close gates (`check:test-speed` via `gate-receipt.mjs`, `check:hfl`, `check:workbench`, `check:stage`), record verified full-gate wall-clock savings vs. Wave 1 (`325.5 s` Lab, `331.3 s` Workbench), tick `ARC.md` boxes with `RECEIPTS.md`, and close Wave 2.
