# DIGEST: Harmonic Field Lab Polish, Hover-Lag Split & Hygiene

## Contracts & shapes
- Pitch (`H-1`): `Note = { m: Monzo | null, c: number }` in `src/lib/harmonic-field/` (`intervals.ts`, `generators.ts`). Midicents/Hz derived only at edges.
- State (`src/pages/harmonic-field-lab/state/`):
  - `labState.ts` (`29.6 KiB`): `LabState`, `Tab`, `Action`, pure `labReducer`.
  - `LabProvider.tsx` (`13.2 KiB`) & `context.ts` (`12.1 KiB`): `Lab` context value, `useLab()`, `useViz()`.
  - `audio/useLabAudio.ts` (`42.0 KiB` — over 40 KiB cap: max +1 KiB/commit): audio engine hook + window keyboard handlers (`=`/`+` stash at line 1052).
  - `state/chordShelf.ts` & `state/sketchChord.ts`: chord stash, positional `tail`, `source.subset`.
  - `state/liveStore.ts` (`H-46`): external `LabLiveStore` (`createStore` + `useSyncExternalStore`) holding `hover`, `pin`, `chordHover`, `chordPick`, `chord`, `chordHoverPitches`, `preview`, `sounding`, `soundingMarks`, `soundingGhosts`, `soundingPitches`, `soundingChords`. `LabSlowContext` (`useLabSlow()`) stays referentially stable across live ticks; granular hooks in `state/context.ts` & `components/ui.tsx`: `useLabSlow`, `useLiveStore`, `useLiveSelect`, `useLiveHover`, `useLivePin`, `useLiveChord`, `useLiveChordPicked`, `useLiveChordHoverPitches`, `useLivePreview`, `useLiveSounding`, `useLiveSoundingMarks`, `useLiveSoundingGhosts`, `useLiveSoundingPitches`, `useLiveSoundingChords`, `useLiveSelected`, `useIsNoteHovered`, `useIsNotePinned`, `useIsNoteSounding`, `useIsNoteChord`. `useLab()` remains backwards-compatible for unmigrated components.
- Ring label layout: `src/pages/harmonic-field-lab/state/labelLayout.ts` re-exports `src/components/PitchRing/labelLayout.ts` (shared path — lock `src/components/PitchRing/` before M3).

## Boundaries & cross-page consumers
- Owned paths: `src/pages/harmonic-field-lab/`, `src/lib/harmonic-field/`, `arcs/harmonic-field-lab/`.
- Shared path (M3 only): `src/components/PitchRing/` (consumed by `composition-workbench/components/PitchSetRingControl.tsx`).
- Cross-page importers of `src/lib/harmonic-field/`: 11 files in `src/pages/composition-workbench/` (`tuningRows.ts` calls `parseCustom`, `radialRatioModel.ts`, `labHandoff.ts`, `harmonicSolidify.ts`, `transpose.ts`). Keep `src/lib/harmonic-field/` pure TS (no React/DOM) and backwards-compatible.
- No active locks in `arcs/LOCKS.md`; active sibling arcs: `interval-placement` (M3), `ratio-rhythm` (M3).
- File-size cap (`GOVERNANCE-15`): non-test `.ts`/`.tsx` <= 40 KiB (`useLabAudio.ts` already 42 KiB: <= +1 KiB/commit).
- Checks: run ONLY literal covering test files (`corepack yarn vitest <file>`) + `corepack yarn typecheck` once per builder run; never barrels (`index.ts`, `texts.ts`, `ui.tsx`, `labState.ts`, `src/lib/harmonic-field/*`); never run `check:hfl` until arc end with human permission (`GOVERNANCE-14`, `GOVERNANCE-19`). Format/lint touched files with `oxfmt -c oxfmt.config.mjs --check <files>` and `oxlint -c oxlint.config.mjs <files>` (never `--write` / `--fix`).

## Key file map
- Parsing: `src/lib/harmonic-field/generators.ts` (`parseCustom`), `state/generate.ts`.
- Stash/Shelf: `audio/useLabAudio.ts:1052`, `state/labState.ts:806`, `components/ShelfPanel.tsx:285`, `state/stashTail.test.ts`.
- Visual polish (M2): `components/FieldPanel.tsx`, `components/ModeRoot.tsx`, `components/ModesPanel.tsx`, `components/SketchRow.tsx`, `components/KeysPanel.tsx`, `components/panels.module.css`, `components/lab.module.css`.
- Label layout (M3): `src/components/PitchRing/labelLayout.ts`, `state/labelLayout.test.ts`, `src/components/PitchRing/PitchRing.test.tsx`.
- Live split (M4): `state/LabProvider.tsx`, `state/labState.ts`, `state/context.ts`, `state/liveStore.ts` (new), `components/ui.tsx`, `components/NoteMark.tsx`, high-node panels.
- Positional timeout: `HarmonicFieldLab.positional2.test.tsx:8`.

## UI-only pointer
- Read `shell/UI-RULES.md` (§§1, 3, 6) and `arcs/harmonic-field-lab/UI-CONVENTIONS.md` before UI edits.
- Theme roles only (no hex; `H-2`–`H-4`); M8k type scale tokens only (`typeScale.test.ts` enforces `--lab-fs-*`); 1:1 icon grid (`12×12` or `16×16`).
- Communication with human: ASD-STE100 (Simplified Technical English) throughout this arc.
