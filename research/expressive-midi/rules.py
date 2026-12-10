"""Rule-based expression baseline (expressive-midi M3b): the five M3a rules applied to whole pieces.

Pure functions, no I/O. Spec: shell/arcs/expressive-midi/SCENARIOS.rules.md. For one phrase the numbers equal
scenarios/make_rule_scenarios.py exactly; whole pieces add the phrase rules from the checkpoint decisions.

Deadpan: velocity 64, controller 64, 100 % length, tempo 66 quarters per minute (909 ms per beat).
Strength per rule: 0 off, 0.5 low, 1 high. Outputs add up; velocity clamps to 1..127, controller to 0..127.

Phrases: a phrase runs from the end of the previous fermata chord (or the piece start) to the end of the next
fermata chord (every note starting at a fermata onset). Notes after the last fermata chord form a final phrase
whose last chord (the last onset) counts as its fermata chord. A held fermata delays everything after it.
"""

from __future__ import annotations

from dataclasses import dataclass
from fractions import Fraction

TEMPO = 66
BEAT_MS = 60000 / TEMPO
RULES = ("arch", "highloud", "finalrit", "durcontrast", "leap")
OFF: dict[str, float] = {}
LOW = {r: 0.5 for r in RULES}
HIGH = {r: 1.0 for r in RULES}
PARTS = "SATB"


@dataclass(frozen=True)
class Note:
    part: str  # "S", "A", "T" or "B"
    onset: Fraction  # quarter notes from the piece start
    dur: Fraction  # written length in quarter notes
    midi: int
    pieces: tuple[Fraction, ...] = ()  # onsets of the tied pieces folded into this note


def in_chord(n: Note, f: Fraction) -> bool:
    """A note belongs to the fermata chord at f if it, or any tied piece of it, starts there."""
    return n.onset == f or f in n.pieces


@dataclass(frozen=True)
class Performed:
    note: Note
    phrase: int
    velocity: int
    controller: int
    shift_ms: int  # onset shift in the whole piece (later = positive)
    phrase_shift_ms: int  # the same without the delay carried in from earlier phrases
    length_pct: int
    start_ms: float
    end_ms: float


def arch(x: float) -> float:
    """0 at the phrase start, 1 at 60 % of the way to the fermata, 0 at the fermata."""
    return x / 0.6 if x <= 0.6 else (1 - x) / 0.4


def split_phrases(notes: list[Note], fermata_onsets: list[Fraction]) -> list[tuple[Fraction, Fraction, Fraction]]:
    """(start, fermata onset, end) per phrase, without the carried delay."""
    out: list[tuple[Fraction, Fraction, Fraction]] = []
    start = min(n.onset for n in notes)
    for f in sorted(set(fermata_onsets)):
        if f < start:
            continue
        end = max(n.onset + n.dur for n in notes if in_chord(n, f))
        out.append((start, f, end))
        start = end
    rest = [n for n in notes if n.onset >= start]
    if rest:
        out.append((start, max(n.onset for n in rest), max(n.onset + n.dur for n in rest)))
    return out


def _pos(ph: tuple[Fraction, Fraction, Fraction], onset: Fraction) -> float:
    den = ph[1] - ph[0]
    return 1.0 if den == 0 else min(float((onset - ph[0]) / den), 1.0)


def _stretch(rule: str, k: float, ph: tuple[Fraction, Fraction, Fraction], onset: Fraction) -> float:
    if rule == "arch":
        return 1 - k * 0.10 * (arch(_pos(ph, onset)) - 0.5)
    if rule == "finalrit" and ph[1] - 2 <= onset < ph[1]:
        y = float((onset - (ph[1] - 2)) / 2)
        return 1 + k * 0.30 * y * y
    return 1.0


def _tempo_shift(rule: str, k: float, points: list[Fraction], ph: tuple[Fraction, Fraction, Fraction], t: Fraction) -> float:
    """Performed minus deadpan time (ms) at phrase time t, from the tempo changes of one rule."""
    t = min(t, ph[2])
    total = 0.0
    for a, b in zip(points, points[1:]):
        if a >= t:
            break
        total += float(min(b, t) - a) * BEAT_MS * _stretch(rule, k, ph, a)
    return total - float(t - ph[0]) * BEAT_MS


def _apply(rule: str, k: float, n: Note, leap: int, fermata: bool, ph, mean: float) -> tuple[float, float, float, float]:
    """(velocity, controller, extra onset shift, length %) of one rule alone, before tempo shift."""
    vel, cc, shift, length = 64.0, 64.0, 0.0, 100.0
    if rule == "arch":
        d = k * 20 * (arch(_pos(ph, n.onset)) - 0.5)
        vel += d
        cc += 2 * d
    elif rule == "highloud":
        vel += k * 1.0 * (n.midi - mean)
    elif rule == "finalrit":
        if fermata:
            length = 100 + k * 100
    elif rule == "durcontrast":
        if n.dur < 1:
            length -= k * 30
            vel -= k * 6
        elif n.dur > 1:
            vel += k * 4
    elif rule == "leap":
        if leap >= 5:
            vel += k * 8
            shift += k * 30
    return vel, cc, shift, length


def perform(notes: list[Note], fermata_onsets: list[Fraction], strengths: dict[str, float]) -> list[Performed]:
    """Expressive values for every note (same order as `notes`) for any strengths over the five rules."""
    active = [(r, strengths[r]) for r in RULES if strengths.get(r, 0) != 0]
    leaps: dict[int, int] = {}
    last: dict[str, int] = {}
    for i in sorted(range(len(notes)), key=lambda i: (notes[i].onset, PARTS.index(notes[i].part))):
        p = notes[i].part
        leaps[i] = abs(notes[i].midi - last[p]) if p in last else 0
        last[p] = notes[i].midi
    k_final = strengths.get("finalrit", 0)
    out: dict[int, Performed] = {}
    base = 0.0
    for pi, ph in enumerate(split_phrases(notes, fermata_onsets)):
        idx = [i for i, n in enumerate(notes) if ph[0] <= n.onset < ph[2]]
        points = sorted({notes[i].onset for i in idx} | {ph[2]})
        mean = {
            p: sum(notes[i].midi for i in idx if notes[i].part == p) / c
            for p in PARTS
            if (c := sum(1 for i in idx if notes[i].part == p))
        }
        for i in idx:
            n = notes[i]
            tot = [64.0, 64.0, 0.0, 100.0]
            tempo = 0.0
            for rule, k in active:
                v = _apply(rule, k, n, leaps[i], in_chord(n, ph[1]), ph, mean[n.part])
                ts = _tempo_shift(rule, k, points, ph, n.onset)
                tempo += _tempo_shift(rule, k, points, ph, n.onset + n.dur) - ts
                tot = [tot[0] + v[0] - 64, tot[1] + v[1] - 64, tot[2] + ts + v[2], tot[3] + v[3] - 100]
            local = round(tot[2])
            shift = round(tot[2] + base)
            length = round(tot[3])
            start = float(n.onset) * BEAT_MS + shift
            dur_ms = max(10.0, (float(n.dur) * BEAT_MS + tempo) * length / 100)
            out[i] = Performed(
                n, pi, max(1, min(127, round(tot[0]))), max(0, min(127, round(tot[1]))),
                shift, local, length, start, start + dur_ms,
            )
        inc = sum(_tempo_shift(r, k, points, ph, ph[2]) for r, k in active) + k_final * float(ph[2] - ph[1]) * BEAT_MS
        # the next phrase starts when the last held chord note has actually ended (0.5 ms covers rounding)
        late = max(
            (
                out[i].end_ms - base - float(notes[i].onset + notes[i].dur) * BEAT_MS
                for i in idx
                if in_chord(notes[i], ph[1])
            ),
            default=0.0,
        )
        base += max(inc, late + 0.5) if active else inc
    return [out[i] for i in range(len(notes))]


def hold_ms(notes: list[Note], fermata_onsets: list[Fraction], strengths: dict[str, float]) -> list[float]:
    """Extra hold per phrase (ms) that delays everything after that phrase."""
    k = strengths.get("finalrit", 0)
    return [k * float(e - f) * BEAT_MS for _, f, e in split_phrases(notes, fermata_onsets)]
