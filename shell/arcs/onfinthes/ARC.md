# ARC: Onfinthes — Arc 0 (Scaffold & Pure Engine Port)

## Goal
Port Onfinthes's pure, zero-DOM Layer-1 acoustic & mathematical engine from the frozen `Music-Tools-Hub/applets/onfinthes/` prototype into TypeScript under `shell/src/lib/onfinthes/`, port all 12 automated verification benchmarks from `verify_onfinthes.js` into colocated Vitest suites (preserving 100% *One Round* parity, zero mythology, zero 12-EDO reduction, and the Freedom invariant), and register a minimal `/onfinthes` shell page route ready for Arcs 1–4.

## Parameters
- Owned paths: `arcs/onfinthes/`, `src/lib/onfinthes/`, `src/pages/onfinthes/`
- Shared paths it may touch: `package.json`, `src/pages/Onfinthes.page.tsx`, `src/Router.tsx`, `src/data/applets.ts` (always locked via `node scripts/arc.mjs lock` before editing; registration locks wait until M3)
- Check command: `corepack yarn check:onfinthes`
- Concurrency: same checkout/branch; milestone commits via `node scripts/arc.mjs commit onfinthes -m "..." --agent antigravity` (auto-releases clean locks after exit 0); `DECISIONS.md` prefix: `ONFINTHES`.

## Preconditions
- `corepack yarn check:onfinthes` exists in `package.json` and is green before M1 (`npm run typecheck && npm run check:boundaries`, `oxfmt --check --no-error-on-unmatched-pattern`, `oxlint --no-error-on-unmatched-pattern`, `stylelint --allow-empty-input`, `vitest run --passWithNoTests` over `src/lib/onfinthes` and `src/pages/onfinthes`). If `tsc --noEmit` is red only from uncommitted files outside owned + locked paths, stop and report (`WORKFLOW.md` rule 14).

## Non-goals
- No Web Audio playback, `modalDsp.ts` wiring, or 42 Stone's Throw physical materials (Arc 1).
- No Light Calibration drawer or interactive Family lens soloing UI (Arc 2).
- No 5-Line Spatial Fan, Voice Motion Ledger, zero-gating UI tables, or category-specific audition (Arc 3).
- No inline `<svg>` X/Y Transition Plot, World Walk Map, 3-Lane Level-3 timeline, or 20-step guide (Arc 4).
- Zero mythology/lore chrome (only generation labels `Voices`, `Mothers`, `Sisters`, `Daughters` beside plain descriptions), zero 12-EDO reduction, audio strictly off on load, and zero edits to `legacy/` or the frozen `Music-Tools-Hub` prototype.

## Milestones
Checkbox rule (`GOVERNANCE-8`, `GOVERNANCE-13`): tick `[x]` only when `PROGRESS.md` logs the gate command + counts AND `node scripts/gate-receipt.mjs check:onfinthes --arc onfinthes` has written a passing `RECEIPTS.md` staged with the tick (or human approval quoted for manual boxes).

### C0: Context scan
- Delegate to `scout`: read `shell/ARCHITECTURE.md` (by heading), grep `DECISIONS.md` (audio, pitch, theme, persistence, boundaries), check `BACKLOG.md`, `node scripts/arc.mjs status`, `arcs/LOCKS.md`, `src/Router.tsx`, `src/data/applets.ts`, and `src/pages/AffineFocus.page.tsx`. Confirm zero cross-page importers of `src/lib/onfinthes/` or `src/pages/onfinthes/`.
- Acceptance:
  - [ ] `PROGRESS.md` records C0 scan results and `DIGEST.md` reflects any discovered constraints.
- Human checkpoint after: no

### M1: Pure core engine (`spectralCore`, `square`, `suggest`) + parity tests
- Scope: `src/lib/onfinthes/{types.ts,spectralCore.ts,square.ts,suggest.ts}` + colocated `*.test.ts`. Pure TS (`tsconfig.lib.json`: zero React/DOM/`src/pages/` imports, zero `any`/`!`, every non-test file <= 40 KiB).
- Port exact JI rationals, 4 exact *One Round* modal spectra (`harmonic`, `wood`, `metallic`, `pure`), `createCell`, `cellFromIntegers`, `expandCellPartials`, Plomp–Levelt roughness, Schillinger resultants, partition conjugation, ring-mod, 6 starter cells (seed `4:5:7`), `growSquare` (incl. Lo Shu `4:5:6`, `3:4:5` doubling, unreduced working numbers, utonal wave-period label), `selectActiveTrio`, Plato's means, `worldOf` (cap `2,000`), `lightSquare`, `suggestLines`, `familyOf`, and named listening thresholds (`18¢`, `20¢`, `35¢`, `240¢`, `32`).
- Acceptance:
  - [ ] Colocated Vitest suites pass `verify_onfinthes.js` benchmarks #1, #2 (incl. exhaustive octave trios), #3 (worlds 11/32/121/491), #4 (Light vectors, `19`/`16`/Temp sweep `19→16→13`, Family `19`/`16`), #5 (no source silenced at `T=1`), #8 (Plato's Means), and #12 (700-trial random sensitivity balance).
  - [ ] `corepack yarn typecheck` and file-scoped `oxfmt`/`oxlint` pass; `ONFINTHES-1` logged in `DECISIONS.md`.
- Human checkpoint after: no

### M2: Bridges, A→B solver, exports & pure compass geometry + parity tests
- Scope: `src/lib/onfinthes/{bridges.ts,exports.ts,compassGeometry.ts,index.ts}` + colocated `*.test.ts` (split helpers if any non-test file nears 40 KiB).
- Port `analyzeCellSquare`, `computeHarmonicBridges`, `computeTimbralBridges`, `computeRhythmicBridges`, `solveBridgeAB`, `exportScalaScl`, `exportMicrotonalMidi` (SMF Type 1, RPN 0 `±200¢`, 14-bit Pitch Bend, zero 12-EDO quantization), `hzToMidiAndBend`, `exportScoreSketchMd`, pure `encodeWav16Stereo` PCM encoder (zero Web Audio API), and pure `renderPitchCompassSvg` (zero NaN across all starters).
- Acceptance:
  - [ ] Colocated Vitest suites pass `verify_onfinthes.js` benchmarks #4 (`12:17:19` → `15:16:17`, prior chord retained in full list), #6 (Metallic cross-table pivot causality), #7 (Freedom: identical bridge IDs across chamber settings), #9 (`solveBridgeAB`), #10 (`.scl`, `.mid`, `.md`, WAV RIFF/WAVE), and #11 (compass SVG zero-NaN). All 12 parity benchmarks green.
  - [ ] `corepack yarn typecheck` and file-scoped `oxfmt`/`oxlint` pass.
- Human checkpoint after: no

### M3: Minimal `/onfinthes` shell route, registry & `ARCHITECTURE.md`
- Scope: Lock `src/pages/Onfinthes.page.tsx`, `src/Router.tsx`, `src/data/applets.ts` before building. Create `src/pages/Onfinthes.page.tsx` and `src/pages/onfinthes/{OnfinthesPage.tsx,OnfinthesPage.module.css,OnfinthesPage.test.tsx,ARCHITECTURE.md}`; register route `/onfinthes` and applet entry.
- Minimal Hrifa-themed shell page (`THEMING.md` studio tiers: `--surface`, `--panel`, `--panel-slot`; `ColorSchemeToggle`; zero audio on load) rendering the live *One Round* `4:5:7` seed, its 3×3 Number Square (`12 21 15 / 19 16 13 / 17 11 20`), and top Light suggestion (`19` → `12:17:19`) directly from `src/lib/onfinthes/`.
- Acceptance:
  - [ ] `src/pages/onfinthes/OnfinthesPage.test.tsx` proves `/onfinthes` renders the *One Round* seed square and top Light suggestion cleanly.
  - [ ] `src/pages/onfinthes/ARCHITECTURE.md` records engine/page layers, future persistence key (`hrifa.onfinthes.v1`), and Arc 1–4 boundaries; `ONFINTHES-2` logged in `DECISIONS.md`.
  - [ ] `corepack yarn typecheck`, file-scoped `oxfmt`/`oxlint`, and `stylelint` pass.
- Human checkpoint after: no (M4 added per human 2026-12-15 engine audit).

### M4: Engine hardening & mathematical truth (8 prototype flaw fixes)
- Scope: `src/lib/onfinthes/{spectralCore,square,suggest,bridgeSolver,squareMove,bridges,harmonicBridges,timbralBridges,rhythmicBridges,index}.ts` + colocated `*.test.ts` + `src/pages/onfinthes/{OnfinthesPage.tsx,OnfinthesPage.test.tsx,ARCHITECTURE.md}`. Split `bridges.ts` by table (`harmonicBridges`, `timbralBridges`, `rhythmicBridges`, thin `bridges.ts` re-export) so every file stays well under 40 KiB.
- Checkpoint decisions (human, 2026-12-15): (1) Upper-Partial Pivot Hinges preserve the current chord's shape/voice-count/polarity re-anchored onto the partial via Hrifa's `nearRatios` (`<= 18¢` verified); (2) Evenly-spaced trios inside a world stay walkable so `worldOf` is symmetric and mathematically honest (no artificial terminal-node rule).
- Fix all 8 audited flaws: `droneRatio` applied in Light/arrival; `nearRatios` shape-preserving pivot hinges; octave-preserving & minimal-cent Square Moves + octave-independent `makeWorkingToHz`; zero `topLine` gating & real Light/Chamber scoring on Timbral/Rhythmic tables (Freedom invariant across all 3 tables); material-aware partial clash in `selectActiveTrio`/`Roughness Sieve`/`scoreArrivalTones` + uncapped partial cloud roughness; globally optimal minimal-cent A→B voice matching + `rootHz`-aware `meanCell`; symmetric walkable `worldOf` + true membership `stays`/`leaves` in `meanBridges`; octave-honest Polarity Mirror & clean Ring-Mod cancellation.
- Acceptance:
  - [ ] All *One Round* acoustic benchmarks remain 100% green (`4:5:7` square, Lo Shu, `3:4:5`, exact Light vectors, Temp sweep `19→16→13`, Family `19`/`16`, `12:17:19→15:16:17`, `T=1` non-silencing, 700-trial sensitivity, `.scl`/`.mid`/`.md`/WAV, zero-NaN compass).
  - [ ] New Vitest assertions prove all 8 fixes (incl. exhaustive world symmetry across every member, `droneRatio` Light response, verified `<= 18¢` shape-preserving pivot hinges, open-voicing octave preservation, real Light ordering & Freedom across all 3 tables, material-aware Roughness Sieve, differing-`rootHz` A→B midpoint, optimal non-crossing matching, Ring-Mod cancellation).
  - [ ] `ONFINTHES-3` logged in `DECISIONS.md`; `typecheck`, `check-boundaries`, file-scoped `oxfmt`/`oxlint` pass.
- Human checkpoint after: yes (confirm hardened engine + approve running `gate-receipt.mjs check:onfinthes --arc onfinthes` to close Arc 0).

## Stop-and-ask conditions
- A criterion fails after 2 builder attempts.
- A change is needed outside owned/locked paths or `ARCHITECTURE.md` contracts (or `tsc` fails from another stream's uncommitted edits).
- A needed shared path is locked by another arc in `arcs/LOCKS.md`.
- Any unspecified look, sound, or musical taste decision.

## Budget
Max 2 builder attempts per milestone (100k tokens for M1/M2, 60k for M3); then stop and report.
