# ARC: Score House Style (Engraving Fonts & Typography)

## Goal
Ship the human's locked **Score House Style** stable directly into Hrifa's live `ScorePanel`: one shared custom SMuFL music overlay font (`BravuraHouseGlyphs.woff`: rounder, calmer noteheads + Boulez straight flags for regular, grace, cue, and ossia notes), two precomposed dynamic fonts (`BravuraHouseDynSerif.woff` for IBM Plex Serif and `BravuraHouseDynSans.woff` for Jost with widened `f` crossbars, hooked descenders, and per-dynamic optical kerning), self-hosted SIL-OFL `IBM Plex Serif` (450 Text) and `Jost` (400) score text webfonts with staff-space (`sp`) Engraving-scale sizing, and a persisted 3-way **Engraving style** selector (**Serif House** / **Sans Serif House** / **Bravura**) in Score Display.

## Parameters
- Owned paths: `src/pages/composition-workbench/`, `src/lib/notation/`, `arcs/workbench/`, `public/fonts/BravuraHouse*.woff`, `public/fonts/IBMPlexSerif-*.woff2`, `public/fonts/Jost-*.woff2`, `public/fonts/IBM-Plex-Serif-OFL.txt`, `public/fonts/Jost-OFL.txt`, `scripts/build-house-style-fonts.mjs`
- Shared paths it may touch: none expected (score fonts load via `FontFace` API in `ScorePanel/houseStyleFonts.ts`, leaving `src/theme/` untouched).
- Check command: `corepack yarn check:workbench` (runs ONLY at arc END with explicit human permission, `GOVERNANCE-14`).
- Concurrency: same checkout/branch; milestone commits via `node scripts/arc.mjs commit workbench -m "..." --agent antigravity`; `DECISIONS.md` prefix `W-` (continuing workbench log).

## Locked Visual Spec (approved 2026-12-12 in Design Hub `#35` & `#36`)
- **Shared Music (`BravuraHouseGlyphs.woff`):** Noteheads `100%` black/half (`1.18 sp`), `95%` whole (`1.61 sp`), `70%` uprightness (`~10°` tilt), `10%` shoulder fullness, side-weighted real Bravura half/whole inner contours, Bravura hollow. Flags: Boulez straight `1.20 sp × 0.50 sp @ 14°` (`1:4` slope), `0.25 sp` stack gap (8th through 128th up/down), `0.50 sp` beams.
- **Serif House (`serif`):** Dynamics `IBM Plex Serif` BoldItalic (`800`), `15°` slant, `100%` extended `p`/`f` descender & hooked `f`, widened `f` crossbar (`0.82 sp`), per-dynamic kerning (`track=2`), `115%` width (slant-compensated). Score text: `IBM Plex Serif` `450` (`Text` & `TextItalic`), Engraving `sp` scale (`0.94 sp` expr / `1.12 sp` tempo / `0.90 sp` lyrics / `0.86 sp` instrument / `1.42 sp` chord root), `+0.060em` italic tracking.
- **Sans Serif House (`sans`):** Dynamics `Jost` SemiBoldItalic (`600`), `15°` slant, `100%` 180°-mirrored hooked `f` descender, widened `f` crossbar (`0.87 sp`), per-dynamic kerning (`track=6`), `100%` width. Score text: `Jost` `400`, Engraving `sp` scale, `0` italic tracking.
- **Standard Bravura (`bravura`):** Unmodified `Bravura.woff2` noteheads, curved flags, and calligraphic dynamics.

## Preconditions
- Human approved this `ARC.md` and defaults on 2026-12-12:
  - Default engraving style: **Serif House (`'serif'`)**, with **Sans (`'sans'`)** and **Bravura (`'bravura'`)** one click away in Score Display.
  - Score left-gutter track names match the active score style (`IBM Plex Serif` 450 in Serif House, `Jost` 400 in Sans House, UI sans in Standard Bravura); toolbars and footer readout stay in app UI font.
  - Standard Bravura dynamics match Engraving scale (`0.95 sp`) so switching styles compares glyphs without size jumps.
- Unrelated uncommitted edits in `src/theme/*` and `research/expressive-midi/*` stay untouched.

## Non-goals
- Do not modify `src/theme/*` or UI chrome typography outside Score View.
- Do not bundle commercial fonts (`Brandon`).
- Do not add new notation features (chord symbols, lyrics, tempo lanes); only provide the shared `sp`-calibrated typography contract so future notation layers inherit House Style automatically.

## Milestones

### C0: Context scan & Digest refresh — DONE (confirmed VexFlow 5 native `setFonts`/`setTextFonts` + `StaveNote.getFlagPosition()` exact alignment, 0 active locks in `LOCKS.md`, `DIGEST.md` written)

### M1: Reproducible House Style font builder & bundled SIL-OFL assets — DONE (baked `BravuraHouseGlyphs.woff`, `BravuraHouseDynSerif.woff`, `BravuraHouseDynSans.woff` + 6 SIL-OFL text WOFF2s & OFLs; `houseStyleFonts.test.ts` 3/3 + CFF winding/Y-origin verified; Carbon `PASS`)

### M2: Score House Style contract, font loader & VexFlow engraving integration
- Scope: `ScorePanel/houseStyle.ts`, `ScorePanel/houseStyleFonts.ts`, `ScorePanel/bravuraMetrics.ts`, `ScorePanel/vexflowModifiers.ts`, `ScorePanel/vexflowRenderer.ts`, `ScorePanel/scoreChunks.ts`, `ScorePanel/ScorePanel.module.css`, plus `houseStyle.test.ts` and `vexflowRenderer.test.tsx`.
- Details: Define `ScoreHouseStyle` (`'serif' | 'sans' | 'bravura'`), `sp`-calibrated Engraving role metrics (`scoreFontSizePx`, `getScoreHouseTypography`), on-demand `FontFace` loading with `unicodeRange` overlay (`BravuraHouseGlyphs.woff` over `Bravura.woff2`) and `VexElement.clearTextMeasurementCache()`, dynamic rendering using `BravuraHouseDynSerif` / `BravuraHouseDynSans` at `0.95 sp` body scale, and beam/stem thickness alignment (`0.50 sp` beams).
- Acceptance:
  - [ ] `corepack yarn vitest src/pages/composition-workbench/components/ScorePanel/houseStyle.test.ts` and `vexflowRenderer.test.tsx` pass
  - [ ] `corepack yarn typecheck` passes; `ScorePanel` renders Serif House, Sans Serif House, and Bravura cleanly with zero layout drift
  - [ ] Independent Carbon reviewer `PASS`
- Human checkpoint after: no

### M3: Score Display style switcher, session persistence, live visual check & arc close
- Scope: `scene/scoreSession.ts`, `ScorePanel/ScoreHeaderPopovers.tsx`, `ScorePanel/ScorePanel.tsx`, `ScorePanel/ScorePanel.test.tsx`, `redrawGuard.page.test.tsx`, `DECISIONS.md`, `docs/`.
- Details: Persist `scoreStyle` in `hrifa.score-session.v1` (`sanitizeScoreSession`), wire 3-way `Engraving style` (`Serif | Sans | Bravura`) segmented control in Score Display popover (`UI-RULES.md` §3 `wcol_radio`), apply House typography to Score gutter track labels (per human choice), verify zero non-score redraws (`redrawGuard.page.test.tsx`), and record `DECISIONS.md` row.
- Acceptance:
  - [ ] `corepack yarn vitest src/pages/composition-workbench/components/ScorePanel/ScorePanel.test.tsx` and `redrawGuard.page.test.tsx` pass
  - [ ] Human visual check in live Hrifa Score View confirms noteheads, Boulez flags, Serif/Sans dynamics, and instant switching
  - [ ] Independent Carbon reviewer `PASS`
  - [ ] End-of-arc `corepack yarn check:workbench` passes with human permission and `RECEIPTS.md` staged (`GOVERNANCE-13`, `GOVERNANCE-14`)
- Human checkpoint after: yes (live Score View visual check before final gate & arc close)

## Stop-and-ask conditions
- Any VexFlow 5 SVG font-override or stem-attachment mismatch that alters chord/beam geometry.
- Any criterion fails after 2 builder attempts.
- Any touch needed in `src/theme/` or outside owned paths.

## Budget
Max 2 builder attempts per milestone; then stop and report.
