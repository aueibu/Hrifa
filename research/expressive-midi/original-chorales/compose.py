"""The five chorales (soprano, bass, harmony per beat) and the run. Usage: python compose.py <out_dir>"""

import json
import sys
from pathlib import Path

import harmonize
from harmonize import (
    Chord, ct_dim7, dim7, dom7, ev, fr6, full_check, maj, merge_held, mnr, neap, nm, add_passing, solve, to_slices,
)

PC = {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "Fb": 4, "E#": 5, "F": 5, "F#": 6, "Gb": 6,
      "G": 7, "G#": 8, "Ab": 8, "A": 9, "Bbb": 9, "A#": 10, "Bb": 10, "B": 11, "Cb": 11, "Ebb": 2}


def p(name):
    """'Ab4' -> MIDI."""
    letter = name[:-1]
    octave = int(name[-1])
    return 12 * (octave + 1) + PC[letter]


def E(chord, s, b, dur=1):
    return ev(chord, p(s), p(b), dur)


def major_scale(t):
    return {(t + i) % 12 for i in (0, 2, 4, 5, 7, 9, 11)}


def minor_scale(t):
    # Harmonic minor for passing tones (raised 7).
    return {(t + i) % 12 for i in (0, 2, 3, 5, 7, 8, 11)}


# ---------- 1. Db major: bII6 + common-tone dim7 ----------
t = PC["Db"]
I, ii, IV, V, vi = maj("I", t), mnr("ii", t + 2), maj("IV", t + 5), maj("V", t + 7, no_double=(4,), tend={4: "up"}), mnr("vi", t + 9)
V7 = dom7("V7", t + 7)
CT = ct_dim7("CTo7", t)
N6 = neap("bII6 (Neapolitan)", t)
cad64 = maj("cad 6/4", t)
db = [
    E(I, "Ab4", "Db3"), E(CT, "Bb4", "Db3"), E(I, "Ab4", "Db3"), E(Chord("V6", t + 7, (0, 4, 7), no_double=(4,), tend={4: "up"}), "Ab4", "C3"),
    E(I, "F4", "Db3"), E(IV, "Bb4", "Gb2"), E(Chord("ii6", t + 2, (0, 3, 7)), "Bb4", "Gb2"), E(V, "C5", "Ab2"),
    E(Chord("I6", t, (0, 4, 7)), "Db5", "F2"), E(V, "C5", "Ab2"), E(I, "Db5", "Db3", 2),
    E(I, "F4", "Db3"), E(Chord("V6", t + 7, (0, 4, 7), no_double=(4,), tend={4: "up"}), "Eb4", "C3"), E(vi, "Db4", "Bb2"), E(IV, "Db4", "Gb2"),
    E(Chord("I6", t, (0, 4, 7)), "Db5", "F2"), E(N6, "Ebb5", "Gb2"), E(cad64, "Db5", "Ab2"), E(V7, "C5", "Ab2"),
    E(I, "Db5", "Db3", 4),
]

# ---------- 2. G minor: bII6 + deceptive cadence + tonicized III ----------
t = PC["G"]
i_, iv, V, VI, III = mnr("i", t), mnr("iv", t + 5), maj("V", t + 7, no_double=(4,), tend={4: "up"}), maj("VI", t + 8), maj("III", t + 3)
gm = [
    E(i_, "Bb4", "G2"), E(Chord("V6", t + 7, (0, 4, 7), no_double=(4,), tend={4: "up"}), "A4", "F#2"), E(i_, "G4", "G2"), E(Chord("i6", t, (0, 3, 7)), "D5", "Bb2"),
    E(Chord("iv6", t + 5, (0, 3, 7)), "C5", "Eb3"), E(V, "D5", "D3"), E(i_, "Bb4", "G2"), E(iv, "C5", "C3"),
    E(V, "A4", "D3"), E(dom7("V7", t + 7), "C5", "D3"), E(Chord("VI (deceptive)", t + 8, (0, 4, 7)), "Bb4", "Eb3", 2),
    E(III, "D5", "Bb2"), E(dom7("V6/5 of III", t + 10), "C5", "A2"), E(III, "D5", "Bb2"), E(Chord("iv6", t + 5, (0, 3, 7)), "C5", "Eb3"),
    E(i_, "Bb4", "G2"), E(neap("bII6 (Neapolitan)", t), "Ab4", "C3"), E(Chord("cad 6/4", t, (0, 3, 7)), "G4", "D3"), E(dom7("V7", t + 7), "F#4", "D3"),
    E(i_, "G4", "G3", 4),
]

# ---------- 3. C minor: Fr+6 + tonicized iv ----------
t = PC["C"]
i_, iv, VI = mnr("i", t), mnr("iv", t + 5), maj("VI", t + 8)
V = maj("V", t + 7, no_double=(4,), tend={4: "up"})
cm = [
    E(i_, "C5", "C3"), E(dom7("V4/2 of iv", t), "C5", "Bb2"), E(Chord("iv6", t + 5, (0, 3, 7)), "C5", "Ab2"), E(V, "B4", "G2"),
    E(i_, "C5", "C3"), E(Chord("iio6", t + 2, (0, 3, 6), fifth=None, omit5=False, no_double=(0, 6)), "D5", "F2"), E(V, "D5", "G2"), E(i_, "Eb5", "C3"),
    E(Chord("iv6", t + 5, (0, 3, 7)), "C5", "Ab2"), E(V, "B4", "G2"), E(i_, "C5", "C3", 2),
    E(i_, "Eb5", "C3"), E(Chord("V6", t + 7, (0, 4, 7), no_double=(4,), tend={4: "up"}), "D5", "B2"), E(i_, "Eb5", "C3"), E(iv, "F5", "F2"),
    E(Chord("iv6", t + 5, (0, 3, 7)), "C5", "Ab2"), E(fr6("Fr+6", t), "C5", "Ab2"), E(V, "B4", "G2"), E(dom7("V7", t + 7), "B4", "G2"),
    E(maj("I (Picardy third)", t), "C5", "C3", 4),
]

# ---------- 4. Ab major: Fr+6 + common-tone dim7 ----------
t = PC["Ab"]
I, ii, IV, V, vi = maj("I", t), mnr("ii", t + 2), maj("IV", t + 5), maj("V", t + 7, no_double=(4,), tend={4: "up"}), mnr("vi", t + 9)
ab = [
    E(I, "C5", "Ab2"), E(ct_dim7("CTo7", t), "B4", "Ab2"), E(I, "C5", "Ab2"), E(V, "Bb4", "Eb3"),
    E(I, "Ab4", "Ab2"), E(Chord("IV6", t + 5, (0, 4, 7)), "Db5", "F2"), E(ii, "Db5", "Bb2"), E(V, "Eb5", "Eb3"),
    E(I, "C5", "Ab2"), E(V, "Bb4", "Eb3"), E(I, "Ab4", "Ab2", 2),
    E(vi, "C5", "F2"), E(IV, "Db5", "Db3"), E(Chord("I6", t, (0, 4, 7)), "Eb5", "C3"), E(Chord("IV6", t + 5, (0, 4, 7)), "Db5", "F2"),
    E(fr6("Fr+6", t), "Bb4", "Fb2"), E(Chord("cad 6/4", t, (0, 4, 7)), "C5", "Eb2"), E(dom7("V7", t + 7), "Bb4", "Eb2", 2),
    E(I, "C5", "Ab2", 4),
]

# ---------- 5. E major: V/V/V7 chain + common-tone dim7 ----------
t = PC["E"]
I, ii, IV, V, vi = maj("I", t), mnr("ii", t + 2), maj("IV", t + 5), maj("V", t + 7, no_double=(4,), tend={4: "up"}), mnr("vi", t + 9)
em = [
    E(I, "G#4", "E3"), E(ct_dim7("CTo7", t), "G4", "E3"), E(I, "G#4", "E3"), E(Chord("V6", t + 7, (0, 4, 7), no_double=(4,), tend={4: "up"}), "F#4", "D#3"),
    E(I, "G#4", "E3"), E(IV, "A4", "A2"), E(V, "F#4", "B2"), E(I, "G#4", "E3"),
    E(Chord("ii6", t + 2, (0, 3, 7)), "F#4", "A2"), E(V, "F#4", "B2"), E(I, "G#4", "E3", 2),
    E(I, "B4", "E3"), E(dom7("V/V/V7 (C#7)", t + 9), "B4", "C#3"), E(dom7("V/V7 (F#7)", t + 2), "A#4", "F#2"), E(dom7("V7 (B7)", t + 7), "B4", "B2"),
    E(I, "G#4", "E3"), E(IV, "A4", "A3"), E(Chord("cad 6/4", t, (0, 4, 7)), "G#4", "B2"), E(dom7("V7", t + 7), "F#4", "B2"),
    E(I, "E4", "E2", 4),
]

CHORALES = [
    ("db-major", "Db major", -5, db, major_scale(PC["Db"])),
    ("g-minor", "G minor", -2, gm, minor_scale(PC["G"])),
    ("c-minor", "C minor", -3, cm, minor_scale(PC["C"])),
    ("ab-major", "Ab major", -4, ab, major_scale(PC["Ab"])),
    ("e-major", "E major", 4, em, major_scale(PC["E"])),
]


def minor_aug2(key):
    if 'minor' not in key:
        return set()
    t = PC[key.split()[0]]
    a, b = (t + 8) % 12, (t + 11) % 12
    return {(a, b), (b, a)}


def main(out_dir):
    out = Path(out_dir)
    report, data = [], []
    for cid, key, fifths, events, scale in CHORALES:
        total = sum(e["dur"] for e in events)
        harmonize.FORBID = minor_aug2(key)
        path, cost = solve(events)
        slices = to_slices(events, path)
        onsets = {s["on"] for s in slices}
        slices = add_passing(slices, scale, voices=(1, 2, 3), every=1)
        problems = full_check(slices)
        notes = merge_held(slices, onsets)
        report.append(f"== {key} ({cid}): {len(events)} chords, {total} quarters, cost {cost}, problems: {problems or 'none'}")
        on = 0
        for e, (a, tn) in zip(events, path):
            report.append(f"  bar {int(on // 4) + 1} beat {on % 4 + 1:g}: {e['chord'].label:22} S {nm(e['S'])} A {nm(a)} T {nm(tn)} B {nm(e['B'])}")
            on += e["dur"]
        passing = [s for s in slices if s["on"] % 1]
        report.append(f"  passing eighths: {len(passing)}")
        data.append({"id": cid, "key": key, "keyFifths": fifths, "lengthQuarters": total,
                     "notes": [[n["midi"], n["on"], n["dur"], n["part"]] for n in sorted(notes, key=lambda n: (n["on"], n["part"]))]})
    (out / "chorales.json").write_text(json.dumps(data), encoding="utf-8")
    (out / "chorales.txt").write_text("\n".join(report), encoding="utf-8")
    print("\n".join(r for r in report if r.startswith("==") or "passing" in r))


if __name__ == "__main__":
    main(sys.argv[1])
