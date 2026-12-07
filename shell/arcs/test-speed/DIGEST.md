# DIGEST: test-speed Wave 2 (`arcs/test-speed/`)

## 1. Current contracts & shapes
- **DECISIONS prefix:** `TESTSPEED` (`TESTSPEED-1` M1 lazy `LabTooltip` + `test-utils`, `TESTSPEED-2` M3a synchronous `DeskProvider initialDataBlocks`, `TESTSPEED-3` Wave 2 M1 `node` project `isolate: false`, `TESTSPEED-4` Wave 2 M4b `dom` project `isolate: false` + 17-file `dom-isolated` project + `vitest.setup.mjs` shared-worker hygiene).
- **Consolidation rule (human 2026-12-07):** Preserving 100% behavior coverage is required, NOT identical `it(...)` counts — single-mount loops & test consolidations that keep every assertion covered are encouraged. NEVER widen any `redrawGuard.page.test.tsx` allowed-panel set (`THE SETS ARE THE CONTRACT`).
- **Wave 1 full-gate baselines (`6f10725`):**
  - `check:test-speed`: 19 files, 363 tests, 75.4 s wall.
  - `check:hfl`: 158 files, 2,513 tests, **325.5 s wall** (1,340 s tests CPU, 305 s import, 153 s env). Top files: `LibraryRing` 152.0 s, `live` 119.0 s, `ChordLibrary` 75.7 s, `library` 65.1 s, `page` 62.2 s, `composites2` 60.6 s, `audio` 53.7 s, `shelf` 49.8 s, `m6` 48.6 s, `monzoPress` 48.6 s, `followups` 43.6 s, `chipaudition` 41.3 s.
  - `check:workbench`: 274 files, 3,251+1 tests, **331.3 s wall** (1,204 s boot/import = 64% CPU, 663 s tests CPU). Top files: `redrawGuard.page` 64.9 s (1 test 53.7 s, runs on pre-commit!), `ScenePanels` 51.5 s, `ArrangerPanel` 47.9 s, `notesPanel.page` 30.0 s, `ScenePanels.redraw` 26.5 s.
- **Reusable props already in production code:**
  - `LabProvider initial?: LabState` + `makeLabState`/`seedLabState` (`src/pages/harmonic-field-lab/testUtils.tsx:66-158`).
  - `DeskProvider initialDataBlocks?: readonly StoredDataBlock[]` (`src/pages/composition-workbench/desk.tsx:222-392`, `TESTSPEED-2`).
  - `AudioEngineProvider engine?: AudioEngine` (`src/pages/composition-workbench/audio/AudioEngineProvider.tsx:15-21`).

## 2. Boundaries & concurrency
- **Owned paths:** `arcs/test-speed/`.
- **Other active lock (DO NOT TOUCH):** `src/theme/` (`theme-dark-ramp`).
- **Non-test helper files:** Keep ZERO raw `localStorage`, `addEventListener('keydown')`, or raw `AudioContext` calls in non-`.test.ts*` helpers (`check-boundaries.mjs`), and keep every non-test `.ts`/`.tsx` file <= 40 KiB (GOVERNANCE-15).
- **Checks (builders):** Run `npx vitest run <literal test files>`, `npm run typecheck`, `npm run check:boundaries`, `npx oxfmt -c oxfmt.config.mjs --check <files>`, `npx oxlint -c oxlint.config.mjs <files>` once. NEVER run `check:<arc>` or whole folders.

## 3. Key file map
- `vite.config.mjs`, `vitest.setup.mjs`
- `src/pages/composition-workbench/dataBlocks/registry.test.ts` (line 103: sole `node` `--no-isolate` failure)
- `src/pages/harmonic-field-lab/components/LibraryRing.test.tsx` (1,249 lines, 60 tests, 152 s), `ChordLibrary.test.tsx` (20 tests, 76 s)
- `src/pages/composition-workbench/redrawGuard.page.test.tsx` (768 lines, 4 tests, 65 s; `settle` line 131, settings test line 638)
- `src/pages/composition-workbench/audio/AudioEngineProvider.tsx` (`engine?: AudioEngine`)
- `src/pages/composition-workbench/components/{ScenePanels,ScenePanels.redraw,ArrangerPanel}.test.tsx`
