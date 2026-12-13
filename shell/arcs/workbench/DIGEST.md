# DIGEST: workbench (Score House Style)

## Active contracts & locked visual spec
- **Arc goal:** Ship 3-way **Engraving style** (`'serif' | 'sans' | 'bravura'`, default `'serif'`) into `ScorePanel` with custom SMuFL notehead/flag overlay (`HrifaMusicHouse`), precomposed Serif/Sans dynamic fonts (`HrifaDynSerif`, `HrifaDynSans`), self-hosted SIL-OFL `IBM Plex Serif` (`450`/`600`) & `Jost` (`400`/`600`), and `sp`-calibrated Engraving typography.
- **Music glyph spec (`BravuraHouseGlyphs.woff`, `1000 UPM`, `1 sp = 250 UPM`, `y=0` center/tip):**
  - Noteheads (`U+E0A2–E0A4`): black/half `100%` (`295 UPM = 1.18 sp`), whole `95%` (`401.4 UPM = 1.61 sp`), `70%` uprightness, `10%` shoulder fullness, side-weighted real Bravura half/whole inner contours, Bravura hollow.
  - Flags (`U+E240–E249`, 8th–128th up/down): Boulez straight `1.20 sp` (`300 UPM`) × `0.50 sp` (`125 UPM`) @ `14°`, `0.25 sp` (`62.5 UPM`) stack gap. Up-flags: `yMax = 0` (drops `-Y`); down-flags: `yMin = 0` (rises `+Y`) to match VexFlow `StaveNote.getFlagPosition()` (`stavenote.js:919-922`).
- **Dynamic font spec (`BravuraHouseDynSerif.woff` / `BravuraHouseDynSans.woff`, 19 SMuFL glyphs `U+E520–E525, E52A–E530, E534–E536, E539, E53C–E53D`):**
  - **Serif (`HrifaDynSerif`):** `IBM Plex Serif BoldItalic` (`800`), `15°` slant, `100%` contour-extended `p`/`f` descender & hooked `f`, widened `f` crossbar (`0.82 sp`), collision-free pair kerning (`track=2`), `115%` width (slant-compensated).
  - **Sans (`HrifaDynSans`):** `Jost SemiBoldItalic` (`600`), `15°` slant, `100%` 180°-mirrored hooked `f` descender, widened `f` crossbar (`0.87 sp`), analytically merged zero-overlap outer CFF contours for `p`/`f`/`r` (preserving `p`'s CW inner hole), collision-free pair kerning (`track=6`), `100%` width.
  - **Dynamic body scale:** `0.95 sp` across ALL three styles (`serif`, `sans`, `bravura`) per human decision 2026-12-12.
- **Score text typography (`houseStyle.ts`, `sp` Engraving scale):**
  - Roles: `expr: 0.94sp`, `tempo: 1.12sp`, `lyric: 0.90sp`, `technique: 0.88sp`, `instrument: 0.86sp`, `barNum: 0.72sp`, `rehearsal: 1.44sp`, `chordRoot: 1.42sp`, `chordQual: 0.76sp`, `chordExt: 0.64sp`.
  - Metrics: `IBM Plex Serif` (`xH=0.520, cap=0.698`, weight `450`, italic tracking `+0.060em`), `Jost` (`xH=0.460, cap=0.700`, weight `400`, italic tracking `0`), `IBM Plex Sans` (`xH=0.516, cap=0.698`, weight `400`).
  - Left-gutter track names match active score style; Score toolbar and footer stay in app UI font.

## Boundaries & standing rules
- **Zero `src/theme/` edits:** Load all Score House fonts via `FontFace` API in `ScorePanel/houseStyleFonts.ts` (same pattern as `ensureBravuraLoaded` in `bravuraMetrics.ts`). Never touch uncommitted `src/theme/*` or `research/expressive-midi/*`.
- **Zero non-score redraws:** `scoreStyle` lives in `scoreSessionStore` (`hrifa.score-session.v1`); changing it must never trigger Arranger/Outliner/Mixer/Notes redraws (`redrawGuard.page.test.tsx`).
- **VexFlow 5 font switching:** `VexFlow.setFonts(...)` + `VexFlow.setTextFonts(...)` natively set `MetricsDefaults.fontFamily`/`textFontFamily` and clear `Metrics` — call only when `scoreStyle` changes, plus `VexElement.clearTextMeasurementCache()` after async `FontFace` load.
- **40 KiB non-test file cap (`check:boundaries`):** Keep `houseStyle.ts`, `houseStyleFonts.ts`, `bravuraMetrics.ts`, `vexflowModifiers.ts`, `vexflowRenderer.ts` modular and below cap.

## Key file map
- Font builder: `scripts/build-house-style-fonts.mjs` (reuses lossless CFF/WOFF1 architecture from `scripts/build-inline-accidentals-font.mjs`)
- Bundled fonts: `public/fonts/BravuraHouseGlyphs.woff`, `BravuraHouseDynSerif.woff`, `BravuraHouseDynSans.woff`, `IBMPlexSerif-{Text,TextItalic,SemiBold}.woff2`, `Jost-{Regular,Italic,SemiBold}.woff2`, `IBM-Plex-Serif-OFL.txt`, `Jost-OFL.txt`
- Score engine: `src/pages/composition-workbench/components/ScorePanel/{houseStyle.ts,houseStyleFonts.ts,bravuraMetrics.ts,vexflowModifiers.ts,vexflowRenderer.ts,scoreChunks.ts,ScorePanel.tsx,ScoreHeaderPopovers.tsx,ScorePanel.module.css}`
- Persistence: `src/pages/composition-workbench/scene/scoreSession.ts`
- Covering tests: `ScorePanel/{houseStyle.test.ts,vexflowRenderer.test.tsx,ScorePanel.test.tsx}`, `redrawGuard.page.test.tsx`

## UI rules pointer
- UI milestones (`ScoreHeaderPopovers.tsx`, `ScorePanel.tsx`, `ScorePanel.module.css`) read `shell/UI-RULES.md` §§1, 3, 5, 6: `SegmentedControl` uses `wcol_radio` (`--panel-slot` track, `--accent` active fill, `--mantine-font-size-md`), calm no-flicker transitions, plain American English labels.
