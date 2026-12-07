# ARC: Visual Modifiers & Live Roll Popovers

Source: Human visual-modifier prototyping (`hrifa-visual-modifiers-mock.html`, 2026-12-03) and scope lock (`1A, 2A, 3A`, 2026-12-04).

## Goal
Make clip modifiers and expressive note gestures immediately visible and tactile inside the Note Editor: a calm bottom modifier chain with anchored popovers (reusing the declarative `ModifierControlField` contract), live before/after ghosts and displacement trails with a **Show Output** view toggle, three new musical modifiers (**Harmonic Solidify**, **Strum**, **Finger Jitter**), a contextual **Selection Quick-Bar** for one-shot live-preview Strum and Finger Jitter on selected notes, and a tuning-agnostic **1200-cent Pitch Set Ring** popover.

## Parameters
- Owned paths: `src/pages/composition-workbench/`, its tests, its `ARCHITECTURE.md`, `arcs/workbench/`, `docs/modifiers/`.
- Shared paths it may touch: `src/components/PianoRoll/` (optional `trails` SVG overlay prop in M3 + velocity/roll color linking `W-169`; lock + `DECISIONS.md` row + `check:stage` at close), `src/theme/` (`W-169` Bitwig-vibrant color planes & WCAG track ink; lock + `DECISIONS.md` row), `src/components/PitchRing/` & `src/pages/harmonic-field-lab/` (M5: promote Harmonic Field Lab's `PitchRing` to a shared shell component so Lab and Workbench share one component with zero duplication; locks + `DECISIONS.md` row + `check:hfl` at close), `src/ui/` (only if a shared control needs a tweak; lock first). `DECISIONS.md`/`BACKLOG.md`/`arcs/LOCKS.md` need no lock.
- Check command: `corepack yarn check:workbench` (existing script; run once at arc END with the human's explicit permission, GOVERNANCE-14).
- Concurrency: path-scoped commits per milestone; `DECISIONS.md` ids use `W-`.
- File-size guard (`GOVERNANCE-15`): `NotesEditor.tsx` (~58 KiB) and `noteTransforms.ts` (~63 KiB) are over 40 KiB; all new logic and UI live in new compact companion modules with minimal wiring in existing large files.
- UI rule (`UI-RULES.md`): thin slice first for every visual milestone; human looks and tries before review or commit. Zero invented controls (`W-155`); reuse `ModifierControlField`, `DataBlockMenu`, `ScrubNumber`, `Select`, `Switch`, `MuteButton`, `Button`, `Row`.

## Locked Decisions (Human 2026-12-04)
- **Roll edit vs. output balance (`1A`):** Edit source notes normally as solid bars while viewing live modified output as ghosts (with optional trails), plus a **Show Output** toggle to inspect the modified output solid (read-only) with previous-stage notes as dashed ghosts.
- **Arc scope (`2A`):** Bottom modifier chain + anchored popovers, live ghosts & displacement trails, Harmonic Solidify, Selection Quick-Bar (`Strum...`, `Finger Jitter...`), and 1200-cent Pitch Set Ring popover.
- **Strum & Finger Jitter placement (`3A`):** Both one-shot live-preview Selection Quick-Bar tools (one undo step on selected notes) AND clip-wide modifiers in the chain, sharing one pure math core.

## Preconditions
- `check:workbench` exists and was green prior to this arc (`727d7e0` / `75abf37`). It is NOT run per milestone.

## Non-goals
- Density Cloud and Chance modifiers (deferred to a follow-up arc).
- On-the-fly dark-theme Appearance tuner, Audio/Limiter/Pre-Post sends, and Rhythm-to-Notes drum mapping (tracked separately in `BACKLOG.md`).
- Node-graph canvas work (`components/*Node.tsx`).

## Milestones

### C0: Context scan
- Read `shell/ARCHITECTURE.md` (headings touching `PianoRoll` and `composition-workbench`), `arcs/workbench/DIGEST.md`, `arcs/LOCKS.md`, `BACKLOG.md`, and grep `DECISIONS.md` for `Modifier`, `NotesEditor`, `PianoRoll`, and `Pitch set`. Note cross-arc consumers of `src/components/PianoRoll/`.
- Acceptance:
  - [x] `PROGRESS.md` records scan results (other arcs, locks, relevant decisions/backlog, `PianoRoll` consumers)
- Human checkpoint after: no

### M1: Stage trace, shared Strum/Jitter math & 3 new modifiers: DONE 2026-12-04, W-167, commit `467ee1b` (`traceModifierStack`, `notePerformOps.ts`, `harmonicSolidify.ts`, `strum.ts`, `fingerJitter.ts`, `docs/modifiers/*`; pre-beat offsets, velocity taper 0.8 default, beats/ms unit toggle; reviewed by Carbon PASS)

### M2: Bottom Modifier Chain Strip & Anchored Popovers: DONE 2026-12-04, commit `5492491` (`ModifierChainStrip.tsx`, `ModifierPopover.tsx`, `ModifierChainStrip.module.css`, `ModifierChainStrip.test.tsx`, `NotesEditor.tsx` +2 lines; left-pinned `Add Modifier ▾`, `<KitScope propertySplit>`, Carbon review PASS, human approved "Yes! Onto m3")

### M3: Live Ghosts, Displacement Trails & "Show Output" Toggle: DONE 2026-12-04, W-168, commit `79a56da` (`PianoRollTrails.tsx`, `useModifierRollOverlay.ts`, unified `Preview ▾` popover with `Off | Focus | All` trails, chord strum sweeps, auto-dim, mid-stack `applyModifier` observing mute, view-preserving `carryView` on Apply; human approved, Carbon review fixes verified). Plus `W-169` (`ed21594`), `W-170`/`W-171` (`7247ac6`), and `W-172` Arranger Tools Parity (`8db5a64`, `9a72d3f`, `531595f`).

### M4: Contextual Selection Quick-Bar (`Strum...` & `Humanize...`): DONE 2026-12-05, commit `524290c`
- Acceptance:
  - [x] Thin slice approved by eye/interaction by the human
  - [x] `vitest` passes on new `SelectionQuickBar.test.tsx` (12/12)
  - [x] `corepack yarn typecheck` and `stylelint` pass

### M5: Shared PitchRing Promotion & Unified Pitch Set Ring (A + B + C): DONE 2026-12-06, W-173 / W-174 / GOVERNANCE-22, commits `c6a4d1b`, `7df7eb3`, `8b1c4f2`
- Acceptance:
  - [x] Thin slice approved by eye/interaction by the human (JI ratios + 12-EDO + Dark/Light, and Harmonic Field Lab ring visually unchanged)
  - [x] `vitest` passes on `PitchSetRing.test.tsx` (5/5), `src/components/PitchRing/PitchRing.test.tsx` (8/8), and Harmonic Field Lab ring tests (`LibraryRing.test.tsx`, `HarmonicFieldLab.moderoot.test.tsx`, `ringMarks.test.tsx`)
  - [x] `corepack yarn typecheck` and `stylelint` pass
  - [x] `DECISIONS.md` records `W-173` row for shared `src/components/PitchRing/` promotion (plus `W-174` fullscreen Escape priority & `GOVERNANCE-22` boundary/review guards)

### Close: DONE 2026-12-06
- Gates passed (human-authorized per `GOVERNANCE-14`): `check:workbench` (270/270 files, 3,260 tests passed, 1 skipped, receipt in `RECEIPTS.md`), `check:stage` (23/23 files, 270 tests), `check:foundation` (26/26 files, 985 tests), `check:hfl` (158/158 files, 2,508 tests). `DIGEST.md` refreshed; archived to `old/ARC.visual-modifiers.md` / `old/PROGRESS.visual-modifiers.md`.

## Stop-and-ask conditions
- A criterion cannot be met after 2 builder attempts.
- A change is needed outside owned/shared paths, or a shared path is locked by another arc.
- Any file over 40 KiB (`NotesEditor.tsx`, `noteTransforms.ts`) would exceed the +1 KiB/commit cap.
- Any look, feel, or musical-math ambiguity not settled by the confirmed scenario table.

## Budget
Max 2 builder attempts per milestone. Each builder brief carries an explicit token budget (60k look-only one component, 100k standard single concern, never >150k) and names exact files (cost rules 7–9).
