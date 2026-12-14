import { describe, expect, it } from 'vitest';
import {
  PRIME_SLOTS,
  chordPitchesFor,
  defaultGen,
  generateField,
  sanitizePitch,
  type GenSpec,
  type ShelfChord,
} from '../../lib/harmonic-field';
import { REF_HZ_C4 } from '../../lib/pitch-output/monzo';
import { pitchEquals } from '../../lib/pitch-output/pitch';
import { noteToPitch } from '../../lib/pitch-output/seams';
import { labChordToPitches, parseLabChordShelf } from './labHandoff';
import { parseLabActiveField } from './tuningRows';

interface SnapCase {
  label: string;
  gen: GenSpec;
  snap: Record<string, unknown>;
}

const ALL_TRUE_MASK = Array<boolean>(PRIME_SLOTS).fill(true);
const FIVE_LIMIT_MASK = Array.from({ length: PRIME_SLOTS }, (_, i) => i <= 2);

function makeMask(allowedSlots: number[]): boolean[] {
  return Array.from({ length: PRIME_SLOTS }, (_, i) => allowedSlots.includes(i));
}

describe('Harmonic Field Lab vs Composition Workbench parity (HARMONICLINK M1)', () => {
  const cases: SnapCase[] = [
    {
      label: 'harmonic with odd limit',
      gen: { ...defaultGen(), method: 'harmonic', rep: '2/1', h: 6, oddLimit: 9 },
      snap: { gen: 'harmonic', rep: '2/1', h: 6, mask: ALL_TRUE_MASK, oddLimit: 9 },
    },
    {
      label: 'subharmonic with 5-limit prime mask',
      gen: {
        ...defaultGen(),
        method: 'sub',
        rep: '2/1',
        h: 8,
        mask: FIVE_LIMIT_MASK,
      },
      snap: { gen: 'subharmonic', rep: '2/1', h: 8, mask: FIVE_LIMIT_MASK },
    },
    {
      label: '19-EDO in 2/1',
      gen: { ...defaultGen(), method: 'edo', rep: '2/1', edoN: 19 },
      snap: { gen: 'edo', rep: '2/1', edoN: 19, mask: ALL_TRUE_MASK },
    },
    {
      label: 'lattice box (3/2 x 5/4)',
      gen: {
        ...defaultGen(),
        method: 'lattice',
        shape: 'box',
        rep: '2/1',
        axes: [
          { on: true, g: '3/2', n: 5, ctr: 2 },
          { on: true, g: '5/4', n: 3, ctr: 1 },
          { on: false, g: '7/4', n: 3, ctr: 1 },
        ],
      },
      snap: {
        gen: 'additive',
        shape: 'box',
        rep: '2/1',
        axes: [
          { on: true, g: '3/2', n: 5, ctr: 2 },
          { on: true, g: '5/4', n: 3, ctr: 1 },
          { on: false, g: '7/4', n: 3, ctr: 1 },
        ],
        mask: ALL_TRUE_MASK,
      },
    },
    {
      label: 'lattice diamond (dist 2, bidirectional)',
      gen: {
        ...defaultGen(),
        method: 'lattice',
        shape: 'diamond',
        rep: '2/1',
        dist: 2,
        bidir: true,
        axes: [
          { on: true, g: '3/2', n: 5, ctr: 0 },
          { on: true, g: '5/4', n: 3, ctr: 0 },
          { on: false, g: '7/4', n: 3, ctr: 0 },
        ],
      },
      snap: {
        gen: 'additive',
        shape: 'diamond',
        rep: '2/1',
        dist: 2,
        bidir: true,
        axes: [
          { on: true, g: '3/2', n: 5, ctr: 0 },
          { on: true, g: '5/4', n: 3, ctr: 0 },
          { on: false, g: '7/4', n: 3, ctr: 0 },
        ],
        mask: ALL_TRUE_MASK,
      },
    },
    {
      label: 'lattice genus (Euler-Fokker 225)',
      gen: {
        ...defaultGen(),
        method: 'lattice',
        shape: 'genus',
        genusN: '225',
        rep: '2/1',
      },
      snap: {
        gen: 'additive',
        shape: 'genus',
        genusN: '225',
        rep: '2/1',
        mask: ALL_TRUE_MASK,
      },
    },
    {
      label: 'CPS (1 3 5 7 choose 2)',
      gen: {
        ...defaultGen(),
        method: 'cps',
        rep: '2/1',
        cpsF: '1 3 5 7',
        cpsK: 2,
        mask: makeMask([0, 1, 2, 3]),
      },
      snap: {
        gen: 'cps',
        rep: '2/1',
        cpsF: '1 3 5 7',
        cpsK: 2,
        mask: makeMask([0, 1, 2, 3]),
      },
    },
    {
      label: 'custom scale with odd limit and 7-limit mask',
      gen: {
        ...defaultGen(),
        method: 'custom',
        rep: '2/1',
        custom: '9/8\n5/4\n7/6\n3/2\n11/8\n700c',
        mask: makeMask([0, 1, 2, 3]),
        oddLimit: 7,
      },
      snap: {
        gen: 'custom',
        rep: '2/1',
        custom: '9/8\n5/4\n7/6\n3/2\n11/8\n700c',
        mask: makeMask([0, 1, 2, 3]),
        oddLimit: 7,
      },
    },
    {
      label: 'relative pitches',
      gen: {
        ...defaultGen(),
        method: 'relative',
        rep: '2/1',
        notes: ['1/1', '11/8', '3/2', '500.5c'],
      },
      snap: {
        gen: 'relative',
        rep: '2/1',
        notes: ['1/1', '11/8', '3/2', '500.5c'],
        mask: ALL_TRUE_MASK,
      },
    },
    {
      label: 'composite snapshot with prime filter',
      gen: {
        ...defaultGen(),
        method: 'composite',
        mask: FIVE_LIMIT_MASK,
        snap: {
          id: 1,
          name: 'Comp Parity',
          rep: { m: { '2': 1 }, c: 1200 },
          notes: [
            { m: {}, c: 0 },
            { m: { '2': -2, '5': 1 }, c: 1200 * Math.log2(5 / 4) },
            { m: { '2': -2, '7': 1 }, c: 1200 * Math.log2(7 / 4) },
            { m: null, c: 550 },
          ],
        },
      },
      snap: {
        gen: 'composite',
        mask: FIVE_LIMIT_MASK,
        snap: {
          id: 1,
          name: 'Comp Parity',
          rep: { m: { '2': 1 }, c: 1200 },
          notes: [
            { m: {}, c: 0 },
            { m: { '2': -2, '5': 1 }, c: 1200 * Math.log2(5 / 4) },
            { m: { '2': -2, '7': 1 }, c: 1200 * Math.log2(7 / 4) },
            { m: null, c: 550 },
          ],
        },
      },
    },
  ];

  it.each(cases)('generates identical notes and repeat for $label', ({ gen, snap }) => {
    const hfl = generateField(gen);
    expect(hfl.ok).toBe(true);
    if (!hfl.ok) {
      return;
    }

    const wb = parseLabActiveField(
      JSON.stringify({
        active: 0,
        list: [{ id: 't1', name: 'Parity Tab', snap }],
      })
    );
    expect(wb).not.toBeNull();
    if (!wb) {
      return;
    }

    expect(wb.rep.m).toEqual(hfl.rep.m);
    expect(wb.rep.c).toBeCloseTo(hfl.rep.c, 12);
    expect(wb.field.length).toBe(hfl.field.length);
    for (let i = 0; i < hfl.field.length; i += 1) {
      expect(wb.field[i].m).toEqual(hfl.field[i].m);
      expect(wb.field[i].c).toBeCloseTo(hfl.field[i].c, 12);
    }
  });

  it('produces identical Pitch[] across parallel and relative frames for monzo and cents ShelfChords', () => {
    const mixedChord: ShelfChord = {
      id: 'c1',
      name: 'Mixed Septimal + Cents',
      pitches: [
        { m: { '2': -3, '3': 2 }, c: 1200 * Math.log2(9 / 8) },
        { m: { '2': -2, '5': 1 }, c: 1200 * Math.log2(5 / 4) },
        { m: null, c: 700 },
        { m: { '2': -2, '7': 1 }, c: 1200 * Math.log2(7 / 4) },
      ],
      template: null,
      rootDeg: 0,
      pattern: null,
      tail: null,
      tol: 18,
      date: '2026-12-13T00:00:00.000Z',
      refHz: REF_HZ_C4,
      frame: 'parallel',
      parent: null,
      source: null,
    };

    for (const frame of ['parallel', 'relative'] as const) {
      const hflPitches = chordPitchesFor(mixedChord, frame).map(noteToPitch);
      const wbPitches = labChordToPitches(mixedChord, frame);
      expect(wbPitches).toHaveLength(hflPitches.length);
      for (let i = 0; i < hflPitches.length; i += 1) {
        expect(pitchEquals(wbPitches[i], hflPitches[i])).toBe(true);
      }
    }
  });

  it('rejects leading-zero prime keys consistently across shelf JSON parsing and sanitizePitch', () => {
    const raw = JSON.stringify({
      version: 1,
      chords: [
        {
          id: 'bad-monzo',
          name: 'Leading zero prime',
          pitches: [{ m: { '02': 1 }, c: 1200 }],
          frame: 'parallel',
          refHz: REF_HZ_C4,
        },
      ],
    });
    expect(parseLabChordShelf(raw)).toEqual([]);
    expect(sanitizePitch({ m: { '02': 1 }, c: 1200 })).toEqual({ m: null, c: 1200 });
  });
});
