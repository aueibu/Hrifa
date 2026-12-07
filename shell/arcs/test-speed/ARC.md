# ARC: Test & gate speed — Wave 2 (`arcs/test-speed/`)

Archive of Wave 1: `arcs/test-speed/old/{ARC,PROGRESS,DIGEST,RECEIPTS}.wave-1.md` (closed at `6f10725`).

## Goal
Slash full-gate wall-clock runtimes of `check:hfl` (325.5 s baseline) and `check:workbench` (331.3 s baseline) — plus the 65 s pre-commit `redrawGuard.page.test.tsx` — by attacking the exact structural bottlenecks uncovered by Wave 1's full-gate audit: Vitest worker re-isolation across 430+ files (64% of Workbench CPU is jsdom boot/import overhead), global `vi.mock('./audio/AudioEngineProvider')` module leaks across ~65 Workbench test files, the 54 s settings-redraw test in `redrawGuard`, the 152 s `LibraryRing` + 76 s `ChordLibrary` suites, un-seeded Lab full-page suites, and async IndexedDB startup in `ScenePanels` & `ArrangerPanel`.

## Parameters
- DECISIONS prefix: `TESTSPEED` (registered in `TESTSPEED-1`; Wave 2 continues `TESTSPEED-3`+).
- Owned paths: `arcs/test-speed/`.
- Shared paths it may touch (lock per milestone; HFL and Workbench remain unowned and require locks, `DECISIONS.md` rows for contract changes, and human OK via approval of this file):
  - `vite.config.mjs`, `vitest.setup.mjs` (M1, M4b)
  - `src/pages/composition-workbench/dataBlocks/registry.test.ts` (M1)
  - `src/pages/harmonic-field-lab/components/LibraryRing.test.tsx` (plus split sibling files), `src/pages/harmonic-field-lab/components/ChordLibrary.test.tsx`, and top un-seeded HFL suites (`live`, `library`, `page`, `audio`, `m6`, `monzoPress`, `followups`, `chipaudition`, `shelf`) (M2a, M2b)
  - `src/pages/composition-workbench/redrawGuard.page.test.tsx`, `src/pages/composition-workbench/components/{ScenePanels,ScenePanels.redraw,ArrangerPanel}.test.tsx` (M3)
  - `src/pages/composition-workbench/audio/audioTestUtils.ts` (new helper) and Workbench UI `.test.tsx` files migrating off `vi.mock('./audio/AudioEngineProvider')` onto `<AudioEngineProvider engine={silentAudioEngine()}>` (M4a, M4b)
- Check command: `corepack yarn check:test-speed` (already exists in `package.json`, green at `6f10725`).
- Concurrency: same checkout and branch as other arcs (`WORKFLOW.md` rules 1–16); path-scoped commits only with `Agent: antigravity`; lock rows removed only after commit; consuming gates (`check:hfl`, `check:workbench`, `check:stage` when `vite.config.mjs` changes) run at arc close with human permission.

## Preconditions
- `corepack yarn check:test-speed` exists and is green (`6f10725`).

## Non-goals
- No weakening or dropping behavior coverage (especially never widen any allowed-panel set in `redrawGuard.page.test.tsx` — `THE SETS ARE THE CONTRACT`). Consolidating repeated-mount `it(...)` / `it.each(...)` tests into single-mount runs IS encouraged when every behavior assertion stays covered.
- No user-visible look, feel, or runtime behavior changes.
- No touching `src/theme/` (locked by `theme-dark-ramp`), `legacy/`, reverb modules, or unwired workbench features.

## Checkpoint decisions
- 2026-12-07 (human): "yes. looks good. I also want you to look for any tests that can be consolidated like i brought up last time - so no guardrail about needing identical test ammounts like last time. run through the whole thing on your own, im going to bed." — Wave 2 `ARC.md` approved (including locks on `vite.config.mjs`, `vitest.setup.mjs`, and unowned HFL/Workbench folders); lift identical-`it`-count guardrail in favor of single-mount consolidation preserving full assertion coverage; run M1–M4b autonomously and await final gate permission at Close.

## Milestones
Checkbox rule (GOVERNANCE-8, GOVERNANCE-13): tick `[x]` only when `PROGRESS.md` records the gate command, pass/fail counts, and a passing `RECEIPTS.md` receipt for the staged code.

### C0: Context scan (orchestrator)
- Commit Wave 1 archive (`old/*.wave-1.md`) + approved Wave 2 `ARC.md`/`PROGRESS.md`, check `LOCKS.md` & active arcs, catalog exact `vi.mock` targets across HFL & Workbench, and write Wave 2 `DIGEST.md` with exact Wave 1 full-gate baselines.
- Acceptance:
  - [ ] `PROGRESS.md` records Wave 2 C0 scan and `DIGEST.md` exists.
- Human checkpoint after: no

### M1: Pure-logic `node` project worker reuse (`isolate: false`, builder, 80k tokens, target 30 calls)
- Scope: Fix the single shared-worker registry ordering leak in `src/pages/composition-workbench/dataBlocks/registry.test.ts:103`, enable `isolate: false` on the `node` project in `vite.config.mjs`, and log `TESTSPEED-3` in `DECISIONS.md`.
- Acceptance:
  - [ ] `npx vitest run --project node` passes 100% across HFL + Workbench + shared libs (~10–15 s total) with `isolate: false`.
  - [ ] `TESTSPEED-3` appended to `DECISIONS.md`.
  - [ ] `check:test-speed` passes (at arc close).
- Human checkpoint after: no

### M2a: `LibraryRing` (152 s) split & `ChordLibrary` (76 s) seeding (builder, 100k tokens, target 50 calls)
- Scope: Split `src/pages/harmonic-field-lab/components/LibraryRing.test.tsx` (60 tests, 152 s on 1 worker!) into pure `LibraryRing.math.test.ts` (Node project, ~5 ms), `LibraryRing.panel.test.tsx` (mounts `<LibraryRingPanel>` directly without the 376-row table), and `LibraryRing.dialog.test.tsx` (seeded `makeLabState` initial state & single-mount consolidation for read-only dialog queries where safe). Seed `ChordLibrary.test.tsx` with `initial={makeLabState(...)}` to remove extra renders.
- Acceptance:
  - [ ] All `LibraryRing*` and `ChordLibrary` assertions pass with substantial wall-clock drop vs. Wave 1 (152 s / 76 s).
  - [ ] `check:test-speed` passes (at arc close).
- Human checkpoint after: no

### M2b: Remaining top un-seeded HFL full-page suites (2 focused builder runs <= 100k tokens each)
- Scope: Convert the next heaviest un-seeded HFL suites (`live`, `library`, `page`, `audio`, `m6`, `monzoPress`, `followups`, `chipaudition`, `shelf`) to `seedLabState` / `makeLabState` and panel-scoped mounts where page chrome isn't under test, preserving every assertion.
- Acceptance:
  - [ ] All converted HFL suites pass with identical coverage and measurable speedup vs. Wave 1 timings.
  - [ ] `check:test-speed` passes (at arc close).
- Human checkpoint after: no

### M3: Workbench `redrawGuard` (65 s pre-commit!) & `ScenePanels` / `ArrangerPanel` fast desk seeding (builder, 100k tokens, target 45 calls)
- Scope:
  - `src/pages/composition-workbench/redrawGuard.page.test.tsx`: keep EVERY allowed-panel/node/editor redraw contract identical while eliminating unnecessary real-timer `settle(30ms)` waits and redundant full-canvas work during the 3 editor-kind loops (64.9 s -> target < 25 s, speeding up every Workbench pre-commit!).
  - Adopt synchronous `DeskProvider initialDataBlocks` (`TESTSPEED-2`) in `ScenePanels.test.tsx` (51.5 s), `ArrangerPanel.test.tsx` (47.9 s), and `ScenePanels.redraw.test.tsx` (26.5 s).
- Acceptance:
  - [ ] `redrawGuard.page.test.tsx` passes with 100% identical panel/node/editor redraw sets and substantial speedup.
  - [ ] `ScenePanels.test.tsx`, `ScenePanels.redraw.test.tsx`, and `ArrangerPanel.test.tsx` pass with identical assertions and faster runtime.
  - [ ] `check:test-speed` passes (at arc close).
- Human checkpoint after: no

### M4a: Replace global `vi.mock('./audio/AudioEngineProvider')` with `<AudioEngineProvider engine={silentAudioEngine()}>` (2–3 focused builder batches <= 100k tokens each)
- Scope: Add shared `silentAudioEngine(overrides?)` helper in `src/pages/composition-workbench/audio/audioTestUtils.ts` and migrate Workbench UI test files off global `vi.mock('./audio/AudioEngineProvider')` onto the existing `<AudioEngineProvider engine={...}>` prop (`AudioEngineProvider.tsx:15-21`).
- Acceptance:
  - [ ] Every migrated test file passes with zero assertion changes and zero `vi.mock('./audio/AudioEngineProvider')` calls remaining in migrated files.
  - [ ] `check:test-speed` passes (at arc close).
- Human checkpoint after: no

### M4b: Shared-worker `dom` reuse (`isolate: false`) with explicit `ISOLATED_DOM_TESTS` allowlist (builder, 100k tokens, target 45 calls)
- Scope: Enable `isolate: false` on the default `dom` project in `vite.config.mjs` (moving ONLY the small explicit set of files that mock non-audio modules — e.g. `monzoPerf`, `webgl`, `dataBlock`, `ScenePlaybackHost`, `deskStore` — into a dedicated `dom-isolated` project), add clean per-test reset hygiene in `vitest.setup.mjs` (e.g. `localStorage.clear()` / `vi.useRealTimers()` guard if safe), and record `TESTSPEED-4` in `DECISIONS.md`.
- Acceptance:
  - [ ] All HFL and Workbench `dom` tests pass cleanly under shared workers with zero cross-file flakiness.
  - [ ] `TESTSPEED-4` appended to `DECISIONS.md`.
  - [ ] `check:test-speed` passes (at arc close).
- Human checkpoint after: no

### Close (orchestrator, requires human permission per GOVERNANCE-14)
- Present any extraneous/duplicate test candidates found during Wave 2 for human review, plus exact before/after timings.
- Ask human permission to run final gates: `node scripts/gate-receipt.mjs check:test-speed --arc test-speed`, `check:hfl`, `check:workbench`, and `check:stage`. Record final wall-clock savings in `PROGRESS.md` and tick acceptance boxes.

## Stop-and-ask conditions
- A criterion cannot be met after 2 builder attempts.
- Any `redrawGuard` allowed-panel set would need widening (NEVER widen — stop and report).
- A needed shared path is locked by another arc in `arcs/LOCKS.md`.
- Enabling `isolate: false` on `dom` exposes unexpected module-level state leaks requiring app-code refactors beyond test cleanup.

## Budget
Max 2 builder attempts per milestone; then stop and report.
