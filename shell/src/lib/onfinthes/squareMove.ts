/**
 * Onfinthes — Shared Square-Move Cell Builder & Square Analysis Context.
 * Pure zero-DOM deterministic module.
 */

import { voiceHz } from './bridgeSolver';
import {
  A3_HZ,
  centsDistAbs,
  createCell,
  formatChordRatioLabel,
  isSuperparticularFrac,
  simplifyFraction,
} from './spectralCore';
import { growSquare, selectActiveTrio, worldOf } from './square';
import { familyOf, lightSquare, suggestLines } from './suggest';
import type {
  BridgeVoiceShift,
  Cell,
  ChamberState,
  NumberSquare,
  SpectrumId,
  SquareAnalysisContext,
  SquareMoveLine,
  VoiceInput,
} from './types';

export interface SquareMoveBuildOpts {
  name?: string;
  heldSpectrumId?: SpectrumId;
  pulse?: readonly number[];
  pulseSource?: string;
  moveLabel?: string;
  sources?: readonly string[];
}

export interface SquareMoveBuildResult {
  nextCell: Cell;
  heldVoiceIdx: number;
  movingVoiceIdxs: number[];
  voiceShifts: BridgeVoiceShift[];
}

function chooseMinimalCentAssignment(
  cell: Cell,
  heldVoiceIdx: number,
  heldW: number,
  movingVoiceIdxs: readonly number[],
  newNums: readonly number[]
): [number, number] {
  const n0 = newNums[0];
  const n1 = newNums[1];
  if (movingVoiceIdxs.length < 2 || n0 === undefined || n1 === undefined) {
    return [n0 ?? 1, n1 ?? 1];
  }
  const heldV = cell.voices[heldVoiceIdx];
  const rootHz = cell.rootHz || A3_HZ;
  const shiftPow = 2 ** (cell.timeOctaveShift || 0);
  const moveCost = (vIdx: number, toW: number): number => {
    const v = cell.voices[vIdx];
    const oldF = voiceHz(cell, v);
    const frac =
      cell.polarity === 'utonal'
        ? simplifyFraction(heldV.num * heldW, heldV.den * toW)
        : simplifyFraction(heldV.num * toW, heldV.den * heldW);
    const newF = rootHz * (frac.num / frac.den) * 2 ** (v.octave || 0) * shiftPow;
    return centsDistAbs(oldF, newF);
  };
  const straightCost = moveCost(movingVoiceIdxs[0], n0) + moveCost(movingVoiceIdxs[1], n1);
  const swappedCost = moveCost(movingVoiceIdxs[0], n1) + moveCost(movingVoiceIdxs[1], n0);
  return straightCost <= swappedCost + 1e-9 ? [n0, n1] : [n1, n0];
}

/**
 * Build the target Cell from a Square Move line on the active 3-voice trio (holding any extra voices fixed).
 * Preserves each voice's own octave, minimizes total absolute cent motion, and preserves unreduced working numbers.
 */
export function buildSquareMoveCell(
  cell: Cell,
  square: NumberSquare,
  line: SquareMoveLine,
  activeIndices: readonly number[],
  heldIndices: readonly number[],
  opts: SquareMoveBuildOpts = {}
): SquareMoveBuildResult {
  const scale = square.scaleApplied;
  const oldWorking = cell.workingNumbers.map((w) => w * scale);
  const oldTrio = activeIndices.map((idx) => oldWorking[idx]);

  const heldIdxInTrio = oldTrio.indexOf(line.heldNum);
  const heldVoiceIdx = activeIndices[heldIdxInTrio >= 0 ? heldIdxInTrio : 0] ?? 0;
  const movingVoiceIdxs = activeIndices
    .filter((i) => i !== heldVoiceIdx)
    .sort((a, b) => oldWorking[a] - oldWorking[b]);
  const newNumsSorted = line.newNums.slice().sort((a, b) => a - b);

  const heldV = cell.voices[heldVoiceIdx];
  const heldW = oldWorking[heldVoiceIdx];
  const [assign0, assign1] = chooseMinimalCentAssignment(
    cell,
    heldVoiceIdx,
    heldW,
    movingVoiceIdxs,
    newNumsSorted
  );

  const nextWorking = oldWorking.slice();
  if (movingVoiceIdxs.length >= 2 && newNumsSorted.length >= 2) {
    nextWorking[movingVoiceIdxs[0]] = assign0;
    nextWorking[movingVoiceIdxs[1]] = assign1;
  }

  const nextVoices: VoiceInput[] = cell.voices.map((v, idx) => {
    if (idx === heldVoiceIdx) {
      return {
        num: v.num,
        den: v.den,
        octave: v.octave,
        spectrumId: opts.heldSpectrumId || v.spectrumId,
        gain: v.gain,
      };
    }
    if (heldIndices.includes(idx)) {
      return { num: v.num, den: v.den, octave: v.octave, spectrumId: v.spectrumId, gain: v.gain };
    }
    const nw = nextWorking[idx];
    const frac =
      cell.polarity === 'utonal'
        ? simplifyFraction(heldV.num * heldW, heldV.den * nw)
        : simplifyFraction(heldV.num * nw, heldV.den * heldW);
    return {
      num: frac.num,
      den: frac.den,
      octave: v.octave,
      spectrumId: v.spectrumId,
      gain: v.gain,
    };
  });

  const voiceShifts: BridgeVoiceShift[] = movingVoiceIdxs.map((vIdx) => {
    const fromW = oldWorking[vIdx];
    const toW = nextWorking[vIdx] ?? fromW;
    const f =
      cell.polarity === 'utonal' ? simplifyFraction(fromW, toW) : simplifyFraction(toW, fromW);
    const cents = Math.round(1200 * Math.log2(f.num / f.den) * 10) / 10;
    const isSuper = isSuperparticularFrac(Math.max(f.num, f.den), Math.min(f.num, f.den));
    return {
      voiceIdx: vIdx,
      fromW,
      toW,
      ratio: `${f.num}/${f.den}`,
      cents,
      isSuper,
    };
  });

  const nextCell = createCell({
    name: opts.name || formatChordRatioLabel(nextWorking, cell.polarity),
    mode: cell.mode,
    rootHz: cell.rootHz,
    polarity: cell.polarity,
    voices: nextVoices,
    workingNumbers: nextWorking,
    heldIndices: cell.heldIndices,
    pulse: opts.pulse || cell.pulse,
    pulseSource: opts.pulseSource || cell.pulseSource,
    timeOctaveShift: cell.timeOctaveShift,
    ancestry: {
      parentId: cell.id,
      parentRatio: cell.ratioSummary,
      heldVoices: [heldVoiceIdx, ...heldIndices],
      move: opts.moveLabel || `Square ${line.label} (${line.sortedNums.join(':')})`,
      sources: opts.sources ? opts.sources.slice() : [],
    },
  });

  return { nextCell, heldVoiceIdx, movingVoiceIdxs, voiceShifts };
}

/**
 * Compute full square + Light + Family context for a cell.
 */
export function analyzeCellSquare(
  cell: Cell,
  chamber: ChamberState,
  middleSlot = 2,
  prevTrioKey: string | null = null
): SquareAnalysisContext {
  const sel = selectActiveTrio(cell);
  const activeTrio = sel.activeIndices.map((i) => cell.workingNumbers[i]);
  const square = growSquare(activeTrio, middleSlot, cell.polarity);
  const light = lightSquare(cell, chamber, square, sel.activeIndices);
  const lightSuggestion = suggestLines(light.light, light.light, square, prevTrioKey);
  const family = familyOf(light, square, prevTrioKey);
  const world = worldOf(activeTrio, cell.polarity);

  return {
    activeIndices: sel.activeIndices,
    heldIndices: sel.heldIndices,
    activeTrio,
    square,
    light,
    lightSuggestion,
    family,
    world,
  };
}
