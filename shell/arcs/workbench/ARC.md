# ARC: Score & Microtonal Notation Panel

## Goal
Add a read-only baseline **Score** dock panel to the Composition Workbench that engraves Arranger clips, custom track/object subsets, and full multi-staff scores using **Bravura (SMuFL)** and **VexFlow 5** in continuous horizontal scroll ("galley view") with a 60 fps rolling playhead and click-to-seek. It supports exact-rational tie splitting, overlapping objects on a track as independent polyphonic voices, range-based auto-inferred + Track-Properties-overridable clefs (including Grand Staff and Percussion), Collection orchestral brackets, project-level Key Signature + project Sagittal microtonal accidentals (`default`, `sagittal-spartan`, `sagittal-13lim`), a score-local "Play shown only" playback filter, velocity-derived dynamics/hairpins, and clean duration snapping with overlap slurs (plus an off-by-default staccato shorthand toggle).

## Parameters
- **Owned paths:** `src/lib/notation/`, `src/pages/composition-workbench/`, `public/fonts/Bravura.woff2`, `arcs/workbench/`.
- **Shared paths it may touch:** `package.json`, `yarn.lock`, `src/lib/pitch-output/`, `src/theme/fonts.css`, `public/THIRD-PARTY-NOTICES.txt`, `shell/ARCHITECTURE.md`, `shell/docs/`.
- **Check command:** `corepack yarn check:workbench` (plus `corepack yarn check:pitch-output` at arc close when `src/lib/pitch-output/` changed). Runs ONLY at the END of the arc with explicit human permission (`GOVERNANCE-14`).
- **Concurrency:** Same checkout and branch. Orchestrator manages shared locks via `node scripts/arc.mjs lock workbench <path> --reason "..."`, commits path-scoped at every milestone end via `node scripts/arc.mjs commit workbench -m "..." --agent <tool>` (adds `Agent:` trailer per `GOVERNANCE-12` and auto-releases clean locks after exit 0), and refreshes `DIGEST.md` when contracts/locks change (`WORKFLOWV2-1`). Uses `W-` `DECISIONS.md` IDs.
- **Confirmed baseline choices (human, 2026-12-08):**
  - Layout: continuous horizontal scroll ("galley view") first; wrapped printed pages deferred.
  - Clip source: Realized output (post-modifiers/loop/stretch/register) by default, with a quick toggle to Raw data-block.
  - Clefs: range-based auto-detection as baseline default, with per-track `Clef` override in Track Properties for instruments notated differently (guitar, double bass, cello, etc.).
  - Font: bundle `vexflow` (v5) and `Bravura.woff2` (OFL 1.1), registered globally in `src/theme/fonts.css` alongside `BravuraText` (after clearing finished `theme-dark-ramp` lock).
  - Key Signature: project-level setting (`CompositionSettings.keySignature`, default `'auto'` from 12-EDO `pitchSet`), standard sharps/flats in key signature + per-note Sagittal accidentals with barline cancellation.
  - Custom subset playback: score-local `"Play shown only"` toggle (filters `RollingScheduler` without altering Mixer Mute/Solo).
  - Overlapping objects on one track: separate engraving voices (Voice 1 stems-up / Voice 2 stems-down on overlapping bars; *divisi* toggle for 3+).
  - Dynamics & articulations: velocity-derived dynamics/hairpins (toggleable); clean duration snapping to nearest complete rhythmic value (`0.95q -> quarter`, `0.45q -> eighth + rest`), legato slurs on overlaps (`>100%`), and an **off-by-default** `"Staccato shorthand"` toggle (Eclectic-style per-note Piano Roll articulation markers deferred to follow-up arc).

## Preconditions
- Archive completed `pitch-output` arc (`node scripts/arc.mjs archive pitch-output exact-pitch-output`) and clear finished `theme-dark-ramp` lock on `src/theme/` (human OK 2026-12-08).
- Setup commit (under `package.json` lock via `arc.mjs lock` / `arc.mjs commit`) updates `check:workbench` to cover `src/lib/notation/**/*.{ts,tsx}` with `--no-error-on-unmatched-pattern` (`oxfmt`/`oxlint`) and `--passWithNoTests` (`vitest`) per `WORKFLOW.md` rule 15. Do not run `check:workbench` during setup (full gate at arc close only, `GOVERNANCE-14`).

## Non-goals
- Direct notation editing (notehead pitch drag, manual slur authoring) or Eclectic-style per-note articulation markers on Piano Roll MIDI notes (logged in `BACKLOG.md` as next step after baseline Score works).
- Wrapped multi-system page layout or MusicXML / MEI / PDF export (enabled by `src/lib/notation/` IR in a follow-up arc).
- Re-theming colors/tokens in `src/theme/` (only registering `Bravura` `@font-face` in `src/theme/fonts.css`), node canvas components, or PianoRoll defaults.

## Milestones
Milestone-end rule (`WORKFLOW.md` rule 4, `GOVERNANCE-13`, `GOVERNANCE-14`): collapse each finished intermediate milestone to 1 line under `### Finished milestones` (no `[x]` ticks, since `.githooks/pre-commit` / `gate-receipt.mjs --check-staged` requires a matching `RECEIPTS.md` gate receipt for any added `[x]`). Tick `[x]` only at arc close with `node scripts/gate-receipt.mjs check:workbench --arc workbench` and staged `RECEIPTS.md`. Every code milestone gets an independent `reviewer` pass (`reviewed by: <tool>` in `PROGRESS.md`; never self-certify `FAIL` per `GOVERNANCE-22`).

### C0: Context scan
- Delegate to `scout` (Retriever, `WORKFLOWV2-2`): read `shell/ARCHITECTURE.md` ("Recipes", "Shared contracts", "Who consumes what"), grep `DECISIONS.md` for newest `W-*` and `PITCHOUTPUT-*` rows, check `BACKLOG.md`, `node scripts/arc.mjs status`, `arcs/LOCKS.md`, and cross-page importers (`ScaleExplorer`). Refresh `arcs/workbench/DIGEST.md`.
- Acceptance: `PROGRESS.md` records C0 scan results (active arcs, locks, relevant decisions/backlog, cross-page importers).
- Human checkpoint after: no

### M1a: Structured Sagittal spelling (`src/lib/pitch-output/`)
- Scope: Under `src/lib/pitch-output/` lock, export structured `spellSpartanPitch`, `spellSagittal13Pitch`, `spellNotationPitch` from `sagittal.ts`/`notation.ts` without changing existing string output.
- Acceptance: `corepack yarn vitest src/lib/pitch-output/notation.test.ts`, `corepack yarn typecheck`, `corepack yarn check:boundaries`, `DECISIONS.md` row (`W-*`), independent `reviewer` `PASS`.
- Human checkpoint after: no

### M1b: Pure notation core (`src/lib/notation/`)
- Scope: Build pure, React/DOM/VexFlow-free `src/lib/notation/` (`types.ts`, `keySignature.ts`, `rhythmSpelling.ts`, `clefInference.ts`, `voiceSeparation.ts`, `expressionInference.ts`, `index.ts`, `README.md`, compatible with `tsconfig.lib.json`) covering Scenarios S1–S8 in `SCENARIOS.score-notation.md`.
- Acceptance: `corepack yarn vitest` on each literal test file (`keySignature.test.ts`, `rhythmSpelling.test.ts`, `clefInference.test.ts`, `voiceSeparation.test.ts`, `expressionInference.test.ts`), `corepack yarn typecheck`, `corepack yarn check:boundaries`, `DECISIONS.md` pure-IR contract (`W-*`), independent `reviewer` `PASS`.
- Human checkpoint after: no

### M2: Pixel-accurate static HTML mock (Score Panel & Track Clef row)
- Scope: Before scene/settings schema work (`WORKFLOW.md` cost rule 2), build `arcs/workbench/MOCK.score-panel.html` strictly obeying `UI-RULES.md` §6 (exact shell theme tokens, `src/ui/` controls, `22px` row/button heights, recessed `wcol_menu` dropdowns, raised `wcol_radio` scope control, `16×16`/`12×12` icons) showing Score header, custom track/object popover, continuous-scroll score viewport, footer pitch inspector, and Track Properties `Clef` row.
- Acceptance: Human approves layout, control placement, and visual hierarchy in browser; checkpoint decision recorded in `ARC.md`.
- Human checkpoint after: yes

### M3a: Track clef & Key Signature schema, validation & settings (Split rule part a)
- Scope: `scene/sceneTypes.ts` (`TrackData.clef`, `validateTrackData`), `scene/SceneEvaluationContext.tsx` (`stripMixFields`), `scene/sceneViews.ts` (`ARRANGER_CUT`, `STRUCTURE_CUT`, mixer cut), `compositionSettings.tsx` (`keySignature`, `sanitizeCompositionSettings`). Orchestrator updates `redrawGuard.page.test.tsx` (`SETTINGS_ROWS` for `keySignature` from confirmed Consumer Check 2; builders never edit `redrawGuard` tables).
- Acceptance: `corepack yarn vitest` on `sceneTypes.test.ts`, `sceneViews.test.ts`, `compositionSettings.test.ts`, `redrawGuard.page.test.tsx`; `corepack yarn typecheck`; `DECISIONS.md` (`W-*`); independent `reviewer` `PASS`.
- Human checkpoint after: no

### M3b: Track clef op, Score playback filter & scene-to-score adapter (Split rule part b)
- Scope: `scene/trackOps.ts` (`setTrackClef`, `duplicateTrack`), `scene/scorePlaybackFilter.ts` (`scorePlaybackFilterStore`, `applyScorePlaybackFilter`), `scene/useScenePlayback.ts` (apply filter to `RollingScheduler` without mutating Mute/Solo), `scene/scoreAdapter.ts` (Realized + Raw + Collection hierarchy → `ScoreDocument`). Orchestrator adds `setTrackClef` zero-redraw assertion to `redrawGuard.page.test.tsx`.
- Acceptance: `corepack yarn vitest` on `trackOps.test.ts`, `scorePlaybackFilter.test.ts` (S9), `scoreAdapter.test.ts`, `redrawGuard.page.test.tsx`; `corepack yarn typecheck`; independent `reviewer` `PASS`.
- Human checkpoint after: no

### M4a: VexFlow 5 + global Bravura.woff2 setup & SVG engraving renderer
- Scope: Under `package.json`, `yarn.lock`, `src/theme/fonts.css`, and `public/THIRD-PARTY-NOTICES.txt` locks: install `vexflow` (v5), add `public/fonts/Bravura.woff2`, register global `Bravura` `@font-face` in `src/theme/fonts.css` alongside `BravuraText`, update notices. Build `components/ScorePanel/bravuraMetrics.ts` and `components/ScorePanel/vexflowRenderer.ts` (custom Sagittal SMuFL glyphs, Collection brackets, Grand Staff braces, multi-voice beams, ties, dynamics/hairpins, overlap slurs / optional staccato shorthand, `timeMap`).
- Acceptance: `corepack yarn vitest src/pages/composition-workbench/components/ScorePanel/vexflowRenderer.test.ts`, `corepack yarn typecheck`, `corepack yarn check:boundaries` (`<= 40 KiB` per file), independent `reviewer` `PASS`.
- Human checkpoint after: no

### M4b: Thin-slice Score Panel & dock registration (`UI-RULES.md` §7)
- Scope: Add `scene/scoreSession.ts` (`hrifa.score-session.v1` via `createPersistedStore` from `src/lib/core/storage.ts`, zero raw `localStorage`), `components/ScorePanel/ScorePanel.tsx` + `ScorePanel.module.css` (selector-only hooks per `W-131`, `data-non-modal-overlay="true"` on custom subset popover, zero raw keydown listeners), register `SCORE_PANEL = 'score'` in `layout/workbenchWorkspaces.ts` + `layout/workbenchPanels.tsx` (`PanelParkGate` + `workbenchPanel`). Orchestrator adds `SCORE_PANEL` to `redrawGuard.page.test.tsx` (`ALL_PANELS`) before committing so pre-commit stays green.
- Thin-slice rule (`UI-RULES.md` §7): STOP for human browser trial (Light/Dark themes, Clip/Custom/Full, overlaps, Sagittal rendering) BEFORE reviewer pass, `DECISIONS.md` look row, or commit.
- Acceptance: Human approves thin slice in browser; `corepack yarn vitest` on `ScorePanel.test.tsx` and `redrawGuard.page.test.tsx`; `corepack yarn typecheck`; `corepack yarn check:boundaries`; independent `reviewer` `PASS`.
- Human checkpoint after: yes

### M4c: 60 fps rolling playhead, Track Clef & Key Signature UI controls
- Scope: Add `components/ScorePanel/useScorePlayhead.ts` (`subscribeFrame` imperative SVG playhead + click-to-seek, `FOUNDATION-2`) and footer pitch inspector; add `Clef` selector in `components/ChannelStripInspector.tsx` (Track tab, non-return); add `Key signature` selector in `components/CompositionSettingsPanel.tsx` (neutral pitch-set/JI copy per `UI-RULES.md` §5).
- Thin-slice rule (`UI-RULES.md` §7): STOP for human browser trial (clef override, key signature, rolling playhead, click-to-seek, "Play shown only") BEFORE reviewer pass or commit.
- Acceptance: Human approves live controls/playhead in browser; `corepack yarn vitest` on `ChannelStripInspector.test.tsx`, `CompositionSettingsPanel.test.tsx`, `ScorePanel.test.tsx`, `redrawGuard.page.test.tsx`; `corepack yarn typecheck`; `corepack yarn check:boundaries`; independent `reviewer` `PASS`.
- Human checkpoint after: yes

### M5: Docs, digest & arc close
- Scope: Update `shell/ARCHITECTURE.md`, `arcs/workbench/DIGEST.md`, `shell/DECISIONS.md`, and affected `shell/docs/` reference page. Verify every milestone has `reviewed by: <tool>` and zero unresolved High/Medium findings (`GOVERNANCE-22`). Ask human permission for end-of-arc gates (`GOVERNANCE-14`), run `node scripts/gate-receipt.mjs check:workbench --arc workbench` (and `corepack yarn check:pitch-output`), tick close checkboxes, commit via `arc.mjs commit`.
- Acceptance:
  - [ ] All code milestones reviewed with `PASS` and logged in `PROGRESS.md`
  - [ ] End-of-arc gate `corepack yarn check:workbench` passes with receipt in `arcs/workbench/RECEIPTS.md` (with human permission)
  - [ ] `corepack yarn check:pitch-output` passes (with human permission)
- Human checkpoint after: yes

## Stop-and-ask conditions
- A criterion cannot be met after 2 builder attempts.
- A change is needed outside Owned/Shared paths.
- VexFlow 5 + `Bravura.woff2` hits a rendering/metrics limitation on Sagittal glyphs that requires switching strategy.
- Any musical engraving rule or UI look decision not specified in `SCENARIOS.score-notation.md`.

## Budget
- Max 2 builder attempts per milestone; then stop and report.
- Per-run builder caps (`WORKFLOW.md` cost rule 7): 60k tokens (30 calls) for look-only single component; 100k tokens (50 calls) for standard single-concern runs; 150k tokens max for `M1b` (`src/lib/notation/` core) or `M4a` (`vexflowRenderer.ts`). Delegate C0 and > 2–3 source reads to `scout`.
