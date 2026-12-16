# ARC: Onfinthes — Arc 0 (Scaffold & Pure Engine Port)

## Goal
Port Onfinthes's pure, zero-DOM Layer-1 acoustic & mathematical engine from the frozen `Music-Tools-Hub/applets/onfinthes/` prototype into TypeScript under `shell/src/lib/onfinthes/`, port all 12 automated verification benchmarks from `verify_onfinthes.js` into colocated Vitest suites (preserving 100% *One Round* parity, zero mythology, zero 12-EDO reduction, and the Freedom invariant), harden all 8 audited mathematical flaws, and register a minimal `/onfinthes` shell page route ready for Arc 1.

## Parameters
- Owned paths: `arcs/onfinthes/`, `src/lib/onfinthes/`, `src/pages/onfinthes/`
- Shared paths it may touch: `package.json`, `src/pages/Onfinthes.page.tsx`, `src/Router.tsx`, `src/data/applets.ts` (all released)
- Check command: `corepack yarn check:onfinthes`
- Concurrency: same checkout/branch; milestone commits via `node scripts/arc.mjs commit onfinthes -m "..." --agent antigravity`; `DECISIONS.md` prefix: `ONFINTHES`.

## Preconditions
- `corepack yarn check:onfinthes` exists in `package.json` (`86338bfb`) and passes (`old/RECEIPTS.arc0-engine-port.md` `e3b0c44298fc1c14`, exit 0, 7 files / 34 tests).

## Non-goals
- No Web Audio playback, `modalDsp.ts` wiring, or 42 Stone's Throw physical materials (deferred to later arcs).
- Zero mythology/lore chrome, zero 12-EDO reduction, audio strictly off on load, zero edits to `legacy/` or `Music-Tools-Hub`.

## Milestones
Checkbox rule (`GOVERNANCE-8`, `GOVERNANCE-13`): ticked against passing `old/RECEIPTS.arc0-engine-port.md` (`e3b0c44298fc1c14`, `corepack yarn check:onfinthes`, exit 0, 7 files / 34 tests passed).

### C0: Context scan
- [x] `old/PROGRESS.arc0-engine-port.md` records C0 scan results and `old/DIGEST.arc0-engine-port.md` reflects discovered constraints (`86338bfb` / `92421a81`).

### M1: Pure core engine (`spectralCore`, `square`, `suggest`) + parity tests (`ONFINTHES-1`, `92421a81`)
- [x] Colocated Vitest suites pass benchmarks #1, #2, #3, #4, #5, #8, #12; `setharesPair` & `REF_HZ_C4` reused; `ONFINTHES-1` logged in `DECISIONS.md`.

### M2: Bridges, A→B solver, exports & pure compass geometry (`789d1add`)
- [x] Colocated Vitest suites pass benchmarks #4 step, #6, #7, #9, #10 (reusing `encodeWavPcm`), #11; all 12 parity benchmarks green.

### M3: Minimal `/onfinthes` shell route, registry & `ARCHITECTURE.md` (`ONFINTHES-2`, `539227c6`)
- [x] `OnfinthesPage.test.tsx` proves `/onfinthes` renders live *One Round* seed square & top Light suggestion; `ARCHITECTURE.md` & `ONFINTHES-2` logged.

### M4: Engine hardening & mathematical truth (`ONFINTHES-3`, `9f2eb1dd`)
- [x] All 8 audited prototype flaws fixed (incl. `droneRatio`, `nearRatios` shape-preserving pivot hinges, octave-preserving minimal-cent Square Moves, zero `topLine` gating & real Light scoring across split bridge tables, material-aware roughness, optimal A→B voice matching & `rootHz`-aware `meanCell`, exhaustive 218/218 symmetric walkable `worldOf` `12/37/169/721`, octave-honest Polarity Mirror & Ring-Mod cancellation); `ONFINTHES-3` logged; human approved gate (2026-12-15).
