# DIGEST: expressive-midi

Builder summary (cost rule 6). Read this plus your milestone section in `old/ARC.baselines.md`; skip `DECISIONS.md` and `ARCHITECTURE.md`. Orchestrator overwrites it at milestone end.

## Contracts and shapes

- Exact time: onsets, durations and beats are quarter-note fractions from music21 (`Fraction`), written `num/den` (`3/2`, `0/1`). Never floats for time.
- Note table (M1): one row per notated note of each Bach chorale (`corpus.chorales.Iterator`, 371 pieces). Column list and meanings live in `research/expressive-midi/FEATURES.md` once M1 lands; the column list is in `old/ARC.baselines.md` M1.
- Committed data (C0 decision, "choice 1"): notes-only samples of about 5 chorales with only `piece_id, part, measure, onset, duration, midi, fermata`. Full tables stay in gitignored `research/expressive-midi/out/`. Why: the Bach encodings carry no license line.
- TS side (M2), import by file, never `src/lib/notation/index.ts` (barrel):
  - `separateMeasureVoices(notes, measureGrid: readonly MeasureSpan[], keyFifths = 0, options?: Partial<EngraveOptions>): readonly ScoreMeasure[]` (`src/lib/notation/voiceSeparation.ts:869`). Per measure, voices sorted by mean pitch, highest = `voiceIndex` 0; an empty bar is one voice 0 of rests.
  - `NotationNoteInput { id; sourceObjectId?; pitch: Pitch; onset: NotationRational; duration: NotationRational; velocity: number; isDrum? }` (`src/lib/notation/types.ts:171`).
  - `NotationRational { num; den }` (`types.ts:8`). `MeasureSpan { measureIndex; startQuarter; endQuarter; timeSignature }` (`src/lib/notation/rhythmSpelling.ts:159`).
  - Pitch: midicents (W-1), `pitchFromMidicents(midi * 100)` (`src/lib/pitch-output/pitch.ts:53`).
  - `TimeSignature { numerator; denominator }` (`types.ts:161`). `EngraveOptions.divisi` defaults to `false` (`types.ts:184-202`).
  - Output: `ScoreMeasure { measureIndex; startQuarter; timeSignature; keySignature; voices: ScoreVoice[] }`, `ScoreVoice { voiceIndex; stemDirection; items }`, `ScoreItem = ScoreNoteItem (note: ScoreNote) | ScoreChordItem (notes: ScoreNote[]) | ScoreRestItem` (`types.ts:221-294`). Every `ScoreNote` has `sourceNoteId` (the input note id); a note split at a barline gives several `ScoreNote`s with the same `sourceNoteId`; a chord item can hold notes from two different parts.
- M1 table facts: 333 four-part chorales built (18 with 5 to 12 parts skipped, human OK); fermatas are written only in the soprano part; no written dynamics or articulations anywhere.

## Boundaries

- Owned: `shell/arcs/expressive-midi/`, `shell/src/lib/expressive-midi/`, `research/expressive-midi/`. Everything else is read-only; never edit `src/lib/notation/` (workbench arc). Splitter problems go to the orchestrator for `BACKLOG.md`.
- Python runs on the PC in `research/expressive-midi/.venv` (Python 3.15.2, music21 10.5.2, pytest 9.2.0), at most 6 worker processes. Why: the human's PC stays usable; the VM is not used in this arc.
- Agents never play audio. American spelling. Builders never commit and never edit `old/ARC.baselines.md`, `old/PROGRESS.baselines.md` or this file.

## Key files

| Path | What |
| --- | --- |
| `research/expressive-midi/corpus_table.py` | M1 table builder |
| `research/expressive-midi/tests/test_corpus_table.py` | M1 tests |
| `research/expressive-midi/FEATURES.md` | Column contract |
| `research/expressive-midi/manifest.csv` | One row per chorale: id, source path, encoding software, sha256, license note |
| `research/expressive-midi/samples/` | Notes-only committed samples |
| `research/expressive-midi/export_voice_fixtures.py` | M2 fixtures: per chorale and staff, tied pieces merged, grace notes dropped; default writes the sample JSON, `--all` writes `out/chorale-voices.full.json` |
| `shell/src/lib/expressive-midi/voiceScore.ts` | Pure scoring: `classifyPieces` (correct, wrongVoice, chordMerged, split, missing), crossing flag, tallies |
| `shell/src/lib/expressive-midi/voiceSeparationCorpus.test.ts` | Sample report (CI), classifier tests, full-corpus report (skipped when the full JSON is absent). See the printed tables with `--reporter=verbose --disableConsoleIntercept` |
| `shell/src/lib/expressive-midi/fixtures/chorale-voices.sample.json` | Committed fixture, 5 chorales x 2 staves, 868 notes |
| `shell/src/lib/notation/lineFollowing.ts` | Option D (`EXPRESSIVEMIDI-2`): `isTwoLineStream`, `assignTwoLines` (higher mean pitch = upper line), `LEGATO_OVERHANG_RATIO` (shared with `voiceSeparation.ts`), `laneLineKeys`/`holdsOppositeLines` (no chord merge across a stream's two lines) |
| `shell/src/lib/notation/voiceSeparation.ts` | Splitter; two-line streams get forced voices [upper, lower] per bar |
| `shell/src/pages/composition-workbench/demoChorales.ts` | Demo `bach-chorale-bwv66-6` (`EXPRESSIVEMIDI-3`): treble S+A and bass T+B clips, onsets +3 quarters, 3 sharps |
| `research/expressive-midi/rules.py` | M3b expression rules over whole pieces (phrases, fermata chord, carried delay, tie chains merged); reproduces `scenarios/rules.bwv66.6-phrase5.csv` |
| `research/expressive-midi/render_midi.py` | Own SMF writer: deadpan/low/high (CC11) and low-cc1/high-cc1 per chorale, Choir Aahs (program 52), 66 per minute; `samples/midi/` committed |
| `shell/src/pages/composition-workbench/demoOriginalChorales.ts` | Five original chorale demos (`EXPRESSIVEMIDI-5`) through `buildChoraleProject` in `demoChorales.ts`; source `research/expressive-midi/original-chorales/` |
| `shell/src/lib/expressive-midi/voiceScore.ts` classes | correct, wrongVoice, unisonSame (identical unison, prints the same), chordMerged, split, missing |
| `shell/src/pages/composition-workbench/demoBlocks.ts` | `makeNotesBlock`, `DemoNoteSpec`, shared by the demo files (no import cycle) |
