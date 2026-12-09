import { describe, expect, it } from 'vitest';
import {
  buildMeasureGrid,
  decomposeGapToRests,
  snapNoteDuration,
  splitNoteAcrossBarsAndBeats,
} from './rhythmSpelling';
import { rat, ratAdd } from './types';

describe('rhythmSpelling', () => {
  it('S1: splits barline-crossing note in 4/4 and beat-crossing note in 3/4', () => {
    const onset = rat(7, 2); // 3.5 q
    const duration = rat(3, 2); // 1.5 q

    // In 4/4: bar 0 [0, 4], bar 1 [4, 8] -> 1/2 q at 3.5 q tied to 1 q at 4.0 q
    const grid44 = buildMeasureGrid(rat(8), [], { numerator: 4, denominator: 4 });
    const slices44 = splitNoteAcrossBarsAndBeats(onset, duration, grid44);
    expect(slices44).toHaveLength(2);
    expect(slices44[0]).toMatchObject({
      measureIndex: 0,
      localOnset: rat(7, 2),
      duration: rat(1, 2),
      durationSpec: { kind: 'eighth', dots: 0 },
      tieStart: true,
      tieStop: false,
    });
    expect(slices44[1]).toMatchObject({
      measureIndex: 1,
      localOnset: rat(0),
      duration: rat(1),
      durationSpec: { kind: 'quarter', dots: 0 },
      tieStart: false,
      tieStop: true,
    });

    // In 3/4: bar 0 [0, 3], bar 1 [3, 6] -> inside bar 1 [0.5 q .. 2.0 q], split across beat 2 (1.0 q)
    const grid34 = buildMeasureGrid(rat(6), [], { numerator: 3, denominator: 4 });
    const slices34 = splitNoteAcrossBarsAndBeats(onset, duration, grid34);
    expect(slices34).toHaveLength(2);
    expect(slices34[0]).toMatchObject({
      measureIndex: 1,
      localOnset: rat(1, 2),
      duration: rat(1, 2),
      durationSpec: { kind: 'eighth', dots: 0 },
      tieStart: true,
      tieStop: false,
    });
    expect(slices34[1]).toMatchObject({
      measureIndex: 1,
      localOnset: rat(1),
      duration: rat(1),
      durationSpec: { kind: 'quarter', dots: 0 },
      tieStart: false,
      tieStop: true,
    });
  });

  it('S2: splits note crossing 4/4 bar midpoint (beat 3) into tied eighths', () => {
    const grid44 = buildMeasureGrid(rat(4), [], { numerator: 4, denominator: 4 });
    const slices = splitNoteAcrossBarsAndBeats(rat(3, 2), rat(1), grid44);
    expect(slices).toHaveLength(2);
    expect(slices[0]).toMatchObject({
      measureIndex: 0,
      localOnset: rat(3, 2),
      duration: rat(1, 2),
      durationSpec: { kind: 'eighth', dots: 0 },
      tieStart: true,
      tieStop: false,
    });
    expect(slices[1]).toMatchObject({
      measureIndex: 0,
      localOnset: rat(2),
      duration: rat(1, 2),
      durationSpec: { kind: 'eighth', dots: 0 },
      tieStart: false,
      tieStop: true,
    });
  });

  it('preserves whole and dotted-half notes without splitting at 4/4 midpoint', () => {
    const grid44 = buildMeasureGrid(rat(4), [], { numerator: 4, denominator: 4 });
    const whole = splitNoteAcrossBarsAndBeats(rat(0), rat(4), grid44);
    expect(whole).toHaveLength(1);
    expect(whole[0].durationSpec).toEqual({ kind: 'whole', dots: 0 });

    const dottedHalf = splitNoteAcrossBarsAndBeats(rat(1), rat(3), grid44);
    expect(dottedHalf).toHaveLength(1);
    expect(dottedHalf[0].durationSpec).toEqual({ kind: 'half', dots: 1 });
  });

  it('S8 Option A: snaps near-full, literal short gate, and optional staccato shorthand', () => {
    const beat = rat(1);

    // 95% gate -> plain quarter note
    expect(snapNoteDuration(rat(19, 20), beat)).toEqual({
      duration: rat(1),
      staccato: false,
    });

    // 45% gate default -> literal eighth note (no staccato)
    expect(snapNoteDuration(rat(9, 20), beat, { staccatoShorthand: false })).toEqual({
      duration: rat(1, 2),
      staccato: false,
    });

    // 45% gate with staccatoShorthand: true -> quarter + staccato
    expect(snapNoteDuration(rat(9, 20), beat, { staccatoShorthand: true })).toEqual({
      duration: rat(1),
      staccato: true,
    });

    // 110% overlap -> snaps cleanly to quarter note
    expect(snapNoteDuration(rat(11, 10), beat)).toEqual({
      duration: rat(1),
      staccato: false,
    });
  });

  it('decomposes rest gaps cleanly across metric boundaries', () => {
    const rests = decomposeGapToRests(rat(1, 2), rat(1), { numerator: 4, denominator: 4 });
    expect(rests).toEqual([
      {
        localOnset: rat(1, 2),
        duration: rat(1, 2),
        durationSpec: { kind: 'eighth', dots: 0 },
      },
    ]);

    const crossMidpointRests = decomposeGapToRests(rat(3, 2), rat(3), {
      numerator: 4,
      denominator: 4,
    });
    expect(crossMidpointRests).toHaveLength(2);
    expect(crossMidpointRests[0].durationSpec).toEqual({ kind: 'eighth', dots: 0 });
    expect(crossMidpointRests[1].durationSpec).toEqual({ kind: 'quarter', dots: 0 });
  });

  it('enforces 4/4 midpoint rest rules, strongest boundary splits, 5/4 rests, sub-32nd quantization, and meter validation', () => {
    // 4/4 rests 1..4 and 0..3 never cross beat 3 midpoint
    const rest14 = decomposeGapToRests(rat(1), rat(4), { numerator: 4, denominator: 4 });
    expect(rest14.map((r) => r.durationSpec)).toEqual([
      { kind: 'quarter', dots: 0 },
      { kind: 'half', dots: 0 },
    ]);

    const rest03 = decomposeGapToRests(rat(0), rat(3), { numerator: 4, denominator: 4 });
    expect(rest03.map((r) => r.durationSpec)).toEqual([
      { kind: 'half', dots: 0 },
      { kind: 'quarter', dots: 0 },
    ]);

    // 3/4 [0, 5/2] chooses strongest metric prefix: half (0..2) ~ eighth (2..2.5)
    const grid34 = buildMeasureGrid(rat(3), [], { numerator: 3, denominator: 4 });
    const note34 = splitNoteAcrossBarsAndBeats(rat(0), rat(5, 2), grid34);
    expect(note34.map((s) => s.durationSpec)).toEqual([
      { kind: 'half', dots: 0 },
      { kind: 'eighth', dots: 0 },
    ]);

    // 5/4 empty bar rests split as dotted-half + half (never whole + quarter)
    const rest54 = decomposeGapToRests(rat(0), rat(5), { numerator: 5, denominator: 4 });
    expect(rest54.map((r) => r.durationSpec)).toEqual([
      { kind: 'half', dots: 1 },
      { kind: 'half', dots: 0 },
    ]);

    // Sub-32nd onset 1/16 q quantizes cleanly without truncation
    const grid44 = buildMeasureGrid(rat(4));
    const sub32 = splitNoteAcrossBarsAndBeats(rat(1, 16), rat(1, 16), grid44);
    expect(sub32).toHaveLength(1);
    expect(sub32[0].localOnset).toEqual(rat(1, 8));
    expect(sub32[0].duration).toEqual(rat(1, 8));

    // Invalid meter throws RangeError instead of hanging
    expect(() => buildMeasureGrid(rat(4), [], { numerator: 0, denominator: 4 })).toThrow(
      RangeError
    );
    expect(() => buildMeasureGrid(rat(4), [], { numerator: 4, denominator: 3 })).toThrow(
      RangeError
    );
  });

  it('bounds staccatoShorthand to beat-level slots and handles BigInt rational precision', () => {
    // 1 q note before 3-beat rest (interOnset = 4 q) stays literal quarter note
    expect(snapNoteDuration(rat(1), rat(4), { staccatoShorthand: true })).toEqual({
      duration: rat(1),
      staccato: false,
    });
    expect(snapNoteDuration(rat(1, 2), rat(4), { staccatoShorthand: true })).toEqual({
      duration: rat(1, 2),
      staccato: false,
    });

    // BigInt intermediates avoid precision loss on large denominators
    const sum = ratAdd(rat(1, 100_000_000), rat(1, 100_000_002));
    expect(sum).toEqual(rat(100_000_001, 5_000_000_100_000_000));
    expect(() => rat(Number.MAX_SAFE_INTEGER + 1, 1)).toThrow(RangeError);
  });
});
