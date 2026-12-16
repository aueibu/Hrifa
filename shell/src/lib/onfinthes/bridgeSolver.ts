/**
 * Onfinthes — A->B Bridge Solver (Direct Overlap + Inventory Pivot + Plato's Mean Intermediates).
 * Pure zero-DOM deterministic module.
 */

import { A3_HZ, centsDistAbs, expandCellPartials } from './spectralCore';
import { meanCell } from './square';
import { scoreArrivalTones } from './suggest';
import {
  PIVOT_TOLERANCE_CENTS,
  WIDE_MOTION_CENTS,
  type BridgeABSolution,
  type Cell,
  type ChamberState,
  type InventoryPivotResult,
  type MeanIntermediate,
  type SharedPartial,
  type Voice,
  type VoiceMatchPair,
  type VoiceMatchingResult,
} from './types';

export function voiceHz(
  cell: Pick<Cell, 'rootHz' | 'timeOctaveShift'>,
  v: Pick<Voice, 'value' | 'octave'>
): number {
  return (cell.rootHz || A3_HZ) * v.value * 2 ** ((v.octave || 0) + (cell.timeOctaveShift || 0));
}

export function findSharedPartials(
  cellA: Cell,
  cellB: Cell,
  tolCents: number = PIVOT_TOLERANCE_CENTS
): SharedPartial[] {
  const pA = expandCellPartials(cellA);
  const pB = expandCellPartials(cellB);
  const shared: SharedPartial[] = [];
  const seenHz = new Set<number>();

  for (const a of pA) {
    for (const b of pB) {
      const d = centsDistAbs(a.hz, b.hz);
      if (d <= tolCents) {
        const k = Math.round(a.hz);
        if (seenHz.has(k)) {
          continue;
        }
        seenHz.add(k);
        shared.push({
          hz: Math.round((a.hz + b.hz) * 0.5 * 10) / 10,
          deltaCents: Math.round(d * 10) / 10,
          fromVoice: a.voiceIdx + 1,
          fromMult: a.mult,
          fromSpec: a.spectrumId,
          toVoice: b.voiceIdx + 1,
          toMult: b.mult,
          toSpec: b.spectrumId,
        });
      }
    }
  }

  shared.sort((x, y) => x.deltaCents - y.deltaCents);
  return shared.slice(0, 8);
}

function greedyMatchVoices(cellA: Cell, cellB: Cell): VoiceMatchingResult {
  const pairs: VoiceMatchPair[] = [];
  const usedB = new Set<number>();
  const len = Math.min(cellA.voices.length, cellB.voices.length);
  let totalCents = 0;

  for (let i = 0; i < len; i++) {
    const fA = voiceHz(cellA, cellA.voices[i]);
    let bestJ = 0;
    let bestD = Infinity;
    for (let j = 0; j < cellB.voices.length; j++) {
      if (usedB.has(j)) {
        continue;
      }
      const d = centsDistAbs(fA, voiceHz(cellB, cellB.voices[j]));
      if (d < bestD) {
        bestD = d;
        bestJ = j;
      }
    }
    usedB.add(bestJ);
    totalCents += bestD;
    pairs.push({
      idxA: i,
      idxB: bestJ,
      fromLabel: cellA.voices[i].label,
      toLabel: cellB.voices[bestJ].label,
      cents: Math.round(bestD * 10) / 10,
    });
  }

  return {
    pairs,
    avgCents: len ? Math.round((totalCents / len) * 10) / 10 : 0,
    maxCents: pairs.reduce((m, p) => Math.max(m, p.cents), 0),
  };
}

export function matchVoicesMinimalCents(cellA: Cell, cellB: Cell): VoiceMatchingResult {
  const nA = cellA.voices.length;
  const nB = cellB.voices.length;
  const len = Math.min(nA, nB);
  if (len === 0) {
    return { pairs: [], avgCents: 0, maxCents: 0 };
  }
  if (len > 8) {
    return greedyMatchVoices(cellA, cellB);
  }

  const hzA = cellA.voices.map((v) => voiceHz(cellA, v));
  const hzB = cellB.voices.map((v) => voiceHz(cellB, v));
  const aIsSmaller = nA <= nB;
  const smallCount = aIsSmaller ? nA : nB;
  const largeCount = aIsSmaller ? nB : nA;
  const maskCount = 1 << smallCount;

  const dp = new Float64Array(maskCount).fill(Infinity);
  const assign: Array<number[]> = Array.from({ length: maskCount }, () => []);
  dp[0] = 0;

  for (let l = 0; l < largeCount; l++) {
    for (let mask = maskCount - 1; mask >= 0; mask--) {
      const baseCost = dp[mask];
      if (!Number.isFinite(baseCost)) {
        continue;
      }
      for (let s = 0; s < smallCount; s++) {
        if ((mask & (1 << s)) !== 0) {
          continue;
        }
        const idxA = aIsSmaller ? s : l;
        const idxB = aIsSmaller ? l : s;
        const cand = baseCost + centsDistAbs(hzA[idxA], hzB[idxB]);
        const nextMask = mask | (1 << s);
        if (cand < dp[nextMask] - 1e-12) {
          dp[nextMask] = cand;
          const nextAssign = assign[mask].slice();
          nextAssign[s] = l;
          assign[nextMask] = nextAssign;
        }
      }
    }
  }

  const fullMask = maskCount - 1;
  const bestAssign = assign[fullMask];
  const pairs: VoiceMatchPair[] = [];
  let totalCents = 0;

  for (let s = 0; s < smallCount; s++) {
    const l = bestAssign[s] ?? s;
    const idxA = aIsSmaller ? s : l;
    const idxB = aIsSmaller ? l : s;
    const d = centsDistAbs(hzA[idxA], hzB[idxB]);
    totalCents += d;
    pairs.push({
      idxA,
      idxB,
      fromLabel: cellA.voices[idxA].label,
      toLabel: cellB.voices[idxB].label,
      cents: Math.round(d * 10) / 10,
    });
  }

  pairs.sort((a, b) => a.idxA - b.idxA);

  return {
    pairs,
    avgCents: Math.round((totalCents / len) * 10) / 10,
    maxCents: pairs.reduce((m, p) => Math.max(m, p.cents), 0),
  };
}

export function solveBridgeAB(
  cellA: Cell | null | undefined,
  cellB: Cell | null | undefined,
  inventory: readonly Cell[] = [],
  chamber: Partial<ChamberState> = {}
): BridgeABSolution {
  if (!cellA || !cellB) {
    return { ok: false, reason: 'Select both Cell A and Target Cell B.' };
  }

  const resolvedChamber: ChamberState = {
    droneHz: chamber.droneHz ?? (cellA.rootHz || A3_HZ),
    droneRatio: chamber.droneRatio,
    droneOn: chamber.droneOn,
    temperature: chamber.temperature ?? 0,
    luminosity: chamber.luminosity ?? 0.7,
    pulsePerBar: chamber.pulsePerBar ?? 2,
  };

  const sharedPivots = findSharedPartials(cellA, cellB, PIVOT_TOLERANCE_CENTS);
  const matching = matchVoicesMinimalCents(cellA, cellB);
  const needsIntermediate = sharedPivots.length === 0 || matching.maxCents > WIDE_MOTION_CENTS;

  // 1. Look for an existing inventory cell that shares pivot partials with BOTH A and B
  let inventoryPivot: InventoryPivotResult | null = null;
  let bestInvScore = -1;
  for (const cand of inventory) {
    if (cand.id === cellA.id || cand.id === cellB.id) {
      continue;
    }
    const p1 = findSharedPartials(cellA, cand, PIVOT_TOLERANCE_CENTS);
    const p2 = findSharedPartials(cand, cellB, PIVOT_TOLERANCE_CENTS);
    if (p1.length > 0 && p2.length > 0) {
      const sc = p1.length + p2.length;
      if (sc > bestInvScore) {
        bestInvScore = sc;
        inventoryPivot = { cell: cand, pivotsAC: p1, pivotsCB: p2 };
      }
    }
  }

  // 2. Always synthesize Plato's Arithmetic & Harmonic Mean 2-step intermediates between matched voice pairs
  const pairIdxs: ReadonlyArray<readonly [number, number]> = matching.pairs.map((p) => [
    p.idxA,
    p.idxB,
  ]);
  const meanIntermediates: MeanIntermediate[] = meanCell(cellA, cellB, pairIdxs).map((m) => ({
    ...m,
    pivotsAM: findSharedPartials(cellA, m.cell, PIVOT_TOLERANCE_CENTS),
    pivotsMB: findSharedPartials(m.cell, cellB, PIVOT_TOLERANCE_CENTS),
    lightScore: scoreArrivalTones(
      m.cell.voices.map((v) => voiceHz(m.cell, v)),
      cellA,
      resolvedChamber
    ).score,
  }));

  return {
    ok: true,
    cellA,
    cellB,
    sharedPivots,
    matching,
    needsIntermediate,
    inventoryPivot,
    meanIntermediates,
  };
}
