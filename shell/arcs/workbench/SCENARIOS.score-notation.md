# Score & Microtonal Notation — Consumer Checks & Scenarios

Confirmed by the human (2026-12-08).

## Consumer Check 1 — `TrackData.clef?: TrackClefSetting`

| Panel or op | Reads `clef`? | Shows or does (concrete example) |
| --- | --- | --- |
| `scene/sceneTypes.ts` (`validateTrackData`) | Yes | Accepts `undefined` or valid `TrackClefSetting` (`'auto'`, `'treble'`, `'treble-8va'`, `'treble-8vb'`, `'alto'`, `'tenor'`, `'bass'`, `'bass-8vb'`, `'grand'`, `'percussion'`); rejects invalid strings |
| `scene/trackOps.ts` (`setTrackClef`, `duplicateTrack`) | Yes | `setTrackClef(blocks, celloId, 'tenor')` sets `clef: 'tenor'` undoably; `duplicateTrack` copies `clef: 'tenor'` onto the duplicated track |
| `scene/SceneEvaluationContext.tsx` (`stripMixFields`) | **Stripped** | Changing Cello from `auto` to `tenor` keeps the structural key identical and skips audio re-evaluation |
| `scene/sceneViews.ts` (`ARRANGER_CUT`, `STRUCTURE_CUT`, mixer) | **Stripped** | Changing Cello's clef triggers **zero redraws** in `ArrangerPanel`, `OutlinerPanel`, and `MixerPanel` |
| `components/PropertiesCollectionTab.tsx` / `components/ChannelStripInspector.tsx` | Yes (Track tab, non-return) | Reads whole selected track block; shows `Clef` dropdown (`Auto (bass)` / explicit clefs) under `Notation` section |
| `components/ScorePanel/` (`scene/scoreAdapter.ts`) | Yes | Uses explicit `clef` override or falls back to `inferTrackClef()` |
| `projects.ts` / `deskStore.ts` | Pass-through | Persists inside Track block record; existing projects without `clef` load cleanly as `'auto'` |
| `pages/scale-explorer/*` (other pages) | No | Does not import `sceneTypes.ts` or Track records |

## Consumer Check 2 — `CompositionSettings.keySignature: KeySignatureSetting`

| Panel or op | Reads `keySignature`? | Shows or does (concrete example) |
| --- | --- | --- |
| `compositionSettings.tsx` (`sanitizeCompositionSettings`) | Yes | Validates `'auto'` or integer `-7..7`; missing/corrupt values default to `'auto'`; saved under `hrifa.composition-workbench.` |
| `components/CompositionSettingsPanel.tsx` | Yes | Displays `Key signature` selector (`Auto (from pitch set)`, `0 (none)`, `1♯ (F♯)` … `7♯`, `1♭ (B♭)` … `7♭` — neutral labels avoiding tonal words in pitch-set/JI contexts per `UI-RULES.md` §5) under Pitch / Notation |
| `components/ScorePanel/` | Yes | Displays quick `Key` selector in header; `'auto'` resolves from 12-EDO `pitchSet` (e.g., 12-EDO `{D, E, F♯, G, A, B, C♯}` → `+2` F♯, C♯), else `0` |
| `NotesEditor`, `ArrangerPanel`, `MixerPanel`, `OutlinerPanel`, `Canvas` | No | Do not select `keySignature`; zero redraws on change (verified in `redrawGuard.page.test.tsx` `SETTINGS_ROWS`) |

## Confirmed Musical Scenarios Matrix (S1–S9)

| ID | Behavior | Concrete Input | Expected Output |
| --- | --- | --- | --- |
| **S1** | Barline tie split (`4/4` vs `3/4`) | Note `onset = 7/2 q`, `duration = 3/2 q` (`3.5q -> 5.0q`) | In `4/4`: bar 1 beat 4.5 eighth (`1/2 q`) tied to bar 2 beat 1 quarter (`1 q`). In `3/4`: lies inside bar 2 (`0.5q..2.0q` from bar 2 start) → eighth tied to quarter across beat 2. |
| **S2** | Beat-midpoint split (`4/4`) | Note `onset = 3/2 q`, `duration = 1 q` (`1.5q -> 2.5q`) | Split at beat 3 (`2.0q`): eighth (`1.5..2.0`) tied to eighth (`2.0..2.5`). |
| **S3** | Overlapping Objects → Voices | Track with Object A (C5–E5, bars 1–2) & Object B (G3–B3, bar 1 only) | Bar 1: Object A = Voice 1 (stems up), Object B = Voice 2 (stems down). Bar 2: single voice (automatic stems), no empty Voice 2 rests. |
| **S4** | Auto Clef & Percussion | (a) C5–C6, (b) C3–G4, (c) C2–G3, (d) C3–G5 span > 18 semitones crossing C4, (e) `sound.drum` | (a) `treble`, (b) `alto`, (c) `bass`, (d) `grand` (middle-C split with voice-leading hysteresis), (e) `percussion` (overridable per track in Track Properties). |
| **S5** | Key Sig + Sagittal 13-limit | 1-sharp key signature (`F♯`), `sagittal-13lim`, four notes in one bar: (a) standard 12-EDO `F♯4`, (b) pure `5/4` (just third above C), (c) pure `7/4` (harmonic seventh above C), (d) standard `F♮4` | (a) No accidental printed (in key signature); (b) printed on `E` with Sagittal comma-down accidental; (c) printed on `B` with Sagittal septimal-flat accidental; (d) printed on `F` with natural sign (`♮`), resetting automatically at the barline. |
| **S6** | Tied accidental suppression | Pure `11/8` (`F` + Sagittal quarter-sharp) on bar 1 beat 4 tied across barline to bar 2 beat 1 | Accidental prints on bar 1 beat 4; suppressed on the tied continuation at bar 2 beat 1 (bar 2 accidental memory still updated if another F4 occurs later in bar 2). |
| **S7** | Velocity → Dynamics & Hairpins | Sequence `vel = [0.34, 0.50, 0.68, 0.86]`; separate spike `[0.50, 0.85, 0.50]` | Ramp emits `p`, `<` hairpin across notes 1–4, `f` on note 4; isolated spike emits accent `>` on note 2 without changing phrase dynamic. |
| **S8** | Duration snapping & overlap slurs (Option A) | Quarter-note beats (`interOnset = 1 q`): (a) `duration = 19/20 q` (95% gate), (b) `duration = 9/20 q` (45%), (c) `duration = 11/10 q` (110% overlap) | Default mode: (a) snaps cleanly to a plain quarter note; (b) snaps cleanly to a literal eighth note + eighth rest (no guessed staccato); (c) engraves as quarter note with a legato slur to the next note in the same voice. With optional off-by-default `"Staccato shorthand"` toggle ON: (b) collapses to quarter note + staccato dot (`.`). |
| **S9** | Score-local `"Play shown only"` | Scene with Violin, Viola, Cello (no Mixer solo); Score Custom checks Violin + Cello + `"Play shown only"` ON | `applyScorePlaybackFilter` passes only Violin & Cello events to `RollingScheduler`; Mixer `solo` and `mute` flags stay untouched. |
