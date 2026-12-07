# DIGEST: test-speed (`arcs/test-speed/`)

## 1. Current contracts & shapes
- **DECISIONS prefix:** `TESTSPEED` (`TESTSPEED-1` M1, `TESTSPEED-2` M3a).
- **Zero-weakening rule:** Every test count stays >= baseline; no assertions deleted, skipped, or loosened without explicit human approval (flag extraneous/duplicate test candidates for Close report).
- **`LabTooltip` (`src/pages/harmonic-field-lab/components/ui.tsx:71-320`, `TESTSPEED-1`):** Lazy-mounts `<Tooltip target={targetRef} defaultOpened disabled={false} />` only while active, with `:focus-visible` gating, immediate focus open, `useMergedRef`, and outside `pointerdown` `listen` cleanup.
- **Shared test harness (`test-utils/render.tsx`, `test-utils/index.ts`, `TESTSPEED-1`):** `withCssVariables={false}`, `withGlobalClasses={false}`, zero-duration transitions, `userEvent.setup` defaults `pointerEventsCheck: PointerEventsCheckLevel.Never` (overridable).
- **HFL state seeding (`src/pages/harmonic-field-lab/testUtils.tsx:66-158`):** `makeLabState(opts)` builds `LabState` via `labReducer`; `seedLabState(opts)` seeds storage via `saveTabs` + `browserStorage()`/`writeStorageItem`.
- **Workbench `DeskProvider` (`src/pages/composition-workbench/desk.tsx:222-392`, `TESTSPEED-2`):** Accepts optional `initialDataBlocks?: readonly StoredDataBlock[]`; when passed, starts synchronously (`loading: false`, `locked: false`), skips IndexedDB I/O/timers, and supports all edits/undo/redo/`flushDesk`/`replaceDesk` in memory.

## 2. Boundaries & concurrency
- **Owned paths:** `arcs/test-speed/`.
- **Shared paths (locked per milestone by orchestrator; builders NEVER take locks):**
  - M3b: `src/pages/composition-workbench/dataBlockOperatorsPanel.test.tsx`, `src/pages/composition-workbench/components/NotesEditor.test.tsx`, plus split sibling test files/helpers under `src/pages/composition-workbench/`.
- **Other active lock (DO NOT TOUCH):** `src/theme/` (`theme-dark-ramp`; also leave `src/ui/Kit.tsx` & `src/ui/kit.module.css` untouched).
- **Checks (builders):** Run `npx vitest run <literal test files>` and `npm run typecheck` once. NEVER pass barrels to `check:fast`/`test:related`. NEVER run `check:<arc>`. Fix formatting by hand and verify with `npx oxfmt -c oxfmt.config.mjs --check <files>`.

## 3. Key file map
- `src/pages/composition-workbench/desk.tsx` (`DeskProvider`, `DeskProviderProps`)
- `src/pages/composition-workbench/dataBlockOperatorsPanel.test.tsx` (77 tests; 44.6s baseline)
- `src/pages/composition-workbench/components/NotesEditor.test.tsx` (116 tests; 33.4s baseline)
- `src/pages/CompositionWorkbench.page.test.tsx` (22 tests; 32.9s -> 28.2s)
- `src/pages/harmonic-field-lab/HarmonicFieldLab.moderoot.test.tsx` (14 tests; 96.8s -> 33.5s)
- `src/pages/harmonic-field-lab/components/ChordLibrary.test.tsx` (20 tests; 59.0s -> 41.4s)
