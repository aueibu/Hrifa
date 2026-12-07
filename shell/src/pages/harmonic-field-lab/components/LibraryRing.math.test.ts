import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { libraryRing, parseInterval, ratioNote, type Note } from '../../../lib/harmonic-field';
import {
  MIN_FLAG_DEG,
  POLE_FULL_C,
  POLE_HEAD_R,
  POLE_MAX,
  POLE_MIN,
  flagDegrees,
  poleLength,
  polePoints,
  readoutRows,
} from './LibraryRing';

describe('the flag and the readout (pure)', () => {
  it('a flag is the error as degrees of the repeat, never under 4 degrees', () => {
    expect(MIN_FLAG_DEG).toBe(4);
    expect(flagDegrees(84.467, 1200)).toBeCloseTo(25.34, 2);
    expect(flagDegrees(-266.87, 1200)).toBeCloseTo(80.06, 2);
    // 2 c is 0.6 degrees of a 1200 c repeat: drawn at the minimum
    expect(flagDegrees(2, 1200)).toBe(4);
    expect(flagDegrees(0.001, 1200)).toBe(4);
    expect(flagDegrees(10, 0)).toBe(4);
  });

  it('the rows carry chord, pitch, nearest and error as data; a merged octave dot keeps the joined ratios', () => {
    const field = ['1/1', '9/8', '5/4', '4/3', '3/2', '5/3', '15/8'].map(
      (s) => parseInterval(s) as Note
    );
    const rep = ratioNote(2, 1);
    const five = libraryRing('4:5:6:7', field[2], rep, field)!;
    expect(readoutRows(five)).toEqual([
      { chord: '1', pitch: '5/4', near: '5/4', error: 'exact', direction: 'exact', band: 0 },
      { chord: '5/4', pitch: '25/16', near: '3/2', error: '+70.7 c', direction: 'above', band: 4 },
      { chord: '3/2', pitch: '15/8', near: '15/8', error: 'exact', direction: 'exact', band: 0 },
      { chord: '7/4', pitch: '35/32', near: '9/8', error: '−48.8 c', direction: 'below', band: 4 },
    ]);
    const fold = libraryRing('1:2:3', field[0], rep, field)!;
    expect(readoutRows(fold)).toEqual([
      { chord: '1, 2', pitch: '1/1', near: '1/1', error: 'exact', direction: 'exact', band: 0 },
      { chord: '3', pitch: '3/2', near: '3/2', error: 'exact', direction: 'exact', band: 0 },
    ]);
    // a merged octave label is a comma list; one that does not fit is cut to `1, 2 +3` and keeps the whole list for its tooltip
    const many = libraryRing('1:2:4:8:16', field[0], rep, field)!;
    const [merged] = readoutRows(many);
    expect(merged.chord).toBe('1, 2 +3');
    expect(merged.chordFull).toBe('1, 2, 4, 8, 16');
    // an empty comparison set: nothing to compare with
    const none = libraryRing('4:5:6', field[0], rep, [])!;
    expect(readoutRows(none).map((r) => [r.near, r.error, r.direction])).toEqual([
      ['none', '–', 'none'],
      ['none', '–', 'none'],
      ['none', '–', 'none'],
    ]);
  });

  it('the flag pole is 9 to 25 units long: proportional to the error, 25 at 30 c, never under 9 or over 25', () => {
    expect([POLE_MIN, POLE_MAX, POLE_FULL_C]).toEqual([9, 25, 30]);
    expect(poleLength(2)).toBe(POLE_MIN);
    expect(poleLength(-2)).toBe(POLE_MIN);
    expect(poleLength(15)).toBeCloseTo(12.5, 10);
    expect(poleLength(21.5)).toBeCloseTo(17.92, 2);
    expect(poleLength(30)).toBe(POLE_MAX);
    expect(poleLength(-84.5)).toBe(POLE_MAX);
    // the pole is a polygon that ends at the pinhead's edge (the head's own radius short of poleLength) and starts on the ring line
    const R = 181;
    const C = 227;
    const pts = polePoints(600, 15, 1200, C, R)
      .split(' ')
      .map((p) => p.split(',').map(Number));
    expect(pts).toHaveLength(4);
    const dist = pts.map(([x, y]) => Math.hypot(x - C, y - C));
    // the two inner corners are at the ring line (a hair more: the pole is as wide as the flag there), the two outer ones at the head's edge
    expect(dist[0]).toBeGreaterThanOrEqual(R);
    expect(dist[3]).toBeGreaterThanOrEqual(R);
    expect(dist[1]).toBeCloseTo(R + poleLength(15) - POLE_HEAD_R, 1);
    expect(dist[2]).toBeCloseTo(R + poleLength(15) - POLE_HEAD_R, 1);
  });

  it('CSS rules keep main ring strokes/dashes and pointer-less overlay/ghosts', () => {
    const ringMarksCss = readFileSync(
      resolve(process.cwd(), 'src/components/PitchRing/ringMarks.module.css'),
      'utf8'
    );
    expect(ringMarksCss).not.toContain('--ring-k');
    expect(ringMarksCss).toContain('stroke-width: 1.5;');
    expect(ringMarksCss).toContain('stroke-dasharray: 3 2.5;');

    const libCss = readFileSync(
      resolve(process.cwd(), 'src/pages/harmonic-field-lab/components/libraryRing.module.css'),
      'utf8'
    );
    expect(libCss).toMatch(/\[data-pointer='none'\] \*\s*\{[^}]*pointer-events:\s*none/);
    expect(libCss).toMatch(/\[data-testid='ring-ghost'\]\s*\{[^}]*pointer-events:\s*none/);
  });
});
