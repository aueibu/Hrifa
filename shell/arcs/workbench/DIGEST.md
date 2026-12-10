# DIGEST: workbench (active arc: Workbench Polish & Etude Arc 2; builders read this + milestone section in `arcs/workbench/ARC.md`)

Overwritten by orchestrator at each milestone end. Cap 100 lines. Locks: see `arcs/LOCKS.md`. Next `DECISIONS.md` ID: `W-179`.

## Contracts and shapes
- Data-blocks & scene (`dataBlocks/`, `scene/sceneTypes.ts`, `W-177`): desk blocks are `StoredDataBlock` (`{ id, typeId, name, payload, ... }`); scene records use `payload: { kind: 'record', data }` read via `sceneDataOf`/`trackDataOf`/`collectionDataOf`/`objectDataOf`. `MASTER_SELECTION_ID` = `'master'` (`scene/sceneSession.ts`). Properties tabs resolve via `scene/selectWithTab.ts`.
- Audio graph, worklets & live audition (`src/lib/audio/`, `audio/audioGraph.ts`, `audio/ToneAudioEngine.ts`, `audio/liveAudition.ts`, `W-114`, `W-136`, `W-150`):
  - Channels/groups/returns/reverb -> `masterInput` -> `masterInserts` -> `masterGain` -> safety limiter + `masterMeter` -> destination.
  - Worklets live in `src/lib/audio/worklets/*.worklet.ts` (pure DSP in `src/lib/audio/dsp/*.ts`), loaded via `ensureWorkletModule`/`createWorkletNode` (`src/lib/audio/workletHost.ts`) with Vite `?worker&url` imports and synchronous fallback + crossfade (`insertFxFactory.ts` pattern). `offlineBounce.ts` preloads required worklets onto `OfflineAudioContext`.
  - `useSceneAudioSync.ts` syncs track `ChannelConfig` (`instrumentId`, `synthPatch`, `gain`, `pan`, `muted`, `solo`, `inserts`, `sends`) onto `AudioEngine` continuously. `ToneAudioEngine.noteOn(busId, voiceKey, pitch, vel, options)` plays through `busId`'s configured synthPatch/instrument and channel strip when `options?.instrumentId` is omitted.
  - `useEditorPlayhead.ts` resolves DataBlock placements in the active scene without extra redraws using `useSharedStructuralBlocks()` + `useSceneSessionSelector`.
- Pitch & Notation (`src/lib/pitch-output/`, `src/lib/notation/`, `components/ScorePanel/`, `W-88`, `W-175..W-178`): canonical `Pitch` union (`pitch.ts`), VexFlow 5 chunk-virtualized `ScorePanel` with `ScoreNoteAnchor` (`noteId`, `sourceNoteId`, `sourceObjectId`, `trackId`, `onsetQuarter`, `durationQuarter`), `ScoreObjectBands`, `ScoreSubsetPopover`.
- Scrubbers, inputs, persistence & redraws (`W-131..W-133`, `W-148`, `FOUNDATION-1`, `FOUNDATION-2`): selector-only store hooks (`useDeskSelector`, `useCompositionSettingsSelector`, `useSceneSessionSelector`, `useSharedStructuralBlocks`); persistence via `createPersistedStore` (`src/lib/core/store.ts`, zero raw `localStorage`); 60 fps hot paths via `subscribeFrame` (`src/lib/core/frameLoop.ts`, zero per-frame React `setState`); non-modal `role="dialog"` overlays need `data-non-modal-overlay="true"` (`W-174`).

## Boundaries
- Locks (`arcs/LOCKS.md`): check before editing any shared path (`src/lib/audio/` locked for M1). **Never touch `src/theme/`** (active uncommitted edits from another session).
- File-size cap (`scripts/check-boundaries.mjs`, `GOVERNANCE-15`): non-test `.ts`/`.tsx` capped at `40 KiB` (`<= +1 KiB`/commit if already over at `HEAD`). Watch `audioGraph.ts` (~39.4 KiB — extract new limiter/helpers into dedicated modules) and `NotesEditor.tsx` (~60.1 KiB — keep diff <= +1 KiB).
- Mechanical guards (`GOVERNANCE-15`, `GOVERNANCE-22`): zero cross-page imports; zero raw `AudioContext` outside `contextHost.ts`; no hand-made controls (`W-155`); no new raw `addEventListener('keydown')` or global `listen(window|document, 'keydown')`; zero raw `localStorage`; zero ad-hoc TSX typography (`W-114`).
- Builders NEVER edit `ARC.md`, `PROGRESS.md`, `arcs/LOCKS.md`, `docs/`, or `redrawGuard.page.test.tsx`, and NEVER commit.
- Tests (`GOVERNANCE-14`, `GOVERNANCE-19`, `GOVERNANCE-21`): run ONLY literal covering test files (`corepack yarn vitest <file>` or `.\node_modules\.bin\vitest run <file>`), never barrels via `check:fast`/`vitest related`; `check:workbench` runs ONLY at arc END with human permission. System Node 26; never `oxfmt --write`/`--fix`; never play audio without asking.

## Key files
- Shared audio (locked M1): `src/lib/audio/{workletHost.ts,insertFxFactory.ts,safeParam.ts,dsp/*,worklets/*}`.
- Workbench audio: `src/pages/composition-workbench/audio/{audioGraph.ts,ToneAudioEngine.ts,liveAudition.ts,offlineBounce.ts,types.ts}`.
- Editors & Score: `src/pages/composition-workbench/components/{NotesEditor.tsx,ScorePanel/ScorePanel.tsx,ScorePanel/vexflowRenderer.ts,ScorePanel/ScoreObjectBands.tsx,ScorePanel/ScoreHeaderPopovers.tsx,ArrangerPanel.tsx,ArrangerRuler.tsx,OutlinerPanel.tsx,RhythmRollEditor.tsx,ChannelStripInspector.tsx,MixerStrips.tsx,ExportWavModal.tsx,WorkbenchStatusBar.tsx}`.
- Scene & dataBlocks: `src/pages/composition-workbench/scene/{useEditorPlayhead.ts,editorPlayheadMap.ts,useSceneAudioSync.ts,useScenePlayback.ts,sceneSession.ts}`, `dataBlocks/rhythmPacketEdits.ts`.

## UI work
Read `shell/UI-RULES.md` (§1, §3, §5, §6, §7) for UI milestones (M2–M5). Reuse `src/ui/` primitives (`Row`, `ScrubNumber`, `SegmentedControl`, `Select`, `Switch`, `TextInput`, `Button`, `MuteButton`, `CloseIconButton`, `DragGrip`). Theme roles only (`src/theme/THEMING.md`).
