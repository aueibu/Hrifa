# ARC: Workbench Polish & Etude Arc 2 (Wave 1)

## Goal
Close the ~18 high-visibility Workbench bugs, audio/preview rough edges, paused `fixes-2` leftovers, and fresh Arranger/Editor/Score polish items gathered from the 30-Second Etude Test and Dec 3–9 trials so day-to-day composing feels tight and consistent before starting larger Wave 3 feature arcs.

## Parameters
- Owned paths: `src/pages/composition-workbench/`, `src/lib/notation/` (if Score touch needed), `arcs/workbench/`.
- Shared paths it may touch: `src/lib/audio/` (safety limiter worklet/sanitizer if placed in shared audio — lock via `node scripts/arc.mjs lock` before editing). **Never touch `src/theme/`** (active uncommitted edits from another session).
- Check command: `corepack yarn check:workbench` (runs ONLY at arc END with explicit human permission, `GOVERNANCE-14`).
- Concurrency: same checkout/branch; milestone commits via `node scripts/arc.mjs commit workbench -m "..." --agent antigravity`; `DECISIONS.md` prefix `W` (next ID: `W-179`).

## Preconditions
- Human approves this `old/ARC.polish-etude-2.md` and answers the 4 behavior/taste choices below BEFORE C0/M1 (`WORKFLOW.md` rule 16).
- Existing `C:\Data Files\Projects\Hrifa\.git\index.lock` cleared with human confirmation so commits can run cleanly.

## Non-goals
- No `src/theme/` edits (active work in another session).
- No Arranger Pencil/Paint clip drawing, synth preset saving, Dorico gate-length/articulation engraving, or node-canvas rewrites (tracked separately in `backlog/workbench.md`).
- No per-row Arranger/Outliner redraw-guard rewrite (separate performance slice).

## Milestones
Checkbox rule (`GOVERNANCE-8`, `GOVERNANCE-13`): tick `[x]` only after `old/PROGRESS.polish-etude-2.md` logs check counts and `gate-receipt.mjs` records a passing receipt (or human approval for manual checks).

### C0: Context scan
- Read `shell/ARCHITECTURE.md` (headings), `DECISIONS.md` (grep), `BACKLOG.md` / `backlog/workbench.md`, `node scripts/arc.mjs status`, and `arcs/LOCKS.md`. Refresh `arcs/workbench/old/DIGEST.polish-etude-2.md` (<= 100 lines) and record findings in `old/PROGRESS.polish-etude-2.md`.
- Acceptance:
  - [x] `old/PROGRESS.polish-etude-2.md` records C0 scan and `old/DIGEST.polish-etude-2.md` is refreshed for Wave 1.
- Human checkpoint after: no

### M1: Safety limiter & track-aware note preview
- Scope: `audio/audioGraph.ts` (plus `src/lib/audio/` under lock if adding shared peak-limiter/NaN sanitizer worklet), `audio/liveAudition.ts`, `components/NotesEditor.tsx`, `components/ScorePanel/ScorePanel.tsx`, `components/TransportBar.tsx`.
- Checkpoint decisions (2026-12-10): keep DAW-standard mixer-faithful preview routing (follows track instrument, fader, pan, inserts, and Mute/Solo); add a persisted global Note Preview toggle button in `TransportBar` right next to the Metronome button that silences all edit previews (draw, move, and click-select in Note Editor, Score, and Chords) when OFF while leaving Spacebar/transport playback unaffected; human deferred M1 ear check until final arc sign-off (mobile).
- Behavior:
  - Instantaneous 0 ms attack / -0.3 dBFS (`0.9660509`) master safety limiter + NaN/Inf sanitization.
  - Note audition in Note Editor (draw, move, and plain click-select) and Score (click-select) routes through the active track's instrument/synth patch and channel volume instead of bare `PREVIEW_BUS_ID`.
- Acceptance:
  - [x] Unit tests verify limiter ceiling (`<= 0.9660509`), NaN/Inf sanitization, and track-aware preview routing in Note Editor & Score.
  - [x] Independent reviewer pass (`reviewed by: <tool>`).
- Human checkpoint after: yes (ear check on preview loudness/instrument & limiter behavior)

### M2: Pre/Post fader sends & paused `fixes-2` sweep
- Scope: `components/ChannelStripInspector.tsx`, `components/MixerStrips.tsx`, `components/ExportWavModal.tsx`, `components/WorkletSynthPatchControls.tsx`, `dataBlocks/rhythmPacketEdits.ts`, `components/WorkbenchStatusBar.tsx` (scene playback status, `ArrangerPanel.test.tsx:362`).
- Checkpoint decisions (2026-12-10): scene playback status ("Loading...", "Playing", start errors) renders in the bottom Workbench status bar (always visible even when Arranger/Outliner is closed); human deferred M2–M5 visual/ear checkpoints to one combined desktop pass before final gate (mobile).
- Behavior:
  - Expose Pre/Post fader toggle per send in Mixer & Track Properties (wiring existing `SendConfig.preFader`, default Post) and tint Properties send bars to match their return track color.
  - Show `clippedSamples` warning in `ExportWavModal.tsx`; relabel `"Square Plate"` and `"Gamelan"` as `(stylized)`; display `useScenePlayback` status/error messages in `WorkbenchStatusBar.tsx` and unskip `ArrangerPanel.test.tsx:362`; fix `rhythmPacketEdits.ts` leading-rest / multi-voice / tie / frameless trailing-rest quirks.
- Acceptance:
  - [x] Named unit/component tests pass for sends toggle, WAV clip warning, stylized labels, playback status, and rhythm packet round-trips.
  - [x] Independent reviewer pass.
- Human checkpoint after: yes (quick look at Pre/Post control & playback status bar)

### M3: Arranger grid, `Ctrl+L` loop, ruler & Outliner polish
- Scope: `components/ArrangerTools.tsx`, `components/ArrangerPanel.tsx`, `components/arrangerGeometry.ts`, `components/ArrangerRuler.tsx`, `components/ArrangerPanel.module.css`, `components/OutlinerPanel.tsx`, `components/OutlinerPanel.module.css`, `components/NotesEditor.tsx`, `components/RhythmRollEditor.tsx`.
- Checkpoint decisions (2026-12-10): Arranger grid menu offers `Auto` (follows zoom), `Bar`, `Beat`, `1/2`, `1/4`, `1/8`, `1/16`, and `Off` (free drag).
- Behavior:
  - Add Arranger grid selector menu and make Arranger move/resize/shared-edge drags obey the selected grid / `gridLevel` (or free drag when `Off`) instead of hardcoded 1 beat.
  - Wire `Ctrl+L` / `Mod+L` to set loop length from active time or note selection across Arranger, Note Editor, and Rhythm Roll.
  - Move `ArrangerRuler` `.markLabel` inline at top (no bottom clipping); polish empty Arranger state + full-height sticky track header column; pin Returns & Master CSS-sticky to bottom of Outliner.
- Acceptance:
  - [x] Named tests cover `Ctrl+L`, grid-aware Arranger drags, ruler label layout, empty state, and sticky Outliner footer.
  - [x] Independent reviewer pass.
- Human checkpoint after: yes (visual & drag feel check)

### M4: Editor, Properties & live Pitch Ring fixes
- Scope: `components/RhythmRollEditor.tsx`, `components/NotesPropertiesPanel.tsx`, `components/PropertiesObjectTab.tsx`, `components/PitchRingRadar.tsx`, `components/PitchSetRingControl.tsx`.
- Checkpoint decisions (2026-12-10): Desk background token tweak dropped from M4 pending human visual review (came from a Dec 3 note: "desk theming tokens - background drawn too light?").
- Behavior:
  - Fix `RhythmRollEditor` time-tool click-off to clear `selectedRange`; stop `NotesPropertiesPanel` `Start` edits from permanently shrinking loop length; make `PropertiesObjectTab` `Start`/`Duration` revert silently on bad typing (`W-148`); wire live playback notes to `PitchRing` `sounding` (green lit dots).
- Acceptance:
  - [x] Named tests cover Rhythm Roll click-off, Start/loop preservation, silent revert, and `PitchRing` live sounding dots.
  - [x] Independent reviewer pass.
- Human checkpoint after: yes (visual check of green Pitch Ring playback)

### M5: Score quick fixes & arc close-out
- Scope: `components/ScorePanel/ScoreObjectBands.tsx`, `components/ScorePanel/ScorePanel.module.css`, `components/ScorePanel/ScoreHeaderPopovers.tsx`, `backlog/workbench.md`.
- Checkpoint decisions (2026-12-10): Hover/lock object highlight above the staff renders as colored start/end corner brackets (`┌` at start, `┐` at end — short vertical ticks + short inward top horizontal beams, no bottom beams, never crossing notes).
- Behavior:
  - Replace full-staff hover/lock `.objectBand` overlay with the open-bottom colored corner brackets (`┌` … `┐`) above the staff.
  - In `ScoreSubsetPopover`, unchecking a Collection clears descendant `customObjectIds` and partial membership renders checkbox `indeterminate`.
  - Delete shipped items from `backlog/workbench.md`; run `corepack yarn check:workbench` ONLY after explicit human permission and record `old/RECEIPTS.polish-etude-2.md`.
- Acceptance:
  - [x] Named Score tests pass + independent reviewer pass.
  - [x] Human approves Score look and grants permission for final `check:workbench` gate + `old/RECEIPTS.polish-etude-2.md`.
- Human checkpoint after: yes (Score look + gate permission)

## Stop-and-ask conditions
- A criterion fails after 2 builder attempts.
- A change is needed outside owned/locked paths or requires touching `src/theme/`.
- Any unspecified look, sound, or musical taste decision.

## Budget
Max 2 builder attempts per milestone (<= 100k–150k tokens per builder run).
