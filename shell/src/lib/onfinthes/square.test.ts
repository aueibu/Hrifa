import { describe, expect, it } from 'vitest';
import { cellFromIntegers, gcd, lcm } from './spectralCore';
import {
  arithmeticMeanFrac,
  growSquare,
  harmonicMeanFrac,
  meanBridges,
  meanCell,
  selectActiveTrio,
  trioKey,
  worldOf,
} from './square';
import { WORLD_SIZE_CAP } from './types';

describe('square', () => {
  // verify_onfinthes #2
  it('builds 4:5:7, Lo Shu 4:5:6, 3:4:5 doubling, and positive 8-sum octave trios', () => {
    const sq457 = growSquare([4, 5, 7]);
    expect(sq457.grid).toEqual([
      [12, 21, 15],
      [19, 16, 13],
      [17, 11, 20],
    ]);
    expect(sq457.magicSum).toBe(48);
    expect(sq457.sumUnitLabel).toBe('equal frequency total');

    const sq456 = growSquare([4, 5, 6]);
    expect(sq456.grid).toEqual([
      [4, 9, 2],
      [3, 5, 7],
      [8, 1, 6],
    ]);
    expect(sq456.magicSum).toBe(15);

    const sq345 = growSquare([3, 4, 5]);
    expect(sq345.scaleApplied).toBe(2);
    expect(sq345.grid).toEqual([
      [6, 15, 3],
      [5, 8, 11],
      [13, 1, 10],
    ]);
    expect(sq345.magicSum).toBe(24);

    // Exhaustive check across trios strictly within an octave (a < b < c < 2a)
    for (let a = 4; a <= 12; a++) {
      for (let b = a + 1; b < 2 * a; b++) {
        for (let c = b + 1; c < 2 * a; c++) {
          const sq = growSquare([a, b, c]);
          expect(sq.allPositive).toBe(true);
          expect(sq.allEqualSums).toBe(true);
        }
      }
    }
  });

  it('keeps unreduced working numbers and labels utonal squares by wave-period total', () => {
    const sqUtonal = growSquare([4, 5, 7], 2, 'utonal');
    expect(sqUtonal.sumUnitLabel).toBe('equal wave-period total');
    const sqDoubled = growSquare([12, 15, 21]);
    expect(sqDoubled.workingTrio).toEqual([12, 15, 21]);
    expect(sqDoubled.scaleApplied).toBe(1);
    expect(trioKey([19, 12, 17])).toBe('12:17:19');
  });

  // verify_onfinthes #3
  it('computes exact closed world sizes (11, 32, 121, 491) and caps over 2,000', () => {
    expect(worldOf([4, 5, 6]).size).toBe(11);
    expect(worldOf([6, 7, 11]).size).toBe(32);
    expect(worldOf([4, 5, 7]).size).toBe(121);
    expect(worldOf([8, 11, 13]).size).toBe(491);

    const large = worldOf([101, 131, 163]);
    expect(large.capped).toBe(true);
    expect(large.size).toBe(WORLD_SIZE_CAP);
    expect(large.sizeLabel).toBe('over 2,000');
  });

  // verify_onfinthes #8
  it('computes exact Plato arithmetic & harmonic means and finds world-leaving moves', () => {
    expect(arithmeticMeanFrac({ num: 1, den: 1 }, { num: 3, den: 2 })).toEqual({ num: 5, den: 4 });
    expect(harmonicMeanFrac({ num: 1, den: 1 }, { num: 2, den: 1 })).toEqual({ num: 4, den: 3 });

    for (const trio of [
      [4, 5, 6],
      [4, 5, 7],
      [6, 7, 11],
      [8, 11, 13],
    ]) {
      const w = worldOf(trio);
      const fracs = trio.map((n) => ({ num: n, den: 1 }));
      const means = meanBridges(fracs, 'otonal');
      expect(means.length).toBeGreaterThan(0);
      let hasLeaver = false;
      for (const m of means) {
        const validMean =
          Number.isInteger(m.mean.num) && Number.isInteger(m.mean.den) && m.mean.den > 0;
        expect(validMean).toBe(true);
        const next = fracs.map((f, i) => (i === m.replacedIdx ? m.mean : f));
        const lcd = next.reduce((acc, f) => lcm(acc, f.den), 1);
        const ints = next.map((f) => Math.round((f.num * lcd) / f.den)).sort((x, y) => x - y);
        const g = ints.reduce((acc, x) => gcd(acc, x));
        const reducedKey = ints.map((x) => x / g).join(':');
        if (!w.members.has(reducedKey)) {
          hasLeaver = true;
        }
      }
      expect(hasLeaver).toBe(true);
    }

    const cellA = cellFromIntegers([4, 5, 7], { rootHz: 220 });
    const cellB = cellFromIntegers([4, 5, 6], { rootHz: 220 });
    const bridges = meanCell(cellA, cellB, [
      [0, 0],
      [1, 1],
      [2, 2],
    ]);
    expect(bridges).toHaveLength(2);
    expect(bridges[0].kind).toBe('arithmetic');
    expect(bridges[1].kind).toBe('harmonic');
  });

  it('selects active trio for >=4-voice cells via heldIndices or highest roughness', () => {
    const c5 = cellFromIntegers([4, 5, 7, 11, 17], { heldIndices: [1, 3] });
    const selHeld = selectActiveTrio(c5);
    expect(selHeld.activeIndices).toEqual([0, 2, 4]);
    expect(selHeld.heldIndices).toEqual([1, 3]);

    const c5Auto = cellFromIntegers([4, 5, 7, 11, 17]);
    const selAuto = selectActiveTrio(c5Auto);
    expect(selAuto.activeIndices).toHaveLength(3);
    expect(selAuto.heldIndices).toHaveLength(2);
  });
});
