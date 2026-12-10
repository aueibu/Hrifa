"""Original four-part chorales: I write soprano, bass and harmony per beat; a search fills alto and tenor
under common-practice part-writing rules, adds a few passing eighths, then validates on an eighth grid.

Usage: python harmonize.py <out_dir>
Writes chorales.json (notes per chorale) and chorales.txt (chord listing + validation report).
"""

import itertools
import json
import sys
from pathlib import Path

S_RANGE = (60, 79)
A_RANGE = (55, 74)
T_RANGE = (48, 67)
B_RANGE = (38, 62)


class Chord:
    def __init__(self, label, root, intervals, fifth=7, no_double=(), tend=None, omit5=True):
        self.label = label
        self.pcs = [(root + i) % 12 for i in intervals]
        self.fifth = (root + fifth) % 12 if fifth is not None and omit5 else None
        self.no_double = {(root + i) % 12 for i in no_double}
        self.tend = {(root + k) % 12: v for k, v in (tend or {}).items()}
        self.third = (root + intervals[1]) % 12


def maj(label, r, **kw):
    return Chord(label, r, (0, 4, 7), **kw)


def mnr(label, r, **kw):
    return Chord(label, r, (0, 3, 7), **kw)


def dim(label, r, **kw):
    return Chord(label, r, (0, 3, 6), fifth=None, omit5=False, no_double=(0, 6), **kw)


def dom7(label, r):
    # Third (leading tone of the target) up, seventh down; neither doubled.
    return Chord(label, r, (0, 4, 7, 10), no_double=(4, 10), tend={4: "up", 10: "down"})


def dim7(label, r):
    return Chord(label, r, (0, 3, 6, 9), fifth=None, omit5=False, no_double=(0, 3, 6, 9), tend={0: "up", 9: "down"})


def ct_dim7(label, tonic):
    # Common-tone diminished seventh over the tonic: tonic, raised 2, raised 4, 6.
    return Chord(label, tonic, (0, 3, 6, 9), fifth=None, omit5=False, no_double=(3, 6, 9))


def fr6(label, tonic):
    # French augmented sixth: b6 (bass), 1, 2, #4. b6 down, #4 up to the dominant.
    c = Chord(label, tonic, (8, 0, 2, 6), fifth=None, omit5=False, no_double=(8, 0, 2, 6), tend={6: "up", 8: "down"})
    return c


def neap(label, tonic):
    # bII in first inversion: root b2 (not doubled, tends down), third 4 (bass, doubled), fifth b6.
    return Chord(label, (tonic + 1) % 12, (0, 4, 7), omit5=False, no_double=(0,), tend={0: "down"})


def ev(chord, s, b, dur=1):
    return {"chord": chord, "S": s, "B": b, "dur": dur}


def candidates(e):
    out = []
    c = e["chord"]
    for a in range(*A_RANGE):
        for t in range(*T_RANGE):
            if not (e["S"] > a > t > e["B"]):
                continue
            if e["S"] - a > 12 or a - t > 12:
                continue
            voices = [e["S"], a, t, e["B"]]
            pcs = [v % 12 for v in voices]
            if any(p not in c.pcs for p in pcs):
                continue
            missing = [p for p in c.pcs if p not in pcs]
            cost = 0
            if missing:
                if missing != [c.fifth]:
                    continue
                cost += 6
            for p in set(pcs):
                if pcs.count(p) > 1 and p in c.no_double:
                    cost = None
                    break
            if cost is None:
                continue
            if len(c.pcs) == 3 and pcs.count(c.third) > 1:
                cost += 2
            if any(pcs.count(q) >= 3 for q in set(pcs)):
                cost += 5
            out.append(((a, t), cost))
    return out


def bad_pair(p1, c1, p2, c2):
    """Consecutive perfect fifths/octaves/unisons between two voices that both move."""
    if p1[0] == c1[0] or p1[1] == c1[1]:
        return False
    i1 = abs(p1[0] - p1[1]) % 12
    i2 = abs(c1[0] - c1[1]) % 12
    return i1 == i2 and i1 in (0, 7)


FORBID = set()


def transition_cost(prev_e, prev_v, cur_e, cur_v):
    pv = [prev_e["S"], prev_v[0], prev_v[1], prev_e["B"]]
    cv = [cur_e["S"], cur_v[0], cur_v[1], cur_e["B"]]
    for i, j in itertools.combinations(range(4), 2):
        if bad_pair((pv[i], pv[j]), (cv[i], cv[j]), None, None):
            return None
    # Overlap: a voice moves past the previous pitch of a neighbor.
    cost = 0
    for i in range(3):
        if cv[i + 1] >= pv[i] or cv[i] <= pv[i + 1]:
            cost += 4
    for k in (1, 2):
        leap = abs(cv[k] - pv[k])
        cost += leap
        if leap > 4:
            cost += 3 * (leap - 4)
        if leap in (6, 10, 11) or leap > 12:
            cost += 30
    # Tendency tones in alto/tenor.
    for k in (1, 2):
        want = prev_e["chord"].tend.get(pv[k] % 12)
        if want == "up" and not (1 <= cv[k] - pv[k] <= 2):
            cost += 8
        if want == "down" and not (1 <= pv[k] - cv[k] <= 2):
            cost += 14
        if (pv[k] % 12, cv[k] % 12) in FORBID and abs(cv[k] - pv[k]) == 3:
            return None
    return cost


def solve(events):
    layers = [candidates(e) for e in events]
    for i, layer in enumerate(layers):
        if not layer:
            raise SystemExit(f"no voicing for event {i} {events[i]['chord'].label}")
    best = [{v: (c, None) for v, c in layers[0]}]
    for i in range(1, len(events)):
        cur = {}
        for v, c in layers[i]:
            opt = None
            for pv, (pc, _) in best[i - 1].items():
                tc = transition_cost(events[i - 1], pv, events[i], v)
                if tc is None:
                    continue
                total = pc + tc + c
                if opt is None or total < opt[0]:
                    opt = (total, pv)
            if opt:
                cur[v] = opt
        if not cur:
            raise SystemExit(f"dead end at event {i} {events[i]['chord'].label}")
        best.append(cur)
    v = min(best[-1], key=lambda k: best[-1][k][0])
    path = [v]
    for i in range(len(events) - 1, 0, -1):
        v = best[i][v][1]
        path.append(v)
    return list(reversed(path)), min(x[0] for x in best[-1].values())


def to_slices(events, path):
    """Each event becomes one slice [S, A, T, B] with onset and duration (quarters)."""
    slices = []
    t = 0.0
    for e, (a, tn) in zip(events, path):
        slices.append({"on": t, "dur": e["dur"], "v": [e["S"], a, tn, e["B"]]})
        t += e["dur"]
    return slices


def slices_ok(seq):
    for x, y in zip(seq, seq[1:]):
        for i, j in itertools.combinations(range(4), 2):
            if bad_pair((x["v"][i], x["v"][j]), (y["v"][i], y["v"][j]), None, None):
                return False
    return True


def add_passing(slices, scale, voices=(1, 2), every=2):
    """Insert a passing eighth where an alto/tenor moves by a third between two quarter slices."""
    out = []
    count = 0
    i = 0
    while i < len(slices):
        s = slices[i]
        nxt = slices[i + 1] if i + 1 < len(slices) else None
        done = False
        if nxt and s["dur"] == 1:
            for k in voices:
                step = nxt["v"][k] - s["v"][k]
                if abs(step) not in (3, 4):
                    continue
                lo, hi = sorted((s["v"][k], nxt["v"][k]))
                mids = [m for m in range(lo + 1, hi) if m % 12 in scale]
                if len(mids) != 1:
                    continue
                count += 1
                if count % every:
                    continue
                first = {"on": s["on"], "dur": 0.5, "v": list(s["v"])}
                second = {"on": s["on"] + 0.5, "dur": 0.5, "v": list(s["v"])}
                second["v"][k] = mids[0]
                prev = out[-1:] if out else []
                if not (second["v"][0] > second["v"][1] > second["v"][2] > second["v"][3]):
                    continue
                if slices_ok(prev + [first, second, nxt]):
                    out.extend([first, second])
                    done = True
                    break
        if not done:
            out.append(s)
        i += 1
    return out


def notes_from_slices(slices):
    """Merge repeated pitches across slices only when they were one event (held through a passing tone)."""
    notes = []
    for k in range(4):
        cur = None
        for s in slices:
            p = s["v"][k]
            if cur and cur["midi"] == p and cur.get("hold") and s.get("cont"):
                cur["dur"] += s["dur"]
            else:
                cur = {"midi": p, "on": s["on"], "dur": s["dur"], "part": k}
                notes.append(cur)
    return notes


NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]


def nm(m):
    return f"{NAMES[m % 12]}{m // 12 - 1}"


def merge_held(slices, events_onsets):
    """Notes: a voice that keeps its pitch across a split (passing tone in another voice) is one note."""
    notes = []
    for k in range(4):
        cur = None
        for s in slices:
            p = s["v"][k]
            starts_event = s["on"] in events_onsets
            if cur and cur["midi"] == p and not starts_event:
                cur["dur"] += s["dur"]
            else:
                cur = {"midi": p, "on": s["on"], "dur": s["dur"], "part": k}
                notes.append(cur)
    return notes


def full_check(slices):
    problems = []
    for x, y in zip(slices, slices[1:]):
        for i, j in itertools.combinations(range(4), 2):
            if bad_pair((x["v"][i], x["v"][j]), (y["v"][i], y["v"][j]), None, None):
                problems.append(f"parallel {['S','A','T','B'][i]}{['S','A','T','B'][j]} at {y['on']}")
        sv, bv = (x["v"][0], y["v"][0]), (x["v"][3], y["v"][3])
        if (sv[1] - sv[0]) * (bv[1] - bv[0]) > 0 and abs(sv[1] - sv[0]) > 2 and (sv[1] - bv[1]) % 12 in (0, 7):
            problems.append(f"hidden perfect S-B at {y['on']}")
    for s in slices:
        v = s["v"]
        if not (v[0] > v[1] > v[2] > v[3]):
            problems.append(f"crossing at {s['on']}")
        for val, (lo, hi), nmv in zip(v, (S_RANGE, A_RANGE, T_RANGE, B_RANGE), "SATB"):
            if not lo <= val <= hi:
                problems.append(f"{nmv} out of range at {s['on']}")
    return problems
