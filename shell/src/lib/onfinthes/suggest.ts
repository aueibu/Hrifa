/**
 * Onfinthes — Light (Primary) & Family (Secondary) Suggestion Engine.
 * Pure zero-DOM deterministic module.
 */

import { setharesPair } from '../consonance/interference';
import {
  A3_HZ,
  SPECTRA,
  centsDistOctave,
  expandCellPartials,
  normalizePartition,
} from './spectralCore';
import { selectActiveTrio, trioKey } from './square';
import {
  LANDING_WINDOW_CENTS,
  type ArrivalToneScore,
  type Cell,
  type ChamberState,
  type ExpandedPartial,
  type FamilyDaughterData,
  type FamilyResult,
  type FamilySister,
  type LightBreakdownItem,
  type LightMother,
  type LightResult,
  type LineSuggestion,
  type NumberSquare,
} from './types';

export const LANDING_TOLERANCE_CENTS = LANDING_WINDOW_CENTS;

export function landingWeight(f1: number, f2: number): number {
  const d = centsDistOctave(f1, f2);
  if (d >= LANDING_TOLERANCE_CENTS) {
    return 0;
  }
  return 1 - d / LANDING_TOLERANCE_CENTS;
}

export interface StretchedMap {
  norm: Record<number, number>;
  active: boolean;
  min: number;
  max: number;
}

/**
 * Stretch a map { num -> val } so min -> 0 and max -> 1.
 * Returns { norm, active } where active = false if all values are identical / zero (silent source).
 */
export function stretchMap(
  candidates: readonly number[],
  rawMap: Readonly<Record<number, number>>
): StretchedMap {
  const vals = candidates.map((n) => rawMap[n] || 0);
  let minV = Infinity;
  let maxV = -Infinity;
  for (const v of vals) {
    if (v < minV) {
      minV = v;
    }
    if (v > maxV) {
      maxV = v;
    }
  }
  const span = maxV - minV;
  const norm: Record<number, number> = {};
  if (span < 1e-12) {
    candidates.forEach((n) => {
      norm[n] = 0;
    });
    return { norm, active: false, min: minV, max: maxV };
  }
  candidates.forEach((n) => {
    norm[n] = ((rawMap[n] || 0) - minV) / span;
  });
  return { norm, active: true, min: minV, max: maxV };
}

export function effectiveDroneHz(chamber: ChamberState, fallbackHz: number): number {
  const rawHz = Number(chamber.droneHz);
  const base = Number.isFinite(rawHz) && rawHz > 0 ? rawHz : fallbackHz;
  const r = chamber.droneRatio;
  const ratio =
    r && Number.isInteger(r.num) && Number.isInteger(r.den) && r.num > 0 && r.den > 0
      ? r.num / r.den
      : 1;
  return base * ratio;
}

/**
 * Convert a working number n in the square to its exact un-octaved frequency in Hz
 * relative to the cell's active trio.
 */
export function makeWorkingToHz(
  cell: Pick<Cell, 'rootHz' | 'voices' | 'workingNumbers' | 'polarity'>,
  square: Pick<NumberSquare, 'scaleApplied'>,
  activeIndices: readonly number[]
): (n: number) => number {
  const rootHz = cell.rootHz || A3_HZ;
  const idx0 = activeIndices[0] ?? 0;
  const v0 = cell.voices[idx0];
  if (!v0) {
    return () => rootHz;
  }
  const v0BaseHz = rootHz * v0.value;
  const w0 = (cell.workingNumbers[idx0] ?? 1) * square.scaleApplied;

  if (cell.polarity === 'utonal') {
    const k = v0BaseHz * w0;
    return (n) => k / Math.max(1e-6, n);
  }
  const unit = v0BaseHz / Math.max(1e-6, w0);
  return (n) => unit * n;
}

/**
 * Compute rhythm phase alignment |sum e^(2*pi*i * t / n)| / count for onset list `onsets` over bar = magicSum.
 */
export function rhythmAlignment(onsets: readonly number[], n: number): number {
  if (!onsets.length || n <= 0) {
    return 0;
  }
  let re = 0;
  let im = 0;
  for (let i = 0; i < onsets.length; i++) {
    const ang = (2 * Math.PI * onsets[i]) / n;
    re += Math.cos(ang);
    im += Math.sin(ang);
  }
  return Math.hypot(re, im) / onsets.length;
}

export function pulseToOnsets(pulse: readonly number[], barLength: number): number[] {
  const p = normalizePartition(pulse);
  const total = p.reduce((s, x) => s + x, 0) || 1;
  const onsets: number[] = [];
  let acc = 0;
  for (let i = 0; i < p.length; i++) {
    onsets.push((acc / total) * barLength);
    acc += p[i];
  }
  return onsets;
}

function partialCloudClashForTone(baseHz: number, partials: readonly ExpandedPartial[]): number {
  let cSum = 0;
  for (let m = 1; m <= 6; m++) {
    const fA = baseHz * m;
    const aA = 1 / m;
    for (let j = 0; j < partials.length; j++) {
      const p = partials[j];
      const fMin = Math.min(fA, p.hz);
      const fMax = Math.max(fA, p.hz);
      const df = fMax - fMin;
      if (df < 0.01 || fMin < 15) {
        continue;
      }
      const r = setharesPair(fA, 1, p.hz, 1);
      if (r > 0) {
        cSum += aA * p.amp * r;
      }
    }
  }
  return cSum;
}

function roomPulseToOnsets(pulsePerBar: number, barLength: number): number[] {
  const count = Math.max(1, Math.min(32, Math.round(Number(pulsePerBar) || 2)));
  const onsets: number[] = [];
  for (let i = 0; i < count; i++) {
    onsets.push((i / count) * barLength);
  }
  return onsets;
}

/**
 * Primary: Light (`lightSquare(cell, chamber, square)`)
 * Lights all non-chord candidate numbers in `square` using Timbre, Drone, and Rhythm (equal say),
 * Luminosity L (overtones vs undertones), and Temperature T (Plomp-Levelt clash added with equal say at T=1).
 */
export function lightSquare(
  cell: Cell,
  chamber: ChamberState,
  square: NumberSquare,
  activeIndices: readonly number[] | null = null
): LightResult {
  const sel = activeIndices ? { activeIndices } : selectActiveTrio(cell);
  const actIdx = sel.activeIndices;
  const candidates = square.candidates.slice();
  const nToHz = makeWorkingToHz(cell, square, actIdx);
  const candHz: Record<number, number> = {};
  candidates.forEach((n) => {
    candHz[n] = nToHz(n);
  });

  const rawLum = chamber.luminosity !== undefined ? Number(chamber.luminosity) : 0.7;
  const L = Math.max(0, Math.min(1, rawLum));
  const rawTemp = chamber.temperature !== undefined ? Number(chamber.temperature) : 0.0;
  const T = Math.max(0, Math.min(1, rawTemp));
  const rootHz = cell.rootHz || A3_HZ;
  const droneHz = effectiveDroneHz(chamber, rootHz);
  const roomPulse = Number(chamber.pulsePerBar) > 0 ? Number(chamber.pulsePerBar) : 2;

  const voiceBreakdown: LightBreakdownItem[] = [];
  const resonantMap: Record<number, number[]> = {};
  candidates.forEach((n) => {
    resonantMap[n] = [];
  });

  /* ---- Source 1: TIMBRE (each voice's partials weighted by loudness; overtones * L, undertones * (1 - L)) ---- */
  const rawTimbre: Record<number, number> = {};
  candidates.forEach((n) => {
    rawTimbre[n] = 0;
  });

  cell.voices.forEach((v, vIdx) => {
    const spec = SPECTRA[v.spectrumId] ?? SPECTRA.harmonic;
    const vHz = rootHz * v.value * 2 ** (v.octave || 0);
    const vGain = v.gain !== undefined ? v.gain : 0.85;
    const singleVoice: Record<number, number> = {};
    candidates.forEach((n) => {
      singleVoice[n] = 0;
    });

    spec.multipliers.forEach((mult, pIdx) => {
      const amp = vGain * (spec.amps[pIdx] ?? 0.1);
      const overHz = vHz * mult;
      const underHz = vHz / mult;
      for (const n of candidates) {
        const wOver = L > 0 ? L * amp * landingWeight(overHz, candHz[n]) : 0;
        const wUnder = 1 - L > 0 ? (1 - L) * amp * landingWeight(underHz, candHz[n]) : 0;
        const contrib = wOver + wUnder;
        if (contrib > 0) {
          singleVoice[n] += contrib;
          rawTimbre[n] += contrib;
          if (wOver > 0.05) {
            resonantMap[n].push(overHz);
          }
        }
      }
    });

    voiceBreakdown.push({
      id: `voice-${vIdx}`,
      label: `Voice ${vIdx + 1} (${v.label} ${spec.short})`,
      kind: 'voice',
      values: stretchMap(candidates, singleVoice).norm,
    });
  });

  /* ---- Source 2: DRONE (overtones/undertones m = 1..8, amp = 1/m, fixed drone pitch) ---- */
  const rawDrone: Record<number, number> = {};
  candidates.forEach((n) => {
    rawDrone[n] = 0;
  });
  for (let m = 1; m <= 8; m++) {
    const amp = 1 / m;
    const overHz = droneHz * m;
    const underHz = droneHz / m;
    for (const n of candidates) {
      const wOver = L > 0 ? L * amp * landingWeight(overHz, candHz[n]) : 0;
      const wUnder = 1 - L > 0 ? (1 - L) * amp * landingWeight(underHz, candHz[n]) : 0;
      if (wOver + wUnder > 0) {
        rawDrone[n] += wOver + wUnder;
        if (wOver > 0.04) {
          resonantMap[n].push(overHz);
        }
      }
    }
  }
  const droneStretched = stretchMap(candidates, rawDrone);
  voiceBreakdown.push({
    id: 'drone',
    label: `Drone (${Math.round(droneHz)} Hz)`,
    kind: 'drone',
    values: droneStretched.norm,
  });

  /* ---- Source 3: RHYTHM (half cell attacks, half room pulse; bar = square.magicSum) ---- */
  const barLen = square.magicSum;
  const cellOnsets = pulseToOnsets(cell.pulse, barLen);
  const roomOnsets = roomPulseToOnsets(roomPulse, barLen);
  const rawCellRhy: Record<number, number> = {};
  const rawRoomRhy: Record<number, number> = {};
  const rawRhythm: Record<number, number> = {};
  for (const n of candidates) {
    const rc = rhythmAlignment(cellOnsets, n);
    const rr = rhythmAlignment(roomOnsets, n);
    rawCellRhy[n] = rc;
    rawRoomRhy[n] = rr;
    rawRhythm[n] = 0.5 * rc + 0.5 * rr;
  }
  voiceBreakdown.push(
    {
      id: 'cell-attacks',
      label: `Cell Attacks (${cell.pulse.length})`,
      kind: 'rhythm',
      values: stretchMap(candidates, rawCellRhy).norm,
    },
    {
      id: 'room-pulse',
      label: `Room Pulse (${roomPulse}/bar)`,
      kind: 'rhythm',
      values: stretchMap(candidates, rawRoomRhy).norm,
    }
  );

  /* ---- Equal Say Normalization Across Active Mothers ---- */
  const timbreStretched = stretchMap(candidates, rawTimbre);
  const rhythmStretched = stretchMap(candidates, rawRhythm);

  const mothers: LightMother[] = [];
  if (timbreStretched.active) {
    mothers.push({ id: 'timbre', label: 'Timbre', values: timbreStretched.norm });
  }
  if (droneStretched.active) {
    mothers.push({ id: 'drone', label: 'Drone', values: droneStretched.norm });
  }
  if (rhythmStretched.active) {
    mothers.push({ id: 'rhythm', label: 'Rhythm', values: rhythmStretched.norm });
  }

  const avgLight: Record<number, number> = {};
  candidates.forEach((n) => {
    if (mothers.length === 0) {
      avgLight[n] = 0;
    } else {
      let s = 0;
      for (const mo of mothers) {
        s += mo.values[n];
      }
      avgLight[n] = s / mothers.length;
    }
  });
  const baseStretched = stretchMap(candidates, avgLight).norm;

  /* ---- Temperature T (0..1): add T * normalized Plomp-Levelt clash via shared setharesPair ---- */
  const expandedPartials = expandCellPartials(cell);
  const rawClash: Record<number, number> = {};
  for (const n of candidates) {
    rawClash[n] = partialCloudClashForTone(candHz[n], expandedPartials);
  }
  const clashStretched = stretchMap(candidates, rawClash).norm;

  const totalRaw: Record<number, number> = {};
  for (const n of candidates) {
    totalRaw[n] = baseStretched[n] + T * clashStretched[n];
  }
  const totalStretched = stretchMap(candidates, totalRaw);
  const finalLight = totalStretched.active ? totalStretched.norm : baseStretched;

  const rankedCandidates = candidates
    .slice()
    .sort((a, b) => finalLight[b] - finalLight[a] || baseStretched[b] - baseStretched[a] || a - b);

  return {
    candidates,
    candHz,
    luminosity: L,
    temperature: T,
    voices: voiceBreakdown,
    mothers,
    motherMap: {
      timbre: timbreStretched.norm,
      drone: droneStretched.norm,
      rhythm: rhythmStretched.norm,
    },
    baseLight: baseStretched,
    clashLight: clashStretched,
    totalRaw,
    light: finalLight,
    rankedCandidates,
    brightest: rankedCandidates[0] ?? null,
    resonantMap,
  };
}

/**
 * Given a number ranking map (either Light or a Family Daughter), suggest the square lines
 * passing through the strongest number that share 1 tone with the chord.
 * Skips the chord the player has just come from (`prevTrioKey`) for the top pick.
 */
export function suggestLines(
  scoreMap: Readonly<Record<number, number>>,
  lightTieBreaker: Readonly<Record<number, number>>,
  square: NumberSquare,
  prevTrioKey: string | null = null
): LineSuggestion {
  const cands = square.candidates.slice().sort((a, b) => {
    const diff = (scoreMap[b] || 0) - (scoreMap[a] || 0);
    if (Math.abs(diff) > 1e-9) {
      return diff;
    }
    const tie = (lightTieBreaker[b] || 0) - (lightTieBreaker[a] || 0);
    if (Math.abs(tie) > 1e-9) {
      return tie;
    }
    return a - b;
  });

  for (const targetNum of cands) {
    const matchingLines = square.moveLines.filter((ln) => ln.nums.includes(targetNum));
    if (!matchingLines.length) {
      continue;
    }
    // Filter out the just-left chord for primary suggestions if another move exists
    const freshLines = prevTrioKey
      ? matchingLines.filter((ln) => trioKey(ln.sortedNums) !== prevTrioKey)
      : matchingLines;
    if (freshLines.length > 0) {
      return {
        targetNum,
        score: scoreMap[targetNum] || 0,
        lines: freshLines,
        skippedPrev: freshLines.length < matchingLines.length,
      };
    }
  }

  const fallbackNum = cands[0] ?? null;
  const fallbackLines =
    fallbackNum !== null ? square.moveLines.filter((ln) => ln.nums.includes(fallbackNum)) : [];
  return {
    targetNum: fallbackNum,
    score: fallbackNum !== null ? scoreMap[fallbackNum] || 0 : 0,
    lines: fallbackLines,
    skippedPrev: false,
  };
}

/**
 * Secondary: Family (`familyOf(lightResult, square, prevTrioKey)`)
 * Combines the active Mothers in pairs:
 *  - Sisters: Shares = min(Ma, Mb), Differs = |Ma - Mb|
 *  - Daughters: Agreed = sum Shares, Contested = sum Differs
 */
export function familyOf(
  lightResult: LightResult,
  square: NumberSquare,
  prevTrioKey: string | null = null
): FamilyResult {
  const mothers = lightResult.mothers || [];
  const candidates = lightResult.candidates || [];

  if (mothers.length < 2) {
    return {
      available: false,
      reason:
        'Fewer than two active Mothers (sound sources) lit the square — Family reading needs at least two.',
      voices: lightResult.voices,
      mothers,
      sisters: [],
      daughters: [],
      agreed: null,
      contested: null,
    };
  }

  const sisters: FamilySister[] = [];
  const agreedRaw: Record<number, number> = {};
  const contestedRaw: Record<number, number> = {};
  candidates.forEach((n) => {
    agreedRaw[n] = 0;
    contestedRaw[n] = 0;
  });

  for (let i = 0; i < mothers.length; i++) {
    for (let j = i + 1; j < mothers.length; j++) {
      const ma = mothers[i];
      const mb = mothers[j];
      const shares: Record<number, number> = {};
      const differs: Record<number, number> = {};
      for (const n of candidates) {
        const va = ma.values[n] || 0;
        const vb = mb.values[n] || 0;
        shares[n] = Math.min(va, vb);
        differs[n] = Math.abs(va - vb);
        agreedRaw[n] += shares[n];
        contestedRaw[n] += differs[n];
      }
      sisters.push(
        {
          id: `share-${ma.id}-${mb.id}`,
          kind: 'shares',
          pair: [ma.label, mb.label],
          label: `${ma.label} ∩ ${mb.label} (Shares)`,
          values: shares,
        },
        {
          id: `diff-${ma.id}-${mb.id}`,
          kind: 'differs',
          pair: [ma.label, mb.label],
          label: `${ma.label} Δ ${mb.label} (Differs)`,
          values: differs,
        }
      );
    }
  }

  const agreedNorm = stretchMap(candidates, agreedRaw).norm;
  const contestedNorm = stretchMap(candidates, contestedRaw).norm;

  const agreedSuggestion = suggestLines(agreedRaw, lightResult.light, square, prevTrioKey);
  const contestedSuggestion = suggestLines(contestedRaw, lightResult.light, square, prevTrioKey);

  const agreed: FamilyDaughterData = {
    raw: agreedRaw,
    values: agreedNorm,
    suggestion: agreedSuggestion,
  };
  const contested: FamilyDaughterData = {
    raw: contestedRaw,
    values: contestedNorm,
    suggestion: contestedSuggestion,
  };

  return {
    available: true,
    voices: lightResult.voices,
    mothers,
    sisters,
    daughters: [
      { id: 'agreed', label: 'Agreed (Sum of Shares)', ...agreed },
      { id: 'contested', label: 'Contested (Sum of Differs)', ...contested },
    ],
    agreed,
    contested,
  };
}

/**
 * Score any non-Square bridge's arriving tones using the exact same Light listening rules
 * (Timbre partials + Drone overtones + Temperature clash).
 */
export function scoreArrivalTones(
  arrivalHzList: readonly number[],
  sourceCell: Cell,
  chamber: ChamberState
): ArrivalToneScore {
  const rawLum = chamber.luminosity !== undefined ? Number(chamber.luminosity) : 0.7;
  const L = Math.max(0, Math.min(1, rawLum));
  const rawTemp = chamber.temperature !== undefined ? Number(chamber.temperature) : 0.0;
  const T = Math.max(0, Math.min(1, rawTemp));
  const rootHz = sourceCell.rootHz || A3_HZ;
  const droneHz = effectiveDroneHz(chamber, rootHz);
  const srcPartials = expandCellPartials(sourceCell);

  let timbreSum = 0;
  let droneSum = 0;
  let clashSum = 0;
  const resonantHz: number[] = [];

  for (const hz of arrivalHzList) {
    for (const p of srcPartials) {
      const wOver = L * p.amp * landingWeight(p.hz, hz);
      const wUnder = (1 - L) * p.amp * landingWeight(p.hz / (p.mult * p.mult), hz);
      if (wOver + wUnder > 0) {
        timbreSum += wOver + wUnder;
        if (wOver > 0.08) {
          resonantHz.push(p.hz);
        }
      }
    }
    for (let m = 1; m <= 8; m++) {
      const w =
        L * (1 / m) * landingWeight(droneHz * m, hz) +
        (1 - L) * (1 / m) * landingWeight(droneHz / m, hz);
      if (w > 0) {
        droneSum += w;
        if (w > 0.08) {
          resonantHz.push(droneHz * m);
        }
      }
    }
    clashSum += partialCloudClashForTone(hz, srcPartials);
  }

  const n = Math.max(1, arrivalHzList.length);
  const tNorm = Math.min(1, timbreSum / (n * 1.4));
  const dNorm = Math.min(1, droneSum / (n * 0.6));
  const cNorm = Math.min(1, clashSum / (n * 0.9));
  const score = Math.min(1, (0.5 * tNorm + 0.5 * dNorm + T * cNorm) / (1 + T));
  return {
    score: Math.round(score * 100) / 100,
    resonantHz: [...new Set(resonantHz.map((x) => Math.round(x * 10) / 10))].slice(0, 6),
  };
}

/** Alias matching suggest.js header API name for scoring non-Square bridge target tone sets. */
export function scoreTargetToneSet(
  targetHzList: readonly number[],
  cell: Cell,
  chamber: ChamberState,
  _square?: NumberSquare
): ArrivalToneScore {
  return scoreArrivalTones(targetHzList, cell, chamber);
}
