import { describe, expect, it } from 'vitest';
import {
  analyzeCellSquare,
  computeHarmonicBridges,
  computeRhythmicBridges,
  computeTimbralBridges,
} from './bridges';
import { solveBridgeAB } from './bridgeSolver';
import { cellFromIntegers, createStarterInventory } from './spectralCore';
import { trioKey } from './square';
import type { ChamberState } from './types';

describe('bridges & bridgeSolver', () => {
  // verify_onfinthes #4 step: 12:17:19 (Left col) -> 15:16:17 while keeping 12:15:21 in full list
  it('steps from One Round 4:5:7 to 12:17:19 (Left col) and suggests 15:16:17 next while retaining 12:15:21', () => {
    const cell = createStarterInventory()[0];
    const chamber: ChamberState = {
      droneHz: 220,
      droneRatio: { num: 1, den: 1 },
      temperature: 0,
      luminosity: 0.7,
      pulsePerBar: 2,
    };

    const ctx1 = analyzeCellSquare(cell, chamber, 2, null);
    const h1 = computeHarmonicBridges(cell, chamber, ctx1);
    expect(h1[0].title).toBe('12:17:19 (Left col)');

    const nextCell = h1[0].targetCell;
    const prevKey = trioKey(ctx1.square.workingTrio);
    const ctx2 = analyzeCellSquare(nextCell, chamber, 2, prevKey);
    const h2 = computeHarmonicBridges(nextCell, chamber, ctx2);
    expect(h2[0].title.startsWith('15:16:17')).toBe(true);
    expect(h2.some((b) => b.title.startsWith('12:15:21'))).toBe(true);
  });

  // verify_onfinthes #6: Metallic cross-table pivot causality
  it('generates new Harmonic Pivot Bridges with Metallic Plate after a metallic morph', () => {
    const baseCell = cellFromIntegers([4, 5, 7], {
      spectra: ['harmonic', 'harmonic', 'harmonic'],
      rootHz: 220,
    });
    const metalCell = cellFromIntegers([4, 5, 7], {
      spectra: ['harmonic', 'metallic', 'harmonic'],
      rootHz: 220,
    });
    const chamber: ChamberState = {
      droneHz: 130,
      droneRatio: { num: 1, den: 1 },
      temperature: 0,
      luminosity: 0.5,
      pulsePerBar: 4,
    };

    const hBase = computeHarmonicBridges(
      baseCell,
      chamber,
      analyzeCellSquare(baseCell, chamber, 2, null)
    );
    const hMetal = computeHarmonicBridges(
      metalCell,
      chamber,
      analyzeCellSquare(metalCell, chamber, 2, null)
    );

    const pivBase = hBase.filter((b) => b.kind === 'pivot-hinge').map((b) => b.title);
    const pivMetal = hMetal.filter((b) => b.kind === 'pivot-hinge').map((b) => b.title);
    expect(pivMetal).not.toEqual(pivBase);
    expect(pivMetal.some((t) => t.includes('Metallic Plate'))).toBe(true);
  });

  // verify_onfinthes #7: Freedom invariant across chamber/Light states
  it('preserves identical available bridge IDs across chamber settings (Freedom invariant)', () => {
    const cell = createStarterInventory()[0];
    const chA: ChamberState = {
      droneHz: 130,
      droneRatio: { num: 1, den: 1 },
      temperature: 0,
      luminosity: 0.5,
      pulsePerBar: 4,
    };
    const chB: ChamberState = {
      droneHz: 175,
      droneRatio: { num: 3, den: 2 },
      temperature: 0.9,
      luminosity: 0.15,
      pulsePerBar: 7,
    };

    const ctxA = analyzeCellSquare(cell, chA, 2, null);
    const ctxB = analyzeCellSquare(cell, chB, 2, null);

    const hIdsA = computeHarmonicBridges(cell, chA, ctxA)
      .map((b) => b.id)
      .sort();
    const hIdsB = computeHarmonicBridges(cell, chB, ctxB)
      .map((b) => b.id)
      .sort();
    expect(hIdsA).toEqual(hIdsB);
  });

  // verify_onfinthes #9: A->B bridge solver
  it('solves A->B bridges with shared pivots, >= 3 voice pairs, and arithmetic/harmonic mean intermediates', () => {
    const inv = createStarterInventory();
    const chamber: ChamberState = {
      droneHz: 130,
      droneRatio: { num: 1, den: 1 },
      temperature: 0,
      luminosity: 0.5,
      pulsePerBar: 4,
    };

    const sol = solveBridgeAB(inv[0], inv[4], inv, chamber);
    expect(sol.ok).toBe(true);
    if (!sol.ok) {
      return;
    }
    expect(sol.matching.pairs.length).toBeGreaterThanOrEqual(3);
    expect(sol.meanIntermediates).toHaveLength(2);
    expect(sol.meanIntermediates[0].kind).toBe('arithmetic');
    expect(sol.meanIntermediates[1].kind).toBe('harmonic');

    const missing = solveBridgeAB(null, inv[4], inv, chamber);
    expect(missing.ok).toBe(false);
  });

  it('builds timbral and rhythmic bridge tables including cloud line spectrum, sieve, Schillinger, and phase shift', () => {
    const inv = createStarterInventory();
    const chamber: ChamberState = {
      droneHz: 220,
      droneRatio: { num: 1, den: 1 },
      temperature: 0,
      luminosity: 0.7,
      pulsePerBar: 2,
    };

    // Starter 1 (Mystic Core, 6 voices) exercises roughness sieve; Starter 2 (cloud) exercises line spectrum
    const mystic = inv[1];
    const ctxMystic = analyzeCellSquare(mystic, chamber, 2, null);
    const timbMystic = computeTimbralBridges(mystic, chamber, ctxMystic);
    expect(timbMystic.some((b) => b.kind === 'held-color')).toBe(true);
    expect(timbMystic.some((b) => b.kind === 'klangfarben-rot')).toBe(true);
    expect(timbMystic.some((b) => b.kind === 'modal-morph')).toBe(true);
    expect(timbMystic.some((b) => b.kind === 'partial-sieve')).toBe(true);

    const cloud = inv[2];
    const ctxCloud = analyzeCellSquare(cloud, chamber, 2, null);
    const timbCloud = computeTimbralBridges(cloud, chamber, ctxCloud);
    expect(timbCloud.some((b) => b.kind === 'line-spectrum')).toBe(true);

    const rhyMystic = computeRhythmicBridges(mystic, chamber, ctxMystic);
    expect(rhyMystic.some((b) => b.kind === 'schillinger')).toBe(true);
    expect(rhyMystic.some((b) => b.kind === 'line-durations')).toBe(true);
    expect(rhyMystic.some((b) => b.kind === 'pulse-conjugate')).toBe(true);
    expect(rhyMystic.some((b) => b.kind === 'pulse-rotate')).toBe(true);
    expect(rhyMystic.some((b) => b.kind === 'rhythm-pitch-shift')).toBe(true);
  });
});
