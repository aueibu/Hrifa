# PROGRESS

## Status
- Arc: test-speed (`arcs/test-speed`)
- Current milestone: Close (complete)
- State: done

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Setup | Done (`2265ed3`) | typecheck + boundaries + lint green | Human approved ARC.md; added `check:test-speed`. |
| C0 | Done (`9c2ee25`) | 5 benchmark files green (249/249) | Baselines: `moderoot` 96.8s, `ChordLibrary` 59.0s, `dataBlockOperatorsPanel` 44.6s, `NotesEditor` 33.4s, `CompositionWorkbench.page` 32.9s (266.8s CPU). Wrote `DIGEST.md`. |
| M1 | Done (`b9dd515`, reviewed by: antigravity Carbon, PASS) | 6 suites 124/124 + tooltips 18/18 green | Lazy `LabTooltip` + `test-utils` fast defaults (`TESTSPEED-1`). `moderoot` 96.8s->68.7s, `ChordLibrary` 59.0s->41.4s, `CompositionWorkbench.page` 32.9s->28.2s. |
| M2a | Done (`7fec239`, reviewed by: antigravity Carbon, PASS) | 6 HFL suites 60/60 green | Added `makeLabState`/`seedLabState` in `testUtils.tsx`; `moderoot` 96.8s->33.5s, `beats`, `keys`, `composites2`, `m8i`, `roughness`. |
| M2b | Done (`7b8cf4f`, reviewed by: antigravity Carbon, PASS) | 6 HFL suites 37/37 green | Panel-scoped `reach` (2.1s), `roughness2` (2.4s), `positional` (5.1s); seeded `positional2`, `sendmode`, `shelf`. |
| M3a | Done (`d5341ec`, reviewed by: antigravity Carbon, PASS) | 3 desk suites 50/50 green | Synchronous in-memory `DeskProvider initialDataBlocks` (`TESTSPEED-2`) + 3 tests. |
| M3b | Done (`983851a`, reviewed by: antigravity Carbon, PASS) | 6 split files 193/193 green | Split `dataBlockOperatorsPanel` (3 files) & `NotesEditor` (3 files) + fast desk seeding. |
| Pick-list & direct `userEvent` | Done (`18d8139`, `4e7cd63`) | 83/83 + 67/67 green | Human-approved #1–#4 (`moderoot` -> 24.0s, Operators Panel max worker -> 15.9s) + routed 498 direct `userEvent.*` calls through `PointerEventsCheckLevel.Never` (`TESTSPEED-1`). |
| Close | Done (`RECEIPTS.md` `e3b0c44298fc1c14`) | `corepack yarn check:test-speed`: 19/19 files, 363/363 tests (75.4s); `npm run check:hfl`: 158/158 files, 2513/2513 tests (325.5s); `npm run check:workbench`: 274/274 files, 3251/3251 + 1 skipped (331.3s) | All 3 gates green with human permission (2026-12-07). Captured ranked remaining hotspots (HFL: `LibraryRing` 152s, `live` 119s, `ChordLibrary` 76s; Workbench: 64% `isolate:true` boot/import overhead, `redrawGuard` 65s, `ScenePanels` 52s, `ArrangerPanel` 48s). |

## Shared touches (locks taken)
- All locks released (`package.json`, `test-utils/*`, `ui.tsx`, `tooltips.test.tsx`, `testUtils.tsx`, 12 HFL test files, `desk.tsx`, `desk.test.tsx`, `dataBlockOperatorsPanel*`, `NotesEditor*`).

## Open questions for human
- Decide whether to start a follow-up wave (`test-speed` wave 2) targeting the ranked remaining hotspots (e.g., `isolate: false` evaluation, `redrawGuard` 54s test, `LibraryRing` 152s, `ScenePanels`/`ArrangerPanel` fast desk seeding).

## Next action
Arc complete; await human decision on whether to archive into `arcs/test-speed/old/` or open a follow-up optimization wave.
