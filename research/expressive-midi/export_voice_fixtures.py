"""Export voice-splitter fixtures for the Bach chorales (expressive-midi M2).

Per chorale and staff (treble = S+A, bass = T+B): notes with exact quarter-note
fractions, the measure grid, the key, and the expected voice (upper part = 0).
Tied segments are merged into one note (a DAW clip holds one long note; the
splitter does its own barline splitting). Notes-only content (C0 "choice 1").

Usage (from research/expressive-midi/):
    ./.venv/Scripts/python.exe export_voice_fixtures.py          # 5 sample pieces
    ./.venv/Scripts/python.exe export_voice_fixtures.py --all    # full corpus, gitignored
"""

from __future__ import annotations

import argparse
import json
import sys
from fractions import Fraction
from multiprocessing import Pool
from pathlib import Path

import corpus_table as ct

HERE = Path(__file__).resolve().parent
SAMPLE_OUT = HERE.parent.parent / "shell" / "src" / "lib" / "expressive-midi" / "fixtures" / "chorale-voices.sample.json"
FULL_OUT = HERE / "out" / "chorale-voices.full.json"

STAFF_PARTS = {"treble": ["S", "A"], "bass": ["T", "B"]}
EXPECTED_VOICE = {"S": 0, "A": 1, "T": 0, "B": 1}


def rat(value: object) -> dict:
    f = Fraction(ct.frac_str(value))
    return {"num": f.numerator, "den": f.denominator}


def _frac(value: object) -> Fraction:
    return Fraction(ct.frac_str(value))


def merged_part_notes(part, dropped: list[int] | None = None) -> list[dict]:
    """Notes of one part with tied segments merged. Times are Fractions here.

    Zero-duration notes (grace notes) are dropped: a DAW clip cannot hold them. The count
    is added to ``dropped[0]`` when given.
    """
    from music21 import stream

    segments: list[tuple[Fraction, Fraction, int, str]] = []
    for m in part.getElementsByClass(stream.Measure):
        for el in m.recurse().notes:
            onset = _frac(el.getOffsetInHierarchy(part))
            dur = _frac(el.duration.quarterLength)
            subs = list(el.notes) if el.isChord else [el]
            for n in subs:
                if dur == 0:
                    if dropped is not None:
                        dropped[0] += 1
                    continue
                segments.append((onset, dur, n.pitch.midi, n.tie.type if n.tie is not None else ""))
    segments.sort(key=lambda s: (s[0], s[2]))
    out: list[dict] = []
    open_ties: dict[int, dict] = {}
    for onset, dur, midi, tie in segments:
        prev = open_ties.get(midi)
        if tie in ("stop", "continue") and prev is not None and prev["onset"] + prev["duration"] == onset:
            prev["duration"] += dur
            if tie == "stop":
                del open_ties[midi]
            continue
        note = {"midi": midi, "onset": onset, "duration": dur}
        out.append(note)
        if tie in ("start", "continue"):
            open_ties[midi] = note
        else:
            open_ties.pop(midi, None)
    return out


def measure_grid(part) -> list[dict]:
    from music21 import meter, stream

    measures = list(part.getElementsByClass(stream.Measure))
    starts = [_frac(m.getOffsetInHierarchy(part)) for m in measures]
    sigs: list[tuple[int, int]] = []
    cur = (4, 4)
    for m in measures:
        ts = m.getElementsByClass(meter.TimeSignature)
        if len(ts):
            cur = (int(ts[0].numerator), int(ts[0].denominator))
        sigs.append(cur)
    grid = []
    for i, m in enumerate(measures):
        if i + 1 < len(measures):
            end = starts[i + 1]
        else:
            end = max(starts[i] + _frac(m.duration.quarterLength), starts[i] + Fraction(4 * sigs[i][0], sigs[i][1]))
        grid.append(
            {
                "measureIndex": i,
                "startQuarter": rat(starts[i]),
                "endQuarter": rat(end),
                "timeSignature": {"numerator": sigs[i][0], "denominator": sigs[i][1]},
            }
        )
    return grid


def key_fifths(part) -> int:
    ks = list(part.recurse().getElementsByClass("KeySignature"))
    return int(ks[0].sharps) if ks else 0


def build_fixtures(piece_id: str, dropped: list[int] | None = None) -> list[dict]:
    from music21 import converter

    score = converter.parse(ct.source_file(piece_id))
    parts = list(score.parts)
    if len(parts) != 4:
        return []
    by_name = dict(zip(ct.PART_NAMES, parts))
    grid = measure_grid(parts[0])
    fifths = key_fifths(parts[0])
    fixtures = []
    for staff, names in STAFF_PARTS.items():
        notes = []
        for name in names:
            for n, note in enumerate(merged_part_notes(by_name[name], dropped)):
                notes.append(
                    {
                        "id": f"{piece_id}:{name}:{n}",
                        "part": name,
                        "midi": note["midi"],
                        "onset": rat(note["onset"]),
                        "duration": rat(note["duration"]),
                        "expectedVoice": EXPECTED_VOICE[name],
                    }
                )
        fixtures.append(
            {"pieceId": piece_id, "staff": staff, "keyFifths": fifths, "measureGrid": grid, "notes": notes}
        )
    return fixtures


def _worker(piece_id: str) -> tuple[list[dict], int]:
    dropped = [0]
    try:
        return build_fixtures(piece_id, dropped), dropped[0]
    except Exception as exc:
        print(f"skip {piece_id}: {exc!r}", file=sys.stderr)
        return [], 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--all", action="store_true", help="all four-part chorales to out/")
    ap.add_argument("--workers", type=int, default=6)
    args = ap.parse_args(argv)
    workers = max(1, min(args.workers, ct.MAX_WORKERS))
    ids = ct.list_piece_ids() if args.all else list(ct.SAMPLE_IDS)
    dest = FULL_OUT if args.all else SAMPLE_OUT
    fixtures: list[dict] = []
    dropped_total = 0
    with Pool(workers) as pool:
        for res, dropped in pool.imap(_worker, ids):
            fixtures.extend(res)
            dropped_total += dropped
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(fixtures, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"fixtures: {len(fixtures)}  notes: {sum(len(f['notes']) for f in fixtures)}  zero-duration dropped: {dropped_total}  -> {dest}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
