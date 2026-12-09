"""Tests for corpus_table.py (expressive-midi M1)."""

from __future__ import annotations

import csv
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from fractions import Fraction
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import corpus_table as ct  # noqa: E402

FRACTION = re.compile(r"^-?\d+/\d+$")

# Expected values for bwv66.6, derived INDEPENDENTLY of music21 and of corpus_table.py:
# the raw MusicXML inside bach/bwv66.6.mxl was parsed with zipfile + xml.etree. Per part
# (S, A, T, B): count of <note> elements without <rest> (and without <grace>), count of
# <fermata> elements, onset = running sum of <duration>/<divisions> (quarter notes) with
# <backup>/<forward> applied. Bar 1 of every part is `number="0" implicit="yes"` holding
# exactly 1 quarter inside a 4/4 meter, so it is a pickup. test_raw_xml_matches_expected
# re-derives these numbers from the file on every run so the constants cannot drift.
EXPECTED = {
    "S": {"notes": 37, "fermatas": 6},
    "A": {"notes": 42, "fermatas": 0},
    "T": {"notes": 45, "fermatas": 0},
    "B": {"notes": 41, "fermatas": 0},
}
FIRST_ONSET = Fraction(0)
LAST_ONSET = Fraction(35)
PICKUP_QUARTERS = Fraction(1)


def raw_xml_stats(piece_id: str) -> dict:
    path = ct.source_file(piece_id)
    with zipfile.ZipFile(path) as zf:
        rootfile = ET.fromstring(zf.read("META-INF/container.xml")).find(".//rootfile").attrib["full-path"]
        root = ET.fromstring(zf.read(rootfile))
    out = {}
    for name, part in zip(ct.PART_NAMES, root.findall("part")):
        divisions = 1
        pos = Fraction(0)
        last_onset = Fraction(0)
        onsets: list[Fraction] = []
        fermatas = 0
        first_bar = None
        for index, meas in enumerate(part.findall("measure")):
            start = pos
            for el in meas:
                if el.tag == "attributes" and el.find("divisions") is not None:
                    divisions = int(el.find("divisions").text)
                elif el.tag == "note":
                    chord = el.find("chord") is not None
                    if el.find("rest") is None and el.find("grace") is None:
                        onsets.append(last_onset if chord else pos)
                        fermatas += len(el.findall(".//fermata"))
                    dur = el.find("duration")
                    if not chord and dur is not None:
                        last_onset = pos
                        pos += Fraction(int(dur.text), divisions)
                elif el.tag == "backup":
                    pos -= Fraction(int(el.find("duration").text), divisions)
                elif el.tag == "forward":
                    pos += Fraction(int(el.find("duration").text), divisions)
            if index == 0:
                first_bar = (meas.attrib.get("number"), meas.attrib.get("implicit"), pos - start)
        out[name] = {
            "notes": len(onsets),
            "fermatas": fermatas,
            "first": min(onsets),
            "last": max(onsets),
            "first_bar": first_bar,
        }
    return out


@pytest.fixture(scope="module")
def bwv_rows() -> list[dict]:
    result = ct.build_piece("bwv66.6")
    assert result["skipped"] == ""
    return result["rows"]


def features_columns() -> list[tuple[str, str]]:
    cols = []
    for line in (ROOT / "FEATURES.md").read_text(encoding="utf-8").splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if line.startswith("|") and len(cells) >= 4 and cells[0] not in ("column", "---"):
            cols.append((cells[0], cells[1]))
    return cols


def test_raw_xml_matches_expected() -> None:
    raw = raw_xml_stats("bwv66.6")
    for part, want in EXPECTED.items():
        assert raw[part]["notes"] == want["notes"]
        assert raw[part]["fermatas"] == want["fermatas"]
        assert raw[part]["first"] == FIRST_ONSET
        assert raw[part]["last"] == LAST_ONSET
        assert raw[part]["first_bar"] == ("0", "yes", PICKUP_QUARTERS)


def test_bwv66_6_table_matches_hand_counts(bwv_rows: list[dict]) -> None:
    for part, want in EXPECTED.items():
        rows = [r for r in bwv_rows if r["part"] == part]
        assert len(rows) == want["notes"]
        assert sum(1 for r in rows if r["fermata"]) == want["fermatas"]
        onsets = [Fraction(r["onset"]) for r in rows]
        assert min(onsets) == FIRST_ONSET
        assert max(onsets) == LAST_ONSET
        pickup_rows = [r for r in rows if r["pickup"]]
        assert pickup_rows and all(r["measure"] == 0 for r in pickup_rows)
        assert sum(Fraction(r["duration"]) for r in pickup_rows) == PICKUP_QUARTERS
        assert not any(r["pickup"] for r in rows if r["measure"] != 0)


def test_schema_follows_features_md(bwv_rows: list[dict]) -> None:
    cols = features_columns()
    assert [c for c, _ in cols] == ct.COLUMNS
    checks = {
        "text": lambda v: isinstance(v, str) and v != "",
        "text?": lambda v: isinstance(v, str),
        "int": lambda v: isinstance(v, int) and not isinstance(v, bool),
        "int?": lambda v: v == "" or (isinstance(v, int) and not isinstance(v, bool)),
        "float": lambda v: isinstance(v, float),
        "bool": lambda v: isinstance(v, bool),
        "fraction": lambda v: isinstance(v, str) and bool(FRACTION.match(v)),
    }
    for row in bwv_rows:
        assert list(row) == ct.COLUMNS
        for name, kind in cols:
            assert checks[kind](row[name]), (name, kind, row[name])
        assert row["source_path"] and row["license_note"]
    for row in bwv_rows:
        assert 0 <= row["pitch_class"] <= 11 and row["pitch_class"] == row["midi"] % 12
        assert row["tie"] in ("", "start", "continue", "stop")
    for part in ct.PART_NAMES:
        rows = [r for r in bwv_rows if r["part"] == part]
        assert rows[0]["interval_prev"] == "" and rows[-1]["interval_next"] == ""
        for a, b in zip(rows, rows[1:]):
            assert b["interval_prev"] == b["midi"] - a["midi"] == a["interval_next"]


def test_sample_file_is_notes_only_and_in_full_table() -> None:
    with (ROOT / "samples" / "chorales-notes.sample.csv").open(newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        assert reader.fieldnames == ct.SAMPLE_COLUMNS
        sample = list(reader)
    pieces = {r["piece_id"] for r in sample}
    assert pieces == set(ct.SAMPLE_IDS)
    assert 4 <= len(pieces) <= 6
    for piece in sorted(pieces):
        built = ct.build_piece(piece)["rows"]
        want = [
            {k: str(r[k]) for k in ct.SAMPLE_COLUMNS}
            for r in sorted(built, key=lambda r: (r["part"], Fraction(r["onset"]), r["midi"]))
        ]
        got = sorted(
            (r for r in sample if r["piece_id"] == piece),
            key=lambda r: (r["part"], Fraction(r["onset"]), int(r["midi"])),
        )
        assert sorted(map(tuple, (x.items() for x in got))) == sorted(map(tuple, (x.items() for x in want)))


def test_manifest_has_one_row_per_listed_piece_including_skipped() -> None:
    with (ROOT / "manifest.csv").open(newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        assert reader.fieldnames == ct.MANIFEST_COLUMNS
        rows = list(reader)
    ids = [r["piece_id"] for r in rows]
    assert len(ids) == len(set(ids)) and "bwv66.6" in ids
    for r in rows:
        assert re.fullmatch(r"[0-9a-f]{64}", r["sha256"]) and r["source_path"] and r["license_note"]
