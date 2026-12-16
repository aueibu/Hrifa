import { describe, expect, it } from 'vitest';
import { setharesPair } from '../consonance/interference';
import { REF_HZ_C4 } from '../pitch-output/monzo';
import {
  A3_HZ,
  C4_HZ,
  SPECTRA,
  SPECTRUM_LIST,
  cellFromIntegers,
  centsDistAbs,
  centsDistOctave,
  computePartialCloudRoughness,
  computeWorkingNumbers,
  conjugatePartition,
  createCell,
  createStarterInventory,
  estimateVirtualFundamental,
  expandCellPartials,
  formatChordRatioLabel,
  gcd,
  gcdList,
  isSuperparticularFrac,
  lcm,
  lcmList,
  normalizePartition,
  octaveReduceFraction,
  octaveReduceValue,
  pairRoughness,
  pairToneClash,
  parseRatioString,
  ringModRatios,
  schillingerResultant,
  simplifyFraction,
  valueToCents,
  voicePartialsClash,
} from './spectralCore';
import type { ExpandedPartial, SpectrumId } from './types';

describe('spectralCore', () => {
  it('reuses REF_HZ_C4 from pitch-output and defines all 4 One Round modal spectra', () => {
    expect(C4_HZ).toBe(REF_HZ_C4);
    expect(A3_HZ).toBe(220);
    expect(SPECTRUM_LIST).toHaveLength(4);
    expect(SPECTRA.harmonic.multipliers).toEqual([1, 2, 3, 4, 5, 6]);
    expect(SPECTRA.wood.multipliers).toEqual([1, 2.756, 5.404, 8.933]);
    expect(SPECTRA.metallic.multipliers).toEqual([1, 1.59, 2.14, 2.3, 2.65, 2.92]);
    expect(SPECTRA.pure.multipliers).toEqual([1]);
  });

  // verify_onfinthes #1
  it('expands all 4 modal spectra with exact partial counts (3/12/18/18) and roughness', () => {
    const specs: SpectrumId[] = ['harmonic', 'wood', 'metallic', 'pure'];
    const counts: Record<string, number> = {};
    for (const sp of specs) {
      const c = cellFromIntegers([4, 5, 7], { spectra: [sp, sp, sp], rootHz: 220 });
      const p = expandCellPartials(c);
      counts[sp] = p.length;
      expect(p.length).toBeGreaterThan(0);
      expect(Number.isFinite(c.roughness) && c.roughness >= 0).toBe(true);
    }
    expect(counts.pure).toBe(3);
    expect(counts.wood).toBe(12);
    expect(counts.harmonic).toBe(18);
    expect(counts.metallic).toBe(18);
  });

  it('delegates pairRoughness to shared setharesPair with frequency/amplitude guards', () => {
    expect(pairRoughness(220, 1, 220.005, 1)).toBe(0);
    expect(pairRoughness(14, 1, 20, 1)).toBe(0);
    expect(pairRoughness(220, 0, 240, 1)).toBe(0);
    expect(pairRoughness(220, 0.8, 240, 0.5)).toBeCloseTo(
      Math.max(0, setharesPair(220, 0.8, 240, 0.5)),
      12
    );
    expect(pairToneClash(220, 220 * (5 / 4))).toBeGreaterThan(0);
    expect(computePartialCloudRoughness([])).toBe(0);
  });

  it('computes exact rationals, octave reduction, and cents without 12-EDO quantization', () => {
    expect(gcd(12, 18)).toBe(6);
    expect(lcm(4, 6)).toBe(12);
    expect(gcdList([8, 12, 20])).toBe(4);
    expect(lcmList([4, 5, 7])).toBe(140);
    expect(simplifyFraction(10, 8)).toEqual({ num: 5, den: 4 });
    expect(octaveReduceValue(3)).toBe(1.5);
    expect(octaveReduceFraction(7, 2)).toEqual({ num: 7, den: 4 });
    expect(valueToCents(3 / 2)).toBeCloseTo(701.955, 3);
    expect(centsDistOctave(220, 440)).toBeCloseTo(0, 6);
    expect(centsDistAbs(220, 440)).toBeCloseTo(1200, 6);
    expect(isSuperparticularFrac(5, 4)).toBe(true);
    expect(isSuperparticularFrac(7, 4)).toBe(false);
    expect(parseRatioString('7/4')).toEqual({ num: 7, den: 4 });
    expect(parseRatioString('3:2')).toEqual({ num: 3, den: 2 });
  });

  it('computes partitions, Schillinger resultants, and ring modulation ratios', () => {
    expect(normalizePartition([3, 0, 2])).toEqual([3, 1, 2]);
    expect(conjugatePartition([3, 2, 1])).toEqual([3, 2, 1]);
    expect(conjugatePartition([4, 2])).toEqual([2, 2, 1, 1]);

    const res = schillingerResultant(5, 3);
    expect(res.isPlain).toBe(false);
    expect(res.span).toBe(15);
    expect(res.sequence).toEqual([3, 2, 1, 3, 1, 2, 3]);

    const plain = schillingerResultant(4, 2);
    expect(plain.isPlain).toBe(true);
    expect(plain.sequence).toEqual([1, 1]);

    const rm = ringModRatios({ num: 5, den: 4 }, { num: 3, den: 2 });
    expect(rm.sum).toEqual({ num: 11, den: 8 });
    expect(rm.diff).toEqual({ num: 1, den: 1 });
    expect(rm.cancelled).toBe(false);

    const rmSame = ringModRatios({ num: 5, den: 4 }, { num: 5, den: 4 });
    expect(rmSame.cancelled).toBe(true);
  });

  it('builds otonal/utonal cells, preserves working numbers, and builds 6 starters', () => {
    const utonal = cellFromIntegers([4, 5, 7], { polarity: 'utonal', anchorDen: 4 });
    expect(utonal.ratioSummary).toBe('1/(4:5:7)');
    expect(computeWorkingNumbers(utonal.voices, 'utonal')).toEqual([4, 5, 7]);
    expect(formatChordRatioLabel([12, 17, 19], 'otonal')).toBe('12:17:19');

    const preserved = createCell({
      voices: [
        { num: 1, den: 1 },
        { num: 5, den: 4 },
        { num: 3, den: 2 },
      ],
      workingNumbers: [8, 10, 12],
    });
    expect(preserved.workingNumbers).toEqual([8, 10, 12]);
    expect(preserved.ratioSummary).toBe('4:5:6');
    expect(estimateVirtualFundamental(preserved)).toBeCloseTo(55, 2);

    const inv = createStarterInventory();
    expect(inv).toHaveLength(6);
    expect(inv[0].id).toBe('starter-457');
    expect(inv[0].ratioSummary).toBe('4:5:7');
    expect(inv[0].voices.map((v) => v.spectrumId)).toEqual(['metallic', 'harmonic', 'harmonic']);
    expect(inv[0].pulse).toEqual([1, 1, 1, 1]);
  });

  it('scores all partials beyond 64 in computePartialCloudRoughness and measures material-aware voicePartialsClash', () => {
    const partials64: ExpandedPartial[] = Array.from({ length: 64 }, (_, i) => ({
      hz: 120 + i * 35,
      amp: 0.4,
      mult: 1,
      voiceIdx: 0,
      partialIdx: i,
      spectrumId: 'harmonic',
      centsOct: 0,
    }));
    const r64 = computePartialCloudRoughness(partials64);
    const partials65: ExpandedPartial[] = [
      ...partials64,
      {
        hz: 120 + 63 * 35 + 18,
        amp: 0.9,
        mult: 1,
        voiceIdx: 1,
        partialIdx: 0,
        spectrumId: 'metallic',
        centsOct: 0,
      },
    ];
    expect(computePartialCloudRoughness(partials65)).toBeGreaterThan(r64);

    const pureVoice: ExpandedPartial[] = [
      { hz: 220, amp: 0.85, mult: 1, voiceIdx: 0, partialIdx: 0, spectrumId: 'pure', centsOct: 0 },
    ];
    const metalVoice: ExpandedPartial[] = [
      {
        hz: 235,
        amp: 0.85,
        mult: 1,
        voiceIdx: 1,
        partialIdx: 0,
        spectrumId: 'metallic',
        centsOct: 0,
      },
      {
        hz: 235 * 1.59,
        amp: 0.68,
        mult: 1.59,
        voiceIdx: 1,
        partialIdx: 1,
        spectrumId: 'metallic',
        centsOct: 0,
      },
    ];
    expect(voicePartialsClash(pureVoice, metalVoice)).toBeGreaterThan(0);
  });
});
