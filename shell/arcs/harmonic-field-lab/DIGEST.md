# DIGEST: Harmonic Field Lab Polish, Hover-Lag Split & Hygiene

## Contracts & shapes
- Pitch (`H-1`): `Note = { m: Monzo | null, c: number }` in `src/lib/harmonic-field/` (`intervals.ts`, `generators.ts` with `customTokens`/`parseCustom`, `shape.ts` with prefix-free case-pair `stepLetter`). Midicents/Hz derived only at edges.
- State (`src/pages/harmonic-field-lab/state/`):
  - `labState.ts` (`~29.8 KiB`): `LabState`, `Tab`, `Action`, pure `labReducer`, `pointerEpoch`.
  - `LabProvider.tsx` (`~14.6 KiB`) & `context.ts` (`~12.0 KiB`): `LabSlowContext` (`useLabSlow()`, `useViz()`) + `LabLiveContext` (`useLiveStore()`, `useLiveSelect()`, `useLive*`, `useIsNote*`).
  - `liveStore.ts` (`~10.6 KiB`, `H-46`): external `LabLiveStore` (`createStore` + `useSyncExternalStore`) holding `hover`, `pin`, `chordHover`, `chordPick`, `chord`, `chordHoverPitches`, `preview`, `sounding`, `soundingMarks`, `soundingGhosts`, `soundingPitches`, `soundingChords`. All 41 production components migrated off `useLab()` onto `useLabSlow()` + granular live selectors (`HarmonicFieldLab.redrawGuard.test.tsx` + `state/renderProbe.ts`).
  - `audio/useLabAudio.ts` (`~41.9 KiB` — over 40 KiB cap: max +1 KiB/commit): audio engine hook + window keyboard handlers (`=`/`+` stash via `sketchPositionalStash`, `getChord()`).
  - `state/chordShelf.ts` & `state/sketchChord.ts`: chord stash (`fromSketch` root rule), positional `tail`, `source.subset`.
- Ring label layout: `src/pages/harmonic-field-lab/state/labelLayout.ts` re-exports `src/components/PitchRing/labelLayout.ts` (shared path — strict circular angular order + 4 shift tiers; `PitchRing.tsx` uses `lanes: 4`).

## Boundaries & cross-page consumers
- Owned paths: `src/pages/harmonic-field-lab/`, `src/lib/harmonic-field/`, `arcs/harmonic-field-lab/`.
- Shared path touched in M3 (lock released `33be3416`): `src/components/PitchRing/` (consumed by `composition-workbench/components/PitchSetRingControl.tsx`).
- Cross-page importers of `src/lib/harmonic-field/`: 11 files in `src/pages/composition-workbench/` (`tuningRows.ts` calls `parseCustom`, `radialRatioModel.ts`, `labHandoff.ts`, `harmonicSolidify.ts`, `transpose.ts`). Keep `src/lib/harmonic-field/` pure TS (no React/DOM).
- File-size cap (`GOVERNANCE-15`): non-test `.ts`/`.tsx` <= 40 KiB (`useLabAudio.ts` / `ChordLibrary.tsx` / `RelativeMenu.tsx` <= +1 KiB/commit).
- Gate (`corepack yarn check:hfl`) runs ONLY at arc end with explicit human permission (`GOVERNANCE-14`).

## Key file map
- Parsing & steps: `src/lib/harmonic-field/generators.ts` (`customTokens`, `parseCustom`), `library.ts` (`generatorKey`), `shape.ts` (`stepLetter`), `state/generate.ts`.
- Stash/Shelf: `audio/useLabAudio.ts`, `state/sketchChord.ts`, `state/labState.ts`, `components/ShelfPanel.tsx`.
- Live split: `state/liveStore.ts`, `state/LabProvider.tsx`, `state/context.ts`, `state/renderProbe.ts`, `HarmonicFieldLab.redrawGuard.test.tsx`.
- Label layout: `src/components/PitchRing/labelLayout.ts`, `src/components/PitchRing/PitchRing.tsx`, `state/labelLayout.test.ts`.

## UI-only pointer
- `shell/UI-RULES.md` (§§1, 3, 6) & `arcs/harmonic-field-lab/UI-CONVENTIONS.md`: theme roles only, M8k `--lab-fs-*` tokens (`typeScale.test.ts`), 1:1 icon grids (`12×12` / `16×16`).
- Communication with human: ASD-STE100 (Simplified Technical English) throughout this arc.
