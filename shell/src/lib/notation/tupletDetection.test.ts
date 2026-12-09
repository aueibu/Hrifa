import { describe, expect, it } from 'vitest';
import { edoPitch } from '../pitch-output/pitch';
import { buildMeasureGrid } from './rhythmSpelling';
import { detectTupletsInMeasure, type TupletCandidateEvent } from './tupletDetection';
import { RAT_ZERO, rat, ratAdd, ratEq, type NotationNoteInput, type ScoreMeasure } from './types';
import { separateMeasureVoices } from './voiceSeparation';

function makeInputNote(
  id: string,
  onset: ReturnType<typeof rat>,
  duration: ReturnType<typeof rat>,
  stepFromC4 = 0,
  sourceObjectId = 'obj-1'
): NotationNoteInput {
  return {
    id,
    sourceObjectId,
    pitch: edoPitch(12, stepFromC4),
    onset,
    duration,
    velocity: 0.7,
  };
}

function assertMeasureVoicesContiguous(measure: ScoreMeasure, expectedLen: ReturnType<typeof rat>) {
  for (const voice of measure.voices) {
    let cursor = measure.startQuarter;
    let total = RAT_ZERO;
    for (const item of voice.items) {
      expect(item.onset).toEqual(cursor);
      cursor = ratAdd(cursor, item.duration);
      total = ratAdd(total, item.duration);
    }
    expect(ratEq(total, expectedLen)).toBe(true);
  }
}

describe('tupletDetection', () => {
  it('detects 8th-note triplets (0, 1/3, 2/3 in 1 q) both exact and 95%-gated (19/60 q)', () => {
    const grid = buildMeasureGrid(rat(4));

    // Exact 1/3 q eighth-note triplet on beat 1 (no trailing note at beat 2)
    const exactNotes = [
      makeInputNote('e1', rat(0), rat(1, 3), 0),
      makeInputNote('e2', rat(1, 3), rat(1, 3), 2),
      makeInputNote('e3', rat(2, 3), rat(1, 3), 4),
    ];
    const exactMeasures = separateMeasureVoices(exactNotes, grid, 0);
    const exactItems = exactMeasures[0].voices[0].items;
    expect(exactItems[0]).toMatchObject({
      kind: 'note',
      duration: rat(1, 3),
      durationSpec: { kind: 'eighth', dots: 0 },
      tuplet: { actual: 3, normal: 2, unitQuarters: rat(1, 2) },
    });
    expect(exactItems[1].tuplet?.id).toBe(exactItems[0].tuplet?.id);
    expect(exactItems[2].tuplet?.id).toBe(exactItems[0].tuplet?.id);
    expect(exactItems[3]).toMatchObject({ kind: 'rest' });
    expect(exactItems[3].tuplet).toBeUndefined();
    assertMeasureVoicesContiguous(exactMeasures[0], rat(4));

    // 95%-gated Rhythm-track triplet: 1/3 q * 0.95 = 19/60 q
    const gatedNotes = [
      makeInputNote('g1', rat(0), rat(19, 60), 0),
      makeInputNote('g2', rat(1, 3), rat(19, 60), 2),
      makeInputNote('g3', rat(2, 3), rat(19, 60), 4),
    ];
    const gatedMeasures = separateMeasureVoices(gatedNotes, grid, 0);
    const gatedItems = gatedMeasures[0].voices[0].items;
    expect(gatedItems.slice(0, 3).map((item) => item.duration)).toEqual([
      rat(1, 3),
      rat(1, 3),
      rat(1, 3),
    ]);
    expect(gatedItems.slice(0, 3).map((item) => item.durationSpec)).toEqual([
      { kind: 'eighth', dots: 0 },
      { kind: 'eighth', dots: 0 },
      { kind: 'eighth', dots: 0 },
    ]);
    expect(gatedItems[0].tuplet).toMatchObject({
      actual: 3,
      normal: 2,
      unitQuarters: rat(1, 2),
    });
    expect(gatedItems[1].tuplet?.id).toBe(gatedItems[0].tuplet?.id);
    expect(gatedItems[2].tuplet?.id).toBe(gatedItems[0].tuplet?.id);
    assertMeasureVoicesContiguous(gatedMeasures[0], rat(4));
  });

  it('detects quarter-note triplets (0, 2/3, 4/3 across 2 q)', () => {
    const grid = buildMeasureGrid(rat(4));
    const notes = [
      makeInputNote('q1', rat(0), rat(2, 3), 0),
      makeInputNote('q2', rat(2, 3), rat(2, 3), 4),
      makeInputNote('q3', rat(4, 3), rat(2, 3), 7),
      makeInputNote('b3', rat(2), rat(2), 12),
    ];
    const measures = separateMeasureVoices(notes, grid, 0);
    const items = measures[0].voices[0].items;
    expect(items).toHaveLength(4);
    for (let i = 0; i < 3; i += 1) {
      expect(items[i]).toMatchObject({
        kind: 'note',
        duration: rat(2, 3),
        durationSpec: { kind: 'quarter', dots: 0 },
        tuplet: { actual: 3, normal: 2, unitQuarters: rat(1) },
      });
      expect(items[i].tuplet?.id).toBe(items[0].tuplet?.id);
    }
    expect(items[3]).toMatchObject({
      kind: 'note',
      duration: rat(2),
      durationSpec: { kind: 'half', dots: 0 },
    });
    expect(items[3].tuplet).toBeUndefined();
    assertMeasureVoicesContiguous(measures[0], rat(4));
  });

  it('detects mixed-duration triplets (2/3 q + 1/3 q) and rests inside triplets', () => {
    const grid = buildMeasureGrid(rat(4));

    // Beat 1: mixed quarter + eighth triplet (2/3 q + 1/3 q)
    // Beat 2: rest (1/3 q) + two triplet eighths (1/3 q + 1/3 q)
    const notes = [
      makeInputNote('m1', rat(0), rat(2, 3), 0),
      makeInputNote('m2', rat(2, 3), rat(1, 3), 4),
      makeInputNote('r2', rat(4, 3), rat(1, 3), 5),
      makeInputNote('r3', rat(5, 3), rat(1, 3), 7),
    ];

    const measures = separateMeasureVoices(notes, grid, 0);
    const items = measures[0].voices[0].items;

    // Beat 1 mixed triplet
    expect(items[0]).toMatchObject({
      kind: 'note',
      onset: rat(0),
      duration: rat(2, 3),
      durationSpec: { kind: 'quarter', dots: 0 },
      tuplet: { actual: 3, normal: 2, unitQuarters: rat(1, 2) },
    });
    expect(items[1]).toMatchObject({
      kind: 'note',
      onset: rat(2, 3),
      duration: rat(1, 3),
      durationSpec: { kind: 'eighth', dots: 0 },
      tuplet: { actual: 3, normal: 2, unitQuarters: rat(1, 2) },
    });
    expect(items[0].tuplet?.id).toBe(items[1].tuplet?.id);

    // Beat 2 rest + 2 eighths under a separate 3:2 bracket
    expect(items[2]).toMatchObject({
      kind: 'rest',
      onset: rat(1),
      duration: rat(1, 3),
      durationSpec: { kind: 'eighth', dots: 0 },
      tuplet: { actual: 3, normal: 2, unitQuarters: rat(1, 2) },
    });
    expect(items[3]).toMatchObject({
      kind: 'note',
      onset: rat(4, 3),
      duration: rat(1, 3),
      durationSpec: { kind: 'eighth', dots: 0 },
    });
    expect(items[4]).toMatchObject({
      kind: 'note',
      onset: rat(5, 3),
      duration: rat(1, 3),
      durationSpec: { kind: 'eighth', dots: 0 },
    });
    expect(items[2].tuplet?.id).not.toBe(items[0].tuplet?.id);
    expect(items[3].tuplet?.id).toBe(items[2].tuplet?.id);
    expect(items[4].tuplet?.id).toBe(items[2].tuplet?.id);

    assertMeasureVoicesContiguous(measures[0], rat(4));
  });

  it('detects quintuplets (5:4 sixteenths in 1 q) and septuplets (7:4 sixteenths in 1 q)', () => {
    const grid = buildMeasureGrid(rat(4));
    const notes: NotationNoteInput[] = [
      // Beat 1: 95%-gated 5:4 sixteenth quintuplet (1/5 * 0.95 = 19/100 q)
      ...Array.from({ length: 5 }, (_, i) =>
        makeInputNote(`q5-${i}`, rat(i, 5), rat(19, 100), i * 2)
      ),
      // Beat 2: exact 7:4 sixteenth septuplet
      ...Array.from({ length: 7 }, (_, i) =>
        makeInputNote(`s7-${i}`, ratAdd(rat(1), rat(i, 7)), rat(1, 7), i)
      ),
    ];

    const measures = separateMeasureVoices(notes, grid, 0);
    const items = measures[0].voices[0].items;

    const quintupletItems = items.slice(0, 5);
    for (const item of quintupletItems) {
      expect(item).toMatchObject({
        kind: 'note',
        duration: rat(1, 5),
        durationSpec: { kind: 'sixteenth', dots: 0 },
        tuplet: { actual: 5, normal: 4, unitQuarters: rat(1, 4) },
      });
      expect(item.tuplet?.id).toBe(quintupletItems[0].tuplet?.id);
    }

    const septupletItems = items.slice(5, 12);
    for (const item of septupletItems) {
      expect(item).toMatchObject({
        kind: 'note',
        duration: rat(1, 7),
        durationSpec: { kind: 'sixteenth', dots: 0 },
        tuplet: { actual: 7, normal: 4, unitQuarters: rat(1, 4) },
      });
      expect(item.tuplet?.id).toBe(septupletItems[0].tuplet?.id);
    }

    assertMeasureVoicesContiguous(measures[0], rat(4));
  });

  it('falls back cleanly to binary 32nd quantization on irregular jitter denominators (37, 300)', () => {
    const ts = { numerator: 4, denominator: 4 };
    const directResult = detectTupletsInMeasure(
      [
        { id: 'j1', localOnset: rat(0), duration: rat(1, 37) },
        { id: 'j2', localOnset: rat(1, 37), duration: rat(1, 37) },
        { id: 'j3', localOnset: rat(101, 300), duration: rat(101, 300) },
      ],
      0,
      ts
    );
    expect(directResult.groups).toHaveLength(0);
    expect(directResult.remainingEvents).toHaveLength(3);

    const grid = buildMeasureGrid(rat(4), [], ts);
    const measures = separateMeasureVoices(
      [
        makeInputNote('j1', rat(0), rat(1, 37), 0),
        makeInputNote('j2', rat(1, 37), rat(1, 37), 2),
        makeInputNote('j3', rat(101, 300), rat(101, 300), 4),
      ],
      grid,
      0
    );

    for (const voice of measures[0].voices) {
      for (const item of voice.items) {
        expect(item.tuplet).toBeUndefined();
      }
    }
    assertMeasureVoicesContiguous(measures[0], rat(4));
  });

  it('preserves contiguous voice monotonicity across polyphonic tuplets, 16th triplets, and multi-bar scores', () => {
    const grid = buildMeasureGrid(rat(8)); // 2 bars of 4/4
    const notes: NotationNoteInput[] = [
      // Bar 1 Voice A: half-beat 16th-note triplet [0, 1/2) + binary eighth [1/2, 1) + 6:4 sextuplet [1, 2)
      makeInputNote('a1', rat(0), rat(1, 6), 12, 'upper'),
      makeInputNote('a2', rat(1, 6), rat(1, 6), 14, 'upper'),
      makeInputNote('a3', rat(2, 6), rat(1, 6), 16, 'upper'),
      makeInputNote('a4', rat(1, 2), rat(1, 2), 12, 'upper'),
      ...Array.from({ length: 6 }, (_, i) =>
        makeInputNote(`sex-${i}`, ratAdd(rat(1), rat(i, 6)), rat(1, 6), 12 + i, 'upper')
      ),
      // Bar 1 Voice B: simultaneous binary whole note
      makeInputNote('b1', rat(0), rat(4), -12, 'lower'),
      // Bar 2: 3:2 quarter-note triplet with middle rest [4, 6)
      makeInputNote('c1', rat(4), rat(2, 3), 7, 'upper'),
      makeInputNote('c2', rat(16, 3), rat(2, 3), 9, 'upper'),
    ];

    const measures = separateMeasureVoices(notes, grid, 0);
    expect(measures).toHaveLength(2);
    assertMeasureVoicesContiguous(measures[0], rat(4));
    assertMeasureVoicesContiguous(measures[1], rat(4));

    const bar1Upper = measures[0].voices[0].items;
    expect(
      bar1Upper.slice(0, 3).every((i) => i.tuplet?.actual === 3 && i.tuplet.normal === 2)
    ).toBe(true);
    expect(bar1Upper[3].tuplet).toBeUndefined();
    expect(
      bar1Upper.slice(4, 10).every((i) => i.tuplet?.actual === 6 && i.tuplet.normal === 4)
    ).toBe(true);

    const bar2Items = measures[1].voices[0].items;
    expect(bar2Items[0]).toMatchObject({
      kind: 'note',
      duration: rat(2, 3),
      durationSpec: { kind: 'quarter', dots: 0 },
      tuplet: { actual: 3, normal: 2, unitQuarters: rat(1) },
    });
    expect(bar2Items[1]).toMatchObject({
      kind: 'rest',
      duration: rat(2, 3),
      durationSpec: { kind: 'quarter', dots: 0 },
      tuplet: { actual: 3, normal: 2, unitQuarters: rat(1) },
    });
    expect(bar2Items[2]).toMatchObject({
      kind: 'note',
      duration: rat(2, 3),
      durationSpec: { kind: 'quarter', dots: 0 },
      tuplet: { actual: 3, normal: 2, unitQuarters: rat(1) },
    });
  });

  it('bails out cleanly on large coprime humanized denominators without LCM overflow', () => {
    const primes = [
      1907, 1901, 1889, 1879, 1877, 1873, 1871, 1867, 1861, 1847, 1831, 1823, 1811, 1801, 1789,
      1787, 1777, 1759, 1753, 1747, 1741, 1733, 1723, 1721,
    ];
    const events: TupletCandidateEvent[] = primes.map((prime, idx) => ({
      id: `hum-${idx}`,
      localOnset: rat(Math.max(1, Math.round((idx / 6) * prime)), prime),
      duration: rat(1, 8),
    }));
    const result = detectTupletsInMeasure(events, 0, { numerator: 4, denominator: 4 });
    expect(result.groups).toHaveLength(0);
    expect(result.remainingEvents).toHaveLength(primes.length);
  });
});
