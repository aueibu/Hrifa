/**
 * Onfinthes — Table 2: Timbral / Klangfarben Transformation Table.
 * Pure zero-DOM deterministic module with zero topLine gating and real Light/Chamber scoring.
 */

import { voiceHz } from './bridgeSolver';
import {
  A3_HZ,
  SPECTRA,
  cellFromIntegers,
  computePartialCloudRoughness,
  createCell,
  expandCellPartials,
} from './spectralCore';
import { buildSquareMoveCell } from './squareMove';
import { effectiveDroneHz, landingWeight, scoreArrivalTones } from './suggest';
import type {
  Bridge,
  Cell,
  ChamberState,
  SpectrumId,
  SquareAnalysisContext,
  VoiceInput,
} from './types';

function scoreTimbralTarget(
  nextCell: Cell,
  sourceCell: Cell,
  chamber: ChamberState
): { score: number; resonantHz: number[] } {
  const arrival = scoreArrivalTones(
    nextCell.voices.map((v) => voiceHz(nextCell, v)),
    sourceCell,
    chamber
  );
  const L = Math.max(0, Math.min(1, chamber.luminosity ?? 0.7));
  const T = Math.max(0, Math.min(1, chamber.temperature ?? 0));
  const droneHz = effectiveDroneHz(chamber, sourceCell.rootHz || A3_HZ);

  const partials = expandCellPartials(nextCell);
  let ampSum = 0;
  let alignSum = 0;
  for (const p of partials) {
    ampSum += p.amp;
    let best = 0;
    for (let m = 1; m <= 8; m++) {
      const w =
        L * (1 / m) * landingWeight(droneHz * m, p.hz) +
        (1 - L) * (1 / m) * landingWeight(droneHz / m, p.hz);
      if (w > best) {
        best = w;
      }
    }
    alignSum += p.amp * best;
  }
  const partialDroneAlign = ampSum > 0 ? Math.min(1, alignSum / ampSum) : 0;
  const rNorm = nextCell.roughness / (nextCell.roughness + 1);
  const tempPref = T * rNorm + (1 - T) * (1 - rNorm);
  const blended = Math.min(1, 0.4 * arrival.score + 0.3 * partialDroneAlign + 0.3 * tempPref);
  return {
    score: Math.round(blended * 100) / 100,
    resonantHz: arrival.resonantHz,
  };
}

export function computeTimbralBridges(
  cell: Cell,
  chamber: ChamberState,
  ctx: SquareAnalysisContext
): Bridge[] {
  const { activeIndices, heldIndices, square, light, lightSuggestion, family } = ctx;
  const bridges: Bridge[] = [];
  const specOrder: readonly SpectrumId[] = ['harmonic', 'wood', 'metallic', 'pure'];
  const lightTopLineIds = new Set((lightSuggestion.lines || []).map((l) => l.id));
  const agreedIds = new Set(
    family.available && family.agreed ? family.agreed.suggestion.lines.map((l) => l.id) : []
  );
  const contestedIds = new Set(
    family.available && family.contested ? family.contested.suggestion.lines.map((l) => l.id) : []
  );

  // 1. HELD-VOICE COLOR CHANGE across EVERY Square Move line (zero topLine gating)
  for (const ln of square.moveLines) {
    const baseMove = buildSquareMoveCell(cell, square, ln, activeIndices, heldIndices);
    const heldIdx = baseMove.heldVoiceIdx;
    const curSpec = cell.voices[heldIdx].spectrumId;
    const nextSpec = specOrder[(specOrder.indexOf(curSpec) + 1) % 3];
    const { nextCell } = buildSquareMoveCell(cell, square, ln, activeIndices, heldIndices, {
      heldSpectrumId: nextSpec,
      moveLabel: `Square ${ln.label} + Held Voice ${heldIdx + 1} → ${SPECTRA[nextSpec].name}`,
      sources: [...light.mothers.map((m) => m.label), 'Klangfarben'],
    });
    const lineLight = ln.newNums.length
      ? Math.max(...ln.newNums.map((n) => light.light[n] || 0))
      : 0;
    const resHz = ln.newNums.flatMap((n) => light.resonantMap[n] || []);

    let rankTag: string | null = null;
    let rankPriority = 3;
    if (lightTopLineIds.has(ln.id)) {
      rankTag = 'Light #1 · Klangfarben';
      rankPriority = 0;
    } else if (agreedIds.has(ln.id)) {
      rankTag = `Family · Agreed (${family.agreed?.suggestion.targetNum ?? ''})`;
      rankPriority = 1;
    } else if (contestedIds.has(ln.id)) {
      rankTag = `Family · Contested (${family.contested?.suggestion.targetNum ?? ''})`;
      rankPriority = 2;
    }

    bridges.push({
      id: `timb-held-color-${ln.id}`,
      table: 'timbral',
      kind: 'held-color',
      title: `Held-Voice Color (${ln.sortedNums.join(':')}, V${heldIdx + 1} → ${SPECTRA[nextSpec].name})`,
      targetCell: nextCell,
      why: `Walks ${ln.label} (${ln.sortedNums.join(':')}) while morphing held voice ${heldIdx + 1} from ${curSpec} → ${nextSpec} (${nextCell.partialCount} partials).`,
      world: 'stays',
      lightScore: Math.round(lineLight * 100) / 100,
      rankTag,
      rankPriority,
      pivotHz: [voiceHz(cell, cell.voices[heldIdx])],
      resonantHz: [...new Set(resHz.map((x) => Math.round(x * 10) / 10))].slice(0, 6),
      roughnessDelta: Math.round((nextCell.roughness - cell.roughness) * 1000) / 1000,
      voiceShifts: [],
      line: ln,
    });
  }

  // 2. KLANGFARBEN ROTATION (cycle spectra across voices without moving pitches)
  if (cell.voices.length >= 2) {
    const rotVoices: VoiceInput[] = cell.voices.map((v, i) => ({
      num: v.num,
      den: v.den,
      octave: v.octave,
      gain: v.gain,
      spectrumId: cell.voices[(i + cell.voices.length - 1) % cell.voices.length].spectrumId,
    }));
    const nextCell = createCell({
      name: `${cell.ratioSummary} (Klangfarben Rot)`,
      mode: 'klangfarben',
      rootHz: cell.rootHz,
      polarity: cell.polarity,
      voices: rotVoices,
      workingNumbers: cell.workingNumbers,
      heldIndices: cell.heldIndices,
      pulse: cell.pulse,
      pulseSource: cell.pulseSource,
      timeOctaveShift: cell.timeOctaveShift,
      ancestry: {
        parentId: cell.id,
        parentRatio: cell.ratioSummary,
        heldVoices: cell.voices.map((_, i) => i),
        move: 'Klangfarben rotation',
        sources: ['Timbre'],
      },
    });
    const sc = scoreTimbralTarget(nextCell, cell, chamber);
    bridges.push({
      id: 'timb-rotate',
      table: 'timbral',
      kind: 'klangfarben-rot',
      title: 'Klangfarben Voice Rotation',
      targetCell: nextCell,
      why: `Rotates voice spectra [${rotVoices.map((v) => SPECTRA[v.spectrumId ?? 'harmonic'].short).join(' · ')}] while holding all pitches exact.`,
      world: 'stays',
      lightScore: sc.score,
      rankTag: null,
      rankPriority: 4,
      pivotHz: cell.voices.map((v) => voiceHz(cell, v)),
      resonantHz: sc.resonantHz,
      roughnessDelta: Math.round((nextCell.roughness - cell.roughness) * 1000) / 1000,
      voiceShifts: [],
    });
  }

  // 3. MODAL MORPHS (Harmonic / Wood / Metallic / Pure Cloud)
  for (const targetSpec of ['metallic', 'wood', 'harmonic', 'pure'] as const) {
    const nextMode = targetSpec === 'pure' ? 'cloud' : 'klangfarben';
    const nextVoices: VoiceInput[] = cell.voices.map((v, idx) => ({
      num: v.num,
      den: v.den,
      octave: v.octave,
      gain: v.gain,
      spectrumId: targetSpec === 'pure' || idx === 0 ? targetSpec : v.spectrumId,
    }));
    const nextCell = createCell({
      name:
        targetSpec === 'pure'
          ? `${cell.ratioSummary} (Pure Cloud)`
          : `${cell.ratioSummary} (V1 ${SPECTRA[targetSpec].short})`,
      mode: nextMode,
      rootHz: cell.rootHz,
      polarity: cell.polarity,
      voices: nextVoices,
      workingNumbers: cell.workingNumbers,
      heldIndices: cell.heldIndices,
      pulse: cell.pulse,
      pulseSource: cell.pulseSource,
      timeOctaveShift: cell.timeOctaveShift,
      ancestry: {
        parentId: cell.id,
        parentRatio: cell.ratioSummary,
        heldVoices: cell.voices.map((_, i) => i),
        move: `Modal morph → ${SPECTRA[targetSpec].name}`,
        sources: ['Timbre'],
      },
    });
    const partialDelta = nextCell.partialCount - cell.partialCount;
    const sc = scoreTimbralTarget(nextCell, cell, chamber);
    bridges.push({
      id: `timb-morph-${targetSpec}`,
      table: 'timbral',
      kind: 'modal-morph',
      title:
        targetSpec === 'pure'
          ? 'Convert → Pure Partial Cloud (Sine)'
          : `Morph Voice 1 → ${SPECTRA[targetSpec].name}`,
      targetCell: nextCell,
      why: `Shifts ${targetSpec === 'pure' ? 'all voices to pure sines' : `voice 1 to ${SPECTRA[targetSpec].description}`} (${partialDelta >= 0 ? '+' : ''}${partialDelta} partials, roughness Δ ${(nextCell.roughness - cell.roughness).toFixed(3)}).`,
      world: 'stays',
      lightScore: sc.score,
      rankTag: null,
      rankPriority: 4,
      pivotHz: cell.voices.map((v) => voiceHz(cell, v)),
      resonantHz: sc.resonantHz,
      roughnessDelta: Math.round((nextCell.roughness - cell.roughness) * 1000) / 1000,
      voiceShifts: [],
    });
  }

  // 4. LINE SPECTRUM (Cloud mode only: EVERY square line as partial set)
  if (cell.mode === 'cloud') {
    for (const ln of square.moveLines) {
      const nextCell = cellFromIntegers(ln.sortedNums, {
        name: `Line Spectrum ${ln.sortedNums.join(':')}`,
        mode: 'cloud',
        rootHz: cell.rootHz,
        polarity: cell.polarity,
        defaultSpectrum: 'pure',
        pulse: cell.pulse,
        pulseSource: cell.pulseSource,
        timeOctaveShift: cell.timeOctaveShift,
        preserveWorking: true,
        ancestry: {
          parentId: cell.id,
          parentRatio: cell.ratioSummary,
          heldVoices: [],
          move: `Cloud line spectrum (${ln.sortedNums.join(':')})`,
          sources: ['Square Line'],
        },
      });
      const lineLight = ln.newNums.length
        ? Math.max(...ln.newNums.map((n) => light.light[n] || 0))
        : 0;
      const arrival = scoreArrivalTones(
        nextCell.voices.map((v) => voiceHz(nextCell, v)),
        cell,
        chamber
      );
      const isTop = lightTopLineIds.has(ln.id);
      bridges.push({
        id: `timb-line-spec-${ln.id}`,
        table: 'timbral',
        kind: 'line-spectrum',
        title: `Line Spectrum Cloud (${ln.sortedNums.join(':')})`,
        targetCell: nextCell,
        why: `Pure partial cloud drawn directly from square line ${ln.label}; average partial number stays constant at ${square.center}.`,
        world: 'stays',
        lightScore: Math.round((0.5 * lineLight + 0.5 * arrival.score) * 100) / 100,
        rankTag: isTop ? 'Light #1 · Cloud' : 'Cloud Mode',
        rankPriority: isTop ? 1 : 2,
        pivotHz: [],
        resonantHz: arrival.resonantHz,
        roughnessDelta: Math.round((nextCell.roughness - cell.roughness) * 1000) / 1000,
        voiceShifts: [],
        line: ln,
      });
    }
  }

  // 5. PARTIAL SIEVE / ROUGHNESS PRUNE (material-aware marginal roughness reduction, when >= 4 voices)
  if (cell.voices.length >= 4) {
    const allPartials = expandCellPartials(cell);
    const baseRoughness = computePartialCloudRoughness(allPartials);
    let worstIdx = 0;
    let bestReduction = -Infinity;
    for (let i = 0; i < cell.voices.length; i++) {
      const withoutI = allPartials.filter((p) => p.voiceIdx !== i);
      const reduction = baseRoughness - computePartialCloudRoughness(withoutI);
      if (reduction > bestReduction) {
        bestReduction = reduction;
        worstIdx = i;
      }
    }
    const keptVoices = cell.voices.filter((_, i) => i !== worstIdx);
    const nextCell = createCell({
      name: `${cell.ratioSummary} (Sieved −V${worstIdx + 1})`,
      mode: cell.mode,
      rootHz: cell.rootHz,
      polarity: cell.polarity,
      voices: keptVoices,
      pulse: cell.pulse,
      pulseSource: cell.pulseSource,
      timeOctaveShift: cell.timeOctaveShift,
      ancestry: {
        parentId: cell.id,
        parentRatio: cell.ratioSummary,
        heldVoices: keptVoices.map((_, i) => i),
        move: `Roughness sieve (pruned V${worstIdx + 1} ${cell.voices[worstIdx].label})`,
        sources: ['Roughness Sieve'],
      },
    });
    const sc = scoreTimbralTarget(nextCell, cell, chamber);
    bridges.push({
      id: 'timb-sieve',
      table: 'timbral',
      kind: 'partial-sieve',
      title: `Roughness Sieve (Prune Voice ${worstIdx + 1}: ${cell.voices[worstIdx].label})`,
      targetCell: nextCell,
      why: `Removes highest-roughness voice ${worstIdx + 1} (${cell.voices[worstIdx].label}); roughness drops by ${(cell.roughness - nextCell.roughness).toFixed(3)}.`,
      world: 'leaves',
      lightScore: sc.score,
      rankTag: null,
      rankPriority: 4,
      pivotHz: keptVoices.map((v) => voiceHz(cell, v)),
      resonantHz: sc.resonantHz,
      roughnessDelta: Math.round((nextCell.roughness - cell.roughness) * 1000) / 1000,
      voiceShifts: [],
    });
  }

  bridges.sort((a, b) => a.rankPriority - b.rankPriority || b.lightScore - a.lightScore);
  return bridges;
}
