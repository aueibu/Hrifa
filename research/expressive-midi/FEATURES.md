# Corpus note table: column contract

`out/chorales.csv` (gitignored) holds one row per notated note of every four-part Bach chorale in the music21 corpus. Rests are not rows. Built by `corpus_table.py`; the column order below is the file order, and `tests/test_corpus_table.py` reads this table to check names, order and types.

Example values are the first soprano note of `bwv66.6` (a pickup note), except where a column says otherwise.

Type words: `text`, `int`, `float`, `bool` (`True`/`False`), `fraction` (exact `num/den`, never a float), a trailing `?` means the cell may be empty.

| column | type | meaning | example |
| --- | --- | --- | --- |
| piece_id | text | File stem of the chorale in the music21 corpus (`bach/<piece_id>`) | `bwv66.6` |
| source_path | text | Source file path relative to the music21 corpus directory | `bach/bwv66.6.mxl` |
| license_note | text | Rights note, the same on every row (the encodings carry no per-file rights line) | `music21 corpus (music21/corpus/license.txt); no per-file rights line; repo holds notes-only samples (expressive-midi C0, 2026-12-09)` |
| part | text | Voice: `S`, `A`, `T`, `B`, taken from the four parts in file order | `S` |
| staff | text | `treble` for S and A, `bass` for T and B | `treble` |
| measure | int | music21 measure number; a pickup bar is 0 | `0` |
| onset | fraction | Quarter notes from the piece start (the pickup bar starts at 0) | `0/1` |
| duration | fraction | Notated length in quarter notes; each tied segment has its own row | `1/2` |
| midi | int | MIDI note number (60 = middle C) | `73` |
| spelled | text | music21 `nameWithOctave`: `-` is flat, `#` is sharp | `C#5` |
| pitch_class | int | `midi` mod 12 (0 to 11) | `1` |
| beat | fraction | Beat position inside the bar, 1-based, in the meter's beat unit (4/1 is the fourth beat of a 4/4 bar) | `4/1` |
| beat_strength | float | music21 `beatStrength`: 1.0 downbeat, lower for weaker positions | `0.25` |
| key_signature | int | Sharps (negative: flats) of the key signature in force at the note's measure | `3` |
| analyzed_key | text | One value per piece: music21 `analyze('key')` | `f# minor` |
| interval_prev | int? | Semitones from the previous notated note in the same part (rests skipped; a tied continuation shows `0`); empty on the part's first note | (empty) |
| interval_next | int? | Semitones to the next notated note in the same part; empty on the part's last note | `-2` |
| tie | text? | `start`, `continue` or `stop` when the note is tied; empty otherwise | (empty) |
| fermata | bool | A fermata is written on the note (`bwv66.6`, soprano measure 1, onset `3/1`: `True`) | `False` |
| dynamic | text? | Dynamic mark written at the note's onset in the same part; empty when none (none occur in the corpus: 0 rows non-empty) | (empty) |
| articulation | text? | music21 articulation names written on the note, joined by `\|`; empty when none | (empty) |
| pickup | bool | The note lies in an incomplete first bar | `True` |

## Notes

- Chords: a part holding a chord gets one row per chord note, ordered by pitch inside one onset for the interval columns. The corpus has no such chords (0 counted).
- Pieces without exactly four parts are skipped (listed by `corpus_table.py` on each run).
- `bwv66.6` is not among the iterator's 371 chorale slots; the builder adds it by hand because it is the test chorale.
- Committed sample (`samples/chorales-notes.sample.csv`) has only `piece_id, part, measure, onset, duration, midi, fermata`. The other columns stay in the gitignored `out/` table.
