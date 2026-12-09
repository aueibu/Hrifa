"""Build the Bach chorale note table (expressive-midi M1).

One row per notated note (rests are not rows) of every four-part chorale in the
music21 corpus. Times are exact quarter-note fractions written ``num/den``.
Column meanings: FEATURES.md (the column order there is the contract).

Usage (from research/expressive-midi/):
    ./.venv/Scripts/python.exe corpus_table.py --workers 6
    ./.venv/Scripts/python.exe corpus_table.py --only bwv66.6,bwv269 --out out/
    ./.venv/Scripts/python.exe corpus_table.py --samples-only
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import sys
import time
import zipfile
import xml.etree.ElementTree as ET
from fractions import Fraction
from multiprocessing import Pool
from pathlib import Path

HERE = Path(__file__).resolve().parent
MAX_WORKERS = 6  # the human's PC must stay usable

COLUMNS = [
    "piece_id",
    "source_path",
    "license_note",
    "part",
    "staff",
    "measure",
    "onset",
    "duration",
    "midi",
    "spelled",
    "pitch_class",
    "beat",
    "beat_strength",
    "key_signature",
    "analyzed_key",
    "interval_prev",
    "interval_next",
    "tie",
    "fermata",
    "dynamic",
    "articulation",
    "pickup",
]

# Why only these: the Bach encodings carry no license line (C0, 2026-12-09), so
# the committed samples hold only what our code re-derives, never encoder data.
SAMPLE_COLUMNS = ["piece_id", "part", "measure", "onset", "duration", "midi", "fermata"]

# Chosen from the full table, see the M1 report for why each one.
SAMPLE_IDS = ["bwv66.6", "bwv145.5", "bwv269", "bwv323", "bwv10.7"]

LICENSE_NOTE = (
    "music21 corpus (music21/corpus/license.txt); no per-file rights line; "
    "repo holds notes-only samples (expressive-midi C0, 2026-12-09)"
)

PART_NAMES = ["S", "A", "T", "B"]
STAFF = {"S": "treble", "A": "treble", "T": "bass", "B": "bass"}

MANIFEST_COLUMNS = ["piece_id", "source_path", "encoding_software", "sha256", "license_note"]
EXTENSIONS = ["mxl", "xml", "krn"]  # preference order when a piece has several files


def frac_str(value: object) -> str:
    """Exact fraction text. music21 gives Fraction, int, or a float that is exact (halves, quarters, ...).

    A float is converted exactly; if it is not a short binary fraction it was rounded somewhere
    upstream, so fail loudly instead of guessing (review finding M1-2).
    """
    if isinstance(value, Fraction):
        f = value
    elif isinstance(value, int):
        f = Fraction(value)
    else:
        f = Fraction(float(value))
        if f.denominator > 1024:
            raise ValueError(f"inexact time value {value!r}; expected a Fraction from music21")
    return f"{f.numerator}/{f.denominator}"


def corpus_root() -> Path:
    from music21 import common

    return Path(common.getCorpusFilePath())


def list_piece_ids() -> list[str]:
    """Unique chorale ids. The iterator lists 371 slots but some works repeat (350 unique)."""
    from music21 import corpus

    names = {name.split("/", 1)[1] for name in corpus.chorales.Iterator(returnType="filename")}
    # bwv66.6 is the C0 test chorale but is not in the iterator's 371 slots, so it is added by hand
    names.add("bwv66.6")
    return sorted({source_file(n).stem for n in names})


def source_file(piece_id: str) -> Path:
    root = corpus_root() / "bach"
    for ext in EXTENSIONS:
        path = root / f"{piece_id}.{ext}"
        if path.exists():
            return path
    # a few iterator names are a prefix of the file name (bwv18.5-l -> bwv18.5-lz)
    for ext in EXTENSIONS:
        found = sorted(root.glob(f"{piece_id}*.{ext}"))
        if found:
            return found[0]
    raise FileNotFoundError(piece_id)


def rel_source(path: Path) -> str:
    return path.relative_to(corpus_root()).as_posix()


def encoding_software(path: Path) -> str:
    """Software names from the file's own MusicXML <encoding> block ('' for Humdrum)."""
    if path.suffix == ".krn":
        return ""
    if path.suffix == ".mxl":
        with zipfile.ZipFile(path) as zf:
            container = ET.fromstring(zf.read("META-INF/container.xml"))
            rootfile = container.find(".//rootfile").attrib["full-path"]
            root = ET.fromstring(zf.read(rootfile))
    else:
        root = ET.parse(path).getroot()
    return "; ".join(e.text or "" for e in root.iter("software"))


def manifest_row(piece_id: str) -> dict[str, str]:
    path = source_file(piece_id)
    return {
        "piece_id": piece_id,
        "source_path": rel_source(path),
        "encoding_software": encoding_software(path),
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "license_note": LICENSE_NOTE,
    }


def build_piece(piece_id: str) -> dict:
    """Rows for one chorale. Returns {'piece_id', 'rows', 'chords', 'skipped'}."""
    from music21 import converter, expressions, stream

    path = source_file(piece_id)
    score = converter.parse(path)
    parts = list(score.parts)
    if len(parts) != 4:
        return {"piece_id": piece_id, "rows": [], "chords": 0, "skipped": f"{len(parts)} parts"}
    analyzed_key = str(score.analyze("key"))
    source_path = rel_source(path)
    chords = 0
    rows: list[dict] = []
    for part_name, part in zip(PART_NAMES, parts):
        dyn_at: dict[Fraction, str] = {}
        for d in part.recurse().getElementsByClass("Dynamic"):
            dyn_at[Fraction(d.getOffsetInHierarchy(part))] = d.value
        part_rows: list[dict] = []
        fifths = 0
        first_measure = True
        for m in part.getElementsByClass(stream.Measure):
            ks = m.getElementsByClass("KeySignature")
            if len(ks):
                fifths = int(ks[0].sharps)
            pickup = False
            if first_measure:
                pickup = bool(m.paddingLeft > 0 or m.duration.quarterLength < m.barDuration.quarterLength)
                first_measure = False
            for el in m.recurse().notes:
                onset = Fraction(el.getOffsetInHierarchy(part))
                is_chord = el.isChord
                if is_chord:
                    chords += 1
                subs = list(el.notes) if is_chord else [el]
                for n in subs:
                    ferm = any(isinstance(x, expressions.Fermata) for x in el.expressions) or any(
                        isinstance(x, expressions.Fermata) for x in n.expressions
                    )
                    part_rows.append(
                        {
                            "piece_id": piece_id,
                            "source_path": source_path,
                            "license_note": LICENSE_NOTE,
                            "part": part_name,
                            "staff": STAFF[part_name],
                            "measure": m.number,
                            "onset": frac_str(onset),
                            "duration": frac_str(el.duration.quarterLength),
                            "midi": n.pitch.midi,
                            "spelled": n.pitch.nameWithOctave,
                            "pitch_class": n.pitch.pitchClass,
                            "beat": frac_str(el.beat),
                            "beat_strength": float(el.beatStrength),
                            "key_signature": fifths,
                            "analyzed_key": analyzed_key,
                            "interval_prev": "",
                            "interval_next": "",
                            "tie": n.tie.type if n.tie is not None else "",
                            "fermata": ferm,
                            "dynamic": dyn_at.get(onset, ""),
                            "articulation": "|".join(a.name for a in el.articulations),
                            "pickup": pickup,
                            "_onset": onset,
                        }
                    )
        part_rows.sort(key=lambda r: (r["_onset"], r["midi"]))
        for i, r in enumerate(part_rows):
            if i > 0:
                r["interval_prev"] = r["midi"] - part_rows[i - 1]["midi"]
            if i + 1 < len(part_rows):
                r["interval_next"] = part_rows[i + 1]["midi"] - r["midi"]
            del r["_onset"]
        rows.extend(part_rows)
    return {"piece_id": piece_id, "rows": rows, "chords": chords, "skipped": ""}


def _worker(piece_id: str) -> dict:
    try:
        result = build_piece(piece_id)
        result["manifest"] = manifest_row(piece_id)
        return result
    except Exception as exc:  # keep going, report it
        return {"piece_id": piece_id, "rows": [], "chords": 0, "skipped": f"error: {exc!r}", "manifest": None}


def write_samples(table_path: Path, samples_path: Path) -> int:
    samples_path.parent.mkdir(parents=True, exist_ok=True)
    count = 0
    with table_path.open(newline="", encoding="utf-8") as src, samples_path.open(
        "w", newline="", encoding="utf-8"
    ) as dst:
        writer = csv.DictWriter(dst, fieldnames=SAMPLE_COLUMNS, lineterminator="\n")
        writer.writeheader()
        for row in csv.DictReader(src):
            if row["piece_id"] in SAMPLE_IDS:
                writer.writerow({k: row[k] for k in SAMPLE_COLUMNS})
                count += 1
    return count


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", default="out", help="output directory for chorales.csv")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--only", default="", help="comma-separated piece ids (skips manifest/samples)")
    ap.add_argument("--samples-only", action="store_true", help="rewrite samples from out/chorales.csv")
    args = ap.parse_args(argv)
    out_dir = Path(args.out)
    if not out_dir.is_absolute():
        out_dir = HERE / out_dir
    table_path = out_dir / "chorales.csv"
    samples_path = HERE / "samples" / "chorales-notes.sample.csv"
    if args.samples_only:
        print(f"samples rows: {write_samples(table_path, samples_path)}")
        return 0
    workers = max(1, min(args.workers, MAX_WORKERS))
    ids = [p.strip() for p in args.only.split(",") if p.strip()] or list_piece_ids()
    full_run = not args.only
    out_dir.mkdir(parents=True, exist_ok=True)
    start = time.time()
    total = chord_total = 0
    skipped: list[tuple[str, str]] = []
    manifest: list[dict] = []
    with table_path.open("w", newline="", encoding="utf-8") as fh, Pool(workers) as pool:
        writer = csv.DictWriter(fh, fieldnames=COLUMNS, lineterminator="\n")
        writer.writeheader()
        for res in pool.imap(_worker, ids):
            if res["manifest"]:
                manifest.append(res["manifest"])
            if res["skipped"]:
                skipped.append((res["piece_id"], res["skipped"]))
                continue
            writer.writerows(res["rows"])
            total += len(res["rows"])
            chord_total += res["chords"]
    if full_run:
        with (HERE / "manifest.csv").open("w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=MANIFEST_COLUMNS, lineterminator="\n")
            w.writeheader()
            w.writerows(manifest)
        write_samples(table_path, samples_path)
    print(f"pieces: {len(ids)}  rows: {total}  chords: {chord_total}  skipped: {skipped}")
    print(f"wall time: {time.time() - start:.1f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
