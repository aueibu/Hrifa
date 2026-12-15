# DIGEST: Onfinthes — Arc 0 (Scaffold & Pure Engine Port)

## Contracts & shapes
- **Pure Engine (`src/lib/onfinthes/`, `tsconfig.lib.json`, `ONFINTHES-1`):** Zero React, DOM, `src/pages/`, or Web Audio imports; zero `any` or `!`; strict TS. Frozen read-only JS reference at `C:/Data Files/Projects/Music-Tools-Hub/applets/onfinthes/`.
- **Mandatory Shell Math Reuse (no duplication):**
  - `setharesPair` (`../consonance/interference`) for ALL Plomp–Levelt/Sethares roughness & Temperature clash calculations.
  - `encodeWavPcm` (`../audio/wavEncoder`) for 16-bit stereo WAV PCM encoding (`bitDepth = 16`, `{ dither: false, normalize: false }`).
  - `REF_HZ_C4` (`../pitch-output/monzo`).
- **Hard Invariants:** Pure Layer-1 instrument only (only generation labels `Voices`, `Mothers`, `Sisters`, `Daughters` beside plain descriptions; zero lore/mythology); zero 12-EDO quantization anywhere (pitches, partials, `.scl`, `.mid`); audio starts strictly off; **Freedom invariant** (Light/Family/Chamber settings only change ordering, never available bridge IDs).
- **Named Listening Thresholds:** `PIVOT_TOLERANCE_CENTS = 18`, `DRONE_TOLERANCE_CENTS = 20`, `LANDING_WINDOW_CENTS = 35`, `WIDE_MOTION_CENTS = 240`, `MAX_CONJUGATE_ATTACKS = 32`, `WORLD_SIZE_CAP = 2000`.
- **Exact *One Round* Benchmarks (all 12 ported & passing in `src/lib/onfinthes/*.test.ts`):**
  - Seed: `4:5:7` (`rootHz = 220`, `spectra = ['metallic', 'harmonic', 'harmonic']`, `pulse = [1, 1, 1, 1]`), Chamber: `droneHz = 220` (`1/1`), `luminosity = 0.7`, `temperature = 0`, `pulsePerBar = 2`.
  - Squares: `4:5:7` → `12 21 15 / 19 16 13 / 17 11 20` (sum `48`); `4:5:6` → Lo Shu; `3:4:5` doubles ×2. Worlds: `11 / 32 / 121 / 491` (cap `2,000`).
  - Light `T=0` → `19` (`12:17:19`), all harmonic → `16`, Temp sweep `0→19, 0.2→16, 0.5/1.0→13`, Family Agreed → `19`, Contested → `16`; step `12:17:19` → `15:16:17` (`12:15:21` retained).

## Boundaries & shared locks
- **Owned paths:** `arcs/onfinthes/`, `src/lib/onfinthes/`, `src/pages/onfinthes/`.
- **Shared paths (MUST lock via `node scripts/arc.mjs lock` before editing):** `package.json` (setup done), `src/pages/Onfinthes.page.tsx`, `src/Router.tsx`, `src/data/applets.ts` (M3).
- **Untouched dirty workspace files:** Never edit `src/theme/*`, `arcs/harmonic-link/*`, or `research/expressive-midi/*`.
- **Shell guards (`FOUNDATION-1`–`8`, `GOVERNANCE-15`):** 40 KiB cap per non-test `.ts`/`.tsx` file (`bridges.ts` is 37.8 KiB — split by table in Arc 3 before adding features); zero cross-page imports; zero raw `AudioContext`/Web Audio nodes outside `src/lib/audio/`; zero raw `localStorage` (`createPersistedStore`), `requestAnimationFrame` (`subscribeFrame`), or global `keydown` (`commandRouter`).
- **Gate (`corepack yarn check:onfinthes`):** Runs ONLY at arc end with explicit human permission (`GOVERNANCE-14`). Builders run only literal covering `npx vitest run <file>` + `npm run typecheck` + file-scoped `oxfmt`/`oxlint` + `stylelint`.

## Key file map
- **M1–M2 (done):** `src/lib/onfinthes/{types,spectralCore,square,suggest,bridges,bridgeSolver,exports,compassGeometry,index}.ts` + 6 colocated `*.test.ts` (25/25 passing).
- **M3:** `src/pages/Onfinthes.page.tsx`, `src/pages/onfinthes/{OnfinthesPage.tsx,OnfinthesPage.module.css,OnfinthesPage.test.tsx,ARCHITECTURE.md}`, `src/Router.tsx`, `src/data/applets.ts` (follow `AffineFocus.page.tsx` lazy-route pattern).
- **Future Arcs (not in Arc 0):** Arc 1 (42 Stone's Throw materials + Custom tuner + `src/lib/audio/` modal/additive + offline WAV), Arc 2 (Light Calibration drawer + Family lens soloing + hit breakdown), Arc 3 (5-Line Spatial Fan, Voice Motion Ledger, zero-gating tables, Top-Center Seat swap, category-specific previews), Arc 4 (inline `<svg>` X/Y Transition Plot, `Square | World Map`, 3-Lane Level-3 timeline, 20-step guide).

## UI-only pointer
- Read `shell/UI-RULES.md` (§§1, 3, 6) and `shell/src/theme/THEMING.md` before any UI work.
- **Studio tiers:** `--surface` for page floor/stage gaps/recessed inputs (never `--panel-well`); `--panel` for dockers/inspectors; `--panel-header` for headers/tabs; `--panel-slot` for buttons/slots/fan tiles (`--chrome` hover); `--panel-well` ONLY for deep plot screens (with `--grid` strokes).
- **Signed data hues (`harmonic-field-lab/state/tileColors.ts`):** Orange (`--mark-orange`, `--tint-orange-bg`, `--tint-orange-text`) = sharp/up (`+¢`); Cyan (`--mark-cyan`, `--tint-cyan-bg`, `--tint-cyan-text`) = flat/down (`−¢`); Neutral (`--panel-slot` + `--text`) = held (`0¢`); Studio Petrol (`--accent`, `--accent-tint`) = UI selection/focus ONLY (never data).
- **Minimal labeling (Mock #39 locked):** Exact signed cents (`+217¢`, `−173¢`, `0¢`) with zero redundant `↑`/`↓` arrows or text; zero lines drawn across 3×3 square numerals; inline `<svg>` for vector plots; visual reference `C:/Data Files/Projects/Hrifa-Design-Hub/mocks/39-onfinthes-spatial-fan-and-xy.html`.
