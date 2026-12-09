# `src/lib/notation/` — Pure Score Engraving IR

Pure TypeScript notation core compiled by `tsconfig.lib.json` with zero React, DOM, VexFlow, or `src/pages/` dependencies.

## Modules

- **`types.ts`**: Exact reduced `NotationRational` quarter-beat arithmetic (`rat`, `ratAdd`, `ratSub`, `ratMul`, `ratDiv`, `ratCmp`, `ratEq`, `ratMin`, `ratMax`, `ratToNumber`), clef/key/meter inputs (`TrackClefSetting`, `ResolvedClef`, `KeySignatureSetting`, `TimeSignature`, `MeterChange`, `NotationNoteInput`, `EngraveOptions`), and the renderer-agnostic IR (`ScoreDocument`, `ScoreBracketGroup`, `ScoreStaff`, `ScoreMeasure`, `ScoreVoice`, `ScoreItem`, `ScoreNote`, `NoteDurationSpec`).
- **`keySignature.ts`**: Resolves `'auto'` key signatures from 12-EDO pitch-class sets (`resolveKeySignature`), builds diatonic alteration maps (`keySignatureAlterations`), and spells notes per measure (`spellNoteInMeasure`) with key-signature inheritance, SMuFL Sagittal (`sagittal-spartan`, `sagittal-13lim`) and standard (`default`) accidentals, barline memory reset, and tied-continuation accidental suppression.
- **`rhythmSpelling.ts`**: Snaps raw note durations (`snapNoteDuration`) cleanly without guessing staccato unless `staccatoShorthand` is enabled, splits notes across barlines and metric beat/midpoint boundaries (`splitNoteAcrossBarsAndBeats`), builds meter timelines (`buildMeasureGrid`), and fills intra-measure gaps with clean rests (`decomposeGapToRests`).
- **`clefInference.ts`**: Infers `treble`, `alto`, `bass`, `grand`, or `percussion` clefs from pitch ranges and drum flags (`inferTrackClef`) and splits grand-staff notes around middle C with voice-leading hysteresis (`assignGrandStaffHands`).
- **`voiceSeparation.ts`**: Separates overlapping object streams per measure into register-ordered voices (`separateMeasureVoices`), assigning `up`/`down`/`auto` stem directions, grouping same-onset chords, supporting `divisi` for 3+ voices, and omitting unused secondary voices on non-overlapping bars.
- **`expressionInference.ts`**: Infers dynamics (`ppp`..`fff`), crescendo/diminuendo hairpins, isolated velocity accents, legato overlap slurs, and optional staccato shorthand (`inferVoiceExpressions`).
- **`index.ts`**: Public barrel re-exporting all types and functions.
