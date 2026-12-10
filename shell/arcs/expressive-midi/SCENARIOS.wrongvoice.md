# M2d scenarios: the remaining wrong-voice notes

Source: full corpus after option D (`1b3315c7`), 76,599 notes, 3,455 in the wrong voice. Counted on the PC with a throwaway simulation that reproduces today's splitter (3,453 of 3,455); output in `research/expressive-midi/out/wrong-voice-variants.txt` (gitignored). "Bar" is the chorale bar (pickup = bar 0); the Workbench bar in the chorale demo is one more.

## Causes

| Cause | Wrong notes today | Visible in the score? |
| --- | --- | --- |
| A. Both parts start on the same note with different lengths; the following notes stay in the swapped voice | about 1,600 | Yes |
| B. Both parts start on the same note with the same length | 1,382 | No: either labeling prints the same two notes |
| C. Real voice crossing (tenor below bass, alto above soprano) | 313, plus about 160 that start at a unison | Yes |

## Rules tried (wrong notes, full corpus)

| Rule | Wrong |
| --- | --- |
| Today: at a shared onset, higher note = upper voice | 3,453 |
| A-fix: at a unison with different lengths, the part that moves next decides: if its next note is above the held unison note, it is the upper voice | **1,855** (1,382 of them cause B) |
| Follow lines through crossings (nearest pitch at shared onsets) | 10,190 |
| A-fix + follow only small crossings | 1,889 |

## Scenario bars

1. **Cause A, bwv66.6 bar 7 treble (Workbench bar 8):** soprano F#4 quarter, alto F#4 eighth then F#3 eighth. Today: alto prints stems up, soprano stems down for that beat. A-fix: soprano up, alto down. Same in bwv66.6 bar 5 bass (Workbench bar 6): tenor F#3 eighth then D4, bass F#3 quarter.
2. **Cause B, bwv66.6 bar 1 bass (Workbench bar 2):** tenor and bass both A3 quarter. Prints the same either way; the scorer counts it wrong.
3. **Cause C, bwv10.7 bar 6 bass:** tenor G3, bass C4 (bass above tenor). Today and with the A-fix the bass prints stems up. Following through the crossing would fix this bar but breaks far more elsewhere.

## Proposed answers (human decides)

1. Cause A: adopt the A-fix (unison with different lengths: the part that moves next up is the upper voice; if nothing decides, today's choice).
2. Cause B: change only the scorer: an identical unison counts as correct ("looks the same") and is reported as its own count.
3. Cause C: keep today's rule (higher note stems up). Pitch alone cannot tell a crossing from a swap (following lines through crossings triples the errors). Not checked here: whether separate clips per part keep crossings right.

## Checkpoint decisions

- 2026-12-09, human: "yes to all" (answers 1, 2 and 3 as proposed).
- 2026-12-09, orchestrator detail after the M2d review (fixed 2 Bach notes: wrong voice 475 to 473): a note starting alone when one line has truly ended and the other is free only by legato overhang goes to the line that ended; nearest pitch decides only when both are free the same way.

## M2d contract

1. In a two-line stream, two notes starting together on the same pitch (a unison) with different durations: find the first note of the stream that starts at or after the end of the shorter unison note and before the longer one ends. If it is higher than the unison pitch, the shorter note's line is the upper line; if lower, the lower line. If there is no such note, or it equals the unison pitch, keep today's choice. Everything else in option D is unchanged.
2. Scorer (`voiceScore.ts`): a note in the wrong voice whose other-part twin has the same pitch, onset and duration is a new class `unisonSame` ("looks the same"), counted apart from `wrongVoice` and not as correct-voice in the ratchet's figure; reports print it as its own column.
3. Real crossings: unchanged.
