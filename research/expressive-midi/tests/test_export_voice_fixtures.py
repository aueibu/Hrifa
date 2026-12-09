"""Tests for export_voice_fixtures.py (expressive-midi M2)."""

from __future__ import annotations

import sys
from fractions import Fraction
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import corpus_table as ct  # noqa: E402
import export_voice_fixtures as ev  # noqa: E402


def _fr(r: dict) -> Fraction:
    return Fraction(r["num"], r["den"])


def _raw_segments(piece_id: str, part_name: str) -> list[tuple[Fraction, Fraction, int, str]]:
    from music21 import converter

    score = converter.parse(ct.source_file(piece_id))
    part = list(score.parts)[ct.PART_NAMES.index(part_name)]
    out = []
    for el in part.recurse().notes:
        for n in list(el.notes) if el.isChord else [el]:
            out.append(
                (
                    Fraction(el.getOffsetInHierarchy(part)),
                    Fraction(el.duration.quarterLength),
                    n.pitch.midi,
                    n.tie.type if n.tie is not None else "",
                )
            )
    out.sort(key=lambda s: (s[0], s[2]))
    return out


def _by_staff(piece_id: str) -> dict[str, dict]:
    return {f["staff"]: f for f in ev.build_fixtures(piece_id)}


def test_bwv66_6_counts_minus_tie_continuations():
    fx = _by_staff("bwv66.6")
    for staff, names in ev.STAFF_PARTS.items():
        expected = 0
        for name in names:
            segs = _raw_segments("bwv66.6", name)
            expected += sum(1 for s in segs if s[3] not in ("stop", "continue"))
        assert len(fx[staff]["notes"]) == expected


def test_expected_voice_matches_part():
    for fixture in _by_staff("bwv66.6").values():
        for note in fixture["notes"]:
            assert note["expectedVoice"] == ev.EXPECTED_VOICE[note["part"]]
            assert note["id"].startswith(f"bwv66.6:{note['part']}:")


def test_grid_contiguous_with_pickup():
    for fixture in _by_staff("bwv66.6").values():
        grid = fixture["measureGrid"]
        assert [g["measureIndex"] for g in grid] == list(range(len(grid)))
        assert _fr(grid[0]["startQuarter"]) == 0
        assert _fr(grid[0]["endQuarter"]) == 1
        for a, b in zip(grid, grid[1:]):
            assert a["endQuarter"] == b["startQuarter"]


def test_tied_pair_becomes_one_note():
    for piece_id in ("bwv269", "bwv10.7"):
        fx = _by_staff(piece_id)
        for name in ct.PART_NAMES:
            segs = _raw_segments(piece_id, name)
            for i, (onset, dur, midi, tie) in enumerate(segs):
                if tie != "start":
                    continue
                nxt = [s for s in segs[i + 1 :] if s[0] == onset + dur and s[2] == midi and s[3] == "stop"]
                if not nxt:
                    continue
                total = dur + nxt[0][1]
                staff = "treble" if name in ("S", "A") else "bass"
                notes = fx[staff]["notes"]
                match = [
                    n
                    for n in notes
                    if n["part"] == name and _fr(n["onset"]) == onset and n["midi"] == midi
                ]
                assert len(match) == 1
                assert _fr(match[0]["duration"]) == total
                # the continuation is not a separate note
                assert not [n for n in notes if n["part"] == name and _fr(n["onset"]) == onset + dur and n["midi"] == midi]
                return
    raise AssertionError("no tied pair found in bwv269 / bwv10.7")


def test_no_zero_duration_notes():
    for piece_id in ct.SAMPLE_IDS:
        for fixture in ev.build_fixtures(piece_id):
            for note in fixture["notes"]:
                assert _fr(note["duration"]) > 0


def test_grace_notes_are_dropped_and_counted():
    # bwv299 has two zero-duration soprano grace notes (bars 13 and 15, found in out/chorales.csv);
    # the sample pieces have none, so this piece is what proves the drop (M2 re-review, Low).
    dropped = [0]
    fixtures = ev.build_fixtures("bwv299", dropped)
    assert dropped[0] == 2
    assert fixtures and all(_fr(n["duration"]) > 0 for f in fixtures for n in f["notes"])
