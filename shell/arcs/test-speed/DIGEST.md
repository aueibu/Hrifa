# DIGEST: test-speed (`arcs/test-speed/`)

## 1. Current contracts & shapes
- **DECISIONS prefix:** `TESTSPEED` (to be registered in `TESTSPEED-1` at M1).
- **Zero-weakening rule:** Every test count stays >= baseline; no assertions deleted, skipped, or loosened without explicit human approval (extraneous-test candidates go to a report for human review at Close).
- **`LabTooltip` (`src/pages/harmonic-field-lab/components/ui.tsx:70-128`):** Wraps a single `ReactElement` child with `NestContext` (innermost hovered/focused tooltip disables outer ones), developer-menu options (`useTooltipProps()`), and `LAB_TOOLTIP_STYLES`. Lazy mounting must preserve hover open, focus open, touch open, nested inner-wins suppression, `disabled`, and `openDelay` (`components/tooltips.test.tsx`).
- **Shared test harness (`test-utils/render.tsx`, `test-utils/index.ts`):** Wraps tests in `<MantineProvider theme={theme} env="test"><MemoryRouter>`. `src/theme/blenderSurfaces.test.tsx` does NOT use `test-utils/render.tsx` (imports `@testing-library/react` + mounts its own `MantineProvider`). No test in `src/` passes `pointerEventsCheck`; `DockStage.test.tsx:337` asserts `host.style.pointerEvents === 'none'` directly, `dockCss.test.ts` inspects raw CSS text.
- **HFL state seeding (`src/pages/harmonic-field-lab/state/LabProvider.tsx:135`, `HarmonicFieldLabApp.tsx:5`):** `LabProvider` and `HarmonicFieldLabApp` already accept `initial?: LabState` and `frozen?: boolean`; `restoreState()` reads `localStorage` (`KEY_TABS`, `KEY_LAYOUT`, `KEY_SETTINGS`, etc. in `state/persist.ts:105-114`).
- **Workbench `DeskProvider` (`src/pages/composition-workbench/desk.tsx:222-305`):** Currently always initializes `loading: true` and runs async `loadDesk()` from IndexedDB (`fake-indexeddb`). Optional synchronous initial data-blocks prop must leave default `loadDesk()` behavior and all storage tests (`deskStorage.test.tsx`, `deskRecords.test.tsx`, etc.) untouched.

## 2. Boundaries & concurrency
- **Owned paths:** `arcs/test-speed/`.
- **Shared paths (locked per milestone by orchestrator; builders NEVER take locks):**
  - M1: `test-utils/render.tsx`, `test-utils/index.ts`, `src/pages/harmonic-field-lab/components/ui.tsx`, `src/pages/harmonic-field-lab/components/tooltips.test.tsx`.
  - M2a/M2b: `src/pages/harmonic-field-lab/testUtils.tsx` and targeted HFL `.test.tsx` files.
  - M3a/M3b: `src/pages/composition-workbench/desk.tsx`, `dataBlockOperatorsPanel.test.tsx`, `components/NotesEditor.test.tsx`, plus split sibling test files.
- **Other active lock (DO NOT TOUCH):** `src/theme/` is locked by `theme-dark-ramp`.
- **Cross-page imports:** Nothing outside `harmonic-field-lab/` imports `harmonic-field-lab/components/ui.tsx`. Only `CompositionWorkbench.page.tsx` imports `DeskProvider` from `composition-workbench/desk.tsx`.
- **Checks (builders):** Run `npx vitest run <literal test files>` and `npm run typecheck` once. NEVER pass `index.ts`, `ui.tsx`, `texts.ts`, `labState.ts`, or `src/lib/harmonic-field/*` to `check:fast`/`test:related`. NEVER run `check:<arc>` (runs at Close only with human permission). Fix formatting by hand and verify with `npx oxfmt -c oxfmt.config.mjs --check <files>`.

## 3. Key file map
- `test-utils/render.tsx` (14 lines), `test-utils/index.ts` (5 lines), `vitest.setup.mjs` (56 lines)
- `src/pages/harmonic-field-lab/components/ui.tsx` (`LabTooltip`, `Tip`, `Hint`)
- `src/pages/harmonic-field-lab/components/tooltips.test.tsx` (tooltip delay, off, nested inner-wins)
- `src/pages/harmonic-field-lab/components/ChordLibrary.test.tsx` (20 tests; benchmark)
- `src/pages/harmonic-field-lab/HarmonicFieldLab.moderoot.test.tsx` (14 tests; benchmark)
- `src/pages/harmonic-field-lab/testUtils.tsx` (55 lines; `pickPreset`, `addSubsetNamed`, `ungroupShapes`)
- `src/pages/harmonic-field-lab/state/LabProvider.tsx`, `state/labState.ts`, `state/persist.ts`
- `src/pages/composition-workbench/desk.tsx` (`DeskProvider`)
- `src/pages/composition-workbench/dataBlockOperatorsPanel.test.tsx` (77 tests; benchmark)
- `src/pages/composition-workbench/components/NotesEditor.test.tsx` (116 tests; benchmark)
- `src/pages/CompositionWorkbench.page.test.tsx` (22 tests; benchmark)
