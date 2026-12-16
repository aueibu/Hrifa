# Onfinthes (`onfinthes`)

Standalone `shell/` instrument at `/onfinthes` (Arc 0 scaffold in `arcs/onfinthes`).

## Layering & Ownership

| Path | Layer | Role |
| --- | --- | --- |
| `src/lib/onfinthes/*` | Pure engine (`tsconfig.lib.json`) | Zero-DOM, zero-React, zero-Web-Audio Layer-1 acoustic, 3×3 Number Square, Light/Family scoring, split transformation bridge tables (`squareMove.ts`, `harmonicBridges.ts`, `timbralBridges.ts`, `rhythmicBridges.ts`, `bridges.ts` re-export), A→B solver, `.scl`/`.mid`/`.md`/WAV PCM encoders, and compass SVG geometry. |
| `src/pages/Onfinthes.page.tsx` | Route entry | Thin lazy-loaded route entry exporting `OnfinthesPage`. |
| `src/pages/onfinthes/OnfinthesPage.tsx` | Page UI (Arc 0) | Read-only shell scaffold rendering the default *One Round* `4:5:7` seed (`220 Hz`, `Audio off`), live 3×3 Number Square (`12 21 15 / 19 16 13 / 17 11 20`, magic sum `48`, world size `169`), and top Light suggestion (`19` → `12:17:19 (Left col)`). |
| `src/pages/onfinthes/OnfinthesPage.module.css` | Styles | Studio-tier semantic roles (`--surface`, `--panel`, `--panel-header`, `--panel-slot`, `--accent-tint`, `--accent-border`, `--border`, `--seam`). |

## Shared Shell Library Reuse

- `src/lib/consonance/interference.ts` (`setharesPair`) — Plomp–Levelt/Sethares roughness & Temperature clash calculations.
- `src/lib/harmonic-field/nearRatios.ts` (`nearRatios`) — Odd-limit JI ratio search for shape-preserving Upper-Partial Pivot Hinges (`oddCap: 31`, `±18¢`) and large-denominator `meanCell` reduction.
- `src/lib/audio/wavEncoder.ts` (`encodeWavPcm`) — 16-bit stereo PCM WAV framing (`bitDepth = 16`, `{ dither: false, normalize: false }`).
- `src/lib/pitch-output/monzo.ts` (`REF_HZ_C4`) — C4 pitch reference constant.

## Persistence & Audio Boundaries

- **Arc 0:** Zero persistence and zero audio playback or `AudioContext` creation on load (`Audio off`).
- **Arc 1+ Reserved Key:** `hrifa.onfinthes.v1` via `createPersistedStore` (never raw `localStorage`).

## Future Arc Boundaries (Arcs 1–4)

- **Arc 1:** 42 Stone's Throw physical materials + custom cell/ratio tuner + `src/lib/audio/` modal/additive synthesis + offline WAV export trigger.
- **Arc 2:** Light Calibration drawer (Luminosity / Temperature / Drone / Pulse) + Family lens (`Mothers` / `Sisters` / `Daughters`) soloing + partial hit breakdown.
- **Arc 3:** 5-Line Spatial Fan, Voice Motion Ledger, zero-gating bridge tables (`Harmonic`, `Timbral`, `Rhythmic`), Top-Center Seat `(0,1)` swap, and category-specific previews.
- **Arc 4:** Inline `<svg>` X/Y Transition Plot, `Square | World Map` closed-world browser, 3-Lane Level-3 timeline, and 20-step guided sequence.
