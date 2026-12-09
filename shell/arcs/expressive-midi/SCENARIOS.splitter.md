# SCENARIOS: voice splitter fix (M2b)

Source: `research/expressive-midi/out/splitter-scenarios.txt` (full corpus, default options, 2026-12-09). Input = one clip per staff (S+A treble, T+B bass), as a chorale imported one track per staff arrives in the Workbench.

## What goes wrong today (one cause)

Inside one clip, the splitter fuses notes with the same onset and length into one chord BEFORE it forms lines (`voiceSeparation.ts`, events then lanes, lanes sorted by mean pitch per bar). Two effects:

- Chord merges: 41,274 notes (53.9%). 15,892 in bars where both parts have the same rhythm all bar; 25,382 in bars where they share only some onsets.
- Wrong voice: 5,267 notes. 4,384 because a lane mixes both parts (the fused chords drag a lane's mean pitch), 866 swapped voices, 6 real crossings, 11 other.

## Choices

- **A. Always two lines:** every two-note chord in a clip is split into an upper and a lower line, following each line from note to note.
- **B. Today:** fuse into chords.
- **C. Two lines only in bars where the parts move separately somewhere in that bar;** chords in bars where they move together all bar.
- **D. Two lines for the whole clip when the clip has two separate lines anywhere** (a note that starts or ends while the other line holds); otherwise chords, as today. Within two-line clips, lines are followed note to note, so lanes never mix parts.

## Scenario bars (stems: up = upper line, down = lower line)

| # | Bar | Input | B (today) | A | C | D |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `bwv66.6` bar 1, treble: S A4 B4 C#5 E5, A F#4 E4 E4 E4, all quarters together | same rhythm all bar | 4 chords, one stem | S up, A down | 4 chords, one stem | S up, A down (other bars of this clip have separate lines) |
| 2 | `bwv66.6` bar 4, bass: T B3 B3 (quarters) then B3 A3 G#3 with B; B eighths G#3 F#3 G#3 A3 then B3 B2 C#3 | bass moves in eighths under held tenor, then together | Bass eighths in the UPPER voice, tenor below, then T+B chords (12 notes wrong or merged) | T up, B down | T up, B down | T up, B down |
| 3 | `bwv324` bar 6, treble: S A4 x8 then E4, A D4 x8 then E4 (unison at the end) | same rhythm, ends on a unison | 9 chords | S up, A down; last E4 one notehead with two stems | 9 chords | same as A (clip has separate lines elsewhere) |
| 4 | Not a chorale: a piano clip of parallel thirds, C4+E4, D4+F4, E4+G4 quarters, no other notes | same rhythm throughout | 3 chords | E line up, C line down (two stems) | 3 chords | 3 chords (no separate lines anywhere in the clip) |

Where they differ: bar 1 (C differs from A and D), bar 4 (A differs from C and D). Bar 2 is fixed by every choice except B.

## Expected effect (to be measured in M2c)

- A and D: most chord merges in chorales become two lines; lanes stop mixing parts, which removes most of the 4,384 wrong-voice notes.
- C: the 15,892 notes in same-rhythm bars stay chords (about 21% of notes), so the expected-voice figure stays well below A and D.

## Checkpoint decisions

(none yet)
