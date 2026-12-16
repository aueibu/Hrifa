/**
 * Onfinthes — Table 1: Harmonic Transformation Table.
 * Pure zero-DOM deterministic module.
 */

import { nearRatios } from '../harmonic-field/nearRatios';
import { voiceHz } from './bridgeSolver';
import {
  A3_HZ,
  SPECTRA,
  createCell,
  expandCellPartials,
  octaveReduceValue,
  parseRatioString,
  ringModRatios,
  simplifyFraction,
  valueToCents,
} from './spectralCore';
import { meanBridges } from './square';
import { buildSquareMoveCell } from './squareMove';
import { scoreArrivalTones } from './suggest';
import {
  PIVOT_TOLERANCE_CENTS,
  type Bridge,
  type Cell,
  type ChamberState,
  type Fraction,
  type SquareAnalysisContext,
  type Voice,
  type VoiceInput,
} from './types';

function voiceToExactFrac(v: Pick<Voice, 'num' | 'den' | 'octave'>): Fraction {
  const oct = v.octave || 0;
  return oct >= 0
    ? simplifyFraction(v.num * 2 ** oct, v.den)
    : simplifyFraction(v.num, v.den * 2 ** -oct);
}

function decomposeFracWithOctave(f: Fraction): { num: number; den: number; octave: number } {
  let { num, den } = simplifyFraction(f.num, f.den);
  let octave = 0;
  while (num >= 2 * den) {
    den *= 2;
    octave += 1;
  }
  while (num < den) {
    num *= 2;
    octave -= 1;
  }
  const reduced = simplifyFraction(num, den);
  return { num: reduced.num, den: reduced.den, octave };
}

function scaleVoiceOntoPivot(v: Voice, v0: Voice, approx: Fraction): VoiceInput {
  const wasInOctave = v.num >= v.den && v.num < 2 * v.den;
  let frac = simplifyFraction(v.num * approx.num * v0.den, v.den * approx.den * v0.num);
  let oct = v.octave || 0;
  if (wasInOctave) {
    while (frac.num >= 2 * frac.den) {
      frac = simplifyFraction(frac.num, frac.den * 2);
      oct += 1;
    }
    while (frac.num < frac.den) {
      frac = simplifyFraction(frac.num * 2, frac.den);
      oct -= 1;
    }
  }
  return {
    num: frac.num,
    den: frac.den,
    octave: oct,
    spectrumId: v.spectrumId,
    gain: v.gain,
  };
}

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

  // 3. UPPER-PARTIAL PIVOT HINGES (Shape-preserving via nearRatios)
  const partials = expandCellPartials(cell).filter((p) => p.partialIdx > 0 && p.amp >= 0.25);
  const seenPivotRatios = new Set<string>();
  const v0 = cell.voices[0];
  let pivotCount = 0;
  for (const p of partials) {
    if (pivotCount >= 3 || !v0) {
      break;
    }
    const relCents = valueToCents(octaveReduceValue(p.hz / (cell.rootHz || A3_HZ)));
    const nr = nearRatios(
      { m: null, c: relCents },
      { spanC: PIVOT_TOLERANCE_CENTS * 2, oddCap: 31, order: 'tenney', max: 1 }
    );
    const hit = nr.items[0];
    if (!hit || hit.text === '1/1') {
      continue;
    }
    const approx = parseRatioString(hit.text);
    const key = `${approx.num}/${approx.den}`;
    if (
      seenPivotRatios.has(key) ||
      approx.num === approx.den ||
      approx.num * v0.den === approx.den * v0.num
    ) {
      continue;
    }
    seenPivotRatios.add(key);

    const absDeltaCents = Math.round(Math.abs(hit.offsetC) * 10) / 10;
    const newVoices: VoiceInput[] = cell.voices.map((v) => scaleVoiceOntoPivot(v, v0, approx));
    const nextCell = createCell({
      name: `Pivot on ${p.mult}× (${p.spectrumId})`,
      mode: cell.mode,
      rootHz: cell.rootHz,
      polarity: cell.polarity,
      voices: newVoices,
      heldIndices: cell.heldIndices,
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
      nextCell.voices.map((v) => voiceHz(nextCell, v)),
      cell,
      chamber
    );
    bridges.push({
      id: `piv-${p.voiceIdx}-${p.partialIdx}`,
      table: 'harmonic',
      kind: 'pivot-hinge',
      title: `Pivot Hinge on ${p.mult}× ${SPECTRA[p.spectrumId].name} (${Math.round(p.hz)} Hz)`,
      targetCell: nextCell,
      why: `Locks onto voice ${p.voiceIdx + 1}'s ${p.mult}× ${p.spectrumId} partial (~${approx.num}/${approx.den}, Δ${absDeltaCents}¢) and re-anchors ${cell.ratioSummary} shape onto ${approx.num}/${approx.den}.`,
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

  // 4. OTONAL <-> UTONAL POLARITY MIRROR (octave-honest reciprocal reflection)
  if (cell.voices.length > 0) {
    const nextPol = cell.polarity === 'utonal' ? 'otonal' : 'utonal';
    const pivotV = cell.voices[0];
    const pivotF = voiceToExactFrac(pivotV);
    const mirroredVoices: VoiceInput[] = cell.voices.map((v, i) => {
      if (i === 0) {
        return { num: v.num, den: v.den, octave: v.octave, spectrumId: v.spectrumId, gain: v.gain };
      }
      const fI = voiceToExactFrac(v);
      const fNew = simplifyFraction(
        pivotF.num * pivotF.num * fI.den,
        pivotF.den * pivotF.den * fI.num
      );
      const dec = decomposeFracWithOctave(fNew);
      return {
        num: dec.num,
        den: dec.den,
        octave: dec.octave,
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
      nextCell.voices.map((v) => voiceHz(nextCell, v)),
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

  // 5. RING-MOD COMBINATION BIRTH (CH: f1±f2 and OH: 2·f1±f2, octave-honest with cancellation)
  if (cell.voices.length >= 2 && activeIndices.length >= 2) {
    const iA = activeIndices[0];
    const iB = activeIndices[activeIndices.length - 1];
    const fA = voiceToExactFrac(cell.voices[iA]);
    const fB = voiceToExactFrac(cell.voices[iB]);
    for (const openSpread of [false, true]) {
      const rm = ringModRatios(fA, fB, openSpread);
      const nextVoices: VoiceInput[] = [];
      for (let idx = 0; idx < cell.voices.length; idx++) {
        const v = cell.voices[idx];
        if (idx === iA) {
          nextVoices.push({
            num: rm.sum.num,
            den: rm.sum.den,
            octave: 0,
            spectrumId: v.spectrumId,
            gain: v.gain,
          });
        } else if (idx === iB) {
          if (!rm.cancelled) {
            nextVoices.push({
              num: rm.diff.num,
              den: rm.diff.den,
              octave: 0,
              spectrumId: v.spectrumId,
              gain: v.gain,
            });
          }
        } else {
          nextVoices.push({
            num: v.num,
            den: v.den,
            octave: v.octave,
            spectrumId: v.spectrumId,
            gain: v.gain,
          });
        }
      }
      if (nextVoices.length < 2) {
        continue;
      }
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
      const nextIdxA = rm.cancelled && iB < iA ? iA - 1 : iA;
      const arrivingHz = rm.cancelled
        ? [voiceHz(nextCell, nextCell.voices[nextIdxA])]
        : [voiceHz(nextCell, nextCell.voices[iA]), voiceHz(nextCell, nextCell.voices[iB])];
      const sc = scoreArrivalTones(arrivingHz, cell, chamber);
      bridges.push({
        id: `ringmod-${openSpread ? 'oh' : 'ch'}`,
        table: 'harmonic',
        kind: 'ring-mod',
        title: rm.cancelled
          ? `Ring-Mod ${openSpread ? 'OH (2·f₁±f₂)' : 'CH (f₁±f₂)'} → ${rm.sum.num}/${rm.sum.den} (diff cancelled)`
          : `Ring-Mod ${openSpread ? 'OH (2·f₁±f₂)' : 'CH (f₁±f₂)'} → ${rm.sum.num}/${rm.sum.den} & ${rm.diff.num}/${rm.diff.den}`,
        targetCell: nextCell,
        why: rm.cancelled
          ? `Replaces voice ${iA + 1} with sum tone ${rm.sum.num}/${rm.sum.den}; difference tone cancelled (0 Hz), dropping voice ${iB + 1}.`
          : `Replaces voices ${iA + 1} & ${iB + 1} with additive sum/difference tones (${openSpread ? 'octave-displaced OH' : 'close CH'}).`,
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
