# DIGEST: Track 1 — Harmonic Field Lab & Composition Workbench Link

## Contracts & shapes
- **Canonical Pitch (`W-87`..`W-89`, `src/lib/pitch-output/pitch.ts`):** `Pitch = MonzoPitch | EdoPitch | CentsPitch` (`0 = C4 = 1/1`, `REF_HZ_C4` audio-edge only). `NoteEventValue.pitches`, `PerformanceEventBase.pitch`, and `ChannelEvent.pitch` already carry `Pitch`.
- **HFL Pitch (`H-1`, `src/lib/harmonic-field/`):** `Note = { m: Monzo | null, c: number }`. Pure TS (`tsconfig.lib.json`: zero React/DOM/pages imports). Owns `generateField.ts` (`generateField`, `parseLabTabSnapshot`, `genSpecFromTabSnap`), `deriveBase.ts` (`deriveBase`, `DerivedBase`), and `chordShelf.ts` (`ShelfChord`, `chordPitchesFor`, `parseChordShelfJson`, `sanitizePitch`).
- **Three Connectors (`HARMONICLINK-2`, `src/lib/pitch-output/seams.ts`):** Pure TS `PitchContext`, `PreviewConnector` (`play`, `stop`, `setHover`, target-guarded `clearHover`, `hold`), `EmitConnector` (`emitChord`, `emitPitchSet`), `noteToPitch`, `pitchToNote`. Implemented in HFL `LabProvider` via `useLabSeams()` (`ShelfPanel` migrated).
- **Per-project Workbench Field & Shelf (M2):** Store under `hrifa.composition-workbench.` prefix in dedicated keys (NOT inside `settingsStorageKey`, which `projects.ts:82` skips when `includeSettings: false`), so projects always save/restore their field and chord shelf and `deskStore.ts` IndexedDB projects expose read-only cross-project chord browsing (Bitwig-style) alongside read-only `hrifa.harmonic-field-lab.chordshelf.v1`.
- **PianoRoll (`W-90`..`W-94`, `src/components/PianoRoll/`):** Opt-in `rows?: RollRows` (`rollRows.ts`), `PianoRollLayers.tsx` (`KeyboardLayer`), `PianoRoll.module.css`. Defaults (`DEFAULT_12EDO_ROWS`) must stay unchanged for `MelodicizationModule` and `MixerNode`.
- **Consonance (`INTERVALPLACEMENT-2`..`4`, `src/lib/consonance/`):** `{ refHz, cents[] }` voicing, H&K (default) + Sethares interference, Stolzenburg periodicity, Harrison & Pearce harmonicity (`pitch-class`/`pitch`), `inconComposite`, Bowling/JL12 validation data.

## Boundaries & cross-page consumers
- **Owned paths:** `arcs/harmonic-link/`, `src/pages/harmonic-field-lab/`, `src/lib/harmonic-field/`, `src/pages/composition-workbench/`, `src/lib/pitch-output/`.
- **Shared paths (MUST lock before editing via `node scripts/arc.mjs lock`):** `package.json` (Setup), `src/components/PianoRoll/` (M4, M5), `src/lib/consonance/` (M7; approved 2026-12-13 while `interval-placement` paused — must keep `check:interval-placement` green).
- **Untouched dirty workspace files:** Never touch `src/theme/*` or `research/expressive-midi/*`.
- **Cross-page consumers:**
  - `src/lib/harmonic-field/`: imported by `harmonic-field-lab/*`, 11 `composition-workbench/*` files (`tuningRows.ts`, `radialRatioModel.ts`, `labHandoff.ts`, `harmonicSolidify.ts`, `transpose.ts`), and `interval-placement/psychoacousticsV2.ts`.
  - `src/components/PianoRoll/`: `NotesEditor`, `RhythmRollEditor`, `MelodicizationModule`, `MixerNode`.
  - `src/components/PitchRing/`: shared by `harmonic-field-lab` and `composition-workbench/components/PitchSetRingControl.tsx`.
  - `src/lib/consonance/`: `src/lib/interval-placement/*` (`catalog.ts`, `measures.ts`, `transposition.ts`).
- **40 KiB non-test cap (`GOVERNANCE-15`):** Over-cap files (`useLabAudio.ts`, `NotesEditor.tsx`, `PianoRoll.tsx`, `ChordPicker.tsx`, etc.) allow at most `+1 KiB`/commit; extract helpers into small modules.
- **Gate (`corepack yarn check:harmonic-link`):** Runs ONLY at arc end with explicit human permission (`GOVERNANCE-14`).

## Key file map
- **M1 (Seams):** `src/pages/harmonic-field-lab/state/{generate.ts,derive.ts,chordShelf.ts,LabProvider.tsx,context.ts}`, `src/pages/harmonic-field-lab/components/ShelfPanel.tsx`, `src/lib/harmonic-field/`, `src/lib/pitch-output/seams.ts`, `src/pages/composition-workbench/{tuningRows.ts,labHandoff.ts}`.
- **M2 (WB Harmonic Field panel):** `src/pages/composition-workbench/{projects.ts,deskStore.ts,stateKeys.ts}`, `layout/{workbenchPanels.tsx,workbenchWorkspaces.ts}`, `components/PitchSetRingControl.tsx`, `tuningRows.ts`, `redrawGuard.page.test.tsx`.
- **M3 (Exact Pitch):** `src/pages/composition-workbench/chordInput/{placement.ts,voicing.ts,chordSession.ts,ChordAudition.tsx}`, `noteKeyboard.ts`, `notesEdits.ts`, `NotesEditor.tsx`.
- **M4–M5 (Piano Roll pills & snap mask):** `src/pages/harmonic-field-lab/state/intervalColor.ts`, `src/components/PianoRoll/{rollRows.ts,PianoRollLayers.tsx,PianoRoll.tsx,PianoRoll.module.css}`, `src/pages/composition-workbench/{tuningRows.ts,noteEditorPreferences.ts,NotesEditor.tsx}`.
- **M6 (Stash Chord Picker):** `src/pages/composition-workbench/chordInput/{ChordPicker.tsx,ChordPanelBridge.tsx,chordSession.ts,chords.ts}`.
- **M7 (Consonance):** `src/lib/consonance/*`, `src/lib/harmonic-field/{scorers.ts,scorersMore.ts,liveRoughness.ts,visual.ts,harmonicEntropy.ts}`, `src/pages/harmonic-field-lab/components/{RoughnessView.tsx,DissonanceView.tsx}`.

## UI-only pointer
- Read `shell/UI-RULES.md` (§§1, 3, 5, 6, 7): Blender 2-tier widget surfaces (`--input-bg` vs `--panel-slot`), `ScrubNumber` (never `NumberInput`), 1:1 `16×16`/`12×12` icons, theme roles only (zero hex), calm fixed-width numeric slots, static HTML mock before M2 panel build, thin-slice human check before polishing UI.
- All replies to the human use ASD-STE100 (Simplified Technical English).
