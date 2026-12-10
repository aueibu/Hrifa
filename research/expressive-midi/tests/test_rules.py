"""Tests for rules.py and render_midi.py (expressive-midi M3b)."""

from __future__ import annotations

import csv
import sys
from fractions import Fraction
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import render_midi as rm  # noqa: E402
import rules  # noqa: E402

TABLE = ROOT / "out" / "chorales.csv"
SPEC = ROOT / "scenarios" / "rules.bwv66.6-phrase5.csv"
needs_table = pytest.mark.skipif(not TABLE.exists(), reason="out/chorales.csv missing")
STRENGTHS = {"low": 0.5, "high": 1.0}


@needs_table
def test_phrase5_reproduces_spec_csv():
    notes, fermatas = rm.load_piece("bwv66.6")
    with open(SPEC, newline="", encoding="utf-8") as fh:
        spec = list(csv.DictReader(fh))
    assert len(spec) == 36
    checked = 0
    for s, k in STRENGTHS.items():
        for rule in (*rules.RULES, "all"):
            strengths = {r: k for r in rules.RULES} if rule == "all" else {rule: k}
            out = [p for p in rules.perform(notes, fermatas, strengths) if 20 <= p.note.onset < 29]
            out.sort(key=lambda p: (p.note.onset, rules.PARTS.index(p.note.part)))
            assert len(out) == len(spec)
            for p, row in zip(out, spec):
                got = {
                    "vel": p.velocity, "cc1": p.controller, "onset_ms": p.phrase_shift_ms, "length_pct": p.length_pct,
                }
                for col, value in got.items():
                    assert value == int(row[f"{rule}_{s}_{col}"]), (rule, s, col, row["part"], row["beat"])
                    checked += 1
    assert checked == 36 * 2 * 6 * 4


@needs_table
@pytest.mark.parametrize("name", rm.CHORALES)
def test_deadpan_and_strengths_off(name):
    notes, fermatas = rm.load_piece(name)
    for strengths in ({}, {r: 0.0 for r in rules.RULES}):
        for p in rules.perform(notes, fermatas, strengths):
            assert (p.velocity, p.controller, p.shift_ms, p.length_pct) == (64, 64, 0, 100)
            assert p.start_ms == pytest.approx(float(p.note.onset) * rules.BEAT_MS)
            assert p.end_ms == pytest.approx(float(p.note.onset + p.note.dur) * rules.BEAT_MS)


@needs_table
def test_fermata_hold_delays_next_phrase():
    notes, fermatas = rm.load_piece("bwv66.6")
    only = {"finalrit": 1.0}
    out = rules.perform(notes, fermatas, only)
    holds = rules.hold_ms(notes, fermatas, only)
    phrases = rules.split_phrases(notes, fermatas)
    assert len(holds) == len(phrases) and holds[0] > 0
    for i, (_, f, end) in enumerate(phrases[:-1]):
        chord = [p for p in out if p.note.onset == f]
        nxt = [p for p in out if p.phrase == i + 1]
        first = min(p.note.onset for p in nxt)
        # the slowdown stops at the fermata, so the whole difference is the hold
        assert min(p.shift_ms for p in nxt if p.note.onset == first) - chord[0].shift_ms == pytest.approx(
            holds[i], abs=2
        )
        assert holds[i] == pytest.approx(float(end - f) * rules.BEAT_MS)
        # the held chord ends no later than the next phrase starts
        assert max(p.end_ms for p in chord) <= min(p.start_ms for p in nxt) + 1


def test_original_chorales_phrases_end_at_cadences():
    notes, fermatas = rm.load_piece("original-1-db-major")
    ph = rules.split_phrases(notes, fermatas)
    assert [f for _, f, _ in ph[:2]] == [Fraction(10), Fraction(20)]
    assert ph[0][0] == 0 and ph[1][0] == ph[0][2]


@needs_table
def test_render_round_trip(tmp_path):
    from music21.midi import MidiFile

    notes, fermatas = rm.load_piece("bwv66.6")
    for fname, (strengths, cc) in rm.VARIANTS.items():
        path = tmp_path / fname
        curve = rules.controller_curve(notes, fermatas, strengths) if cc else None
        rm.write_smf(path, rules.perform(notes, fermatas, strengths), cc, curve)
        mf = MidiFile()
        mf.open(str(path), "rb")
        mf.read()
        mf.close()
        assert len(mf.tracks) == 5 and mf.ticksPerQuarterNote == 480
        tempo = [e for e in mf.tracks[0].events if getattr(e.type, "name", "") == "SET_TEMPO"]
        assert tempo and int.from_bytes(tempo[0].data, "big") == round(60_000_000 / 66)
        count = 0
        for ch, track in enumerate(mf.tracks[1:], start=1):
            evs = [e for e in track.events if e.type != "DeltaTime"]
            names = {getattr(e.type, "name", "") for e in evs}
            assert "PROGRAM_CHANGE" in names
            assert [e.parameter1 for e in evs if getattr(e.type, "name", "") == "PROGRAM_CHANGE"] == [52]
            ons = [e for e in evs if getattr(e.type, "name", "") == "NOTE_ON"]
            ccs = [e for e in evs if getattr(e.type, "name", "") == "CONTROLLER_CHANGE"]
            assert {e.channel for e in ons + ccs} == {ch}
            count += len(ons)
            if cc is None:
                assert not ccs
            else:
                assert ccs and {e.parameter1 for e in ccs} == {cc}
        assert count == len(notes)


@needs_table
def test_tie_chain_is_one_note(tmp_path):
    notes, fermatas = rm.load_piece("bwv66.6")
    assert len(notes) == 163
    tied = [n for n in notes if n.part == "T" and n.midi == 61 and Fraction(51, 2) <= n.onset <= 26]
    assert len(tied) == 1 and tied[0].dur == 1
    path = tmp_path / "deadpan.mid"
    rm.write_smf(path, rules.perform(notes, fermatas, {}), None)
    from music21.midi import MidiFile

    mf = MidiFile()
    mf.open(str(path), "rb")
    mf.read()
    mf.close()
    tenor = [e for e in mf.tracks[3].events if getattr(e.type, "name", "") == "NOTE_ON" and e.pitch == 61]
    assert len([e for e in tenor if e.velocity]) == sum(1 for n in notes if n.part == "T" and n.midi == 61)


def _read(path):
    from music21.midi import MidiFile

    mf = MidiFile()
    mf.open(str(path), "rb")
    mf.read()
    mf.close()
    return mf


def _name(e):
    return getattr(e.type, "name", "")


def _piece_or_skip(name):
    if name.startswith("bwv") and not TABLE.exists():
        pytest.skip("out/chorales.csv missing")
    return rm.load_piece(name)


@pytest.mark.parametrize("strengths", [rules.LOW, rules.HIGH], ids=["low", "high"])
@pytest.mark.parametrize("name", rm.CHORALES)
def test_held_chord_ends_before_next_phrase_and_is_not_cut(name, strengths):
    notes, fermatas = _piece_or_skip(name)
    out = rules.perform(notes, fermatas, strengths)
    phrases = rules.split_phrases(notes, fermatas)
    spans = {id(p): (on, off) for ps in rm.note_spans(out).values() for p, on, off in ps}
    for i, (_, f, _) in enumerate(phrases[:-1]):
        chord = [p for p in out if rules.in_chord(p.note, f)]
        nxt_start = min(p.start_ms for p in out if p.phrase == i + 1)
        assert max(p.end_ms for p in chord) <= nxt_start + 1e-6
    for p in out:
        if any(rules.in_chord(p.note, f) for _, f, _ in phrases):
            on, off = spans[id(p)]
            assert off == max(on + 1, rm.ticks(p.end_ms))  # the held length is the rule's length %, no clamp hit


def test_same_tick_off_before_on(tmp_path):
    notes = [rules.Note("S", Fraction(0), Fraction(1), 60), rules.Note("S", Fraction(1), Fraction(1), 60)]
    rm.write_smf(tmp_path / "t.mid", rules.perform(notes, [], {}), None)
    evs = [e for e in _read(tmp_path / "t.mid").tracks[1].events if _name(e) in ("NOTE_ON", "NOTE_OFF")]
    assert [_name(e) for e in evs] == ["NOTE_ON", "NOTE_OFF", "NOTE_ON", "NOTE_OFF"]


def test_per_part_clamp():
    n1, n2 = rules.Note("S", Fraction(0), Fraction(1), 60), rules.Note("S", Fraction(1), Fraction(1), 62)
    a = rules.Performed(n1, 0, 64, 64, 0, 0, 100, 0.0, 2000.0)  # runs past the next start
    b = rules.Performed(n2, 0, 64, 64, 0, 0, 100, 909.0, 1800.0)
    (pa, _, off_a), (_, on_b, _) = rm.note_spans([a, b])["S"]
    assert pa is a and off_a == on_b == rm.ticks(909.0)


@needs_table
def test_file_structure(tmp_path):
    notes, fermatas = rm.load_piece("bwv66.6")
    rm.write_smf(tmp_path / "h.mid", rules.perform(notes, fermatas, rules.HIGH), 11, rules.controller_curve(notes, fermatas, rules.HIGH))
    mf = _read(tmp_path / "h.mid")
    ts = [e for e in mf.tracks[0].events if _name(e) == "TIME_SIGNATURE"]
    assert ts and ts[0].data[:2] == bytes([4, 2])  # 4/4
    for ch, track in enumerate(mf.tracks[1:], start=1):
        now = 0
        ons: dict[int, int] = {}
        for e in track.events:
            if e.type == "DeltaTime":
                assert e.time >= 0
                now += e.time
            elif _name(e) == "NOTE_ON":
                assert e.pitch not in ons  # no overlapping strikes of one pitch
                ons[e.pitch] = now
            elif _name(e) == "NOTE_OFF":
                assert e.channel == ch and e.pitch in ons and now > ons.pop(e.pitch)
        assert not ons  # every note-on has its note-off


def test_final_phrase_branch():
    notes = [rules.Note(p, Fraction(i), Fraction(1), m) for i in range(4) for p, m in zip("SATB", (72, 64, 55, 48))]
    ph = rules.split_phrases(notes, [Fraction(1)])
    assert ph == [(Fraction(0), Fraction(1), Fraction(2)), (Fraction(2), Fraction(3), Fraction(4))]
    out = rules.perform(notes, [Fraction(1)], {"finalrit": 1.0})
    assert {p.length_pct for p in out if p.note.onset in (1, 3)} == {200}
    assert {p.length_pct for p in out if p.note.onset in (0, 2)} == {100}


@needs_table
def test_carried_delay_with_phrase_arch():
    notes, fermatas = rm.load_piece("bwv66.6")
    out = rules.perform(notes, fermatas, {"arch": 1.0})
    phrases = rules.split_phrases(notes, fermatas)
    assert rules.hold_ms(notes, fermatas, {"arch": 1.0}) == [0.0] * len(phrases)  # no hold, yet a delay is carried
    for i, (_, f, _) in enumerate(phrases[:-1]):
        nxt = [p for p in out if p.phrase == i + 1]
        first = min(p.note.onset for p in nxt)
        assert min(p.shift_ms for p in nxt if p.note.onset == first) != 0
        assert max(p.end_ms for p in out if rules.in_chord(p.note, f)) <= min(p.start_ms for p in nxt) + 1e-6


@pytest.mark.parametrize("name", ["original-1-db-major", "original-2-g-minor"])
def test_original_phrase_ends(name):
    notes, fermatas = rm.load_piece(name)
    ph = rules.split_phrases(notes, fermatas)
    assert [f for _, f, _ in ph[:2]] == [Fraction(10), Fraction(20)] and len(ph) == 2
    assert ph[1][0] == ph[0][2] and ph[1][2] == max(n.onset + n.dur for n in notes)


def test_note_tied_into_fermata_belongs_to_chord():
    def row(part, onset, dur, midi, tie="", fermata="False"):
        return {"part": part, "onset": onset, "duration": dur, "midi": str(midi), "tie": tie, "fermata": fermata}

    rows = [
        row("S", "0/1", "1/1", 72, "start"), row("S", "1/1", "1/1", 72, "stop", "True"), row("S", "2/1", "1/1", 74),
        row("A", "0/1", "1/1", 64), row("A", "1/1", "1/1", 65), row("A", "2/1", "1/1", 67),
    ]
    notes, fermatas = rm.fold_ties(rows)
    assert fermatas == [Fraction(1)] and len(notes) == 5
    merged = next(n for n in notes if n.part == "S" and n.onset == 0)
    assert merged.dur == 2 and merged.pieces == (Fraction(0), Fraction(1)) and rules.in_chord(merged, Fraction(1))
    assert rules.split_phrases(notes, fermatas)[0] == (Fraction(0), Fraction(1), Fraction(2))
    out = rules.perform(notes, fermatas, {"finalrit": 1.0})
    assert next(p for p in out if p.note is merged).length_pct == 200


def _cc_events(path):
    """Per channel track: list of (tick, value) controller events."""
    out = []
    for track in _read(path).tracks[1:]:
        now, evs = 0, []
        for e in track.events:
            if e.type == "DeltaTime":
                now += e.time
            elif _name(e) == "CONTROLLER_CHANGE":
                evs.append((now, e.parameter2))
        out.append(evs)
    return out


@needs_table
@pytest.mark.parametrize("s", ["low", "high"])
def test_curve_matches_csv_at_onsets(s):
    notes, fermatas = rm.load_piece("bwv66.6")
    k = STRENGTHS[s]
    with open(SPEC, newline="", encoding="utf-8") as fh:
        spec = list(csv.DictReader(fh))
    ph = next(p for p in rules.split_phrases(notes, fermatas) if p[0] == 20)
    out = [p for p in rules.perform(notes, fermatas, rules.LOW if s == "low" else rules.HIGH) if 20 <= p.note.onset < 29]
    out.sort(key=lambda p: (p.note.onset, rules.PARTS.index(p.note.part)))
    assert len(out) == len(spec)
    for p, row in zip(out, spec):
        assert round(rules.controller_value(ph, k, p.note.onset)) == int(row[f"all_{s}_cc1"]) == p.controller


def test_curve_arch_is_monotonic_on_each_side_of_the_peak():
    ph = (Fraction(20), Fraction(27), Fraction(29))
    peak = Fraction(20) + Fraction(6, 10) * 7
    rise = [rules.controller_value(ph, 1.0, Fraction(20) + i * Fraction(1, 64)) for i in range(int((peak - 20) * 64) + 1)]
    fall = [rules.controller_value(ph, 1.0, peak + i * Fraction(1, 64)) for i in range(int((Fraction(29) - peak) * 64))]
    assert rise == sorted(rise) and fall == sorted(fall, reverse=True)
    assert rules.controller_value(ph, 1.0, 28) == rules.controller_value(ph, 1.0, 27)  # held


@needs_table
@pytest.mark.parametrize("name", rm.CHORALES)
def test_written_curve_is_gentle_and_continuous(name, tmp_path):
    notes, fermatas = _piece_or_skip(name)
    for label, strengths in (("low", rules.LOW), ("high", rules.HIGH)):
        curve = rules.controller_curve(notes, fermatas, strengths)
        assert all(b[0] >= a[0] for a, b in zip(curve, curve[1:]))
        assert all(abs(b[1] - a[1]) <= 1.0 for a, b in zip(curve, curve[1:]))  # no jump, also at phrase boundaries
        gaps = [(a, b) for a, b in zip(curve, curve[1:]) if b[0] - a[0] > 100]  # gaps over 100 ms come from the delay carried past a held chord
        assert gaps and all(a[1] == b[1] for a, b in gaps)
        for cc in (11, 1):
            path = tmp_path / f"{label}{cc}.mid"
            rm.write_smf(path, rules.perform(notes, fermatas, strengths), cc, curve)
            tracks = _cc_events(path)
            assert len(tracks) == 4 and all(t == tracks[0] for t in tracks)
            evs = tracks[0]
            assert evs[0][0] == 0 and len(evs) > 10
            assert all(b[0] >= a[0] and b[1] != a[1] for a, b in zip(evs, evs[1:]))
            assert all(abs(b[1] - a[1]) <= 1 for a, b in zip(evs, evs[1:]))


@needs_table
def test_deadpan_writes_no_controller(tmp_path):
    notes, fermatas = rm.load_piece("bwv66.6")
    rm.write_smf(tmp_path / "d.mid", rules.perform(notes, fermatas, {}), None, None)
    assert all(not t for t in _cc_events(tmp_path / "d.mid"))


@needs_table
@pytest.mark.parametrize("s", ["low", "high"])
def test_written_curve_at_phrase5_onsets_matches_csv(s, tmp_path):
    notes, fermatas = rm.load_piece("bwv66.6")
    strengths = rules.LOW if s == "low" else rules.HIGH
    out = rules.perform(notes, fermatas, strengths)
    rm.write_smf(tmp_path / "t.mid", out, 11, rules.controller_curve(notes, fermatas, strengths))
    cc = _cc_events(tmp_path / "t.mid")[0]

    def in_effect(tick):
        return [v for t, v in cc if t <= tick][-1]

    with open(SPEC, newline="", encoding="utf-8") as fh:
        spec = list(csv.DictReader(fh))
    last: dict[str, int] = {}
    leaps: dict[int, int] = {}
    for i in sorted(range(len(notes)), key=lambda i: (notes[i].onset, rules.PARTS.index(notes[i].part))):
        leaps[id(notes[i])] = abs(notes[i].midi - last[notes[i].part]) if notes[i].part in last else 0
        last[notes[i].part] = notes[i].midi
    phrase = [p for p in out if 20 <= p.note.onset < 29]
    phrase.sort(key=lambda p: (p.note.onset, rules.PARTS.index(p.note.part)))
    assert len(phrase) == len(spec)
    leaned = 0
    for p, row in zip(phrase, spec):
        want = int(row[f"all_{s}_cc1"])
        lean = strengths["leap"] * 30 if leaps[id(p.note)] >= 5 else 0
        assert in_effect(rm.ticks(p.start_ms - lean)) == want  # tempo-mapped position, before the lean
        if not lean:
            assert in_effect(rm.ticks(p.start_ms)) == want  # no lean: the note-on tick itself
        leaned += bool(lean)
    assert leaned > 0


@needs_table
def test_controller_precedes_note_on_and_track_ends_with_end_of_track(tmp_path):
    notes, fermatas = rm.load_piece("bwv66.6")
    curve = rules.controller_curve(notes, fermatas, rules.HIGH)
    rm.write_smf(tmp_path / "t.mid", rules.perform(notes, fermatas, rules.HIGH), 11, curve)
    tracks = _read(tmp_path / "t.mid").tracks
    for track in tracks:
        assert _name([e for e in track.events if e.type != "DeltaTime"][-1]) == "END_OF_TRACK"
    shared = 0
    for track in tracks[1:]:
        now, cc_ticks = 0, set()
        for e in track.events:
            if e.type == "DeltaTime":
                now += e.time
            elif _name(e) == "CONTROLLER_CHANGE":
                cc_ticks.add(now)
            elif _name(e) == "NOTE_ON" and now in cc_ticks:
                shared += 1
        # a controller event that shares a tick with a note-on must come before it: collect those after instead
        now, seen_on = 0, set()
        for e in track.events:
            if e.type == "DeltaTime":
                now += e.time
            elif _name(e) == "NOTE_ON":
                seen_on.add(now)
            elif _name(e) == "CONTROLLER_CHANGE":
                assert now not in seen_on
    assert shared > 0


# sha256 of the original low/high files (CC11 and CC1) from before the per-variable settings refactor
FROZEN = {
    ("bwv127.5", "low.mid"): "e6e15d987a61d27d8891fbeb404531bb3040c2ed59d15172762e1035a84a3424",
    ("bwv66.6", "low.mid"): "8fef14999e960344e6dcce02b92812928f9e88e0b3ebb6c9c782452b77645daf",
    ("original-1-db-major", "low.mid"): "73cdde7b78809fd7a8846eda82b47fd0dd182c136c562925d5e3fe2b721bd633",
    ("original-2-g-minor", "low.mid"): "ffad0ef02b7f176e4df7106b164a460fa4754846faef270867dedc82981b425a",
    ("bwv127.5", "high.mid"): "11ef7ce5b2cd4bbe7b1832e1c8828ecf62c46a88de5f6872507d096af2288d3d",
    ("bwv66.6", "high.mid"): "56f85ca2993c880930319630230e44c53996d3332d96dd0291631f0d16268d1f",
    ("original-1-db-major", "high.mid"): "e91e630676dc2fb4d479025cae7e076ef388b18575554fe019f7270e79f34048",
    ("original-2-g-minor", "high.mid"): "f449f537552f1496bb1b50f639c3d0c7433702b14edbd2ab74debfcf2f7e3d6b",
    ("bwv127.5", "low-cc1.mid"): "feea1c78b0b8671a0044377839b000ef72311824fa4b774fa3a4f2f8a881a7b1",
    ("bwv66.6", "low-cc1.mid"): "11d3f79ebaffb5fa29e174e5d877da5c9d7ad6cfed0e6f7c70f19d91334a4650",
    ("original-1-db-major", "low-cc1.mid"): "99e9bdef41a0fc911f84b0a73cf5b9716ccb7a0a4474a4e98c7bf1cfbb8f511b",
    ("original-2-g-minor", "low-cc1.mid"): "9035435b9d22a61caea8a5e810cdd0c0f9f3dd5544ab30e413c64c8b024b58cc",
    ("bwv127.5", "high-cc1.mid"): "1581ecded80cfc7efa0a59c63f26b55b9e49e9b806c6e6b3ac09834a3442fee5",
    ("bwv66.6", "high-cc1.mid"): "2a9fa48cc9a6fc0b5c54cfef1592baa2ac7138b5ceed34f70980d600f28fe2f7",
    ("original-1-db-major", "high-cc1.mid"): "79b566fc495bc54ece12a120ab7f83c329b3da604272d6db21ec43de0057dca1",
    ("original-2-g-minor", "high-cc1.mid"): "68cfd77c6cbb1e20c3b9b2d5882dbe1ed4e6daac9ac6adab6d8c52003c88f8e2",
}


def _write(path, notes, fermatas, strengths, cc):
    rm.write_smf(path, rules.perform(notes, fermatas, strengths), cc, rules.controller_curve(notes, fermatas, strengths))
    return path


@pytest.mark.parametrize(("name", "fname"), sorted(FROZEN))
def test_original_low_high_bytes_are_unchanged(name, fname, tmp_path):
    import hashlib

    notes, fermatas = _piece_or_skip(name)
    strengths, cc = rm.VARIANTS[fname]
    path = _write(tmp_path / fname, notes, fermatas, strengths, cc)
    assert hashlib.sha256(path.read_bytes()).hexdigest() == FROZEN[(name, fname)]


@pytest.mark.parametrize(("lo", "hi"), [(rules.LOW, rules.LOW_SETTINGS), (rules.HIGH, rules.HIGH_SETTINGS)])
def test_settings_form_equals_dict_form(lo, hi, tmp_path):
    notes, fermatas = rm.load_piece("original-1-db-major")
    a = _write(tmp_path / "a.mid", notes, fermatas, lo, 11).read_bytes()
    assert a == _write(tmp_path / "b.mid", notes, fermatas, hi, 11).read_bytes()


@needs_table
def test_tuned_velocities_equal_csv_low_in_phrase5():
    notes, fermatas = rm.load_piece("bwv66.6")
    with open(SPEC, newline="", encoding="utf-8") as fh:
        spec = list(csv.DictReader(fh))
    out = [p for p in rules.perform(notes, fermatas, rules.TUNED_A) if 20 <= p.note.onset < 29]
    out.sort(key=lambda p: (p.note.onset, rules.PARTS.index(p.note.part)))
    assert [p.velocity for p in out] == [int(r["all_low_vel"]) for r in spec]
    assert {p.length_pct for p in out if p.note.onset == 27} == {175}  # fermata chord held 175 %


def test_bump_shape():
    assert rules.bump(0) == 0 and rules.bump(1) == 0 and rules.bump(0.6) == pytest.approx(1.0)
    xs = [i / 1000 for i in range(1001)]
    ys = [rules.bump(x) for x in xs]
    assert ys[:601] == sorted(ys[:601]) and ys[600:] == sorted(ys[600:], reverse=True)
    for x in (0.0, 0.6, 1.0):  # zero slope
        assert abs(rules.bump(min(x + 1e-4, 1.0)) - rules.bump(max(x - 1e-4, 0.0))) < 1e-6


@pytest.mark.parametrize("settings", [rules.TUNED_A, rules.TUNED_B], ids=["a", "b"])
@pytest.mark.parametrize("name", rm.CHORALES)
def test_tuned_files(name, settings, tmp_path):
    notes, fermatas = _piece_or_skip(name)
    out = rules.perform(notes, fermatas, settings)
    phrases = rules.split_phrases(notes, fermatas)
    spans = {id(p): (on, off) for ps in rm.note_spans(out).values() for p, on, off in ps}
    for i, (_, f, _) in enumerate(phrases[:-1]):
        chord = [p for p in out if rules.in_chord(p.note, f)]
        assert max(p.end_ms for p in chord) <= min(p.start_ms for p in out if p.phrase == i + 1) + 1e-6  # 0 overlap
    for p in out:
        if any(rules.in_chord(p.note, f) for _, f, _ in phrases):
            on, off = spans[id(p)]
            assert off == max(on + 1, rm.ticks(p.end_ms))  # held notes are not cut
    path = _write(tmp_path / "t.mid", notes, fermatas, settings, 11)
    tracks = _cc_events(path)
    assert all(t == tracks[0] for t in tracks) and tracks[0][0][0] == 0
    evs = tracks[0]
    assert all(b[0] >= a[0] and b[1] != a[1] and abs(b[1] - a[1]) == 1 for a, b in zip(evs, evs[1:]))
    assert all(0 <= v <= 127 for _, v in evs)


@pytest.mark.parametrize("name", rm.CHORALES)
def test_tuned_a_and_b_differ_only_in_controller(name, tmp_path):
    notes, fermatas = _piece_or_skip(name)
    files = {
        s: _write(tmp_path / f"{s}.mid", notes, fermatas, settings, 11)
        for s, settings in (("a", rules.TUNED_A), ("b", rules.TUNED_B))
    }

    def notes_only(path):
        res = []
        for track in _read(path).tracks:
            now = 0
            for e in track.events:
                if e.type == "DeltaTime":
                    now += e.time
                elif _name(e) != "CONTROLLER_CHANGE":
                    res.append((now, _name(e), e.channel, e.pitch, e.velocity))
        return res

    assert notes_only(files["a"]) == notes_only(files["b"])
    ca, cb = _cc_events(files["a"])[0], _cc_events(files["b"])[0]
    va, vb = [v for _, v in ca], [v for _, v in cb]
    assert ca != cb and max(vb) - min(vb) > max(va) - min(va)
    print(name, "A", min(va), max(va), len(ca), "B", min(vb), max(vb), len(cb))


TUNED_FROZEN = {
    ("bwv127.5", "tuned.mid"): "5c307bda162cb04073e05c7152f933f3d639fdcc623dc58f5a5d45e63cd13229",
    ("bwv66.6", "tuned.mid"): "e7954e1be75f500e06355a2036b48a7a7ef0e26caab5da83829297233129461c",
    ("original-1-db-major", "tuned.mid"): "cca6bc604bea6328be3ab3029fdc00871d9308e8df515b872b9db7ad2f9cd473",
    ("original-2-g-minor", "tuned.mid"): "7fff93998e643b5402d87ea921d58df9ab195d08dce1bef305fdfd2149028178",
    ("bwv127.5", "tuned-cc1.mid"): "4d061859d6f57f517ec4200ee47114a2eb1ed293c23737fa46d191d1332cd1ae",
    ("bwv66.6", "tuned-cc1.mid"): "14872a7cb6beffd055feaa0c50e599fe56208bf672c43232d030e36fe9e5b634",
    ("original-1-db-major", "tuned-cc1.mid"): "e67c85974d90577ec965e327bd0bca7cbabba20f78ba6a10789c9eeaf17e5309",
    ("original-2-g-minor", "tuned-cc1.mid"): "73694c0e4c598d9e2b4cc6c11bc47d01b2664a56e471c6d86bcad30898837c51",
    ("bwv127.5", "deadpan.mid"): "feaa71dba10c45379523545b3b757615d21510f41692ddf22dd4dc9a99bcecab",
    ("bwv66.6", "deadpan.mid"): "67284e8f0e44837cd07bb6869fad04ab2cd1d8ef630178ee978b4b4a966f3768",
    ("original-1-db-major", "deadpan.mid"): "c1bae59c7ebf1bf431503c0a766c2cafe9a96e5b9220b82d44483144c86ecf69",
    ("original-2-g-minor", "deadpan.mid"): "4afc05c224bbede83f3a5c9f821d4bfe3795cb524b827372952d207e08b580ca",
}


@pytest.mark.parametrize(("name", "fname"), sorted(TUNED_FROZEN))
def test_tuned_and_deadpan_bytes_are_frozen(name, fname, tmp_path):
    import hashlib

    notes, fermatas = _piece_or_skip(name)
    strengths, cc = rm.VARIANTS[fname]
    path = _write(tmp_path / fname, notes, fermatas, strengths, cc)
    assert hashlib.sha256(path.read_bytes()).hexdigest() == TUNED_FROZEN[(name, fname)]
    if fname == "tuned.mid":
        values = [v for _, v in _cc_events(path)[0]]
        assert (min(values), max(values)) == (54, 74)


@needs_table
def test_tuned_lean_and_short_note_length():
    assert rules._components(rules.TUNED_A).leap_lean * 30 == 15
    notes, fermatas = rm.load_piece("bwv66.6")
    out = rules.perform(notes, fermatas, rules.TUNED_A)
    short = [p for p in out if p.note.dur < 1 and not any(rules.in_chord(p.note, f) for f in fermatas)]
    assert short and {p.length_pct for p in short} == {85}


@pytest.mark.parametrize("name", rm.CHORALES)
def test_tuned_cc11_and_cc1_files_match(name, tmp_path):
    notes, fermatas = _piece_or_skip(name)
    a = _write(tmp_path / "tuned.mid", notes, fermatas, *rm.VARIANTS["tuned.mid"])
    b = _write(tmp_path / "tuned-cc1.mid", notes, fermatas, *rm.VARIANTS["tuned-cc1.mid"])

    def note_events(path):
        res = []
        for track in _read(path).tracks:
            now = 0
            for e in track.events:
                if e.type == "DeltaTime":
                    now += e.time
                elif _name(e) != "CONTROLLER_CHANGE":
                    res.append((now, _name(e), e.channel, e.pitch, e.velocity))
        return res

    assert note_events(a) == note_events(b)
    assert _cc_events(a) == _cc_events(b) and _cc_events(a)[0]
    for path, num in ((a, 11), (b, 1)):
        ccs = [e for t in _read(path).tracks[1:] for e in t.events if _name(e) == "CONTROLLER_CHANGE"]
        assert {e.parameter1 for e in ccs} == {num}
