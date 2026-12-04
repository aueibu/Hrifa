# ARC: Visual Modifiers & Live Roll Popovers

Source: Human visual-modifier prototyping (`hrifa-visual-modifiers-mock.html`, 2026-12-03) and scope lock (`1A, 2A, 3A`, 2026-12-04).

## Goal
Make clip modifiers and expressive note gestures immediately visible and tactile inside the Note Editor: a calm bottom modifier chain with anchored popovers (reusing the declarative `ModifierControlField` contract), live before/after ghosts and displacement trails with a **Show Output** view toggle, three new musical modifiers (**Harmonic Solidify**, **Strum**, **Finger Jitter**), a contextual **Selection Quick-Bar** for one-shot live-preview Strum and Finger Jitter on selected notes, and a tuning-agnostic **1200-cent Pitch Set Ring** popover.

## Parameters
- Owned paths: `src/pages/composition-workbench/`, its tests, its `ARCHITECTURE.md`, `arcs/workbench/`, `docs/modifiers/`.
- Shared paths it may touch: `src/components/PianoRoll/` (optional `trails` SVG overlay prop in M3; lock + `DECISIONS.md` row + `check:stage` at close), `src/components/PitchRing/` & `src/pages/harmonic-field-lab/` (M5: promote Harmonic Field Lab's `PitchRing` to a shared shell component so Lab and Workbench share one component with zero duplication; locks + `DECISIONS.md` row + `check:hfl` at close), `src/ui/` (only if a shared control needs a tweak; lock first). `DECISIONS.md`/`BACKLOG.md`/`arcs/LOCKS.md` need no lock.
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
  - [ ] `PROGRESS.md` records scan results (other arcs, locks, relevant decisions/backlog, `PianoRoll` consumers)
- Human checkpoint after: no

### M1: Stage trace, shared Strum/Jitter math & 3 new modifiers (pure, no UI)
- Scope:
  - `scene/modifiers/stack.ts`: add `traceModifierStack` returning per-stage `before`/`after` note packets and origin links (`runModifierStack` unchanged for existing callers).
  - New `notePerformOps.ts`: pure `strumNotes` (direction `up`/`down`/`alternate`, span Q, skew `-1..1`, preserve-end) and `fingerJitterNotes` (deterministic seeded onset spread ms, velocity spread), respecting exact rationals and midicents.
  - New `scene/modifiers/defs/harmonicSolidify.ts` (overtone/utonal mode, anchor harmonic `1..16`, count `2..8`, stride `1..4`, optional strum span & skew), `defs/strum.ts`, `defs/fingerJitter.ts`, registered in `builtins.ts` and documented in `docs/modifiers/`.
  - All 3 declare `ModifierControl[]` (`W-151`); `Strum` and `Finger Jitter` start neutral on add.
- Acceptance:
  - [ ] Confirmed scenario table for Harmonic Solidify, Strum, and Finger Jitter (concrete ratios/notes/onsets)
  - [ ] `vitest` passes on new `stack.trace.test.ts`, `notePerformOps.test.ts`, `harmonicSolidify.test.ts`, plus `controls.test.ts`, `modifierControls.guard.test.ts`, `docs.test.ts`
  - [ ] `corepack yarn typecheck` passes
  - [ ] `DECISIONS.md` records `W-` row for stage trace & new modifiers
- Human checkpoint after: no (confirm scenario table before building)

### M2: Bottom Modifier Chain Strip & Anchored Popovers
- Scope:
  - New `components/ModifierChainStrip.tsx`, `components/ModifierPopover.tsx` (+ CSS module), minimal wiring in `NotesEditor.tsx` (<= +1 KiB).
  - Resolves the active Object for the open Notes data-block via existing scene session / placement helpers.
  - Renders calm bottom chain of clickable modifier chips (name, compact param summary, mute look, drag-to-reorder) + `Add Modifier ▾`. Clicking a chip opens an anchored popover reusing `ModifierControlField`, `DataBlockMenu`, `MuteButton`, `Apply`, and remove — 100% synced with Properties → Modifiers.
- Acceptance:
  - [ ] Thin slice approved by eye/interaction by the human
  - [ ] `vitest` passes on new `ModifierChainStrip.test.tsx` + `modifierControls.guard.test.ts` + `NotesEditor.test.tsx`
  - [ ] `corepack yarn typecheck` and `stylelint` pass
- Human checkpoint after: yes

### M3: Live Ghosts, Displacement Trails & "Show Output" Toggle
- Scope:
  - Shared (lock `src/components/PianoRoll/`): add optional `trails` SVG overlay prop to `PianoRoll` (`PianoRollLayers.tsx`, `PianoRoll.tsx`, `PianoRoll.module.css`) using theme tokens.
  - New `components/useModifierRollOverlay.ts` + header toggles in `NotesEditorHeader.tsx` (**Ghosts**, **Trails**, **Show Output**).
  - Edit Source mode (`1A`): source notes stay editable; live modified output draws as ghosts + curved displacement trails. **Show Output** mode (`1A`): displays final (or inspected popover stage) output solid read-only with previous-stage notes as dashed ghosts + trails.
- Acceptance:
  - [ ] Thin slice approved by eye/interaction by the human (both Dark and Light schemes)
  - [ ] `vitest` passes on new `useModifierRollOverlay.test.ts`, `PianoRoll` trail test, and `NotesEditor.test.tsx`
  - [ ] `DECISIONS.md` records `W-` row for shared `PianoRoll` `trails` prop
- Human checkpoint after: yes

### M4: Contextual Selection Quick-Bar (`Strum...` & `Finger Jitter...`)
- Scope:
  - New `components/SelectionQuickBar.tsx` + CSS, minimal wiring in `NotesEditor.tsx`.
  - Appears near selected notes when 2+ notes are selected (`N selected · Strum... · Finger Jitter... · ×`).
  - Clicking an operator opens an anchored live-preview popover; scrubbing previews displaced notes via ghosts + trails on the roll; **Apply** commits one undo step via `notePerformOps.ts`; **Cancel / Esc** reverts cleanly without dirtying history.
- Acceptance:
  - [ ] Thin slice approved by eye/interaction by the human
  - [ ] `vitest` passes on new `SelectionQuickBar.test.tsx`
  - [ ] `corepack yarn typecheck` and `stylelint` pass
- Human checkpoint after: yes

### M5: Shared PitchRing Promotion & Pitch Set Ring Popover
- Scope:
  - Shared (locks on `src/components/`, `src/pages/harmonic-field-lab/`): promote Harmonic Field Lab's `PitchRing` (`RingStats.tsx` / `ringMarks.tsx`) into `src/components/PitchRing/` so both Harmonic Field Lab and Composition Workbench render the exact same ring component with zero duplication.
  - Workbench-local: new `components/PitchSetRingPopover.tsx` (+ CSS) wrapping the shared `PitchRing` with text entry (`1/1, 9/8, 5/4...`, note names, or cents), quick presets, and click-to-toggle/add pitch dots committing one undo step to the Pitch Set data-block.
  - Opens from the Note Editor header Pitch Set button and from Pitch Set reference slots inside `ModifierPopover`.
- Acceptance:
  - [ ] Thin slice approved by eye/interaction by the human (JI ratios + 12-EDO + Dark/Light, and Harmonic Field Lab ring visually unchanged)
  - [ ] `vitest` passes on new `PitchSetRingPopover.test.tsx`, `src/components/PitchRing/` tests, and Harmonic Field Lab ring tests (`LibraryRing.test.tsx`, `HarmonicFieldLab.moderoot.test.tsx`)
  - [ ] `corepack yarn typecheck` and `stylelint` pass
  - [ ] `DECISIONS.md` records `W-` row for shared `src/components/PitchRing/` promotion
- Human checkpoint after: yes

### Close
- Ask human permission for arc-end gates (`node scripts/gate-receipt.mjs check:workbench --arc workbench`, plus `check:stage` for shared `PianoRoll` and `check:hfl` for shared `PitchRing`), refresh `DIGEST.md` and `docs/`, and archive as `old/ARC.visual-modifiers.md` / `old/PROGRESS.visual-modifiers.md`.

## Stop-and-ask conditions
- A criterion cannot be met after 2 builder attempts.
- A change is needed outside owned/shared paths, or a shared path is locked by another arc.
- Any file over 40 KiB (`NotesEditor.tsx`, `noteTransforms.ts`) would exceed the +1 KiB/commit cap.
- Any look, feel, or musical-math ambiguity not settled by the confirmed scenario table.

## Budget
Max 2 builder attempts per milestone. Each builder brief carries an explicit token budget (60k look-only one component, 100k standard single concern, never >150k) and names exact files (cost rules 7–9).
