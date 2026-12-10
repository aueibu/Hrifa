"""M3a scenario numbers: candidate expression rules applied to one chorale phrase.

Phrase: bwv66.6, onsets 20 to 29 (chorale bar 5 beat 4 to the fermata ending bar 7; Workbench demo bars 6-8).
Deadpan: velocity 64, CC1 64, articulation 100 %, tempo 66 quarter notes per minute.
Strength k: off 0, low 0.5, high 1.

Tied notes are merged into one note (a tie chain sounds once).

Outputs per note and rule: velocity, CC1 at the note onset, onset shift in ms (performed minus deadpan),
length in % of the written value (articulation; tempo changes show only in the onset shift).

Usage: python make_rule_scenarios.py <chorales.csv> <out.csv>
"""

import csv
import math
import sys
from fractions import Fraction

PIECE = "bwv66.6"
START, FERMATA_ONSET, END = Fraction(20), Fraction(27), Fraction(29)
TEMPO = 66
BEAT_MS = 60000 / TEMPO
STRENGTHS = {"low": 0.5, "high": 1.0}
RULES = ["arch", "highloud", "finalrit", "durcontrast", "leap"]


def arch(x):
    """Phrase arch: 0 at the start, 1 at 60 % of the way to the fermata, 0 at the fermata."""
    return x / 0.6 if x <= 0.6 else (1 - x) / 0.4


def pos(onset):
    return float((onset - START) / (FERMATA_ONSET - START))


def load(path):
    notes = []
    with open(path, newline="", encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            on = Fraction(r["onset"])
            if r["piece_id"] == PIECE and START <= on < END:
                notes.append({
                    "part": r["part"], "measure": int(r["measure"]), "onset": on, "dur": Fraction(r["duration"]),
                    "midi": int(r["midi"]), "name": r["spelled"], "leap": abs(int(r["interval_prev"])) if r["interval_prev"] else 0,
                    "fermata": on == FERMATA_ONSET,  # every voice holds the fermata chord (the source marks only the soprano)
                    "tie": r["tie"],
                })
    notes.sort(key=lambda n: (n["onset"], "SATB".index(n["part"])))
    # A tied note is one note: fold each tie chain (start, continue..., stop) into its first piece.
    merged, open_tie = [], {}
    for n in notes:
        head = open_tie.get(n["part"])
        if head is not None and n["tie"] in ("continue", "stop") and n["midi"] == head["midi"]:
            head["dur"] += n["dur"]
            head["fermata"] = head["fermata"] or n["fermata"]
            if n["tie"] == "stop":
                del open_tie[n["part"]]
            continue
        if n["tie"] == "start":
            open_tie[n["part"]] = n
        merged.append(n)
    return merged


def stretch(rule, k, onset):
    """Inter-onset stretch factor for the span starting at this onset (1 = deadpan)."""
    if rule == "arch":
        return 1 - k * 0.10 * (arch(min(pos(onset), 1.0)) - 0.5)
    if rule == "finalrit" and FERMATA_ONSET - 2 <= onset < FERMATA_ONSET:
        y = float((onset - (FERMATA_ONSET - 2)) / 2)
        return 1 + k * 0.30 * y * y
    return 1.0


def onset_ms(rule, k, points, onset):
    t = 0.0
    for a, b in zip(points, points[1:]):
        if a >= onset:
            break
        t += float(b - a) * BEAT_MS * stretch(rule, k, a)
    return t - float(onset - START) * BEAT_MS


def apply(rule, k, n, points, part_mean):
    vel, cc1, shift, length = 64.0, 64.0, onset_ms(rule, k, points, n["onset"]), 100.0
    if rule == "arch":
        d = k * 20 * (arch(min(pos(n["onset"]), 1.0)) - 0.5)
        vel += d
        cc1 += 2 * d
    elif rule == "highloud":
        vel += k * 1.0 * (n["midi"] - part_mean[n["part"]])
    elif rule == "finalrit":
        if n["fermata"]:
            length = 100 + k * 100
    elif rule == "durcontrast":
        if n["dur"] < 1:
            length -= k * 30
            vel -= k * 6
        elif n["dur"] > 1:
            vel += k * 4
    elif rule == "leap":
        if n["leap"] >= 5:
            vel += k * 8
            shift += k * 30
    return vel, cc1, shift, length


def main(src, out):
    notes = load(src)
    points = sorted({n["onset"] for n in notes} | {END})
    part_mean = {p: sum(n["midi"] for n in notes if n["part"] == p) / sum(1 for n in notes if n["part"] == p) for p in "SATB"}
    cols = ["part", "chorale_bar", "workbench_bar", "beat", "pitch", "written_quarters", "leap_in"]
    for rule in RULES + ["all"]:
        for s in STRENGTHS:
            cols += [f"{rule}_{s}_{o}" for o in ("vel", "cc1", "onset_ms", "length_pct")]
    rows = []
    for n in notes:
        bar_start = 1 + 4 * (n["measure"] - 1)
        row = {"part": n["part"], "chorale_bar": n["measure"], "workbench_bar": n["measure"] + 1,
               "beat": float(n["onset"] - bar_start + 1), "pitch": n["name"], "written_quarters": float(n["dur"]),
               "leap_in": n["leap"]}
        for s, k in STRENGTHS.items():
            tot = [64.0, 64.0, 0.0, 100.0]
            for rule in RULES:
                v = apply(rule, k, n, points, part_mean)
                row.update({f"{rule}_{s}_vel": round(v[0]), f"{rule}_{s}_cc1": round(v[1]),
                            f"{rule}_{s}_onset_ms": round(v[2]), f"{rule}_{s}_length_pct": round(v[3])})
                tot = [tot[0] + v[0] - 64, tot[1] + v[1] - 64, tot[2] + v[2], tot[3] + v[3] - 100]
            row.update({f"all_{s}_vel": max(1, min(127, round(tot[0]))), f"all_{s}_cc1": max(0, min(127, round(tot[1]))),
                        f"all_{s}_onset_ms": round(tot[2]), f"all_{s}_length_pct": round(tot[3])})
        rows.append(row)
    with open(out, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=cols)
        w.writeheader()
        w.writerows(rows)
    print(f"{len(rows)} notes; part means {({p: round(m, 1) for p, m in part_mean.items()})}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
