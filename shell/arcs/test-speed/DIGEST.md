# DIGEST: test-speed (`arcs/test-speed/`)

## 1. Current contracts & shapes
- **DECISIONS prefix:** `TESTSPEED` (registered in `TESTSPEED-1`, M1).
- **Zero-weakening rule:** Every test count stays >= baseline; no assertions deleted, skipped, or loosened without explicit human approval (flag extraneous/duplicate test candidates for Close report).
- **`LabTooltip` (`src/pages/harmonic-field-lab/components/ui.tsx:71-320`, `TESTSPEED-1`):** Lazy-mounts `<Tooltip target={targetRef} defaultOpened disabled={false} />` only while active, with `:focus-visible` gating, immediate focus open, `useMergedRef`, and outside `pointerdown` `listen` cleanup.
- **Shared test harness (`test-utils/render.tsx`, `test-utils/index.ts`, `TESTSPEED-1`):** `withCssVariables={false}`, `withGlobalClasses={false}`, zero-duration transitions (`Drawer`/`Menu`/`Modal`/`Popover`/`Tooltip`), `userEvent.setup` defaults `pointerEventsCheck: PointerEventsCheckLevel.Never` (overridable).
- **HFL state seeding (`src/pages/harmonic-field-lab/state/LabProvider.tsx:135`, `HarmonicFieldLabApp.tsx:5`):** `LabProvider` and `HarmonicFieldLabApp` accept `initial?: LabState` and `frozen?: boolean`; `restoreState()` reads `localStorage` (`KEY_TABS`, `KEY_LAYOUT`, `KEY_SETTINGS` in `state/persist.ts:105-114`).
- **Workbench `DeskProvider` (`src/pages/composition-workbench/desk.tsx:222-305`):** Currently always initializes `loading: true` and runs async `loadDesk()` from IndexedDB (`fake-indexeddb`). Optional synchronous initial data-blocks prop must keep default `loadDesk()` and all storage tests untouched.

## 2. Boundaries & concurrency
- **Owned paths:** `arcs/test-speed/`.
- **Shared paths (locked per milestone by orchestrator; builders NEVER take locks):**
  - M2a/M2b: `src/pages/harmonic-field-lab/testUtils.tsx` and targeted HFL `.test.tsx` files.
  - M3a/M3b: `src/pages/composition-workbench/desk.tsx`, `dataBlockOperatorsPanel.test.tsx`, `components/NotesEditor.test.tsx`, plus split sibling test files.
- **Other active lock (DO NOT TOUCH):** `src/theme/` is locked by `theme-dark-ramp`.
- **Checks (builders):** Run `npx vitest run <literal test files>` and `npm run typecheck` once. NEVER pass `index.ts`, `ui.tsx`, `texts.ts`, `labState.ts`, or `src/lib/harmonic-field/*` to `check:fast`/`test:related`. NEVER run `check:<arc>`. Fix formatting by hand and verify with `npx oxfmt -c oxfmt.config.mjs --check <files>`.

## 3. Key file map
- `src/pages/harmonic-field-lab/testUtils.tsx`, `state/LabProvider.tsx`, `state/labState.ts`, `state/persist.ts`, `HarmonicFieldLabApp.tsx`
- `src/pages/harmonic-field-lab/HarmonicFieldLab.moderoot.test.tsx` (14 tests; C0 96.8s -> M1 68.7s)
- `src/pages/harmonic-field-lab/components/ChordLibrary.test.tsx` (20 tests; C0 59.0s -> M1 41.4s)
- `src/pages/composition-workbench/desk.tsx`, `dataBlockOperatorsPanel.test.tsx` (77 tests; 44.6s), `components/NotesEditor.test.tsx` (116 tests; 33.4s)
- `src/pages/CompositionWorkbench.page.test.tsx` (22 tests; C0 32.9s -> M1 28.2s)
