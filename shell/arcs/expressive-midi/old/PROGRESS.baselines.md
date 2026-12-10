# PROGRESS

Orchestrator only; keep <= 60 lines (hard ceiling 75, exactly one `## Next action`, `WORKFLOWV2-1`). Resume via `node scripts/arc.mjs status expressive-midi`.

## Status
- Arc: expressive-midi (`arcs/expressive-midi`)
- Current milestone: none (all done)
- State: CLOSED 2026-12-09 (gate exit 0); approved 2026-12-09 ("yes add row and approve arc and begin"; Humdrum row added to M4)

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Draft | `old/ARC.baselines.md`, `old/PROGRESS.baselines.md`, `old/HANDOFF.md` drafted 2026-12-09 | none run | Human: "Lets do this via a proper arc itself - can you draft the arc + handoff and then I will start a new conversation" |
| Draft answers | 2026-12-09, open questions closed | none run | Name: "expressive midi is fine". Scope: "chorales for now as a proof - others later". Data: samples plus manifest ("sounds good"). Compute: "we can run on my pc for now". Eclectic: "the text in handoff is the intended text" (plain `.onnx` files usable for reference and training) |

| Setup | Branch rebased onto `main` `b333eb1`; `check:expressive-midi` added to `package.json` | not run (rule 15 check deferred to the M1 precondition: this worktree has no `node_modules` yet) | Arc works on branch `worktree-expressive-midi-arc-draft` (worktree); the human merges it into `main` |

| C0 | Scan done 2026-12-09 (scout ~41k tokens, 9 calls); stopped at the license checkpoint | probe scripts only | Results below |

| M1 | Table built: 351 pieces listed, 333 four-part built, 18 skipped (5 to 12 parts), 77,395 rows, 0 chords, 10.6 s on 6 workers; sample 5 chorales (`bwv66.6, bwv145.5, bwv269, bwv323, bwv10.7`), 884 rows, 7 columns; `EXPRESSIVEMIDI-1` added | `pytest tests/test_corpus_table.py`: 5 passed (builder, then me twice) | Builder fresh, 89k tokens, 33 calls. Reviewer PASS (52k, 11 calls), 5 Low: fixed #2 (inexact time now raises), #4 (test name), #5 (`FEATURES.md` tie interval 0); #1 to human; #3 (`--only` overwrites `out/`) noted. Iterator has 350 unique pieces; `bwv66.6` added by hand |

| M2 pre | `yarn install --immutable` in this worktree (real `node_modules`, no junction, 20 s); precondition parts green | `typecheck` exit 0; `check:boundaries` ok (1465 files, 0 violations) | Gate itself not run (GOVERNANCE-14: once at arc end) |

| M2 | Splitter scored per staff (one clip per staff, tied pieces merged, 3 grace notes dropped). Full: 76,599 notes, 39.24% expected voice, 53.9% chord-merged, 6.7% wrong voice, 124 split, 0 missing; without chord-merged 85.1%. Sample: 868 notes, 36.98%, without chord-merged 90.4%. `divisi` changes nothing (acts after chords form, `voiceSeparation.ts:961`). Worst: bwv278 b8 bass 19; bwv324 b6 bass 18, treble 18; bwv180.7 b8 bass 16; bwv227.7 b6 bass 16 | vitest `voiceSeparationCorpus.test.ts` 8 passed; pytest `test_export_voice_fixtures.py` 6 passed (me) | Builder 94k + resume 9k. Reviewer FAIL (2 Medium: split class, classifier untested), fixed by builder, focused re-review PASS; I added the grace-note proof test (Low). 2 `[workbench]` items in `BACKLOG.md` (Known small issues). Sample JSON 124 KB (cap is for .ts only): human |

| M2b/M2c | Human: "D pls" (`EXPRESSIVEMIDI-2`). Option D built (`lineFollowing.ts`, shared 25% legato tolerance). Full: 95.49% expected voice (73,144/76,599), wrong voice 3,455 (4.5%), chord-merged 0, split 0; sample 813/868 (93.66%). Chorale demo `bach-chorale-bwv66-6` (`EXPRESSIVEMIDI-3`), served from this worktree on port 5175; human after the look: "looks great!". Low alto F#3 in bwv66.6 bar 7 is in the source MusicXML (check against Humdrum at M4). Ratchet: sample ≥ 813/868 | voiceSeparation 12, ScorePanel 12, scoreAdapter 7, corpus 9, demoProjects 3, projects 44 passed; typecheck 0; boundaries ok (me) | Builder M2c (stopped on legato, I chose the shared tolerance); demo builder 100k/58 calls; I moved `makeNotesBlock` to `demoBlocks.ts` (import cycle). Reviewer PASS (69k, 17 calls): 1 Medium (lower line entering first labeled upper; fix: higher mean pitch = upper line) + 4 Low (multi-stream line fusion, 2 doc wordings, missing tests), all fixed (builder 77k, 19 calls; docs by me). Rechecked: voiceSeparation 16, corpus 9, scoreAdapter 7, ScorePanel 12, demoProjects 3; figures unchanged |

| M2d | Causes counted (throwaway simulation matched 3,453 of 3,455): 94.6% start at a unison. Human "yes to all" (`EXPRESSIVEMIDI-4`). Built: unison look-ahead + `unisonSame` class. Full: correct 73,144 → 74,744 (97.58%), wrongVoice 3,455 → 473, unisonSame 1,382; sample 825/868 (11 wrong, 32 unisonSame); ratchet 825 | voiceSeparation 19, corpus 10, scoreAdapter 7, ScorePanel 12, demoProjects 3; typecheck 0 (me) | Builder 94k, 41 calls. Reviewer PASS (48k, 7 calls): legato tie-break (Low-Medium) + 3 Low, fixed (builder 70k; +2 correct). Human asked for 5 original chorales (`EXPRESSIVEMIDI-5`): composed by me in `research/expressive-midi/original-chorales/` (part-writing search, all checks clean); demo builder 80k, 19 calls. Rechecked: voiceSeparation 22, corpus 10, scoreAdapter 7, ScorePanel 12, demoProjects 4, projects 44, typecheck 0, boundaries ok |
| M3a/M3b | Scenarios: bwv66.6 phrase 5, 5 rules x 2 strengths; human "use the Gmin and Db maj original chorale / otherwise - yes to all". Built `rules.py`, `render_midi.py` (own SMF writer), 20 sample files (4 chorales x deadpan/low/high/low-cc1/high-cc1, 80 KB). Notes 163/242/83/82; deadpan to high: 32.7 to 40.6 s, 43.6 to 50.4 s, 21.8 to 28.0 s (both originals) | `pytest tests` 36 passed (me); byte check of all 20 files: counts right, no hanging or overlapping notes (me) | Builder 85k + 2 resumes. My spec counted a tied note twice: fixed (tie chains merged, CSV 36 rows, only that note changed). Reviewer PASS (62k): 1 Medium (held fermata overlapped the next phrase by up to 121 ms at high; carried delay now from the chord's real end, 0 ms) + Lows (test gaps, tie into fermata, test wrote into out/), all fixed |
| M3b curve | Human: "really these datapoints should have written as continuous interpolated points rather than steps per not[e]". Controller now a continuous arch curve (written on every 1-step change, all 4 channels, held through fermata holds): 81 to 481 events per channel, largest step 1 | `pytest tests` 47 passed; byte check of 16 shaped files: steps 1, no repeats (me) | Builder resumes. Reviewer FAIL: leaned notes read the curve 1 off the CSV; resolved by spec wording (values at the tempo-mapped beat, shared curve follows tempo, not a part's lean); test gaps fixed |
| M3b tuned | Human verdict per variable; per-variable settings, raised-cosine phrase swell; A/B (piece-level swell) rendered, human chose A; `tuned.mid` + `tuned-cc1.mid` per chorale | `pytest tests` 96 passed; byte checks of tuned files (me); old files unchanged in git | Reviewer PASS: settings independent; Medium test gap (tuned choices not pinned) fixed with 12 frozen hashes + direct checks |
| M4 + gate | `PROPOSAL.next-arc.md`; human chose performance data (piano phrase shape + strings swell), browser, non-commercial-trained models may ship | Gate `check:expressive-midi` exit 0 (typecheck, boundaries, corpus ratchet 10 tests), human "yes"; `src/` unchanged since M2d, whose covering tests passed | Research agent checked 13 dataset licenses; Essen ruled out (academic single-user only). Correction: piano does teach phrase swells (human) |

## C0 results
- Arcs active: expressive-midi, workbench, interval-placement, ratio-rhythm. Locks: none committed on `main`; the main checkout has workbench's uncommitted `ARCHITECTURE.md` row (not ours).
- Splitter: `separateMeasureVoices(notes, measureGrid: MeasureSpan[], keyFifths = 0, options?: Partial<EngraveOptions>): ScoreMeasure[]` (`voiceSeparation.ts:869`). Per measure, voices sorted by mean pitch, highest = `voiceIndex` 0 (`:942`); empty bar = one voice 0 of rests (`:897`).
- Shapes: `NotationNoteInput {id, sourceObjectId?, pitch: Pitch, onset, duration: NotationRational, velocity, isDrum?}` (`types.ts:171`); `NotationRational {num, den}` (`types.ts:8`); `MeasureSpan {measureIndex, startQuarter, endQuarter, timeSignature}` (`rhythmSpelling.ts:159`). Pitch: midicents per W-1, `pitchFromMidicents(midi * 100)` (`pitch.ts:53`; MIDI 60 = cents 0); `edoPitch(12, step)` also exists (`:44`).
- Imports: `src/lib/notation/index.ts` is a barrel (import by file). No importer of `voiceSeparation.ts` outside notation; `types.ts` is imported by ~15 workbench files.
- Decisions: W-1 (midicents), W-176 (notation IR core), W-177 (clef, key signature). Prefix registry at `DECISIONS.md:16`, row format `| W | workbench | W-1 |`. Backlog: nothing on voice separation; velocity and humanize items are `[workbench]`.
- PC: Python 3.15.2, music21 10.5.2, numpy 2.5.5, pytest 9.2.0 in `research/expressive-midi/.venv`. Parse of `bach/bwv66.6`: 0.15 s (full build likely ~1 to 2 min).
- Corpus: 371 chorales (`corpus.chorales.Iterator`); 433 Bach files (408 `.mxl`, 3 `.krn`, 2 `.xml`, 20 `.rntxt` Roman-numeral analyses). Encoded with MuseScore 2.1.0/music21 5.3.0 (334 files, 2018-08-11) or Finale with Dolet (2007 to 2008).
- License: no rights or encoder line in any of the 414 Bach files. Only `music21/corpus/license.txt` applies: shipped "with the permission of the encoders"; some encodings "may not be used for commercial uses... see the licenses embedded". Bach has none embedded, so it is unclear (checkpoint).

## Shared touches (locks taken)
- `package.json`: locked 2026-12-09 for the setup script line; released by the setup commit.
- `src/lib/notation/voiceSeparation.ts` and its test: locked 2026-12-09 for M2c (branch rebased onto `main` `50ffbe29`, workbench score-notation arc closed).
- `src/pages/composition-workbench/demoProjects.ts`, its test, `demoChorales.ts`, `demoBlocks.ts`: locked 2026-12-09 for the M2c look demo (`EXPRESSIVEMIDI-3`).

## Open questions for human
None. (License: "choice 1", notes-only samples; see `old/ARC.baselines.md` C0.)

## Notes
- The `check:expressive-midi` precondition is checked before M2, not M1: M1 is Python only and touches no TS, and this worktree needs `node_modules` first.

## Next action
None: arc closed. The human merges `worktree-expressive-midi-arc-draft` into `main`; the next arc starts from `PROPOSAL.next-arc.md` (Checkpoint decisions).
