/**
 * Onfinthes — Table 3: Rhythmic / Pulse Transformation Table.
 * Pure zero-DOM deterministic module with zero topLine gating and real Light/Chamber scoring.
 */

import { voiceHz } from './bridgeSolver';
import { A3_HZ, conjugatePartition, createCell, schillingerResultant } from './spectralCore';
import { pulseToOnsets, rhythmAlignment, scoreArrivalTones } from './suggest';
import {
  MAX_CONJUGATE_ATTACKS,
  type Bridge,
  type Cell,
  type ChamberState,
  type SquareAnalysisContext,
} from './types';

function scorePulseAlignment(
  pulse: readonly number[],
  chamber: ChamberState,
  ctx: SquareAnalysisContext
): number {
  const barLen = ctx.square.magicSum;
  const onsets = pulseToOnsets(pulse, barLen);
  const brightCands = ctx.light.rankedCandidates.slice(0, 3);
  let candSum = 0;
  for (const n of brightCands) {
    candSum += rhythmAlignment(onsets, n);
  }
  const avgCand = brightCands.length > 0 ? candSum / brightCands.length : 0;
  const roomPulse = Math.max(1, Math.min(32, Math.round(Number(chamber.pulsePerBar) || 2)));
  const roomAlign = rhythmAlignment(onsets, barLen / roomPulse);
  return Math.round((0.6 * avgCand + 0.4 * roomAlign) * 100) / 100;
}

export function computeRhythmicBridges(
  cell: Cell,
  chamber: ChamberState,
  ctx: SquareAnalysisContext
): Bridge[] {
  const { square, light, lightSuggestion, family } = ctx;
  const bridges: Bridge[] = [];
  const lightTopLineIds = new Set((lightSuggestion.lines || []).map((l) => l.id));
  const agreedIds = new Set(
    family.available && family.agreed ? family.agreed.suggestion.lines.map((l) => l.id) : []
  );
  const contestedIds = new Set(
    family.available && family.contested ? family.contested.suggestion.lines.map((l) => l.id) : []
  );

  // 1. SCHILLINGER INTERFERENCE (a ÷ b) across EVERY Square Move line (zero topLine gating)
  for (const ln of square.moveLines) {
    const d1 = Math.abs((ln.newNums[0] ?? square.center) - square.center);
    const d2 = Math.abs((ln.newNums[1] ?? square.center) - square.center);
    const res = schillingerResultant(d1, d2);
    const lineLight = ln.newNums.length
      ? Math.max(...ln.newNums.map((n) => light.light[n] || 0))
      : 0;
    let rankTag: string | null = null;
    let rankPriority = 3;
    if (lightTopLineIds.has(ln.id)) {
      rankTag = 'Light #1 · Pulse';
      rankPriority = 0;
    } else if (agreedIds.has(ln.id)) {
      rankTag = `Family · Agreed (${family.agreed?.suggestion.targetNum ?? ''})`;
      rankPriority = 1;
    } else if (contestedIds.has(ln.id)) {
      rankTag = `Family · Contested (${family.contested?.suggestion.targetNum ?? ''})`;
      rankPriority = 2;
    }

    const nextCell = createCell({
      name: `${cell.ratioSummary} (${res.isPlain ? 'Plain' : res.generators.join('÷')})`,
      mode: cell.mode,
      rootHz: cell.rootHz,
      polarity: cell.polarity,
      voices: cell.voices,
      workingNumbers: cell.workingNumbers,
      heldIndices: cell.heldIndices,
      pulse: res.sequence,
      pulseSource: res.isPlain
        ? `Plain (${d1},${d2} from ${square.center})`
        : `${res.generators.join('÷')} Schillinger`,
      timeOctaveShift: cell.timeOctaveShift,
      ancestry: {
        parentId: cell.id,
        parentRatio: cell.ratioSummary,
        heldVoices: cell.voices.map((_, i) => i),
        move: `Schillinger from ${ln.sortedNums.join(':')} (|${ln.newNums[0]}−${square.center}|=${d1}, |${ln.newNums[1]}−${square.center}|=${d2})`,
        sources: ['Rhythm', 'Square'],
      },
    });
    bridges.push({
      id: `rhy-sch-${ln.id}`,
      table: 'rhythmic',
      kind: 'schillinger',
      title: res.isPlain
        ? `Plain Pulse [${res.sequence.join('·')}] from ${ln.sortedNums.join(':')}`
        : `Schillinger ${res.generators.join('÷')} → [${res.sequence.join('·')}]`,
      targetCell: nextCell,
      why: `Moving voices ${ln.newNums.join(' & ')} sit ${d1} and ${d2} from center ${square.center} → ${res.isPlain ? 'plain pulse (distance ≤ 1)' : `${res.generators.join(' ÷ ')} interference (span ${res.span})`}.`,
      world: 'stays',
      lightScore: Math.round(lineLight * 100) / 100,
      rankTag,
      rankPriority,
      pivotHz: cell.voices.map((v) => voiceHz(cell, v)),
      resonantHz: [],
      roughnessDelta: 0,
      voiceShifts: [],
      line: ln,
    });
  }

  // 2. LINE AS DURATIONS across EVERY Square Move line (zero topLine gating)
  for (const ln of square.moveLines) {
    const lineLight = ln.newNums.length
      ? Math.max(...ln.newNums.map((n) => light.light[n] || 0))
      : 0;
    let rankTag: string | null = null;
    let rankPriority = 3;
    if (lightTopLineIds.has(ln.id)) {
      rankTag = 'Light #1 · Durations';
      rankPriority = 0;
    } else if (agreedIds.has(ln.id)) {
      rankTag = `Family · Agreed (${family.agreed?.suggestion.targetNum ?? ''})`;
      rankPriority = 1;
    } else if (contestedIds.has(ln.id)) {
      rankTag = `Family · Contested (${family.contested?.suggestion.targetNum ?? ''})`;
      rankPriority = 2;
    }

    const nextCell = createCell({
      name: `${cell.ratioSummary} (Dur ${ln.sortedNums.join(':')})`,
      mode: cell.mode,
      rootHz: cell.rootHz,
      polarity: cell.polarity,
      voices: cell.voices,
      workingNumbers: cell.workingNumbers,
      heldIndices: cell.heldIndices,
      pulse: ln.sortedNums,
      pulseSource: `Line dur (bar=${square.magicSum})`,
      timeOctaveShift: cell.timeOctaveShift,
      ancestry: {
        parentId: cell.id,
        parentRatio: cell.ratioSummary,
        heldVoices: cell.voices.map((_, i) => i),
        move: `Line as durations [${ln.sortedNums.join('+')}] = ${square.magicSum}`,
        sources: ['Square Line'],
      },
    });
    bridges.push({
      id: `rhy-line-dur-${ln.id}`,
      table: 'rhythmic',
      kind: 'line-durations',
      title: `Line as Durations [${ln.sortedNums.join(' · ')}]`,
      targetCell: nextCell,
      why: `Uses ${ln.label} directly as a 3-attack duration group; fills the exact same ${square.magicSum}-unit bar as every other line.`,
      world: 'stays',
      lightScore: Math.round(lineLight * 100) / 100,
      rankTag,
      rankPriority,
      pivotHz: cell.voices.map((v) => voiceHz(cell, v)),
      resonantHz: [],
      roughnessDelta: 0,
      voiceShifts: [],
      line: ln,
    });
  }

  // 3. PARTITION CONJUGATE & CYCLIC ROTATION (scored via rhythmAlignment against brightest candidates & chamber.pulsePerBar)
  const conj = conjugatePartition(cell.pulse);
  if (conj.length <= MAX_CONJUGATE_ATTACKS && conj.join(',') !== cell.pulse.join(',')) {
    const nextCell = createCell({
      name: `${cell.ratioSummary} (Pulse λ′)`,
      mode: cell.mode,
      rootHz: cell.rootHz,
      polarity: cell.polarity,
      voices: cell.voices,
      workingNumbers: cell.workingNumbers,
      heldIndices: cell.heldIndices,
      pulse: conj,
      pulseSource: `Conjugate [${conj.join('·')}]`,
      timeOctaveShift: cell.timeOctaveShift,
      ancestry: {
        parentId: cell.id,
        parentRatio: cell.ratioSummary,
        heldVoices: cell.voices.map((_, i) => i),
        move: 'Pulse conjugate λ→λ′',
        sources: ['Partition'],
      },
    });
    bridges.push({
      id: 'rhy-conjugate',
      table: 'rhythmic',
      kind: 'pulse-conjugate',
      title: `Pulse Conjugate λ′ → [${conj.join('·')}]`,
      targetCell: nextCell,
      why: `Transposes current pulse Ferrers diagram [${cell.pulse.join('·')}] → [${conj.join('·')}] (${conj.length} attacks ≤ ${MAX_CONJUGATE_ATTACKS}).`,
      world: 'stays',
      lightScore: scorePulseAlignment(nextCell.pulse, chamber, ctx),
      rankTag: null,
      rankPriority: 4,
      pivotHz: cell.voices.map((v) => voiceHz(cell, v)),
      resonantHz: [],
      roughnessDelta: 0,
      voiceShifts: [],
    });
  }

  if (cell.pulse.length >= 2) {
    const rot = [...cell.pulse.slice(1), cell.pulse[0]];
    if (rot.join(',') !== cell.pulse.join(',')) {
      const nextCell = createCell({
        name: `${cell.ratioSummary} (Rot Pulse)`,
        mode: cell.mode,
        rootHz: cell.rootHz,
        polarity: cell.polarity,
        voices: cell.voices,
        workingNumbers: cell.workingNumbers,
        heldIndices: cell.heldIndices,
        pulse: rot,
        pulseSource: `Rotated [${rot.join('·')}]`,
        timeOctaveShift: cell.timeOctaveShift,
        ancestry: {
          parentId: cell.id,
          parentRatio: cell.ratioSummary,
          heldVoices: cell.voices.map((_, i) => i),
          move: 'Cyclic pulse rotation',
          sources: ['Rhythm'],
        },
      });
      bridges.push({
        id: 'rhy-rotate',
        table: 'rhythmic',
        kind: 'pulse-rotate',
        title: `Cyclic Pulse Shift → [${rot.join('·')}]`,
        targetCell: nextCell,
        why: 'Rotates ordered pulse cycle by 1 step while keeping attack count & bar total identical.',
        world: 'stays',
        lightScore: scorePulseAlignment(nextCell.pulse, chamber, ctx),
        rankTag: null,
        rankPriority: 4,
        pivotHz: cell.voices.map((v) => voiceHz(cell, v)),
        resonantHz: [],
        roughnessDelta: 0,
        voiceShifts: [],
      });
    }
  }

  // 4. RHYTHM <-> PITCH OCTAVE PHASE SHIFT (scored via scoreArrivalTones at shifted frequencies)
  const curShift = cell.timeOctaveShift || 0;
  const shifts: Array<{ delta: number; label: string }> = [];
  if (curShift > -6) {
    shifts.push({ delta: -3, label: 'Melt −3 Octaves (Toward 20 Hz Flutter Seam)' });
  }
  if (curShift < 0) {
    shifts.push({
      delta: Math.min(3, -curShift),
      label: 'Condense +Octaves (Back to Standing Pitch)',
    });
  }
  for (const sh of shifts) {
    const nextShift = Math.max(-7, Math.min(0, curShift + sh.delta));
    const newRoot = Math.round((cell.rootHz || A3_HZ) * 2 ** nextShift * 10) / 10;
    const nextCell = createCell({
      name: `${cell.ratioSummary} (${newRoot} Hz)`,
      mode: cell.mode,
      rootHz: cell.rootHz,
      polarity: cell.polarity,
      voices: cell.voices,
      workingNumbers: cell.workingNumbers,
      heldIndices: cell.heldIndices,
      pulse: cell.pulse,
      pulseSource: cell.pulseSource,
      timeOctaveShift: nextShift,
      ancestry: {
        parentId: cell.id,
        parentRatio: cell.ratioSummary,
        heldVoices: cell.voices.map((_, i) => i),
        move: `Rhythm↔Pitch shift (${nextShift} oct → ${newRoot} Hz)`,
        sources: ['Time Phase'],
      },
    });
    const sc = scoreArrivalTones(
      nextCell.voices.map((v) => voiceHz(nextCell, v)),
      cell,
      chamber
    );
    bridges.push({
      id: `rhy-phase-${nextShift}`,
      table: 'rhythmic',
      kind: 'rhythm-pitch-shift',
      title: sh.label,
      targetCell: nextCell,
      why: `Shifts cell fundamental to ${newRoot} Hz (2^${nextShift}) — ${newRoot < 35 ? 'crosses the 20–35 Hz granular rhythm/pitch boundary' : 'returns to fused standing-wave harmony'}.`,
      world: 'stays',
      lightScore: sc.score,
      rankTag: null,
      rankPriority: 4,
      pivotHz: [],
      resonantHz: sc.resonantHz,
      roughnessDelta: Math.round((nextCell.roughness - cell.roughness) * 1000) / 1000,
      voiceShifts: [],
    });
  }

  bridges.sort((a, b) => a.rankPriority - b.rankPriority || b.lightScore - a.lightScore);
  return bridges;
}
