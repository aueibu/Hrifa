# ARC: Test & gate speed (`arcs/test-speed/`)

## Goal
Cut wall-clock runtime of Hrifa's heaviest UI test suites and gates (`check:hfl`, `check:workbench`, `npm test`) without weakening, skipping, or deleting any test assertions and without changing user-visible behavior. Profiling shows 85%+ of UI test time is spent in `jsdom` DOM/CSS/ARIA traversal, eager Mantine/`@floating-ui` tooltip mounts, repeated click-driven setup, `fake-indexeddb` boot polling, and two serial workbench straggler test files — not in app logic (2–4%).

## Parameters
- DECISIONS prefix: `TESTSPEED` (registered in `TESTSPEED-1`, M1).
- Owned paths: `arcs/test-speed/`.
- Shared paths it may touch (lock per milestone; neither HFL nor Workbench has an active `ARC.md`, so both require locks, `DECISIONS.md` rows for contract changes, and human OK via approval of this file):
  - `package.json` (Setup only — add `check:test-speed`)
  - `test-utils/render.tsx`, `test-utils/index.ts` (M1)
  - `src/pages/harmonic-field-lab/components/ui.tsx` and its tooltip test(s) (M1)
  - `src/pages/harmonic-field-lab/testUtils.tsx` and targeted HFL `.test.tsx` files (M2a, M2b)
  - `src/pages/composition-workbench/desk.tsx`, `src/pages/composition-workbench/dataBlockOperatorsPanel.test.tsx`, `src/pages/composition-workbench/components/NotesEditor.test.tsx`, and split sibling test files under `src/pages/composition-workbench/` (M3a, M3b)
- Check command: `corepack yarn check:test-speed` = `npm run typecheck && npm run check:boundaries && oxfmt -c oxfmt.config.mjs --check --no-error-on-unmatched-pattern "test-utils/**/*.{ts,tsx}" && oxlint -c oxlint.config.mjs --no-error-on-unmatched-pattern test-utils && vitest run --passWithNoTests src/pages/harmonic-field-lab/HarmonicFieldLab.moderoot.test.tsx src/pages/harmonic-field-lab/components/ChordLibrary.test.tsx src/pages/composition-workbench/dataBlockOperatorsPanel src/pages/composition-workbench/components/NotesEditor src/pages/CompositionWorkbench.page.test.tsx`.
- Concurrency: same checkout and branch as other arcs (`WORKFLOW.md` rules 1–16); path-scoped commits only with `Agent: antigravity`; lock rows removed only after commit; consuming gates (`check:hfl`, `check:workbench`) run at arc close with human permission.

## Preconditions
- `corepack yarn check:test-speed` exists (added under `package.json` lock at Setup, right after human approves this `ARC.md` and before C0) and is green before M1 starts.

## Non-goals
- No deleting, skipping, or loosening any existing test assertion without explicit human sign-off; total test count stays equal or grows unless the human approves pruning specific candidates from the Close extraneous-test report.
- No user-visible look, feel, or interaction regressions (tooltips, keyboard focus, hover nesting, and real storage/browser-picker tests stay intact).
- No installing or switching to `happy-dom` unless the human explicitly opts in later.
- No touching `legacy/`, reverb modules, or unwired workbench features.

## Checkpoint decisions
- 2026-12-06 (human): "looks good, just a test at the end. Is this arc something where we can evaluate too if the test is extraneous?" — `ARC.md` approved (including locking unowned HFL and Workbench folders per milestone); M1 human checkpoint waived (test at end); flag extraneous/duplicate test candidates found during M2/M3 for human pick-list review at Close (never delete silently).
- 2026-12-07 (human): Close pick-list — #1 remove exact duplicate velocity-lane clear test (`NotesEditor.timeSelection.test.tsx`), #2 fold Pointer startup check into startup test (`NotesEditor.test.tsx`), #3 consolidate 11-mount action-button check into single mount + short multi-step undo chain (`dataBlockOperatorsPanel*.test.tsx`, plus route direct `userEvent.*` calls through `PointerEventsCheckLevel.Never` in `test-utils/index.ts`), #4 narrow legend class test to `<KeysPanel />` (`HarmonicFieldLab.moderoot.test.tsx`); human granted explicit permission to run arc-close gates (`check:test-speed`, `check:hfl`, `check:workbench`).

## Milestones
Checkbox rule (GOVERNANCE-8, GOVERNANCE-13): tick `[x]` only when `PROGRESS.md` records the gate command, pass/fail counts, and a passing `RECEIPTS.md` receipt for the staged code (or the human's quoted answer for human-only checks).

### Setup (orchestrator, after human approves this file and before C0)
- Lock `package.json`, add `check:test-speed`, confirm green, commit `arcs/test-speed/` + `package.json`, release lock.
- Acceptance:
  - [ ] `check:test-speed` exists in `package.json` and passes.

### C0: Context scan (orchestrator)
- Read `shell/ARCHITECTURE.md` (relevant headings), grep `DECISIONS.md` (for `LabTooltip`, `test-utils`, `MantineProvider`, `userEvent`, `DeskProvider`, `check:hfl`, `check:workbench`, plus newest rows), check `BACKLOG.md`, active arc statuses under `arcs/`, and `arcs/LOCKS.md`. Note any cross-page imports of edited modules. Record baseline timings for the 5 benchmark suites in `PROGRESS.md` and write `arcs/test-speed/DIGEST.md`.
- Acceptance:
  - [ ] `PROGRESS.md` records the scan result (other arcs, locks, relevant decisions/backlog, baseline timings) and `DIGEST.md` exists.
- Human checkpoint after: no

### M1: Lazy `LabTooltip` & test-harness fast-paths (builder, 100k tokens, target 45 calls)
- Scope:
  - `src/pages/harmonic-field-lab/components/ui.tsx`: lazy-mount Mantine `<Tooltip>` inside `LabTooltip` on first hover/focus/touch so idle controls do not mount `@floating-ui` hooks; preserve nested-tooltip suppression, keyboard focus, disabled state, and developer-menu options.
  - `test-utils/render.tsx` & `test-utils/index.ts`: streamline `MantineProvider` test flags (`withCssVariables={false}`, `withGlobalClasses={false}`, zero-duration transitions where safe for all existing tests) and provide fast `userEvent` pointer-events defaults while preserving opt-in real checks for overlay/shield tests.
  - Register `TESTSPEED-1` in `DECISIONS.md` and add/verify tooltip behavior tests.
- Acceptance:
  - [ ] Tooltip tests prove hover open, focus open, nested inner-wins suppression, and disabled/delay options still work.
  - [ ] `ChordLibrary.test.tsx` and `HarmonicFieldLab.moderoot.test.tsx` pass with measurable speedup and zero assertion changes.
  - [ ] `TESTSPEED-1` appended to `DECISIONS.md`.
  - [ ] `check:test-speed` passes (at arc close).
- Human checkpoint after: no (waived by human 2026-12-06: test at end)

### M2a: HFL state seeding helper & repeat-setup full-page suites (builder, 100k tokens, target 50 calls)
- Scope: Add `seedLabState(...)` in `src/pages/harmonic-field-lab/testUtils.tsx` (seeding `KEY_TABS`/`KEY_LAYOUT`/`KEY_SETTINGS` before `render()`) and convert the heaviest repeat-setup suites (`moderoot`, `keys`, `beats`, `pairs`, plus top `pickPreset` repeaters found in C0) away from click-choreography setup. Keep real Preset-browser / Subset-UI tests (`live`, `library`, etc.) exercising the real UI.
- Acceptance:
  - [ ] Every converted HFL test file passes with the same test count and assertions.
  - [ ] `HarmonicFieldLab.moderoot.test.tsx` runtime drops substantially vs. C0 baseline.
  - [ ] `check:test-speed` passes (at arc close).
- Human checkpoint after: no

### M2b: Panel-scoped HFL suites (builder, 100k tokens, target 50 calls)
- Scope: Narrow single-panel HFL test suites that do not test page chrome or panel layout (`shelf`, `reach`, `roughness`, `composites2`, `positional`, `positional2`, and `ChordLibrary` if panel-scopeable) to mount `<LabProvider>` + target panel instead of full `<HarmonicFieldLabPage />`.
- Acceptance:
  - [ ] Every narrowed HFL test file passes with the same test count and assertions.
  - [ ] `check:test-speed` passes (at arc close).
- Human checkpoint after: no

### M3a: Workbench fast synchronous desk seeding (builder, 100k tokens, target 45 calls)
- Scope: Add optional synchronous initial data-blocks support on `DeskProvider` (`src/pages/composition-workbench/desk.tsx`) so non-storage UI tests skip `fake-indexeddb` async boot + `waitFor` polling; keep real IndexedDB persistence tests unchanged. Record `TESTSPEED-2` in `DECISIONS.md`.
- Acceptance:
  - [ ] Existing desk persistence tests (`desk.test.tsx`, etc.) pass unchanged.
  - [ ] New synchronous seed path is covered by tests and recorded in `DECISIONS.md` (`TESTSPEED-2`).
  - [ ] `check:test-speed` passes (at arc close).
- Human checkpoint after: no

### M3b: Split workbench long-pole test files (builder, 100k tokens, target 45 calls)
- Scope: Split `dataBlockOperatorsPanel.test.tsx` (77 tests) and `components/NotesEditor.test.tsx` (116 tests) into 2–3 logical sibling files each so Vitest's 6 workers share the critical path, adopting fast desk seeding where tests do not test IndexedDB loading.
- Acceptance:
  - [ ] Total test count across the split files equals the pre-split count (77 and 116) with all tests passing.
  - [ ] Wall-clock time of the workbench benchmark files drops vs. C0 baseline.
  - [ ] `check:test-speed` passes (at arc close).
- Human checkpoint after: no

### Close (orchestrator, requires human permission per GOVERNANCE-14)
- Present plain-English extraneous/duplicate test candidates (if any found during M2–M3) for human review before pruning anything, plus before/after timings.
- Ask human permission to run final gates: `node scripts/gate-receipt.mjs check:test-speed --arc test-speed`, plus consuming gates `check:hfl` and `check:workbench`. Record before/after timings in `PROGRESS.md` and tick acceptance boxes.

## Stop-and-ask conditions
- A criterion cannot be met after 2 builder attempts.
- A change is needed outside the listed Shared paths or would weaken/remove any existing test assertion.
- A needed shared path is locked by another arc in `arcs/LOCKS.md`.
- Any test breaks because it genuinely depends on Mantine CSS variables or real pointer-events style calculation and needs a scoped opt-in rather than a global flag.

## Budget
Max 2 builder attempts per milestone; then stop and report.
