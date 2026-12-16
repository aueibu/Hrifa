# ARC: Onfinthes — Arc 1 (Playable Interactive Workbench Slice)

## Goal
Turn `/onfinthes` into a genuinely playable, audible, persisted Hrifa studio instrument right away—connecting the hardened Arc 0 engine to Hrifa's shared audio host, the interactive 3×3 Number Square + Top-Center Seat swap, Family lens soloing, the Mock #39 5-Line Geometric Fan + 3-Row Voice Motion Ledger (zero gating across Harmonic / Klangfarben / Rhythmic), an inline `<svg>` X × Y Transition Plot, and a spacious lower-1/3 Walk & Spectral Timeline dock—so the instrument can be played and critiqued live before adding the 42 Stone's Throw materials and multi-lane extras.

## Parameters
- Owned paths: `arcs/onfinthes/`, `src/lib/onfinthes/`, `src/pages/onfinthes/`
- Shared paths it may touch: `src/lib/audio/` (M1); `src/theme/`, `src/Router.tsx`, `scripts/check-boundaries.mjs`, `scripts/density-guard.mjs`, `scripts/density-baseline.json`, `.stylelintrc.json`, `src/lib/core/boundaries.test.ts` (M3 density lock-down, `GOVERNANCE-23`, locked via `node scripts/arc.mjs lock`)
- Check command: `corepack yarn check:onfinthes`
- Concurrency: same checkout/branch; milestone commits via `node scripts/arc.mjs commit onfinthes -m "..." --agent antigravity`; `DECISIONS.md` prefix: `ONFINTHES`.

## Preconditions
- Arc 0 closed with passing gate receipt (`e3e73bf5`, `arcs/onfinthes/old/RECEIPTS.arc0-engine-port.md`) and archived into `arcs/onfinthes/old/`.

## Non-goals (deferred until after playable slice trial)
- 42 Stone's Throw materials roster & Custom Material tuner (Arc 2, once core interaction is validated).
- Light Calibration drawer sliders, World Walk Map graph tab, 3-lane parallel Sound-Object & offline `.wav` bounce, and 20-step guided tour (Arc 2–3).
- Zero mythology/lore, zero 12-EDO quantization, audio strictly off on load.

## Milestones
Checkbox rule (`GOVERNANCE-8`, `GOVERNANCE-13`): tick `[x]` only with a passing gate receipt in `RECEIPTS.md` (or quoted human approval for manual boxes).

### M1: Shared audio engine (`onfinthesAudio.ts`) & persisted session store (`hrifa.onfinthes.v1`)
- Scope: Lock `src/lib/audio/`. Create `src/lib/audio/onfinthesAudio.ts` + `onfinthesAudio.test.ts` (using `sharedAudioContextHost` + `safeParam`, zero raw `AudioContext`) and `src/pages/onfinthes/onfinthesStore.ts` + `onfinthesStore.test.ts` (using `createPersistedStore('hrifa.onfinthes.v1', ...)`, zero raw `localStorage`).
- Audio (strictly off on load; drone resets off on reload): live Ambient Chamber Drone with smooth parameter ramping (`droneHz * droneRatio`, `temperature`, `luminosity`, `pulsePerBar`, `gain`), `auditionCell`, category-specific `auditionBridge` (Harmonic hinge-sustain, Klangfarben freeze-pitch overtone crossfade, Rhythmic 2-bar gated pulse), walk-sequence playback, and instant `stopAll()`.
- Store: active cell, cell inventory (6 starters + walked chords), walk lane steps, chamber settings, active Top-Center Seat, active table (`harmonic` | `klangfarben` | `rhythmic`), active Light/Family lens (`combined` or soloed Voice/Mother/Sister/Daughter), previous trio key (non-backtracking), and visited world keys.
- Acceptance:
  - [ ] `onfinthesAudio.test.ts` & `onfinthesStore.test.ts` pass (verifying drone starts off, ratio-scaled drone pitch, walk history & lens soloing without hiding bridges, persistence round-trip).
  - [ ] `typecheck`, `check-boundaries` (zero raw `AudioContext` / Web Audio outside `src/lib/audio/`, zero raw `localStorage`), file-scoped `oxfmt`/`oxlint` pass; `ONFINTHES-4` logged in `DECISIONS.md`.
- Human checkpoint after: no

### M2: Playable interactive workbench UI (Mock #39 layout + lower-1/3 Walk/Spectral dock)
- Checkpoint decisions (human, 2026-12-15): (1) Other canonical `THEMING.md` mark/tint colors may be used ONLY when justified and encoding distinct information beyond neutral/Orange/Cyan (e.g., distinct Spectral Timeline layer tracks like Voices/Partials/f0/Centroid/Drone, or violet upper-partial pivot diamonds); (2) Use the user's Spectral Timeline screenshot as the layout guide for the lower-1/3 timeline dock (header with toggleable layer pills + Play/Stop/Clear/Hide, spacious `--panel-well` with `--grid` octave/time grid, uncramped horizontal tracks, compact hint/status bar).
- Scope: `src/pages/onfinthes/` modular components + CSS modules (every non-test file <= 40 KiB, `THEMING.md` studio tiers, `UI-RULES.md` §§1, 3, 6, `src/ui/` controls only — zero hand-made control violations, zero raw hex, zero lines over square numerals, exact signed cents `+217¢` / `−173¢` / `0¢` in Orange / Cyan / Neutral, Studio Petrol UI-only, justified canonical `STUDIO_MARKS` for distinct data layers):
  - **Topbar + Chamber Strip**: `Onfinthes`, `Drone` toggle, `Anchor Hz`, `Anchor Ratio`, `Temperature`, `Luminosity`, `Room Pulse`, `Stop`, `.scl`/`.mid`/`.md` export triggers, `ColorSchemeToggle`.
  - **Upper ~2/3 Stage (3-column fit-to-window with internal scroll)**:
    - *Left*: Cell Inventory with live Pitch-Compass SVGs (click to load/audition).
    - *Center*: Interactive 3×3 Number Square (click top-row cells to swap Top-Center Seat `(0,1)`, hover dimming + signed cents), clickable Family lens bar (`Voices`/`Mothers`/`Sisters`/`Daughters` + `Combined Light` reset), 3-row **Voice Motion & Timbre Ledger**, **5-Line Geometric Fan** adapting across `Harmonic | Klangfarben | Rhythmic` tabs (zero hidden gating), and chord-level moves underneath (`Preview` + `Walk`).
    - *Right*: Per-voice Inspector (ratio, octave, spectrum `Harmonic`/`Wood`/`Metallic`/`Pure`, gain, held) + **inline `<svg>` X × Y Transition Plot** (`0–1200¢` / `Hz + Partials`, `±100/200/400¢` bands, Orange/Cyan displacement stems).
  - **Lower ~1/3 Dock (spacious, collapsible)**: Walk Sequence & Spectral Timeline showing walked chords and sounding partials clearly without cramping (`Play`/`Stop`/`Clear`/click step to audition or jump).
- Acceptance:
  - [ ] `OnfinthesPage.test.tsx` proves interactive Top-Center Seat swap, Family lens soloing (re-orders without hiding bridges), walking `4:5:7 → 12:17:19 → 15:16:17`, tab switching (`Harmonic`/`Klangfarben`/`Rhythmic`), and inline SVG X/Y plot rendering.
  - [ ] `typecheck`, `check-boundaries`, file-scoped `oxfmt`/`oxlint`, and `stylelint` pass.
- Human checkpoint after: yes (live browser trial of `/onfinthes` — verify layout, lower-1/3 timeline roominess, interaction feel, and sound before closing Arc 1 or adding Stone's Throw materials).

### M3: Mandatory route density & static adherence lock-down (`GOVERNANCE-23`)
- Scope: Commit `src/theme/` 3-tier density scale + Deep Subtle Warm dark ramp + pure SVG/Canvas helpers (`densityFontPx`, `densityCanvasFont`, `<DensityScope>`); require typed `DensityMode` on all 15 routes in `src/Router.tsx`; add static pre-commit density/typography guards (`scripts/density-guard.mjs`, `scripts/density-baseline.json`, `scripts/check-boundaries.mjs`, `.stylelintrc.json`) with frozen down-only ratchets for legacy files and hard zero on Onfinthes and all new files; migrate `src/pages/onfinthes/` CSS & SVG labels 100% onto `--type-*` / `densityFontPx`.
- Acceptance:
  - [ ] `theme.test.ts`, `boundaries.test.ts` (with positive & negative fixtures for route density, `size="xs"`, SVG `fontSize=`, inline `fontSize:`, Canvas `.font =`, and CSS `font-size:`), and `OnfinthesPage.test.tsx` pass.
  - [ ] `typecheck`, `check:boundaries`, `stylelint`, and file-scoped `oxfmt`/`oxlint` pass with zero violations (`GOVERNANCE-23`).
- Human checkpoint after: yes (confirm `/onfinthes` live + permission for end-of-arc gate `check:onfinthes`).

## Stop-and-ask conditions
- A criterion fails after 2 builder attempts.
- Any shared path outside `src/lib/audio/` is needed or locked by another arc.
- Any unspecified look, sound, or musical taste decision.

## Budget
Max 2 builder attempts per milestone (100k tokens for M1, 150k for M2 split cleanly into modular components); then stop and report.
