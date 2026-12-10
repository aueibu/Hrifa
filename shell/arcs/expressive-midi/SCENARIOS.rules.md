# M3a scenarios: rule-based expression baseline

Phrase: bwv66.6, chorale bar 5 beat 4 to the fermata ending bar 7 (**Workbench bars 6 to 8 of the Bach demo**), 36 notes (a tied note counts once), all four parts. Every note, every rule, both strengths: `research/expressive-midi/scenarios/rules.bwv66.6-phrase5.csv` (generator `make_rule_scenarios.py` beside it). M3b's tests assert those numbers.

Deadpan (rules off): velocity 64, CC1 64, articulation 100 %, tempo 66 quarter notes per minute (909 ms per beat). Strength: off 0, low 0.5, high 1. Outputs: velocity, CC1 at the note start, onset shift in ms (later = positive), length in % of the written value (tempo changes show only in the onset shift). Rules add up; velocity clamps to 1 to 127.

## Candidate rules (after KTH Director Musices; our own numbers)

| Rule | What it does | At high strength |
| --- | --- | --- |
| Phrase arch | Swell to a peak 60 % of the way to the fermata, then ease off; a little faster at the peak, slower at both ends | velocity ±10, CC1 ±20, tempo ±5 % |
| High-loud | Higher notes louder, relative to the part's average pitch in the phrase | +1 velocity per semitone above (−1 below) |
| Final slowdown | Slow down over the 2 beats before the fermata (gently, then more); hold the fermata chord | up to +30 % beat length; fermata held 200 % |
| Duration contrast | Shorter-than-a-beat notes lighter and detached; longer notes a little louder | eighths −6 velocity, 70 % length; half notes +4 |
| Leap emphasis | A note reached by a leap of a fourth or more is leaned on and arrives a touch late | +8 velocity, +30 ms |

## Soprano line, all rules together

| Workbench bar, beat | Note | Low: velocity / onset ms / length % | High: velocity / CC1 / onset ms / length % |
| --- | --- | --- | --- |
| 6, 4 | C#5 | 61 / 0 / 100 | 57 / 44 / 0 / 100 |
| 7, 1 | A4 | 61 / +23 / 100 | 58 / 54 / +45 / 100 |
| 7, 2 | B4 | 64 / +35 / 100 | 65 / 63 / +69 / 100 |
| 7, 3 | C#5 | 68 / +36 / 100 | 72 / 73 / +71 / 100 |
| 7, 4 | A4 | 68 / +26 / 100 | 72 / 82 / +52 / 100 |
| 8, 1 | G#4 | 65 / +5 / 100 | 67 / 73 / +11 / 100 |
| 8, 2 | F#4 | 61 / +4 / 100 | 58 / 58 / +8 / 100 |
| 8, 3 (fermata) | G#4 | 60 / +70 / 150 | 56 / 44 / +140 / 200 |

## Where the rules disagree (high strength, each rule alone)

| Note | Phrase arch | High-loud | Final slowdown | Duration contrast | Leap emphasis | All |
| --- | --- | --- | --- | --- | --- | --- |
| Alto F#3, bar 8 beat 2.5 (octave drop) | 58 | **53** (lowest alto note) | +43 ms | 58, 70 % | **72**, +30 ms | 49, +79 ms, 70 % |
| Bass D4, bar 7 beat 1 (leap up a fourth) | 59 | 73 | 0 | 64 | 72, +30 ms | 75, +75 ms |
| Bass B2, bar 8 beat 1 (leap down a fifth, eighth) | 68 | 58 | 0 | 58, 70 % | 72, +30 ms | 64, +41 ms, 70 % |
| Fermata chord, bar 8 beat 3 | 54 (phrase end) | 56 to 62 | +119 ms, 200 % | 68 | alto/tenor 72 | 54 to 62, +140 to +170 ms, 200 % |

## Proposed answers (human decides)

1. **Rules:** all five. M3b renders each of your 3 chorales three ways: deadpan, low, high. You pick by ear rather than from numbers.
2. **Output:** velocity and a controller curve both. Note: in General MIDI, **CC1 is vibrato (mod wheel); loudness is CC11 (expression)**. Orchestral sample libraries use CC1 for loudness instead. Proposal: write the curve as CC11 for General MIDI playback, plus the same values on CC1 in a second file for sample libraries.
3. **Tempo:** 66 quarter notes per minute.
4. **MIDI layout:** one track per part (S, A, T, B on channels 1 to 4).
5. **Instrument:** General MIDI 53 "Choir Aahs" (sustained, so you hear the CC curve as well as velocity).
6. **The 3 chorales:** bwv66.6 (the demo you know), bwv127.5 (the crunchiest Bach moment, bar 7), and your Original Chorale 3 in C minor (Fr+6, tonicized iv, Picardy third).

## Checkpoint decisions

- 2026-12-09, human: "use the Gmin and Db maj original chorale / otherwise - yes to all". Answers 1 to 5 as proposed. Chorales (orchestrator reading, 4 instead of 3 because a render costs nothing): bwv66.6, bwv127.5, Original Chorale 1 (D-flat major), Original Chorale 2 (G minor).
- Orchestrator details for whole pieces (the sheet covers one phrase):
  - A phrase runs from the end of the previous fermata chord (or the piece start) to the next fermata chord; the fermata chord is every note starting where the soprano's fermata starts. Original chorales have no fermata marks: their phrase ends are the cadence chords at quarter 10 and quarter 20.
  - A held fermata delays everything after it by the extra hold time, so the next phrase never overlaps the held chord.
  - 2026-12-09, human after the first render: "really these datapoints should have written as continuous interpolated points rather than steps per not[e]". The controller curve (CC11, and CC1 in the copies) is continuous: the phrase-arch value evaluated along the score position (not per note), mapped through the performed timing, written whenever its rounded value changes, on all four channels. It holds the phrase-end value through a fermata hold and the delay after it. The per-note CC values in the CSV are the curve's values at each note's score position (its tempo-mapped time, before the leap rule's per-note lean of +15/+30 ms) and stay valid; a leaned note sounds slightly after its beat, so the value in effect at its note-on can be 1 higher or lower (orchestrator detail after the M3b curve review: the curve is shared by all four parts and follows the tempo, not one part's lean). Velocity stays per note (MIDI has no other place for it).
  - A tied note is one note (tie chains merged before the rules run; it sounds once). Found after the first M3b build: the sheet had counted the tenor's tied C#4 in Workbench bar 8 as two eighths; regenerated, only that note's numbers changed.
  - Leaps are measured within each part (previous note of the same part); high-loud uses each part's mean pitch within the phrase.
  - Files per chorale: deadpan (velocity 64, no controller), low and high with the curve on CC11, low and high with the same curve on CC1. Program change 52 (General MIDI 53 "Choir Aahs"), tempo 66, one track per part on channels 1 to 4.
