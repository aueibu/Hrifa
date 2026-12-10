"""Render the rule baseline to Standard MIDI Files (expressive-midi M3b).

Per chorale: deadpan.mid, low.mid, high.mid (curve on CC11), low-cc1.mid, high-cc1.mid, written to
out/midi/<chorale>/ and copied to samples/midi/<chorale>/ (notes-only data, licence choice 1 in ARC.md C0).
Format 1, conductor track (tempo 66, 4/4), one track per part (Soprano..Bass) on channels 1 to 4,
program change 52 (General MIDI 53 Choir Aahs), 480 ticks per quarter. No audio is played.

Usage: python render_midi.py [chorale ...]
"""

from __future__ import annotations

import csv
import json
import shutil
import struct
import sys
from fractions import Fraction
from pathlib import Path

import rules

ROOT = Path(__file__).resolve().parent
TABLE = ROOT / "out" / "chorales.csv"
ORIGINALS = ROOT / "original-chorales" / "chorales.json"
PPQ = 480
PROGRAM = 52
TRACK_NAMES = {"S": "Soprano", "A": "Alto", "T": "Tenor", "B": "Bass"}
CHORALES = ("bwv66.6", "bwv127.5", "original-1-db-major", "original-2-g-minor")
ORIGINAL_IDS = {"original-1-db-major": "db-major", "original-2-g-minor": "g-minor"}
ORIGINAL_FERMATAS = [Fraction(10), Fraction(20)]
VARIANTS: dict[str, tuple[dict[str, float] | rules.Settings, int | None]] = {
    "deadpan.mid": ({}, None),
    "low.mid": (rules.LOW, 11),
    "high.mid": (rules.HIGH, 11),
    "low-cc1.mid": (rules.LOW, 1),
    "high-cc1.mid": (rules.HIGH, 1),
    "tuned.mid": (rules.TUNED_A, 11),
    "tuned-cc1.mid": (rules.TUNED_A, 1),
}


def load_piece(name: str) -> tuple[list[rules.Note], list[Fraction]]:
    """Notes and fermata onsets of one chorale."""
    if name in ORIGINAL_IDS:
        data = {p["id"]: p for p in json.loads(ORIGINALS.read_text(encoding="utf-8"))}[ORIGINAL_IDS[name]]
        notes = [
            rules.Note(rules.PARTS[int(p)], Fraction(o).limit_denominator(64), Fraction(d).limit_denominator(64), int(m))
            for m, o, d, p in data["notes"]
        ]
        return notes, list(ORIGINAL_FERMATAS)
    rows = []
    with open(TABLE, newline="", encoding="utf-8") as fh:
        rows = [r for r in csv.DictReader(fh) if r["piece_id"] == name]
    return fold_ties(rows)


def fold_ties(rows: list[dict]) -> tuple[list[rules.Note], list[Fraction]]:
    """Table rows of one piece to notes (tie chains folded) and fermata onsets."""
    # fold each tie chain (start, continue..., stop; same part and midi) into its first piece
    chains: list[list] = []  # [part, onset, dur, midi, piece onsets]
    open_chain: dict[str, list] = {}
    fermatas: list[Fraction] = []  # the soprano fermata piece's own onset, before merging
    for r in sorted(rows, key=lambda r: (Fraction(r["onset"]), rules.PARTS.index(r["part"]))):
        part, midi, onset = r["part"], int(r["midi"]), Fraction(r["onset"])
        if part == "S" and r["fermata"] == "True":
            fermatas.append(onset)
        cur = open_chain.get(part)
        if r["tie"] in ("continue", "stop") and cur is not None and cur[3] == midi:
            cur[2] += Fraction(r["duration"])
            cur[4].append(onset)
            if r["tie"] == "stop":
                del open_chain[part]
            continue
        cur = [part, onset, Fraction(r["duration"]), midi, [onset]]
        chains.append(cur)
        if r["tie"] == "start":
            open_chain[part] = cur
        else:
            open_chain.pop(part, None)
    notes = [rules.Note(c[0], c[1], c[2], c[3], tuple(c[4])) for c in chains]
    return notes, fermatas


def vlq(n: int) -> bytes:
    out = [n & 0x7F]
    n >>= 7
    while n:
        out.append((n & 0x7F) | 0x80)
        n >>= 7
    return bytes(reversed(out))


def ticks(ms: float) -> int:
    return round(ms * PPQ / rules.BEAT_MS)


def track_chunk(events: list[tuple[int, int, bytes]]) -> bytes:
    """events: (tick, order, bytes); sorted, delta-coded, end-of-track added."""
    body, prev = b"", 0
    for tick, _, data in sorted(events, key=lambda e: (e[0], e[1])):
        body += vlq(tick - prev) + data
        prev = tick
    body += vlq(0) + b"\xff\x2f\x00"
    return b"MTrk" + struct.pack(">I", len(body)) + body


def meta(kind: int, data: bytes) -> bytes:
    return bytes([0xFF, kind]) + vlq(len(data)) + data


def note_spans(performed: list[rules.Performed]) -> dict[str, list[tuple[rules.Performed, int, int]]]:
    """Per part (note, on tick, off tick). Safety net: a part never overlaps its own next note."""
    out: dict[str, list[tuple[rules.Performed, int, int]]] = {}
    for part in rules.PARTS:
        mine = sorted((p for p in performed if p.note.part == part), key=lambda p: p.note.onset)
        out[part] = []
        for i, p in enumerate(mine):
            end = p.end_ms
            if i + 1 < len(mine):
                end = min(end, mine[i + 1].start_ms)
            on = ticks(p.start_ms)
            out[part].append((p, on, max(on + 1, ticks(end))))
    return out


def write_smf(
    path: Path, performed: list[rules.Performed], cc: int | None, curve: list[tuple[float, float]] | None = None
) -> float:
    """Write one file; returns the total length in ms. `curve` (ms, value) is written on controller `cc`."""
    conductor = [
        (0, 0, meta(0x51, round(60_000_000 / rules.TEMPO).to_bytes(3, "big"))),
        (0, 0, meta(0x58, bytes([4, 2, 24, 8]))),
    ]
    chunks = [track_chunk(conductor)]
    total = 0.0
    spans = note_spans(performed)
    for ch, part in enumerate(rules.PARTS):
        events = [(0, 0, meta(0x03, TRACK_NAMES[part].encode())), (0, 0, bytes([0xC0 | ch, PROGRAM]))]
        for p, on, off in spans[part]:
            events.append((on, 2, bytes([0x90 | ch, p.note.midi, p.velocity])))
            events.append((off, 0, bytes([0x80 | ch, p.note.midi, 0])))
            total = max(total, off * rules.BEAT_MS / PPQ)
        if cc is not None and curve:
            last = None
            for ms, v in curve:  # a controller event whenever the rounded value changes
                val = round(v)
                if val != last:
                    events.append((0 if last is None else ticks(ms), 1, bytes([0xB0 | ch, cc, val])))
                    last = val
        chunks.append(track_chunk(events))
    header = b"MThd" + struct.pack(">IHHH", 6, 1, len(chunks), PPQ)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(header + b"".join(chunks))
    return total


def render(name: str) -> dict[str, float]:
    notes, fermatas = load_piece(name)
    lengths: dict[str, float] = {}
    for fname, (strengths, cc) in VARIANTS.items():
        performed = rules.perform(notes, fermatas, strengths)
        curve = rules.controller_curve(notes, fermatas, strengths) if cc is not None else None
        lengths[fname] = write_smf(ROOT / "out" / "midi" / name / fname, performed, cc, curve)
    sample = ROOT / "samples" / "midi" / name
    sample.mkdir(parents=True, exist_ok=True)
    for fname in VARIANTS:
        shutil.copyfile(ROOT / "out" / "midi" / name / fname, sample / fname)
    print(f"{name}: {len(notes)} notes, deadpan {lengths['deadpan.mid'] / 1000:.1f} s, high {lengths['high.mid'] / 1000:.1f} s, tuned {lengths['tuned.mid'] / 1000:.1f} s")
    return lengths


if __name__ == "__main__":
    for chorale in sys.argv[1:] or CHORALES:
        render(chorale)
