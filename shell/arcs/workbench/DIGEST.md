# DIGEST: workbench (active arc: Score & Microtonal Notation Panel; builders read this plus their milestone section in `ARC.md`)

Overwritten by the orchestrator at each milestone end. Cap 100 lines. Locks: see `arcs/LOCKS.md` (currently empty). Next `DECISIONS.md` ID: `W-176`.

## Contracts and shapes
- Data-blocks & scene (`dataBlocks/`, `scene/sceneTypes.ts`): desk blocks are `StoredDataBlock` (`{ id, typeId, name, payload, ... }`); scene records use `payload: { kind: 'record', data }` read via `sceneDataOf`/`trackDataOf`/`collectionDataOf`/`objectDataOf`. `MASTER_SELECTION_ID` = `'master'` (`scene/sceneSession.ts`). Properties has six tabs always shown (`liveTabs`, `resolvePropertiesTab`; clicks pick tab in ONE update via `scene/selectWithTab.ts`).
- Pitch & Notation (`src/lib/pitch-output/`, `W-88`, `W-175`): canonical `Pitch` union (`edo` | `monzo` | `cents`, `pitch.ts`); `NOTATION_IDS = ['default', 'sagittal-spartan', 'sagittal-13lim']` (`notation.ts`); `SpelledPitch` (`letter`, `glyph`, `octave`, `deltaCents`, `edo12Alteration: -1 | 0 | 1 | null`), `spellSpartanPitch`, `spellSagittal13Pitch`, `spellNotationPitch` (`sagittal.ts`/`notation.ts`, exact <=13-limit prime-factorization fifth spelling via `spellMonzo13`, `Number.isInteger(pitch.step)` guarded on 12-EDO fast path). Pure (no React/DOM/Tone).
- Audio chain & worklets (`W-136`, `W-150`): channels/groups/returns/reverb -> master input -> `masterInserts` -> master fader -> limiter (-1 dB) -> destination (`audio/audioGraph.ts`); `RollingScheduler` receives live plans from `scene/useScenePlayback.ts`.
- Modifiers, Live Roll & Arranger (`W-167..W-174`): `traceModifierStack` returns `{ source, stages, packet }`; declarative `ModifierDef` controls in `scene/modifiers/defs/`; all non-modal in-panel `role="dialog"` overlays MUST carry `data-non-modal-overlay="true"` (`W-174`, `GOVERNANCE-22`); Studio Hardware solid/semi-filled 1:1 icons (`16×16`/`12×12`, `W-170`).
- Scrubbers, inputs, persistence & redraws (`W-131..W-133`, `W-138..W-140`, `W-148`, `FOUNDATION-1`, `FOUNDATION-2`): selector-only store hooks (`useDeskSelector`, `useCompositionSettingsSelector`, `useSceneEditorSelector`, never whole reads); new persistence MUST use `createPersistedStore` (`src/lib/core/store.ts`, zero raw `localStorage`); 60 fps hot paths MUST use `subscribeFrame` (`src/lib/core/frameLoop.ts`, zero React `setState` per frame); parked dock panels skip redraws (`PanelParkGate.tsx`).

## Boundaries
- Locks (`arcs/LOCKS.md`): check before editing any shared path; builders never take/release locks. Active uncommitted edits exist in `src/theme/{global.css,index.ts,theme.test.ts,tokens.ts,density.*}` — never touch them (only `src/theme/fonts.css` under lock in M4a).
- Mechanical guards (`scripts/check-boundaries.mjs`, `GOVERNANCE-15`, `GOVERNANCE-22`): non-test `.ts`/`.tsx` capped at `40 KiB` (or +1 KiB/commit if already over); no hand-made controls (`W-155`); no new raw `addEventListener('keydown')` OR global `listen(window|document, 'keydown')`; every new JSX `role="dialog"` must declare `aria-modal` or `data-non-modal-overlay`; zero raw `localStorage`; zero ad-hoc TSX typography (`W-114`).
- Review (`GOVERNANCE-13`, `GOVERNANCE-22`): independent reviewer pass per code milestone (`reviewed by: <tool>`); never self-certify a `FAIL` review with High/Medium findings.
- NO node work (`components/*Node.tsx` or node registries). Builders NEVER edit `redrawGuard.page.test.tsx` tables (orchestrator owns them).
- Tests (`shell/CLAUDE.md`, `GOVERNANCE-14`, `GOVERNANCE-19`, `GOVERNANCE-21`): run ONLY named test files (`corepack yarn vitest <file>`), never barrels/widely imported files via `check:fast`/`vitest related`; `check:workbench` runs ONLY at arc END with human permission. System Node 26 directly; never bulk-format (`oxfmt --write`/`--fix`); never play audio without asking.

## Key files
- Pitch & Notation: `src/lib/pitch-output/{pitch.ts,sagittal.ts,notation.ts,notation.test.ts}`, new pure `src/lib/notation/*` (compiled by `tsconfig.lib.json`).
- Score Panel & Scene targets: `scene/{sceneTypes.ts,sceneViews.ts,SceneEvaluationContext.tsx,trackOps.ts,useScenePlayback.ts,scoreAdapter.ts,scorePlaybackFilter.ts,scoreSession.ts}`, `compositionSettings.tsx`, `layout/{workbenchWorkspaces.ts,workbenchPanels.tsx}`, `components/{ChannelStripInspector.tsx,CompositionSettingsPanel.tsx,ScorePanel/*}`.

## UI work
Read `shell/UI-RULES.md` (§1, §3, §5, §6, §7). Reuse `Row`, `ScrubNumber`, `SegmentedControl` (2–3 choices), `Select` (4+ choices), `Switch`, `TextInput`, `Button`, `MuteButton`, `CloseIconButton`, `DragGrip` from `src/ui/`; thin slice first, then stop for human look/try before review or commit. Neutral pitch-set/JI labels (`UI-RULES.md` §5).
