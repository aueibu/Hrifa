# Harmonic Field Lab Backlog (`[harmonic-field-lab]`)

Actionable items for `src/pages/harmonic-field-lab/` and `src/lib/harmonic-field/`. Grouped by subsystem. Delete items when they ship.

---

## 1. Quick-Win Bugs & UI Polish
- [bug] **`FieldPanel` root chevron placement & direction** — `FieldPanel.tsx:165,275` renders `<RootGlyph />` (`display: block`, right-pointing arrow) after `<Num>{r.ratio}</Num>` inside `<td>`, dropping it below the ratio and pointing away. *(2026-11-15)*
- [bug] **`parseCustom` rejects `700 c` spacing** — `parseInterval` & Pairs/Relative accept `nnn.n c`, but `generators.ts:96` (`parseCustom`) and `generate.ts:181` split on `/[\s,]+/`, splitting `"700 c"` into ratio `700/1` + error `"c"`. *(2026-11-15)*
- [bug] **Right side of Mode grid (`ok/N`) cut off** — `panels.module.css:419` gives `.modeTotalCol` only `2rem` (`1.75rem` after padding), clipping `10/10` and `12/12` in `ModesPanel.tsx`. *(2026-11-15)*
- [bug] **`SketchRow` tiles grow box vertically on large chords** — `panels.module.css:1590` wraps `.sketchNote` tiles with no height cap or scroll, expanding `.sketch` vertically. *(2026-11-15)*
- [bug] **Carry positional `tail` to `=`/`+` hotkey stash & Shelf subtitle** — Click stash and Composites carry `tail`, but `useLabAudio.ts:1064` omits `tail` and `ShelfPanel.tsx:288` does not display `chord.tail`. *(2026-11-15)*
- [bug] **Split mode stash saves tab mode root instead of sketch root** — `labState.ts:809` saves `source.subset.root` from `t.mode` instead of `sk.rootDeg`, so `reloadChord`, `transpose`, and unlinked Split mode ignore the sketch root. *(2026-11-15)*
- [bug] **Ratio numbers on Pitch Ring swap/overlap in dense fields** — `PitchRing/labelLayout.ts` `SHIFTS` can slide labels past neighbors (swapping visual order) and dense fields hit the `crowded: true` overlap fallback. *(2026-11-15)*
- [polish] **Show root markers on mini `KeyRing` rings** — `BigKeyRing` renders `<RingChevron />`, but the small `KeyRing` SVGs in `KeysPanel.tsx:254-272` omit the root marker. *(2026-11-15)*
- [polish] **`KeysPanel` legend glyphs off 1:1 icon grid** — `KeysPanel.tsx:377,383,395,407` use `viewBox="0 0 14 14"`; align to 12×12 or 16×16 per `UI-RULES.md`. *(2026-11-30)*
- [bug] **Raise `HarmonicFieldLab.positional2` timeout** — Still capped at `15_000` ms (below the 20 s default) and risks CI flake on slow GitHub runners. *(2026-12-02)*
- [polish] **Verify Chords font size across DPI / browser zoom** — Migrated to `rem` Mantine tokens (`b117aebd`, `0f9e6850`); verify visually across work vs. home displays. *(2026-11-13)*
- [polish] **`Stack with` from unpinned panel switcher & stack order** — Currently available only between already-pinned panels, and stacking `viz1` places it at the bottom rather than top. *(2026-11-15)*

---

## 2. Performance, Seams & Architecture
- [perf] **Split `LabContext` (slow vs. live hover/sounding) & per-note subscriptions** — `LabProvider` rebuilds one `Lab` object on every hover/sound tick, re-rendering 37 `useLab()` consumers (including 313-row tables). Split slow state (field/subset/templates) from live state (`hover`/`pin`/`sounding`/chord highlight), add tiny `useSyncExternalStore` subscriptions for hot marks, and measure whether high-node views (Modes, Pairs, Field table, Lattices) ever need canvas. *(2026-11-16 / 2026-11-17)*
- [feature] **Workbench integration seams arc (`WORKBENCH-STEERING.md`)** — Extract external `LabStore` with selectors, move `generateField`/`deriveBase`/shelf types into `src/lib/harmonic-field/`, define `PitchContext / Preview / Emit` contracts, and port one low-coupling panel (Shelf or Voicing) as a proof. *(2026-11-15 / 2026-11-18)*
- [debt] **Adopt shared UI kit & shared `ringMarks`** — Move remaining hand-drawn circles (`KeysPanel`, `CompositeRing`, `DissonanceView`, `EdoFitView`, `IsoView`, `NoteMark`, `RoughnessView`, `ShelfPanel`, `.stripGhost`, duplicate `.svgLabel`) onto shared `ringMarks`, and adopt promoted `src/ui/` kit tokens. *(2026-11-14 / 2026-11-17)*
- [debt] **Dead code, `knip.json`, and glossary cleanup** — Remove unused exports (`chosenPattern`, `loadSubsets`/`saveSubsets`, `savedToSnapshot`, `ownerCrumbs`, `canStackWith`, `KeyboardIcon`, `SaveIcon`, `FIFTHS_DEFAULT_GEN`, `templateLabel`, `melakartaDesc`, `modeMatrix`, `MAX_STEP`), retired glossary entries (`scaleTable`, `methodParams`, `chordExact`), `"snapshot"` wording, `ReachView` unreachable `data-outside` CSS, `HarmonicFieldLab.m8g` lint warnings, and refresh stale `WORKBENCH-STEERING.md` line counts. *(2026-11-15 / 2026-11-18)*

---

## 3. Chords, Stash, Composites & Voicing
- [feature] **Voicing modes & inversions panel** — Pure function mapping a pitch set to octave placement, spacing, and inversion, talking only through Preview and Emit seams (resolves root-position vs. field-reduced differences). *(2026-11-15)*
- [feature] **Scoped persistence & File Export/Import** — Associate saved chords & composites with a generator / tab / project, and export/import whole projects, single generators + subsets, folders, or chord shelves as files (also fix multi-tab same-id race). *(2026-11-14 / 2026-11-15)*
- [feature] **Chord shelf timed playback** — Play stashed chords in sequence with BPM, beats per slot, per-slot overrides, and optional routing through the Retuner. *(2026-11-14)*
- [feature] **Play positional family up and down** — Audition every chord in a positional family sequentially up and down from `PositionalGroup`. *(2026-11-15)*
- [feature] **Show repeat ratio needed to unfold a library chord** — When `templateFolds()` detects collapsing octaves (e.g. Bohlen-Pierce), compute and display the repeat ratio needed to realize it cleanly. *(2026-11-15)*
- [feature] **EDO, cents & note-name chords from Scala `chordnam.par`** — Decide whether the ~394 EDO, ~130 cents/ratio, and ~30 note-name chords become aliases of ratio chords or a new banded-cents template kind (`arcs/harmonic-field-lab/old/HANDOFF.edo-chords.md`). *(2026-11-16)*
- [feature] **Composite follow-ups** — Live-linked composite tabs, per-composite repeat chooser, origin-note coloring, wrap-merging across `1197¢ / 0¢` repeat boundary, and either build or drop the unused `selection` composite item kind. *(2026-11-15)*
- [feature] **Library & Linked-melody follow-ups** — Linked-melody visualizer panel showing a chord's source subset on its own ring/strip; header sorting on Field/Pairs tables; click-to-raise-tolerance on not-found library chords; M7b `PresetBrowser` review fixes (`presetTree` lazy build, `lastLoad` auto-dismiss, keyboard-reachable disabled Update reason, form focus trap, refusal UI test); Serum-style modal preset browser with ring & subset previews. *(2026-11-14 / 2026-11-15 / 2026-11-17)*

---

## 4. Modes, Keys, Ring & Help Visualizers
- [feature] **3D JI monzo lattice view (WebGL)** — Plot 3/5/7 monzo exponents in 3D space (chords as triangles/shapes, commas as closing loops, harmonic distance as real distance); needs scenarios for axes, octave folding, and hover/click. *(2026-11-18)*
- [feature] **Unrolled Near & additional Beats visualizations** — Flat chart view of Near (`x = cents`, `y = radius metric`, linked hover) and Beats views beyond the grid (signed bar strip, sawtooth beat curve, register lines, ring arcs, bubble matrix, experimental 3D bar chart; also transient preview for added pitches). *(2026-11-16 / 2026-11-18)*
- [feature] **Better Mode grid visualization & scale-degree symbols** — Show step sizes/intervals on the mode grid, signify chords saved with non-natural roots, replace `"degree n"` with caret/hat scale-degree symbols, and add optional step-size grey gradients in `RingStats` & `TunerStrip` (plus a settings menu audit). *(2026-11-13 / 2026-11-15)*
- [polish] **Rework `All / None / Invert` note-selection controls** — Redesign the note-selection bar under the ring (`SubsetRow.tsx`). *(2026-11-13)*
- [polish] **Global large-ratio overflow primitive** — Replace per-module ratio truncation/wrapping (`ValueList`, `RatioText`) with one shared overflow treatment. *(2026-11-15)*
- [feature] **Unified fixed Help Panel & tooltip polish** — Optional Developer setting switching `LabTooltip` between cursor bubble and one fixed help panel (deciding this first avoids converting the 7 remaining native SVG `<title>` elements); convert remaining plain-string `Hint` shortcut tooltips (`ShelfPanel.tsx:280`) to `keys` tables; add hover target for `Hover and hold 1/4/5`; add `Alt+1..9` & `liveRoughCurve` arrow keys to shortcut entries; tune `LINE_GROUP_MAX`. *(2026-11-16)*
- [feature] **Retuner follow-ups** — `"Follow the active card"` toggle updating ring/strip/keys during retuning; manual pivot by held key (`manualKey`); review live roughness linger timer & `Shape | Pitch` register in Parallel mode. *(2026-11-14 / 2026-11-15)*

---

## 5. Generators, Tuning Math & Scala Tools
- [feature] **Color notation labels & Comma tools** — Kite Guitar Color notation (`Note.m` → prime color word + degree), comma finder (two lattice paths to same note), and multiply an interval by a chosen comma (monzo/color approach). *(2026-11-15 / 2026-11-16)*
- [feature] **Patent val readout in EDO Fit view** — Compute and display the patent val for the active field/EDO (`EdoFitView.tsx`). *(2026-11-15 / 2026-11-16)*
- [feature] **JI Reach: edit/shift a note in a pair & show `avg` column** — Allow shifting one or both notes in a JI Reach pair to eliminate error against a target ratio, and decide whether to display `ReachLine.avg`. *(2026-11-15 / 2026-11-18)*
- [feature] **Pairs content table: sort by error** — Sort all intervals in a subset by signed or absolute error at the vs-JI odd limit. *(2026-11-18)*
- [feature] **Relative pitches follow-ups** — `"Make this note 1/1"` transposition (approved 2026-11-18); optional `"delete notes placed from this note"` toggle (stores parent provenance); prime/odd-limit filter in radial Rings mode (matching Near); mediant/monzo ratio simplification action; 2D table/matrix view for meta-roots & Partch tonality diamonds (`ProductDialog`). *(2026-11-15 / 2026-11-17 / 2026-11-18)*
- [decision] **Merge `Cust` and `Rel` into one mode** — Unify text/Scala custom entry with Ring/Near/Monzo pickers once saved-data rules and `1/1`/repeat semantics are decided. *(2026-11-26)*
- [debt] **Grouping edge cases & Scala `EQUALTEMP/DATA` extras** — Rounding-boundary splits at 0.5¢ in JI step keys; positional `m` count above 120 rows; optional EDO-specific Mandelbaum / chromatic / diatonic stats beyond `ReachView`. *(2026-11-15 / 2026-11-18)*

---

## 6. Exploratory Ideas *(Full Theory Notes in Obsidian `03 Permanent/Hrifa/`)*
- [idea] **Sound World Generator (Pareto Front from a feeling)** — Perceptual axes + diverse Pareto shortlist over generators & subsets (`[[Hrifa - Sound World Generator and Pareto Front]]`). *(2026-11-16)*
- [idea] **Guided scale changes & reverse generator derivation** — Tuning-agnostic "brighter/darker/diatonic/cluster" moves and drag-to-reorder steps (`[[Hrifa - Harmonic Strata, Guided Moves, and Reverse Derivation]]`). *(2026-11-13 / 2026-11-14)*
- [idea] **Pitch ring as waveform / wavetable** — Export/import ring geometry as DAW sampler wavetables (`[[Hrifa - Pitch Ring as Waveform and Wavetable]]`). *(2026-11-15)*
- [idea] **String-length fret / tick placement calculator** — Given a subset and scale length, output exact physical fret/tick positions along a string. *(2026-11-15)*
- [idea] **Molecular lattices & crystal diffraction sonification** — Density clouds, melting/freezing transforms, Debye–Waller & Scherrer controls (`[[Hrifa - Molecular Lattices and Crystal Diffraction]]`). *(2026-11-15)*
