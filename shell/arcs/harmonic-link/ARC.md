# ARC: Track 1 — Harmonic Field Lab & Composition Workbench Link

## Goal
Adopt Option 3 (approved 2026-12-13): share Harmonic Field Lab's pure math and three host connectors (`PitchContext`, `Preview`, `Emit`), bring core Harmonic Field editing (generator, Pitch Ring, subset toggles, per-project chord shelf with cross-project & Lab read-only browsing) directly into Composition Workbench as a project-saved DockStage panel, and ship exact microtonal ratios across chord/keyboard edits, Piano Roll prime-limit gutter pills with cent offsets, Full Field active-subset snap-to-key masks, a stash-filtered microtonal Chord Picker, and the unified consonance library (including Hutchinson & Knopoff vs Sethares roughness in HFL). Deep research views stay in standalone HFL for now.

## Parameters
- Owned paths: `arcs/harmonic-link/`, `src/pages/harmonic-field-lab/`, `src/lib/harmonic-field/`, `src/pages/composition-workbench/`, `src/lib/pitch-output/`
- Shared paths it may touch:
  - `package.json` (Setup only: add `check:harmonic-link`; lock via `node scripts/arc.mjs lock` before editing)
  - `src/components/PianoRoll/` (M4, M5: opt-in gutter pills and row snap masks; lock before editing; verify `NotesEditor`, `RhythmRollEditor`, `MelodicizationModule`, `MixerNode`)
  - `src/lib/consonance/` (M7: human approved shared locked access 2026-12-13 while `interval-placement` stays paused; keep `check:interval-placement` green)
  - `ARCHITECTURE.md` (C0 / milestone end updates)
- Check command: `corepack yarn check:harmonic-link` (runs ONLY at arc end with explicit human permission per `GOVERNANCE-14`)
- Concurrency: same checkout/branch; milestone commits via `node scripts/arc.mjs commit harmonic-link -m "..." --agent antigravity` (auto-releases clean locks after exit 0); `DECISIONS.md` prefix `HARMONICLINK`.
- Communication rule (2026-12-13): All replies to the human follow ASD-STE100 (Simplified Technical English).

## Approved decisions (human, 2026-12-13)
- **Plan & consonance access:** 7-milestone Option 3 plan approved; shared locked updates to `src/lib/consonance/` approved while `interval-placement` is paused (all `interval-placement` tests stay green).
- **Chord stash scope (M2, M6):** Per-project chord shelf saved inside each Workbench project, plus read-only browsing of chords in other saved Workbench projects and standalone Harmonic Field Lab (Bitwig-style cross-project browsing, aligned with the planned unified Browser/Preset system).
- **Snap-to-key off-scale rule (M5):** Option A — sideways drag in time keeps off-scale pitch exact; vertical drag snaps to nearest active-subset row; `Shift` bypasses snap.
- **Stash Chord Picker filter (M6):** Option A — filter to active-scale matches by default, with an "All stashed" toggle and source filter (This project / Other projects / Lab).
- **Standalone HFL vs Workbench parity:** Guaranteed mechanically via one pure `src/lib/harmonic-field/` core, shared `<PitchRing>` + `PitchContext`/`Preview`/`Emit` connectors, `check:boundaries`, and automated generator/shelf parity tests in M1–M2.

## Preconditions
- Closed `harmonic-field-lab` (`7f7e307c`) and `workbench` (`e3239efa`) arcs archived into `old/`.
- Unrelated uncommitted edits in `src/theme/*` and `research/expressive-midi/*` stay untouched.

## Non-goals
- Do not modify `src/theme/` tokens or uncommitted `src/theme/*` files (reuse existing `--rx-<hue>-<step>` and `--mark-*` roles).
- Do not port deep HFL research views (Beats, Retuner, Near, Pairs, Modes, Scala tools, full Chord Library) or unify window keyboard registries in this arc.
- Do not add MPE/Web MIDI output, live held-note Tone retuning (`PITCHOUTPUT-2`), Score articulation/export, or new synth engines.
- Do not break `MelodicizationModule`, `MixerNode`, `ScaleExplorer`, or `interval-placement` (`src/lib/interval-placement/`).

## Milestones
Keep each milestone small enough for one builder run (<= 150k tokens); collapse finished milestones to 1 line before committing. Tick `[x]` only with `PROGRESS.md` counts and a passing `RECEIPTS.md` (`GOVERNANCE-13`) or quoted human approval for manual boxes.

### C0: Context scan — done (2026-12-13; 0 conflicting locks, `projects.ts` `includeSettings: false` pitfall noted, cross-page consumers logged, `DIGEST.md` written)

### M1: Shared field/shelf core & `PitchContext` / `Preview` / `Emit` connectors
- Scope: move pure `generateField`, `deriveBase`, and `ShelfChord` / shelf parser types from `src/pages/harmonic-field-lab/state/` into `src/lib/harmonic-field/`; deduplicate `composition-workbench/{tuningRows.ts,labHandoff.ts}`; define pure `PitchContext`, `Preview`, and `Emit` contracts in `src/lib/pitch-output/seams.ts`; wire HFL `LabProvider` to expose all three connectors and migrate `ShelfPanel` onto them as proof with zero visible change; add generator/shelf parity tests.
- Consumer check (required): confirm all HFL and Workbench readers of `generateField`, `deriveBase`, `ShelfChord`, and `labHandoff`.
- Acceptance:
  - [ ] Covering vitest files (`src/lib/harmonic-field/`, `src/lib/pitch-output/`, `ShelfPanel`, `tuningRows`, `labHandoff`) + `typecheck` + `check:boundaries` pass
  - [ ] `DECISIONS.md` rows `HARMONICLINK-1` and `HARMONICLINK-2` appended; independent reviewer `PASS`
- Human checkpoint after: no

### M2: Native Workbench Harmonic Field panel & per-project field/shelf state
- Scope: add sanitized, backward-compatible `harmonicField` + per-project `chordShelf` state to `CompositionSettings` (saved per project) plus pure read-only cross-project & Lab shelf reader over `projects.ts` storage; register `harmonic-field` DockStage panel (`workbenchPanels.tsx`, `workbenchWorkspaces.ts`, `Tools` home, memoized + `ParkGate` + `redrawGuard` clean) reusing shared `<PitchRing>`, M1 generator core, subset toggles, `Preview` audition, and Bitwig-style project/other-projects/Lab chord shelf browser; add `'project-field'` row source in `tuningRows.ts` so Piano Roll updates live.
- Static mock (required before UI build, `WORKFLOW.md` cost rule 2 & `UI-RULES.md` §6): throwaway static HTML wireframe approved before wiring panel UI.
- Consumer check (required): confirm `CompositionSettings`, `projects.ts`, `tuningRows.ts`, `workbenchWorkspaces.ts`, and `redrawGuard.page.test.tsx`.
- Acceptance:
  - [ ] Static mock & thin-slice live trial approved by human; generator/shelf parity test + `redrawGuard.page.test.tsx` + covering tests + `typecheck` pass
  - [ ] `DECISIONS.md` row appended; independent reviewer `PASS`
- Human checkpoint after: yes

### M3: Exact microtonal `Pitch` across chord placement, audition & keyboard edits
- Scope: extend Workbench `chordInput/` (`PlacedNote`, `ChordAnchor`, `ChordInsertRequest`, `placement.ts`, `voicing.ts`, `chordSession.ts`, `ChordAudition.tsx`) to carry, voice, audition (Float64 Hz), and insert exact `Pitch` (`monzo` / `edo` / `cents`) without midicent rounding; update `noteKeyboard.ts` / `notesEdits.ts` / `NotesEditor.tsx` so Up/Down arrow steps follow active `RollRows` and preserve exact `monzo` / `edo`.
- Consumer check (required): confirm `ChordTarget`, `ChordPanelBridge`, `ChordAudition`, `NotesEditor`, and `noteKeyboard`.
- Acceptance:
  - [ ] Scenario tests prove exact `monzo` ratios survive chord preview, Float64 Hz audition, insert, time edits, octave shifts, and tuning-row keyboard steps
  - [ ] Covering tests (`chordInput/*.test.*`, `noteKeyboard.test.ts`, `notesEdits.test.ts`) + `typecheck` pass; independent reviewer `PASS`
- Human checkpoint after: no

### M4: Piano Roll gutter tuning pills & cent-offset toggle
- Scope: move HFL's pure prime-limit wheel color formula (`oddPrimeIndex`, `primeColor`, `FIRST_DOZEN_PRIMES`) into shared pure TS; lock `src/components/PianoRoll/`; replace unlabeled `.rowMarker` dots/shapes in `PianoRollLayers.tsx` / `PianoRoll.module.css` / `rollRows.ts` with numbered color-coded prime-limit pills matching HFL's legend; hide redundant markers on 12-EDO rows (`tuningRows.ts`); add opt-in per-viewer `showCentOffset` toggle (`-14c`, `+2c`) in `noteEditorPreferences.ts` and `NotesEditor.tsx` View controls.
- Acceptance:
  - [ ] Thin-slice live trial approved by human (`UI-RULES.md` §§1, 3, 6); default 12-EDO consumers (`MelodicizationModule`, `MixerNode`) unchanged
  - [ ] Covering `PianoRoll`, `tuningRows`, and `NotesEditor` tests + `typecheck` pass; `DECISIONS.md` row appended; independent reviewer `PASS`
- Human checkpoint after: yes

### M5: Active-subset snap-to-key masks in Piano Roll
- Scope: lock `src/components/PianoRoll/`; add opt-in subset snap-mask hook on `RollRows` / `PianoRoll` and per-viewer `snapToSubset` toggle in `noteEditorPreferences.ts` / `NotesEditor.tsx` so Full Field view keeps non-subset rows visible and dim while magnetizing draw, vertical drag, and keyboard Up/Down steps to active-subset rows (`root` / `subset`); sideways drag in time keeps off-scale pitch exact; `Shift` bypasses snap (`W-90`).
- Acceptance:
  - [ ] Scenarios confirmed and thin-slice live trial approved by human
  - [ ] Covering tests (`rollRows`, `tuningRows`, `noteKeyboard`, `NotesEditor`) + `typecheck` pass; `DECISIONS.md` row appended; independent reviewer `PASS`
- Human checkpoint after: yes

### M6: Stash-filtered microtonal Chord Picker
- Scope: wire project chord shelf + read-only other-projects & Lab shelf (`hrifa.harmonic-field-lab.chordshelf.v1`) into `ChordPicker.tsx`, `ChordPanelBridge.tsx`, and `chordSession.ts`; add Stash view filtered to active-scale matches by default with "All stashed" toggle and source filter (This project / Other projects / Lab), exact `monzo`/cents voicing and transposition onto clicked anchor or selected notes, ghost preview, Float64 Hz audition, and single-undo insert.
- Acceptance:
  - [ ] Scenarios confirmed and thin-slice live trial approved by human
  - [ ] Covering tests (`ChordPicker`, `chordSession`, `ChordPanelBridge`, `labHandoff`) + `typecheck` pass; `DECISIONS.md` row appended; independent reviewer `PASS`
- Human checkpoint after: yes

### M7: Shared consonance library & H&K option in Harmonic Field Lab + arc close
- Scope: lock `src/lib/consonance/` (approved 2026-12-13); unify `{ refHz, cents[] }` bridge and shared validation tests across `src/lib/consonance/` (H&K, Sethares, Stolzenburg, har18, incon) and `src/lib/harmonic-field/` perception scorers (roughness, periodicity, Tenney, harmonic entropy); add opt-in Hutchinson & Knopoff vs Sethares roughness toggle in Harmonic Field Lab; update `ARCHITECTURE.md` and sweep shipped items from `BACKLOG.md` / `backlog/*.md`.
- Acceptance:
  - [ ] Covering tests in `src/lib/consonance/`, `src/lib/harmonic-field/`, and HFL pass; `check:interval-placement` remains green
  - [ ] Human visual/auditory check of H&K vs Sethares in HFL approved
  - [ ] Explicit human permission obtained; end-of-arc `corepack yarn check:harmonic-link` passes and `node scripts/gate-receipt.mjs check:harmonic-link --arc harmonic-link` writes passing `RECEIPTS.md`; independent reviewer `PASS`
- Human checkpoint after: yes

## Stop-and-ask conditions
- A criterion fails after 2 builder attempts.
- A change is needed outside owned/locked paths (including `src/theme/*` or `src/lib/interval-placement/`).
- `tsc --noEmit` fails from uncommitted `src/theme/*` edits (`WORKFLOW.md` rule 14).
- A needed shared path is locked by another arc in `arcs/LOCKS.md`.
- Any file over the 40 KiB cap (`useLabAudio.ts`, `NotesEditor.tsx`, `PianoRoll.tsx`) would exceed +1 KiB in a commit (`GOVERNANCE-15`).
- Any unspecified visual, layout, or musical taste decision.

## Budget
Max 2 builder attempts per milestone; <= 150k tokens per builder run; then stop and report.
