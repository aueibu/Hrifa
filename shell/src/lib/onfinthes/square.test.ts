import { describe, expect, it } from 'vitest';
import { voiceHz } from './bridgeSolver';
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

  // verify_onfinthes #3 (symmetric walkable worlds)
  it('computes exact symmetric closed world sizes, verifies exhaustive symmetry over all members, and caps over 2,000', () => {
    const w456 = worldOf([4, 5, 6]);
    const w6711 = worldOf([6, 7, 11]);
    const w457 = worldOf([4, 5, 7]);
    const w81113 = worldOf([8, 11, 13]);

    expect([w456.size, w6711.size, w457.size, w81113.size]).toEqual([12, 37, 169, 721]);

    // Evenly-spaced central lines stay at exact same magicSum without doubling
    expect(growSquare([3, 5, 7]).magicSum).toBe(15);
    expect(growSquare([1, 5, 9]).magicSum).toBe(15);
    expect(growSquare([1, 16, 31]).magicSum).toBe(48);

    // Exhaustive symmetry across EVERY SINGLE member of 4:5:6, 6:7:11, and 4:5:7
    for (const world of [w456, w6711, w457]) {
      for (const memberKey of world.members) {
        const nums = memberKey.split(':').map(Number);
        const wm = worldOf(nums);
        expect(wm.id).toBe(world.id);
        expect(wm.size).toBe(world.size);
      }
    }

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

  it('selects active trio respecting material spectra and computes rootHz-aware meanCell acoustic midpoints', () => {
    // 4 voices where voice 3 is metallic & loud while voice 0..2 are pure/spaced
    const matCell = cellFromIntegers([4, 6, 8, 9], {
      spectra: ['pure', 'pure', 'pure', 'metallic'],
      gains: [0.3, 0.3, 0.3, 1.0],
      rootHz: 220,
    });
    const selMat = selectActiveTrio(matCell);
    expect(selMat.activeIndices).toContain(3);

    // Differing rootHz & timeOctaveShift: 220 Hz vs 440 Hz (1/1 -> 2/1): arithmetic mean = 330 Hz, harmonic = 293.33 Hz
    const cellA = cellFromIntegers([4, 5, 7], { rootHz: 220, timeOctaveShift: 0 });
    const cellB = cellFromIntegers([4, 5, 7], { rootHz: 440, timeOctaveShift: 0 });
    const means = meanCell(cellA, cellB, [
      [0, 0],
      [1, 1],
      [2, 2],
    ]);
    const arith = means.find((m) => m.kind === 'arithmetic');
    const harm = means.find((m) => m.kind === 'harmonic');
    if (!arith || !harm) {
      throw new Error('Expected arithmetic and harmonic mean cells');
    }
    expect(voiceHz(arith.cell, arith.cell.voices[0])).toBeCloseTo(330, 1);
    expect(voiceHz(harm.cell, harm.cell.voices[0])).toBeCloseTo((2 * 220 * 440) / (220 + 440), 1);

    // Non-power-of-two rootHz ratio (220 vs 196) reduces large denominators cleanly via nearRatios
    const cellC = cellFromIntegers([4, 5, 7], { rootHz: 196, timeOctaveShift: -1 });
    const meansC = meanCell(cellA, cellC, [
      [0, 0],
      [1, 1],
      [2, 2],
    ]);
    const arithC = meansC.find((m) => m.kind === 'arithmetic');
    if (!arithC) {
      throw new Error('Expected arithmetic mean cell for differing rootHz');
    }
    const fA0 = voiceHz(cellA, cellA.voices[0]); // 220
    const fC0 = voiceHz(cellC, cellC.voices[0]); // 98
    const expectedMid = (fA0 + fC0) * 0.5; // 159 Hz
    const actualMid = voiceHz(arithC.cell, arithC.cell.voices[0]);
    expect(Math.abs(1200 * Math.log2(actualMid / expectedMid))).toBeLessThan(20);
  });
});
