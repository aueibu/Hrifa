/**
 * Onfinthes — Level-2 Coupled Transformation Tables (bridges.ts).
 * Pure zero-DOM deterministic module ordered by suggest.ts (Light primary, Family secondary).
 * Nothing is ever hidden or locked — Light and Family only order & highlight.
 */

import { voiceHz } from './bridgeSolver';
import {
  A3_HZ,
  SPECTRA,
  cellFromIntegers,
  conjugatePartition,
  createCell,
  expandCellPartials,
  formatChordRatioLabel,
  isSuperparticularFrac,
  octaveReduceFraction,
  octaveReduceValue,
  pairToneClash,
  ringModRatios,
  schillingerResultant,
  simplifyFraction,
} from './spectralCore';
import { growSquare, meanBridges, selectActiveTrio, worldOf } from './square';
import { familyOf, lightSquare, scoreArrivalTones, suggestLines } from './suggest';
import {
  MAX_CONJUGATE_ATTACKS,
  PIVOT_TOLERANCE_CENTS,
  type Bridge,
  type BridgeVoiceShift,
  type Cell,
  type ChamberState,
  type NumberSquare,
  type SpectrumId,
  type SquareAnalysisContext,
  type SquareMoveLine,
  type VoiceInput,
} from './types';

export { solveBridgeAB } from './bridgeSolver';

interface SquareMoveBuildOpts {
  name?: string;
  heldSpectrumId?: SpectrumId;
  pulse?: readonly number[];
  pulseSource?: string;
  moveLabel?: string;
  sources?: readonly string[];
}

interface SquareMoveBuildResult {
  nextCell: Cell;
  heldVoiceIdx: number;
  movingVoiceIdxs: number[];
  voiceShifts: BridgeVoiceShift[];
}

/**
 * Build the target Cell from a Square Move line on the active 3-voice trio (holding any extra voices fixed).
 * Preserves unreduced working numbers so the next square stays in the same constant-sum world.
 */
function buildSquareMoveCell(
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

  const nextWorking = oldWorking.slice();
  if (movingVoiceIdxs.length >= 2 && newNumsSorted.length >= 2) {
    nextWorking[movingVoiceIdxs[0]] = newNumsSorted[0];
    nextWorking[movingVoiceIdxs[1]] = newNumsSorted[1];
  }

  const heldV = cell.voices[heldVoiceIdx];
  const heldW = nextWorking[heldVoiceIdx];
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
      octave: heldV.octave,
      spectrumId: v.spectrumId,
      gain: v.gain,
    };
  });

  const voiceShifts: BridgeVoiceShift[] = movingVoiceIdxs.map((vIdx, k) => {
    const fromW = oldWorking[vIdx];
    const toW = newNumsSorted[k] ?? fromW;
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

/* ============================================================================
 * TABLE 1: HARMONIC TRANSFORMATION TABLE
 * ========================================================================== */
export function computeHarmonicBridges(
  cell: Cell,
  chamber: ChamberState,
  ctx: SquareAnalysisContext
): Bridge[] {
  const { activeIndices, heldIndices, square, light, lightSuggestion, family } = ctx;
  const bridges: Bridge[] = [];
  const lightTopLineIds = new Set((lightSuggestion.lines || []).map((l) => l.id));
  const agreedIds = new Set(
    family.available && family.agreed ? family.agreed.suggestion.lines.map((l) => l.id) : []
  );
  const contestedIds = new Set(
    family.available && family.contested ? family.contested.suggestion.lines.map((l) => l.id) : []
  );

  // 1. SQUARE MOVES (stays in closed constant-sum world)
  for (const ln of square.moveLines) {
    const { nextCell, heldVoiceIdx, voiceShifts } = buildSquareMoveCell(
      cell,
      square,
      ln,
      activeIndices,
      heldIndices,
      { sources: light.mothers.map((m) => m.label) }
    );
    const lineLight = ln.newNums.length
      ? Math.max(...ln.newNums.map((n) => light.light[n] || 0))
      : 0;
    const resHz = ln.newNums.flatMap((n) => light.resonantMap[n] || []);
    const heldHz = voiceHz(cell, cell.voices[heldVoiceIdx]);

    let rankTag: string | null = null;
    let rankPriority = 3;
    if (lightTopLineIds.has(ln.id)) {
      rankTag = `Light #1 (${lightSuggestion.targetNum})`;
      rankPriority = 0;
    } else if (agreedIds.has(ln.id)) {
      rankTag = `Family · Agreed (${family.agreed?.suggestion.targetNum ?? ''})`;
      rankPriority = 1;
    } else if (contestedIds.has(ln.id)) {
      rankTag = `Family · Contested (${family.contested?.suggestion.targetNum ?? ''})`;
      rankPriority = 2;
    }

    const shiftTxt = voiceShifts
      .map(
        (s) =>
          `${s.fromW}→${s.toW} (${s.ratio}, ${s.cents >= 0 ? '+' : ''}${s.cents}¢${s.isSuper ? ' superparticular' : ''})`
      )
      .join(' · ');

    bridges.push({
      id: `sq-${ln.id}`,
      table: 'harmonic',
      kind: 'square-move',
      title: `${ln.sortedNums.join(':')} (${ln.label})`,
      targetCell: nextCell,
      why: `Square ${ln.label} (sum ${square.magicSum}, ${square.sumUnitLabel}) holds ${ln.heldNum}; shifts ${shiftTxt}.`,
      world: 'stays',
      lightScore: Math.round(lineLight * 100) / 100,
      rankTag,
      rankPriority,
      pivotHz: [heldHz],
      resonantHz: [...new Set(resHz.map((x) => Math.round(x * 10) / 10))].slice(0, 6),
      roughnessDelta: Math.round((nextCell.roughness - cell.roughness) * 1000) / 1000,
      voiceShifts,
      line: ln,
    });
  }

  // 2. PLATO'S MEANS (Arithmetic & Harmonic mean of two held voices replacing the third)
  const activeFracs = activeIndices.map((i) => ({
    num: cell.voices[i].num,
    den: cell.voices[i].den,
  }));
  const means = meanBridges(activeFracs, cell.polarity);
  for (const m of means.slice(0, 4)) {
    const replacedIdx = m.replacedIdx ?? 0;
    const heldPair = m.heldPair ?? [0, 1];
    const nextVoices: VoiceInput[] = cell.voices.map((v, idx) => {
      const pos = activeIndices.indexOf(idx);
      if (pos === replacedIdx) {
        return {
          num: m.mean.num,
          den: m.mean.den,
          octave: v.octave,
          spectrumId: v.spectrumId,
          gain: v.gain,
        };
      }
      return { num: v.num, den: v.den, octave: v.octave, spectrumId: v.spectrumId, gain: v.gain };
    });
    const nextCell = createCell({
      name: `${m.kind === 'arithmetic' ? 'Arith' : 'Harm'} Mean → ${m.ratioLabel ?? ''}`,
      mode: cell.mode,
      rootHz: cell.rootHz,
      polarity: cell.polarity,
      voices: nextVoices,
      heldIndices: cell.heldIndices,
      pulse: cell.pulse,
      pulseSource: cell.pulseSource,
      timeOctaveShift: cell.timeOctaveShift,
      ancestry: {
        parentId: cell.id,
        parentRatio: cell.ratioSummary,
        heldVoices: heldPair.map((p) => activeIndices[p]),
        move: `Plato's ${m.kind} mean (${m.mean.num}/${m.mean.den})`,
        sources: ['Plato Mean'],
      },
    });
    const arrVoice = nextCell.voices[activeIndices[replacedIdx]];
    const arrHz = arrVoice ? [voiceHz(nextCell, arrVoice)] : [];
    const sc = scoreArrivalTones(arrHz, cell, chamber);
    const heldPivots = heldPair.map((p) => voiceHz(cell, cell.voices[activeIndices[p]]));
    bridges.push({
      id: `mean-${m.kind}-${replacedIdx}`,
      table: 'harmonic',
      kind: 'plato-mean',
      title: `Plato's ${m.kind === 'arithmetic' ? 'Arithmetic' : 'Harmonic'} Mean → ${m.mean.num}/${m.mean.den}`,
      targetCell: nextCell,
      why: `Exact ${m.kind} mean of held voices ${heldPair.map((p) => cell.voices[activeIndices[p]].label).join(' & ')} replaces voice ${activeIndices[replacedIdx] + 1}.`,
      world: m.world ?? 'leaves',
      lightScore: sc.score,
      rankTag: null,
      rankPriority: 4,
      pivotHz: heldPivots,
      resonantHz: sc.resonantHz,
      roughnessDelta: Math.round((nextCell.roughness - cell.roughness) * 1000) / 1000,
      voiceShifts: [],
    });
  }

  // 3. UPPER-PARTIAL PIVOT HINGES (Cross-Table Causality)
  const partials = expandCellPartials(cell).filter((p) => p.partialIdx > 0 && p.amp >= 0.25);
  const seenPivotRatios = new Set<string>();
  let pivotCount = 0;
  for (const p of partials) {
    if (pivotCount >= 3) {
      break;
    }
    const rel = octaveReduceValue(p.hz / (cell.rootHz || A3_HZ));
    const approx = simplifyFraction(Math.round(rel * 16), 16);
    const key = `${approx.num}/${approx.den}`;
    if (seenPivotRatios.has(key) || approx.num === approx.den) {
      continue;
    }
    seenPivotRatios.add(key);

    const newVoices: VoiceInput[] = [
      { num: approx.num, den: approx.den, octave: 0, spectrumId: p.spectrumId, gain: 0.9 },
      {
        ...octaveReduceFraction(approx.num * 5, approx.den * 4),
        octave: 0,
        spectrumId: 'harmonic',
        gain: 0.8,
      },
      {
        ...octaveReduceFraction(approx.num * 7, approx.den * 4),
        octave: 0,
        spectrumId: 'harmonic',
        gain: 0.78,
      },
    ];
    const nextCell = createCell({
      name: `Pivot on ${p.mult}× (${p.spectrumId})`,
      mode: cell.mode,
      rootHz: cell.rootHz,
      polarity: 'otonal',
      voices: newVoices,
      pulse: cell.pulse,
      pulseSource: cell.pulseSource,
      timeOctaveShift: cell.timeOctaveShift,
      ancestry: {
        parentId: cell.id,
        parentRatio: cell.ratioSummary,
        heldVoices: [p.voiceIdx],
        move: `Upper-partial pivot hinge (${p.mult}× ${p.spectrumId} @ ${Math.round(p.hz)} Hz)`,
        sources: ['Upper Partial'],
      },
    });
    const sc = scoreArrivalTones(
      newVoices.map((v) => (cell.rootHz || A3_HZ) * ((v.num ?? 1) / (v.den ?? 1))),
      cell,
      chamber
    );
    bridges.push({
      id: `piv-${p.voiceIdx}-${p.partialIdx}`,
      table: 'harmonic',
      kind: 'pivot-hinge',
      title: `Pivot Hinge on ${p.mult}× ${SPECTRA[p.spectrumId].name} (${Math.round(p.hz)} Hz)`,
      targetCell: nextCell,
      why: `Locks onto voice ${p.voiceIdx + 1}'s ${p.mult}× ${p.spectrumId} partial (~${approx.num}/${approx.den}, Δ<${PIVOT_TOLERANCE_CENTS}¢) and re-crystallizes 4:5:7 around it.`,
      world: 'leaves',
      lightScore: sc.score,
      rankTag: null,
      rankPriority: 4,
      pivotHz: [p.hz],
      resonantHz: [p.hz, ...sc.resonantHz],
      roughnessDelta: Math.round((nextCell.roughness - cell.roughness) * 1000) / 1000,
      voiceShifts: [],
    });
    pivotCount++;
  }

  // 4. OTONAL <-> UTONAL POLARITY MIRROR
  if (cell.voices.length > 0) {
    const nextPol = cell.polarity === 'utonal' ? 'otonal' : 'utonal';
    const pivotV = cell.voices[0];
    const mirroredVoices: VoiceInput[] = cell.voices.map((v, i) => {
      if (i === 0) {
        return { num: v.num, den: v.den, octave: v.octave, spectrumId: v.spectrumId, gain: v.gain };
      }
      const inv = octaveReduceFraction(
        pivotV.num * pivotV.num * v.den,
        pivotV.den * pivotV.den * v.num
      );
      return {
        num: inv.num,
        den: inv.den,
        octave: v.octave,
        spectrumId: v.spectrumId,
        gain: v.gain,
      };
    });
    const nextCell = createCell({
      name: `${nextPol === 'utonal' ? 'Utonal' : 'Otonal'} Mirror`,
      mode: cell.mode,
      rootHz: cell.rootHz,
      polarity: nextPol,
      voices: mirroredVoices,
      pulse: cell.pulse,
      pulseSource: cell.pulseSource,
      timeOctaveShift: cell.timeOctaveShift,
      ancestry: {
        parentId: cell.id,
        parentRatio: cell.ratioSummary,
        heldVoices: [0],
        move: `Polarity mirror (${cell.polarity} → ${nextPol})`,
        sources: ['Polarity'],
      },
    });
    const sc = scoreArrivalTones(
      mirroredVoices.map((v) => (cell.rootHz || A3_HZ) * ((v.num ?? 1) / (v.den ?? 1))),
      cell,
      chamber
    );
    bridges.push({
      id: 'polarity-mirror',
      table: 'harmonic',
      kind: 'polarity-mirror',
      title: `Mirror → ${nextPol === 'utonal' ? 'Utonal (Periods)' : 'Otonal (Frequencies)'}`,
      targetCell: nextCell,
      why: `Reflects every voice reciprocally around held voice 1 (${pivotV.label}), flipping ${cell.polarity} → ${nextPol}.`,
      world: 'leaves',
      lightScore: sc.score,
      rankTag: null,
      rankPriority: 4,
      pivotHz: [voiceHz(cell, pivotV)],
      resonantHz: sc.resonantHz,
      roughnessDelta: Math.round((nextCell.roughness - cell.roughness) * 1000) / 1000,
      voiceShifts: [],
    });
  }

  // 5. RING-MOD COMBINATION BIRTH (CH: f1±f2 and OH: 2·f1±f2)
  if (cell.voices.length >= 2 && activeIndices.length >= 2) {
    const iA = activeIndices[0];
    const iB = activeIndices[activeIndices.length - 1];
    for (const openSpread of [false, true]) {
      const rm = ringModRatios(cell.voices[iA], cell.voices[iB], openSpread);
      const nextVoices: VoiceInput[] = cell.voices.map((v, idx) => {
        if (idx === iA) {
          return {
            num: rm.sum.num,
            den: rm.sum.den,
            octave: v.octave,
            spectrumId: v.spectrumId,
            gain: v.gain,
          };
        }
        if (idx === iB && !rm.cancelled) {
          return {
            num: rm.diff.num,
            den: rm.diff.den,
            octave: v.octave,
            spectrumId: v.spectrumId,
            gain: v.gain,
          };
        }
        return { num: v.num, den: v.den, octave: v.octave, spectrumId: v.spectrumId, gain: v.gain };
      });
      const nextCell = createCell({
        name: `Ring-Mod ${openSpread ? 'OH' : 'CH'} (${rm.sum.num}/${rm.sum.den})`,
        mode: cell.mode,
        rootHz: cell.rootHz,
        polarity: cell.polarity,
        voices: nextVoices,
        pulse: cell.pulse,
        pulseSource: cell.pulseSource,
        timeOctaveShift: cell.timeOctaveShift,
        ancestry: {
          parentId: cell.id,
          parentRatio: cell.ratioSummary,
          heldVoices: cell.voices.map((_, i) => i).filter((i) => i !== iA && i !== iB),
          move: `Ring-Mod ${openSpread ? 'OH (2·fA±fB)' : 'CH (fA±fB)'}`,
          sources: ['Ring-Mod'],
        },
      });
      const sc = scoreArrivalTones(
        [voiceHz(nextCell, nextCell.voices[iA]), voiceHz(nextCell, nextCell.voices[iB])],
        cell,
        chamber
      );
      bridges.push({
        id: `ringmod-${openSpread ? 'oh' : 'ch'}`,
        table: 'harmonic',
        kind: 'ring-mod',
        title: `Ring-Mod ${openSpread ? 'OH (2·f₁±f₂)' : 'CH (f₁±f₂)'} → ${rm.sum.num}/${rm.sum.den} & ${rm.diff.num}/${rm.diff.den}`,
        targetCell: nextCell,
        why: `Replaces voices ${iA + 1} & ${iB + 1} with additive sum/difference tones (${openSpread ? 'octave-displaced OH' : 'close CH'}).`,
        world: 'leaves',
        lightScore: sc.score,
        rankTag: null,
        rankPriority: 4,
        pivotHz: cell.voices.filter((_, i) => i !== iA && i !== iB).map((v) => voiceHz(cell, v)),
        resonantHz: sc.resonantHz,
        roughnessDelta: Math.round((nextCell.roughness - cell.roughness) * 1000) / 1000,
        voiceShifts: [],
      });
    }
  }

  // 6. MITA / EIS CH <-> OH REGISTER SPREAD
  if (cell.voices.length >= 3) {
    const midIdx = Math.floor(cell.voices.length / 2);
    const isOpen = cell.voices[midIdx].octave > 0;
    const nextVoices: VoiceInput[] = cell.voices.map((v, i) => ({
      num: v.num,
      den: v.den,
      octave: i === midIdx ? (isOpen ? 0 : 1) : v.octave,
      spectrumId: v.spectrumId,
      gain: v.gain,
    }));
    const nextCell = createCell({
      name: `${cell.ratioSummary} (${isOpen ? 'CH' : 'OH'})`,
      mode: cell.mode,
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
        move: `Register ${isOpen ? 'CH (Close)' : 'OH (Open)'}`,
        sources: ['Voicing'],
      },
    });
    const sc = scoreArrivalTones([voiceHz(nextCell, nextCell.voices[midIdx])], cell, chamber);
    bridges.push({
      id: 'voicing-ch-oh',
      table: 'harmonic',
      kind: 'voicing-spread',
      title: `MITA Position Change → ${isOpen ? 'CH (Close)' : 'OH (Open +1 oct)'}`,
      targetCell: nextCell,
      why: `Shifts inner voice ${midIdx + 1} (${cell.voices[midIdx].label}) ${isOpen ? 'down into close' : 'up an octave into open'} spread; roughness Δ ${(nextCell.roughness - cell.roughness).toFixed(3)}.`,
      world: 'stays',
      lightScore: sc.score,
      rankTag: null,
      rankPriority: 4,
      pivotHz: cell.voices.filter((_, i) => i !== midIdx).map((v) => voiceHz(cell, v)),
      resonantHz: sc.resonantHz,
      roughnessDelta: Math.round((nextCell.roughness - cell.roughness) * 1000) / 1000,
      voiceShifts: [],
    });
  }

  bridges.sort((a, b) => a.rankPriority - b.rankPriority || b.lightScore - a.lightScore);
  return bridges;
}

/* ============================================================================
 * TABLE 2: TIMBRAL / KLANGFARBEN TRANSFORMATION TABLE
 * ========================================================================== */
export function computeTimbralBridges(
  cell: Cell,
  _chamber: ChamberState,
  ctx: SquareAnalysisContext
): Bridge[] {
  const { activeIndices, heldIndices, square, light, lightSuggestion } = ctx;
  const bridges: Bridge[] = [];
  const specOrder: readonly SpectrumId[] = ['harmonic', 'wood', 'metallic', 'pure'];

  // 1. HELD-VOICE COLOR CHANGE during Light's #1 Square Move
  if (lightSuggestion && lightSuggestion.lines && lightSuggestion.lines.length > 0) {
    const topLine = lightSuggestion.lines[0];
    const baseMove = buildSquareMoveCell(cell, square, topLine, activeIndices, heldIndices);
    const heldIdx = baseMove.heldVoiceIdx;
    const curSpec = cell.voices[heldIdx].spectrumId;
    const nextSpec = specOrder[(specOrder.indexOf(curSpec) + 1) % 3];
    const { nextCell } = buildSquareMoveCell(cell, square, topLine, activeIndices, heldIndices, {
      heldSpectrumId: nextSpec,
      moveLabel: `Square ${topLine.label} + Held Voice ${heldIdx + 1} → ${SPECTRA[nextSpec].name}`,
      sources: ['Light #1', 'Klangfarben'],
    });
    const targetNum = lightSuggestion.targetNum;
    const score = targetNum !== null ? light.light[targetNum] || 1 : 1;
    const res = targetNum !== null ? light.resonantMap[targetNum] || [] : [];
    bridges.push({
      id: `timb-held-color-${topLine.id}`,
      table: 'timbral',
      kind: 'held-color',
      title: `Held-Voice Color (${topLine.sortedNums.join(':')}, V${heldIdx + 1} → ${SPECTRA[nextSpec].name})`,
      targetCell: nextCell,
      why: `Walks Light #1 line (${topLine.sortedNums.join(':')}) while morphing held voice ${heldIdx + 1} from ${curSpec} → ${nextSpec} (${nextCell.partialCount} partials).`,
      world: 'stays',
      lightScore: score,
      rankTag: 'Light #1 · Klangfarben',
      rankPriority: 0,
      pivotHz: [voiceHz(cell, cell.voices[heldIdx])],
      resonantHz: res,
      roughnessDelta: Math.round((nextCell.roughness - cell.roughness) * 1000) / 1000,
      voiceShifts: [],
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
    bridges.push({
      id: 'timb-rotate',
      table: 'timbral',
      kind: 'klangfarben-rot',
      title: 'Klangfarben Voice Rotation',
      targetCell: nextCell,
      why: `Rotates voice spectra [${rotVoices.map((v) => SPECTRA[v.spectrumId ?? 'harmonic'].short).join(' · ')}] while holding all pitches exact.`,
      world: 'stays',
      lightScore: 0.72,
      rankTag: null,
      rankPriority: 2,
      pivotHz: cell.voices.map((v) => voiceHz(cell, v)),
      resonantHz: [],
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
      lightScore: targetSpec === 'metallic' ? 0.68 : 0.56,
      rankTag: null,
      rankPriority: 3,
      pivotHz: cell.voices.map((v) => voiceHz(cell, v)),
      resonantHz: [],
      roughnessDelta: Math.round((nextCell.roughness - cell.roughness) * 1000) / 1000,
      voiceShifts: [],
    });
  }

  // 4. LINE SPECTRUM (Cloud mode only: use a square line as the partial set)
  if (cell.mode === 'cloud' && square.moveLines.length > 0) {
    const ln = lightSuggestion.lines[0] ?? square.moveLines[0];
    const nextCell = cellFromIntegers(ln.sortedNums, {
      name: `Line Spectrum ${ln.sortedNums.join(':')}`,
      mode: 'cloud',
      rootHz: cell.rootHz,
      polarity: cell.polarity,
      defaultSpectrum: 'pure',
      pulse: cell.pulse,
      pulseSource: cell.pulseSource,
      preserveWorking: true,
      ancestry: {
        parentId: cell.id,
        parentRatio: cell.ratioSummary,
        heldVoices: [],
        move: `Cloud line spectrum (${ln.sortedNums.join(':')})`,
        sources: ['Square Line'],
      },
    });
    bridges.push({
      id: `timb-line-spec-${ln.id}`,
      table: 'timbral',
      kind: 'line-spectrum',
      title: `Line Spectrum Cloud (${ln.sortedNums.join(':')})`,
      targetCell: nextCell,
      why: `Pure partial cloud drawn directly from square line ${ln.label}; average partial number stays constant at ${square.center}.`,
      world: 'stays',
      lightScore: 0.78,
      rankTag: 'Cloud Mode',
      rankPriority: 1,
      pivotHz: [],
      resonantHz: [],
      roughnessDelta: Math.round((nextCell.roughness - cell.roughness) * 1000) / 1000,
      voiceShifts: [],
    });
  }

  // 5. PARTIAL SIEVE / ROUGHNESS PRUNE (when >= 4 voices)
  if (cell.voices.length >= 4) {
    let worstIdx = 0;
    let worstContrib = -1;
    cell.voices.forEach((v, i) => {
      let sum = 0;
      const hi = voiceHz(cell, v);
      cell.voices.forEach((u, j) => {
        if (i !== j) {
          sum += pairToneClash(hi, voiceHz(cell, u));
        }
      });
      if (sum > worstContrib) {
        worstContrib = sum;
        worstIdx = i;
      }
    });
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
    bridges.push({
      id: 'timb-sieve',
      table: 'timbral',
      kind: 'partial-sieve',
      title: `Roughness Sieve (Prune Voice ${worstIdx + 1}: ${cell.voices[worstIdx].label})`,
      targetCell: nextCell,
      why: `Removes highest-roughness voice ${worstIdx + 1} (${cell.voices[worstIdx].label}); roughness drops by ${(cell.roughness - nextCell.roughness).toFixed(3)}.`,
      world: 'leaves',
      lightScore: 0.5,
      rankTag: null,
      rankPriority: 4,
      pivotHz: keptVoices.map((v) => voiceHz(cell, v)),
      resonantHz: [],
      roughnessDelta: Math.round((nextCell.roughness - cell.roughness) * 1000) / 1000,
      voiceShifts: [],
    });
  }

  bridges.sort((a, b) => a.rankPriority - b.rankPriority || b.lightScore - a.lightScore);
  return bridges;
}

/* ============================================================================
 * TABLE 3: RHYTHMIC / PULSE TRANSFORMATION TABLE
 * ========================================================================== */
export function computeRhythmicBridges(
  cell: Cell,
  _chamber: ChamberState,
  ctx: SquareAnalysisContext
): Bridge[] {
  const { square, light, lightSuggestion } = ctx;
  const bridges: Bridge[] = [];
  const topLine = lightSuggestion.lines[0] ?? square.moveLines[0];

  // 1. SCHILLINGER INTERFERENCE (a ÷ b) from moving voices' distances from square center
  for (const ln of square.moveLines.slice(0, 3)) {
    const d1 = Math.abs((ln.newNums[0] ?? square.center) - square.center);
    const d2 = Math.abs((ln.newNums[1] ?? square.center) - square.center);
    const res = schillingerResultant(d1, d2);
    const lineLight = ln.newNums.length
      ? Math.max(...ln.newNums.map((n) => light.light[n] || 0))
      : 0;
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
      rankTag: topLine && topLine.id === ln.id ? 'Light #1 · Pulse' : null,
      rankPriority: topLine && topLine.id === ln.id ? 0 : 2,
      pivotHz: cell.voices.map((v) => voiceHz(cell, v)),
      resonantHz: [],
      roughnessDelta: 0,
      voiceShifts: [],
    });
  }

  // 2. LINE AS DURATIONS
  if (topLine) {
    const nextCell = createCell({
      name: `${cell.ratioSummary} (Dur ${topLine.sortedNums.join(':')})`,
      mode: cell.mode,
      rootHz: cell.rootHz,
      polarity: cell.polarity,
      voices: cell.voices,
      workingNumbers: cell.workingNumbers,
      heldIndices: cell.heldIndices,
      pulse: topLine.sortedNums,
      pulseSource: `Line dur (bar=${square.magicSum})`,
      timeOctaveShift: cell.timeOctaveShift,
      ancestry: {
        parentId: cell.id,
        parentRatio: cell.ratioSummary,
        heldVoices: cell.voices.map((_, i) => i),
        move: `Line as durations [${topLine.sortedNums.join('+')}] = ${square.magicSum}`,
        sources: ['Square Line'],
      },
    });
    bridges.push({
      id: `rhy-line-dur-${topLine.id}`,
      table: 'rhythmic',
      kind: 'line-durations',
      title: `Line as Durations [${topLine.sortedNums.join(' · ')}]`,
      targetCell: nextCell,
      why: `Uses ${topLine.label} directly as a 3-attack duration group; fills the exact same ${square.magicSum}-unit bar as every other line.`,
      world: 'stays',
      lightScore: 0.75,
      rankTag: null,
      rankPriority: 1,
      pivotHz: cell.voices.map((v) => voiceHz(cell, v)),
      resonantHz: [],
      roughnessDelta: 0,
      voiceShifts: [],
    });
  }

  // 3. PARTITION CONJUGATE & CYCLIC ROTATION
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
      lightScore: 0.62,
      rankTag: null,
      rankPriority: 3,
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
        lightScore: 0.54,
        rankTag: null,
        rankPriority: 3,
        pivotHz: cell.voices.map((v) => voiceHz(cell, v)),
        resonantHz: [],
        roughnessDelta: 0,
        voiceShifts: [],
      });
    }
  }

  // 4. RHYTHM <-> PITCH OCTAVE PHASE SHIFT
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
    bridges.push({
      id: `rhy-phase-${nextShift}`,
      table: 'rhythmic',
      kind: 'rhythm-pitch-shift',
      title: sh.label,
      targetCell: nextCell,
      why: `Shifts cell fundamental to ${newRoot} Hz (2^${nextShift}) — ${newRoot < 35 ? 'crosses the 20–35 Hz granular rhythm/pitch boundary' : 'returns to fused standing-wave harmony'}.`,
      world: 'stays',
      lightScore: 0.48,
      rankTag: null,
      rankPriority: 4,
      pivotHz: [],
      resonantHz: [],
      roughnessDelta: Math.round((nextCell.roughness - cell.roughness) * 1000) / 1000,
      voiceShifts: [],
    });
  }

  bridges.sort((a, b) => a.rankPriority - b.rankPriority || b.lightScore - a.lightScore);
  return bridges;
}
