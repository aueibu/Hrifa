# ARC: Harmonic Field Lab Polish, Hover-Lag Split & Hygiene

## Goal
Ship the queued Harmonic Field Lab bug and visual polish fixes, eliminate hover and audio-tick lag by splitting live state out of the slow `LabContext` into a granular `LabLiveStore` (`useSyncExternalStore`), and clean up verified dead code, lint warnings, and stale docs. When done, every quick-win bug in the polish wave is fixed with covering tests, hovering or playing notes no longer re-renders slow tables and panels, and the lab stays fast, clean, and ready for the subsequent Workbench integration seams arc.

## Parameters
- Owned paths: `src/pages/harmonic-field-lab/`, `src/lib/harmonic-field/`, `arcs/harmonic-field-lab/`
- Shared paths it may touch: `src/components/PitchRing/` (M3 only — lock via `node scripts/arc.mjs lock` before editing; run consuming checks before commit)
- Check command: `corepack yarn check:hfl` (legacy `check:hfl` already exists in `package.json` per `WORKFLOW.md` rule 16)
- Concurrency: same checkout/branch; milestone commits via `node scripts/arc.mjs commit harmonic-field-lab -m "..." --agent antigravity` (auto-releases clean locks after exit 0); `DECISIONS.md` prefix `H` (legacy prefix stays; next ID `H-46`).
- Communication rule (human decision 2026-12-13): All conversation with the human in this arc MUST follow ASD-STE100 (Simplified Technical English). Approved plan: 2026-12-13.

## Preconditions
- `check:hfl` exists in `package.json` and is green before M1 (if `tsc --noEmit` is red only from files outside owned + locked paths, stop and report per `WORKFLOW.md` rule 14).
- `git config core.hooksPath` is set to `.githooks`.

## Non-goals
- Full Workbench integration seams (`PitchContext / Preview / Emit` contracts, moving `generateField`/`deriveBase`/shelf types, or porting Shelf/Voicing to Workbench) — saved for the next integration arc.
- Panel stacking (`Stack with` from unpinned panels), `"Make this note 1/1"`, or new musical features (voicing panel, timed shelf playback, 3D lattice).
- Changing `src/theme/` tokens or `src/pages/composition-workbench/` files (except checking Workbench consumers of `parseCustom` and `PitchRing`).

## Milestones
Collapse finished milestones to 1 line before committing. Tick `[x]` only with `PROGRESS.md` counts and a passing `RECEIPTS.md` (`GOVERNANCE-13`) or quoted human approval for manual boxes.

### C0: Context scan — done (2026-12-13, `DIGEST.md` written; active locks: none; cross-page consumers logged in `PROGRESS.md`)

### M1: Parsing, stash & test-hygiene fixes
- Scope: `src/lib/harmonic-field/generators.ts` (`parseCustom` accepting `"700 c"` spacing) + `state/generate.ts`; `audio/useLabAudio.ts` (carry positional `tail` on `=`/`+` hotkey stash — respect 40 KiB cap, <= +1 KiB) + `components/ShelfPanel.tsx` (show `chord.tail` in subtitle); `state/labState.ts` (Split-mode stash saves active sketch root instead of `t.mode`); `HarmonicFieldLab.positional2.test.tsx` (bump timeout `15_000` -> `30_000`).
- Scenarios: confirm `"700 c"` / `"700c"` / comma-separated custom inputs, Shelf subtitle format with `tail`, and Split-mode stash + reload/transpose root behavior before building.
- Acceptance:
  - [ ] Diverging unit/integration tests cover `parseCustom` (`"700 c"`), hotkey stash `tail` + Shelf subtitle, Split-mode stash root, and `positional2` timeout
  - [ ] `corepack yarn typecheck` and literal covering vitest files pass; reviewed
- Human checkpoint after: no

### M2: Visual & panel polish sweep
- Scope: `components/FieldPanel.tsx` + `components/ModeRoot.tsx` + CSS (`RootGlyph` inline before ratio, pointing at ratio); `components/ModesPanel.tsx` + `components/panels.module.css` (`.modeTotalCol` fits `10/10`, `12/12`); `components/SketchRow.tsx` + `panels.module.css` (cap height / scroll on large chords so `.sketch` does not grow vertically); `components/KeysPanel.tsx` (mini `KeyRing` root `<RingChevron />` + align legend SVGs from 14×14 to 12×12 or 16×16).
- Acceptance:
  - [ ] Covering UI tests pass (`FieldPanel`, `ModesPanel`, `SketchRow`, `KeysPanel` tests) and `oxfmt`/`oxlint`/`stylelint` clean on touched files
  - [ ] Human visual check on dev server (including Chords font-size DPI/zoom verification)
- Human checkpoint after: yes

### M3: Pitch Ring dense label layout
- Scope: `src/components/PitchRing/labelLayout.ts` (lock `src/components/PitchRing/` first), `state/labelLayout.test.ts` (and any `PitchRing` tests/consumers).
- Scenarios: tabulate dense-field and adjacent-label ordering cases (e.g., 24-EDO, tight JI clusters) showing angular order preserved and fewer/no overlaps before editing.
- Acceptance:
  - [ ] `layoutLabels` prevents tangential `SHIFTS` from swapping angular order past neighbors and reduces/eliminates dense-field overlaps; all `PitchRing` consumers checked
  - [ ] Human visual check on dense fields on dev server
- Human checkpoint after: yes

### M4a: `LabLiveStore` extraction (slow vs. live state split)
- Scope: new `state/liveStore.ts` (`useSyncExternalStore` external store for `hover`, `pin`, `chordHover`, `chordPick`, `chordHoverPitches`, `preview`, `sounding`, `soundingMarks`, `soundingGhosts`, `soundingPitches`, `soundingChords` + granular selectors `useNoteLive`, `useLiveHover`, `useLivePin`, `useLiveSounding`, `useLiveChord`, `useLivePreview`); update `state/labState.ts`, `state/LabProvider.tsx`, `state/context.ts`, `audio/useLabAudio.ts` (<= +1 KiB) so live ticks do not change slow `LabContext` identity.
- Acceptance:
  - [ ] Unit tests cover `LabLiveStore` subscriptions, reset on tab/field change, and frozen mode
  - [ ] Existing provider/audio tests pass with no behavior regression; `H-46` appended to `DECISIONS.md`
- Human checkpoint after: no

### M4b: Migrate hot consumers & redraw-guard verification
- Scope: migrate high-node views and hot marks (`FieldPanel`, `ModesPanel`, `PairsPanel`, `ChordsPanel`, `KeysPanel`, `TunerStrip`, `RingStats`, `ShelfPanel`, `NoteMark`, lattices, `RoughnessView`, `DissonanceView`, `IsoView`, `EdoFitView`, `KeyboardDock`) to read slow state from `useLab()` and live state from `LabLiveStore` selectors; add redraw-guard test.
- Acceptance:
  - [ ] Redraw-guard test proves hovering/sounding a note does NOT re-render slow panels/tables and only updates subscribed hot marks
  - [ ] Human trial on dev server confirms smooth hover/play feel
- Human checkpoint after: yes

### M5: Dead-code, lint & doc hygiene + arc close
- Scope: remove verified dead code (`ReachView` unreachable `data-outside` CSS, any confirmed unused exports in `persist.ts`/HFL, `HarmonicFieldLab.m8g` lint warnings, stale `"snapshot"` wording, `WORKBENCH-STEERING.md` line counts); update `src/pages/harmonic-field-lab/ARCHITECTURE.md` and `DIGEST.md`; delete shipped items from `backlog/harmonic-field-lab.md` and `BACKLOG.md`.
- Acceptance:
  - [ ] Explicit human permission obtained; `corepack yarn check:hfl` passes and `node scripts/gate-receipt.mjs check:hfl --arc harmonic-field-lab` writes passing `RECEIPTS.md`
- Human checkpoint after: yes

## Stop-and-ask conditions
- A criterion fails after 2 builder attempts.
- A change is needed outside owned/locked paths or `ARCHITECTURE.md` contracts (or `useLabAudio.ts` would exceed +1 KiB in a commit).
- `src/components/PitchRing/` is locked by another arc in `arcs/LOCKS.md`.
- Any unspecified visual, layout, or musical taste decision.

## Budget
Max 2 builder attempts per milestone; then stop and report.
