import { describe, expect, it } from 'vitest';
import {
  analyzeCellSquare,
  buildSquareMoveCell,
  computeHarmonicBridges,
  computeRhythmicBridges,
  computeTimbralBridges,
} from './bridges';
import { matchVoicesMinimalCents, solveBridgeAB, voiceHz } from './bridgeSolver';
import { cellFromIntegers, centsDistAbs, createCell, createStarterInventory } from './spectralCore';
import { trioKey } from './square';
import { PIVOT_TOLERANCE_CENTS, type ChamberState } from './types';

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
    expect(h1[0].title).toBe('12:17:19 (Left column)');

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

  it('produces shape-preserving nearRatios pivot hinges (<18c) keeping voice count, polarity, and intervals', () => {
    const utonalMetal = cellFromIntegers([9, 11, 13, 15, 16], {
      polarity: 'utonal',
      anchorDen: 16,
      rootHz: 220,
      spectra: ['wood', 'harmonic', 'metallic', 'harmonic', 'wood'],
      octaves: [0, 1, 0, -1, 0],
    });
    const chamber: ChamberState = {
      droneHz: 220,
      droneRatio: { num: 1, den: 1 },
      temperature: 0,
      luminosity: 0.7,
      pulsePerBar: 2,
    };
    const ctx = analyzeCellSquare(utonalMetal, chamber);
    const pivots = computeHarmonicBridges(utonalMetal, chamber, ctx).filter(
      (b) => b.kind === 'pivot-hinge'
    );
    expect(pivots.length).toBeGreaterThan(0);

    // Relative intervals between all voices remain exact
    const origBase = voiceHz(utonalMetal, utonalMetal.voices[0]);
    for (const piv of pivots) {
      expect(piv.targetCell.voices).toHaveLength(utonalMetal.voices.length);
      expect(piv.targetCell.polarity).toBe('utonal');
      expect(piv.why).toContain(`re-anchors ${utonalMetal.ratioSummary} shape onto `);
      // Never emits a no-op self-pivot onto v0's own ratio (16/9)
      expect(piv.why).not.toContain('onto 16/9');
      const match = piv.why.match(/Δ([0-9.]+)¢/);
      if (!match) {
        throw new Error(`Expected Δ<cents>¢ in why: ${piv.why}`);
      }
      expect(Number(match[1])).toBeLessThanOrEqual(PIVOT_TOLERANCE_CENTS);
      const nextBase = voiceHz(piv.targetCell, piv.targetCell.voices[0]);
      for (let i = 1; i < utonalMetal.voices.length; i++) {
        const origInt = voiceHz(utonalMetal, utonalMetal.voices[i]) / origBase;
        const nextInt = voiceHz(piv.targetCell, piv.targetCell.voices[i]) / nextBase;
        expect(centsDistAbs(origInt, nextInt)).toBeLessThan(0.01);
      }
    }

    // Explicit non-1/1 v0 self-pivot check: v0 = 5/4 with harmonic 2x hitting 5/4 (self) must be skipped
    const v0SelfCell = createCell({
      rootHz: 220,
      voices: [
        { num: 5, den: 4, spectrumId: 'harmonic' },
        { num: 3, den: 2, spectrumId: 'pure' },
        { num: 7, den: 4, spectrumId: 'pure' },
      ],
    });
    const v0SelfPivots = computeHarmonicBridges(
      v0SelfCell,
      chamber,
      analyzeCellSquare(v0SelfCell, chamber)
    ).filter((b) => b.kind === 'pivot-hinge');
    for (const piv of v0SelfPivots) {
      expect(piv.why).not.toContain('onto 5/4');
    }
  });

  it('preserves each moving voice octave in buildSquareMoveCell and chooses minimal-cent pairing over ascending working order', () => {
    const openCell = cellFromIntegers([4, 5, 7], {
      rootHz: 220,
      octaves: [0, 1, -1],
    });
    const chamber: ChamberState = { droneHz: 220, temperature: 0, luminosity: 0.7, pulsePerBar: 2 };
    const ctx = analyzeCellSquare(openCell, chamber);
    const rightCol = ctx.square.moveLines.find((ln) => ln.id === 'col-2');
    expect(rightCol).toBeDefined();
    if (!rightCol) {
      return;
    }
    const built = buildSquareMoveCell(
      openCell,
      ctx.square,
      rightCol,
      ctx.activeIndices,
      ctx.heldIndices
    );
    expect(built.nextCell.voices[0].octave).toBe(0);
    expect(built.nextCell.voices[1].octave).toBe(1);
    expect(built.nextCell.voices[2].octave).toBe(-1);

    // Crossing voices: v1 (w=6) is lower in pitch (5/4) than v2 (w=5, 3/2).
    // Ascending working-number pairing (v2->3, v1->8) costs ~2014c; minimal-cent pairing (v2->8, v1->3) costs ~1382c.
    const crossedCell = createCell({
      rootHz: 220,
      voices: [
        { num: 1, den: 1 },
        { num: 5, den: 4 },
        { num: 3, den: 2 },
      ],
      workingNumbers: [4, 6, 5],
    });
    const ctxCross = analyzeCellSquare(crossedCell, chamber);
    const leftCol = ctxCross.square.moveLines.find((ln) => ln.id === 'col-0');
    if (!leftCol) {
      throw new Error('Expected col-0 move line for crossedCell');
    }
    const builtCross = buildSquareMoveCell(
      crossedCell,
      ctxCross.square,
      leftCol,
      ctxCross.activeIndices,
      ctxCross.heldIndices
    );
    const shiftV2 = builtCross.voiceShifts.find((s) => s.voiceIdx === 2);
    const shiftV1 = builtCross.voiceShifts.find((s) => s.voiceIdx === 1);
    expect(shiftV2?.toW).toBe(8);
    expect(shiftV1?.toW).toBe(3);
  });

  it('removes topLine gating on Timbral/Rhythmic tables, scores by Chamber/Light, and preserves Freedom across all 3 tables', () => {
    const inv = createStarterInventory();
    const mystic = inv[1];
    const cloud = inv[2];
    const chCool: ChamberState = {
      droneHz: 220,
      droneRatio: { num: 1, den: 1 },
      temperature: 0,
      luminosity: 0.85,
      pulsePerBar: 2,
    };
    const chHot: ChamberState = {
      droneHz: 175,
      droneRatio: { num: 5, den: 4 },
      temperature: 1.0,
      luminosity: 0.15,
      pulsePerBar: 5,
    };

    const ctxCoolM = analyzeCellSquare(mystic, chCool);
    const ctxHotM = analyzeCellSquare(mystic, chHot);
    const timbCool = computeTimbralBridges(mystic, chCool, ctxCoolM);
    const timbHot = computeTimbralBridges(mystic, chHot, ctxHotM);
    const rhyCool = computeRhythmicBridges(mystic, chCool, ctxCoolM);
    const rhyHot = computeRhythmicBridges(mystic, chHot, ctxHotM);

    // Zero topLine gating: every moveLine appears in held-color, schillinger, line-durations, and cloud line-spectrum
    const moveCount = ctxCoolM.square.moveLines.length;
    expect(timbCool.filter((b) => b.kind === 'held-color')).toHaveLength(moveCount);
    expect(rhyCool.filter((b) => b.kind === 'schillinger')).toHaveLength(moveCount);
    expect(rhyCool.filter((b) => b.kind === 'line-durations')).toHaveLength(moveCount);

    const ctxCloud = analyzeCellSquare(cloud, chCool);
    const timbCloud = computeTimbralBridges(cloud, chCool, ctxCloud);
    expect(timbCloud.filter((b) => b.kind === 'line-spectrum')).toHaveLength(
      ctxCloud.square.moveLines.length
    );

    // Freedom invariant across ALL 3 tables
    expect(timbCool.map((b) => b.id).sort()).toEqual(timbHot.map((b) => b.id).sort());
    expect(rhyCool.map((b) => b.id).sort()).toEqual(rhyHot.map((b) => b.id).sort());

    // Real Chamber/Temperature re-scoring & re-ordering on Timbral modal-morphs
    const coolPure = timbCool.find((b) => b.id === 'timb-morph-pure')?.lightScore ?? 0;
    const coolMetal = timbCool.find((b) => b.id === 'timb-morph-metallic')?.lightScore ?? 0;
    const hotPure = timbHot.find((b) => b.id === 'timb-morph-pure')?.lightScore ?? 0;
    const hotMetal = timbHot.find((b) => b.id === 'timb-morph-metallic')?.lightScore ?? 0;
    expect(coolPure).toBeGreaterThan(coolMetal);
    expect(hotMetal).toBeGreaterThan(hotPure);

    // Rhythmic conjugate/rotate/phase re-score when chamber changes
    const conjCool = rhyCool.find((b) => b.id === 'rhy-conjugate')?.lightScore;
    const conjHot = rhyHot.find((b) => b.id === 'rhy-conjugate')?.lightScore;
    expect(conjCool).not.toBe(conjHot);

    // Material-aware Roughness Sieve: prunes loud metallic voice over quiet pure voice
    const sieveCell = cellFromIntegers([4, 5, 7, 11], {
      spectra: ['pure', 'metallic', 'pure', 'pure'],
      gains: [0.2, 1.0, 0.2, 0.2],
      rootHz: 220,
    });
    const timbSieve = computeTimbralBridges(
      sieveCell,
      chCool,
      analyzeCellSquare(sieveCell, chCool)
    ).find((b) => b.kind === 'partial-sieve');
    expect(timbSieve?.title).toContain('Prune Voice 2');
  });

  it('finds globally optimal minimal-cent voice matching when voices cross', () => {
    const cellA = createCell({
      rootHz: 220,
      voices: [
        { num: 5, den: 4 },
        { num: 1, den: 1 },
      ],
    });
    const cellB = createCell({
      rootHz: 220,
      voices: [
        { num: 6, den: 5 },
        { num: 3, den: 2 },
      ],
    });
    // Optimal matching: 5/4->3/2 (315.6c) + 1/1->6/5 (315.6c) = 631.3c (avg 315.6c),
    // beating greedy (5/4->6/5 70.7c + 1/1->3/2 702.0c = 772.6c)
    const matching = matchVoicesMinimalCents(cellA, cellB);
    expect(matching.pairs).toEqual([
      expect.objectContaining({ idxA: 0, idxB: 1 }),
      expect.objectContaining({ idxA: 1, idxB: 0 }),
    ]);
    expect(matching.avgCents).toBeLessThan(320);
  });

  it('reflects octaves honestly in Polarity Mirror and handles Ring-Mod octaves & cancellation cleanly', () => {
    const chamber: ChamberState = { droneHz: 220, temperature: 0, luminosity: 0.7, pulsePerBar: 2 };
    const cellOct = createCell({
      rootHz: 220,
      voices: [
        { num: 1, den: 1, octave: 0 },
        { num: 5, den: 4, octave: 1 },
        { num: 7, den: 4, octave: 0 },
      ],
    });
    const ctxOct = analyzeCellSquare(cellOct, chamber);
    const hOct = computeHarmonicBridges(cellOct, chamber, ctxOct);

    // Polarity Mirror: pivot 220 Hz, v1=550 Hz -> 220^2 / 550 = 88 Hz; v2=385 Hz -> 220^2 / 385 = 125.714 Hz
    const mirror = hOct.find((b) => b.kind === 'polarity-mirror');
    if (!mirror) {
      throw new Error('Expected polarity-mirror bridge');
    }
    expect(voiceHz(mirror.targetCell, mirror.targetCell.voices[0])).toBeCloseTo(220, 4);
    expect(voiceHz(mirror.targetCell, mirror.targetCell.voices[1])).toBeCloseTo(88, 4);
    expect(voiceHz(mirror.targetCell, mirror.targetCell.voices[2])).toBeCloseTo(48400 / 385, 4);

    // Ring-Mod cancellation: 3-voice cell where v0 = 1/1 oct 0 (220 Hz) and v2 = 1/1 oct 1 (440 Hz)
    // OH (2*f0 - f2 = 440 - 440 = 0) cancels -> drops voice 3, leaving 2 voices with honest why text
    const cancelCell3 = createCell({
      rootHz: 220,
      voices: [
        { num: 1, den: 1, octave: 0 },
        { num: 5, den: 4, octave: 0 },
        { num: 1, den: 1, octave: 1 },
      ],
    });
    const hCancel3 = computeHarmonicBridges(
      cancelCell3,
      chamber,
      analyzeCellSquare(cancelCell3, chamber)
    );
    const rmOh = hCancel3.find((b) => b.id === 'ringmod-oh');
    if (!rmOh) {
      throw new Error('Expected ringmod-oh bridge');
    }
    expect(rmOh.targetCell.voices).toHaveLength(2);
    expect(rmOh.why).toContain('cancelled');

    // 2-voice cell with identical frequencies skips CH when cancellation would leave < 2 voices
    const cancelCell2 = createCell({
      rootHz: 220,
      voices: [
        { num: 1, den: 1, octave: 0 },
        { num: 1, den: 1, octave: 0 },
      ],
    });
    const hCancel2 = computeHarmonicBridges(
      cancelCell2,
      chamber,
      analyzeCellSquare(cancelCell2, chamber)
    );
    expect(hCancel2.find((b) => b.id === 'ringmod-ch')).toBeUndefined();
  });
});
