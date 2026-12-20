/**
 * Onfinthes — Pure Layer-1 Acoustic, Modal Partial & Spectral Cell Core.
 * Zero DOM dependencies. Zero 12-EDO quantization.
 */

import { setharesPair } from '../consonance/interference';
import { REF_HZ_C4 } from '../pitch-output/monzo';
import type {
  Cell,
  CellAncestry,
  CellFromIntegersOptions,
  CreateCellInput,
  ExpandedPartial,
  Fraction,
  Polarity,
  RingModResult,
  SchillingerResultant,
  SpectrumId,
  SpectrumProfile,
  Voice,
  VoiceInput,
} from './types';

export const C4_HZ = REF_HZ_C4;
export const A3_HZ = 220.0;

/* ============================================================================
 * 1. REAL MODAL PARTIAL SPECTRA (Used for both Light lighting & Additive Audio)
 * ========================================================================== */

export const SPECTRA: Record<SpectrumId, SpectrumProfile> = {
  harmonic: {
    id: 'harmonic',
    name: 'Harmonic',
    short: 'Harmonic',
    description: 'String / air column integer overtones (1/m decay)',
    multipliers: [1, 2, 3, 4, 5, 6],
    amps: [1, 1 / 2, 1 / 3, 1 / 4, 1 / 5, 1 / 6],
    decayBias: 1.0,
    marker: 'dot',
  },
  wood: {
    id: 'wood',
    name: 'Wood Bar',
    short: 'Wood Bar',
    description:
      'Stiff free-free bar inharmonic modes [1, 2.756, 5.404, 8.933] with fast upper damping',
    multipliers: [1, 2.756, 5.404, 8.933],
    amps: [1, 0.45, 0.2, 0.08],
    decayBias: 0.45,
    marker: 'square',
  },
  metallic: {
    id: 'metallic',
    name: 'Metallic Plate',
    short: 'Metallic',
    description:
      '2D circular plate / bell Bessel modes [1, 1.59, 2.14, 2.30, 2.65, 2.92] with long shimmer',
    multipliers: [1, 1.59, 2.14, 2.3, 2.65, 2.92],
    amps: [1, 0.8, 0.7, 0.6, 0.5, 0.4],
    decayBias: 1.65,
    marker: 'diamond',
  },
  pure: {
    id: 'pure',
    name: 'Pure Sine',
    short: 'Pure Sine',
    description: 'Single pure sinusoidal partial (for Pure Partial Clouds where harmony = timbre)',
    multipliers: [1],
    amps: [1],
    decayBias: 1.15,
    marker: 'circle',
  },
};

export const SPECTRUM_LIST: SpectrumProfile[] = Object.values(SPECTRA);

function isSpectrumId(id: string | undefined): id is SpectrumId {
  return id === 'harmonic' || id === 'wood' || id === 'metallic' || id === 'pure';
}

/* ============================================================================
 * 2. EXACT INTEGER / RATIONAL & CONTINUOUS CENTS UTILITIES
 * ========================================================================== */

export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

export function lcm(a: number, b: number): number {
  const x = Math.abs(Math.round(a)) || 1;
  const y = Math.abs(Math.round(b)) || 1;
  return Math.round((x / gcd(x, y)) * y);
}

export function gcdList(arr: readonly number[]): number {
  if (!arr.length) {
    return 1;
  }
  return arr.reduce((acc, v) => gcd(acc, v), Math.abs(Math.round(arr[0])) || 1);
}

export function lcmList(arr: readonly number[]): number {
  if (!arr.length) {
    return 1;
  }
  return arr.reduce((acc, v) => lcm(acc, v), 1);
}

export function simplifyFraction(num: number, den = 1): Fraction {
  const n = Math.round(Number(num) || 1);
  const d = Math.round(Number(den) || 1);
  if (d === 0) {
    return { num: 1, den: 1 };
  }
  const s = n < 0 !== d < 0 ? -1 : 1;
  const an = Math.abs(n);
  const ad = Math.abs(d);
  const g = gcd(an, ad);
  return { num: s * (an / g), den: ad / g };
}

export function octaveReduceValue(val: number): number {
  let v = Math.abs(Number(val) || 1);
  if (v <= 0) {
    return 1;
  }
  while (v >= 2) {
    v /= 2;
  }
  while (v < 1) {
    v *= 2;
  }
  return v;
}

export function octaveReduceFraction(num: number, den = 1): Fraction {
  let { num: n, den: d } = simplifyFraction(Math.abs(num) || 1, Math.abs(den) || 1);
  while (n >= d * 2) {
    d *= 2;
  }
  while (n < d) {
    n *= 2;
  }
  return simplifyFraction(n, d);
}

export function valueToCents(val: number): number {
  if (!Number.isFinite(val) || val <= 0) {
    return 0;
  }
  const c = 1200 * Math.log2(val);
  return ((c % 1200) + 1200) % 1200;
}

export function centsDistOctave(f1: number, f2: number): number {
  if (f1 <= 0 || f2 <= 0) {
    return 600;
  }
  const diff = Math.abs(1200 * Math.log2(f1 / f2)) % 1200;
  return Math.min(diff, 1200 - diff);
}

export function centsDistAbs(f1: number, f2: number): number {
  if (f1 <= 0 || f2 <= 0) {
    return 12000;
  }
  return Math.abs(1200 * Math.log2(f1 / f2));
}

export function isSuperparticularFrac(num: number, den: number): boolean {
  const f = simplifyFraction(num, den);
  return f.num > f.den && f.num - f.den === 1;
}

export function parseRatioString(str: string): Fraction {
  const s = String(str || '').trim();
  const m = s.match(/^(\d+)\s*[/:]\s*(\d+)$/);
  if (m) {
    const n = Number(m[1]);
    const d = Number(m[2]);
    if (n > 0 && d > 0) {
      return simplifyFraction(n, d);
    }
  }
  const v = Number(s);
  if (Number.isFinite(v) && v > 0) {
    if (Number.isInteger(v)) {
      return { num: v, den: 1 };
    }
    return simplifyFraction(Math.round(v * 1000), 1000);
  }
  return { num: 1, den: 1 };
}

/* ============================================================================
 * 3. PLOMP-LEVELT CONTINUOUS ROUGHNESS (delegating to shared setharesPair)
 * ========================================================================== */

export function pairRoughness(f1: number, a1: number, f2: number, a2: number): number {
  const fMin = Math.min(f1, f2);
  const fMax = Math.max(f1, f2);
  const df = fMax - fMin;
  if (df < 0.01 || fMin < 15 || a1 <= 0 || a2 <= 0) {
    return 0;
  }
  return Math.max(0, setharesPair(f1, a1, f2, a2));
}

export function computePartialCloudRoughness(partials: readonly ExpandedPartial[]): number {
  let sum = 0;
  const n = partials.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      sum += pairRoughness(partials[i].hz, partials[i].amp, partials[j].hz, partials[j].amp);
    }
  }
  return Math.round(sum * 1000) / 1000;
}

export function voicePartialsClash(
  partialsA: readonly ExpandedPartial[],
  partialsB: readonly ExpandedPartial[]
): number {
  let sum = 0;
  for (let i = 0; i < partialsA.length; i++) {
    const a = partialsA[i];
    for (let j = 0; j < partialsB.length; j++) {
      const b = partialsB[j];
      sum += pairRoughness(a.hz, a.amp, b.hz, b.amp);
    }
  }
  return sum;
}

export function pairToneClash(f1: number, f2: number): number {
  // Pairwise Plomp-Levelt clash between two fundamentals + 4 light harmonic overtones
  let s = 0;
  for (let m = 1; m <= 4; m++) {
    for (let k = 1; k <= 4; k++) {
      s += pairRoughness(f1 * m, 1 / m, f2 * k, 1 / k);
    }
  }
  return s;
}

/* ============================================================================
 * 4. PARTITIONS, SCHILLINGER RESULTANTS & RING-MODULATION
 * ========================================================================== */

export function normalizePartition(parts: readonly number[] | undefined | null): number[] {
  const clean = (Array.isArray(parts) ? parts : [1, 1, 1, 1])
    .map((x) => Math.max(1, Math.round(Number(x) || 1)))
    .filter((x) => x > 0);
  return clean.length ? clean : [1, 1, 1, 1];
}

export function conjugatePartition(parts: readonly number[]): number[] {
  const sorted = normalizePartition(parts)
    .slice()
    .sort((a, b) => b - a);
  const maxCol = sorted[0] || 1;
  const out: number[] = [];
  for (let col = 1; col <= maxCol; col++) {
    let c = 0;
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i] >= col) {
        c++;
      }
    }
    out.push(c);
  }
  return out;
}

export function schillingerResultant(a: number, b: number): SchillingerResultant {
  const ga = Math.max(1, Math.round(Number(a) || 1));
  const gb = Math.max(1, Math.round(Number(b) || 1));
  const g = gcd(ga, gb);
  const ra = ga / g;
  const rb = gb / g;
  if (ra <= 1 || rb <= 1) {
    const n = Math.max(2, Math.min(12, Math.max(ra, rb) || 4));
    return {
      generators: [ra, rb],
      span: n,
      sequence: Array.from({ length: n }, () => 1),
      isPlain: true,
    };
  }
  const span = ra * rb;
  const attacks = new Set([0, span]);
  for (let t = ra; t < span; t += ra) {
    attacks.add(t);
  }
  for (let t = rb; t < span; t += rb) {
    attacks.add(t);
  }
  const sorted = [...attacks].sort((x, y) => x - y);
  const seq: number[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    seq.push(sorted[i + 1] - sorted[i]);
  }
  return {
    generators: [ra, rb],
    span,
    sequence: seq,
    isPlain: false,
  };
}

export function ringModRatios(vA: Fraction, vB: Fraction, openSpread = false): RingModResult {
  const scaleA = openSpread ? 2 : 1;
  const commonDen = vA.den * vB.den;
  const tA = vA.num * scaleA * vB.den;
  const tB = vB.num * vA.den;
  const sum = octaveReduceFraction(tA + tB, commonDen);
  const diffRaw = Math.abs(tA - tB);
  const diff = diffRaw > 0 ? octaveReduceFraction(diffRaw, commonDen) : { num: 1, den: 1 };
  return { sum, diff, cancelled: diffRaw === 0 };
}

/* ============================================================================
 * 5. UNIFIED LEVEL-1 SPECTRAL / SCALE CELL MODEL
 * ========================================================================== */

let cellSeq = 1;
function makeCellId(prefix = 'cell'): string {
  return `${prefix}-${Date.now().toString(36)}-${(cellSeq++).toString(36)}`;
}

/**
 * Expand all actual sounding frequencies across every voice and its modal partials.
 */
export function expandCellPartials(
  cell: Pick<Cell, 'rootHz' | 'timeOctaveShift' | 'voices'>
): ExpandedPartial[] {
  const rootHz = (cell.rootHz || A3_HZ) * 2 ** (cell.timeOctaveShift || 0);
  const partials: ExpandedPartial[] = [];
  (cell.voices || []).forEach((v, vIdx) => {
    const spec = SPECTRA[v.spectrumId] ?? SPECTRA.harmonic;
    const baseHz = rootHz * (v.num / v.den) * 2 ** (v.octave || 0);
    const vGain = v.gain !== undefined ? v.gain : 0.85;
    spec.multipliers.forEach((mult, pIdx) => {
      const hz = baseHz * mult;
      const amp = vGain * (spec.amps[pIdx] ?? 0.1);
      partials.push({
        hz,
        amp,
        mult,
        voiceIdx: vIdx,
        partialIdx: pIdx,
        spectrumId: spec.id,
        centsOct: valueToCents(hz / (cell.rootHz || A3_HZ)),
      });
    });
  });
  partials.sort((a, b) => a.hz - b.hz);
  return partials;
}

/**
 * Compute integer working numbers preserving exact ratios across all voices.
 * If `preserveWorking` is provided (from a Square Move), keeps those exact integers
 * unreduced so subsequent squares stay inside the same constant-sum world.
 */
export function computeWorkingNumbers(
  voices: readonly Fraction[],
  polarity: Polarity = 'otonal',
  preserveWorking: readonly number[] | null = null
): number[] {
  if (
    Array.isArray(preserveWorking) &&
    preserveWorking.length === voices.length &&
    preserveWorking.every((n) => Number.isInteger(n) && n > 0)
  ) {
    return preserveWorking.slice();
  }
  if (polarity === 'utonal') {
    // Utonal cells work on denominators (wave periods)
    const numLcm = lcmList(voices.map((v) => v.num));
    const raw = voices.map((v) => Math.round((v.den * numLcm) / v.num));
    const g = gcdList(raw);
    return raw.map((x) => Math.max(1, Math.round(x / g)));
  }
  const denLcm = lcmList(voices.map((v) => v.den));
  const raw = voices.map((v) => Math.round((v.num * denLcm) / v.den));
  const g = gcdList(raw);
  return raw.map((x) => Math.max(1, Math.round(x / g)));
}

export function formatChordRatioLabel(
  workingNumbers: readonly number[],
  polarity: Polarity = 'otonal'
): string {
  const g = gcdList(workingNumbers);
  const red = workingNumbers.map((x) => Math.round(x / g));
  const body = red.join(':');
  return polarity === 'utonal' ? `1/(${body})` : body;
}

export function estimateVirtualFundamental(
  cell: Pick<Cell, 'rootHz' | 'voices' | 'polarity'>
): number {
  const rootHz = cell.rootHz || A3_HZ;
  if (!cell.voices || !cell.voices.length) {
    return rootHz;
  }
  if (cell.polarity === 'utonal') {
    // Utonal anchor is the upper common overtone
    const nums = cell.voices.map((v) => v.num);
    const l = lcmList(nums);
    return Math.round(rootHz * l * 10) / 10;
  }
  const dens = cell.voices.map((v) => v.den);
  const l = lcmList(dens);
  const vf = rootHz / Math.max(1, l);
  return Math.round(vf * 100) / 100;
}

export function createCell(input: CreateCellInput = {}): Cell {
  const {
    id = null,
    name = '',
    mode = 'klangfarben',
    rootHz = A3_HZ,
    polarity = 'otonal',
    voices = [],
    workingNumbers = null,
    heldIndices = [],
    pulse = [1, 1, 1, 1],
    pulseSource = '4-pulse',
    timeOctaveShift = 0,
    ancestry = null,
  } = input;

  const cleanVoices: Voice[] = voices.map((v: VoiceInput) => {
    const frac = simplifyFraction(v.num || 1, v.den || 1);
    const value = frac.num / frac.den;
    let specId: SpectrumId = 'harmonic';
    if (mode === 'cloud') {
      specId = 'pure';
    } else if (isSpectrumId(v.spectrumId)) {
      specId = v.spectrumId;
    }
    return {
      num: frac.num,
      den: frac.den,
      value,
      cents: Math.round(valueToCents(value) * 100) / 100,
      octave: Number.isFinite(v.octave) ? Math.round(Number(v.octave)) : 0,
      spectrumId: specId,
      gain: v.gain !== undefined ? Math.max(0.1, Math.min(1, Number(v.gain))) : 0.85,
      label: `${frac.num}/${frac.den}`,
    };
  });

  const wNums = computeWorkingNumbers(cleanVoices, polarity, workingNumbers);
  const cleanPulse = normalizePartition(pulse);
  const ratioStr = formatChordRatioLabel(wNums, polarity);
  const validHeld = (heldIndices || []).filter((i) => i >= 0 && i < cleanVoices.length);

  const cell: Cell = {
    id: id || makeCellId(),
    name: name || ratioStr,
    ratioSummary: ratioStr,
    mode,
    rootHz,
    polarity,
    voices: cleanVoices,
    workingNumbers: wNums,
    heldIndices: [...new Set(validHeld)].sort((a, b) => a - b),
    pulse: cleanPulse,
    pulseSource,
    timeOctaveShift: Math.max(-8, Math.min(0, Math.round(timeOctaveShift || 0))),
    ancestry: ancestry as CellAncestry | null,
    roughness: 0,
    virtualFundamentalHz: 0,
    partialCount: 0,
  };

  const partials = expandCellPartials(cell);
  cell.roughness = computePartialCloudRoughness(partials);
  cell.virtualFundamentalHz = estimateVirtualFundamental(cell);
  cell.partialCount = partials.length;
  return cell;
}

/**
 * Build a cell directly from integer ratio list (e.g. [4, 5, 7] or [8, 9, 10, 11, 13, 14]).
 * First number anchors 1/1 unless anchorDen is passed.
 */
export function cellFromIntegers(
  ints: readonly number[],
  opts: CellFromIntegersOptions = {}
): Cell {
  const clean = ints.map((x) => Math.max(1, Math.round(x)));
  const polarity: Polarity = opts.polarity || 'otonal';
  const anchor = opts.anchorDen || clean[0] || 1;
  const spectra = opts.spectra || [];
  const voices: VoiceInput[] = clean.map((n, idx) => {
    const frac = polarity === 'utonal' ? simplifyFraction(anchor, n) : simplifyFraction(n, anchor);
    return {
      num: frac.num,
      den: frac.den,
      octave: opts.octaves ? opts.octaves[idx] || 0 : 0,
      spectrumId: spectra[idx] || opts.defaultSpectrum || 'harmonic',
      gain: opts.gains ? (opts.gains[idx] ?? 0.85) : 0.85,
    };
  });
  return createCell({
    ...opts,
    polarity,
    voices,
    workingNumbers: opts.preserveWorking ? clean : null,
  });
}

/**
 * 6 Curated Starter Cells — including the exact "One Round" 4:5:7 starter first.
 */
export function createStarterInventory(): Cell[] {
  return [
    // 0. Exact "One Round" specimen: 4:5:7, lowest metallic, upper two harmonic, steady 4-attack pulse
    cellFromIntegers([4, 5, 7], {
      id: 'starter-457',
      name: '4:5:7 (One Round Seed)',
      mode: 'klangfarben',
      rootHz: 220,
      spectra: ['metallic', 'harmonic', 'harmonic'],
      pulse: [1, 1, 1, 1],
      pulseSource: '4-attack steady',
    }),
    // 1. Acoustic Mystic Core (8:9:10:11:13:14)
    cellFromIntegers([8, 9, 10, 11, 13, 14], {
      id: 'starter-mystic',
      name: 'Mystic Core 8:9:10:11:13:14',
      mode: 'klangfarben',
      rootHz: 220,
      spectra: ['harmonic', 'wood', 'harmonic', 'metallic', 'harmonic', 'pure'],
      pulse: [3, 2, 1, 3, 1, 2, 3],
      pulseSource: '5÷3 Schillinger',
    }),
    // 2. Radulescu Pure Partial Cloud (4:5:7:11:17)
    cellFromIntegers([4, 5, 7, 11, 17], {
      id: 'starter-plasma',
      name: 'Sound-Plasma 4:5:7:11:17',
      mode: 'cloud',
      rootHz: 196,
      defaultSpectrum: 'pure',
      pulse: [4, 1, 3, 2, 2, 3, 1, 4],
      pulseSource: '5÷4 Schillinger',
    }),
    // 3. Utonal Subharmonic Mirror 1/(9:11:13:15:16)
    cellFromIntegers([9, 11, 13, 15, 16], {
      id: 'starter-utonal',
      name: 'Utonal Mirror 1/(9:11:13:15:16)',
      mode: 'klangfarben',
      polarity: 'utonal',
      anchorDen: 16,
      rootHz: 220,
      spectra: ['wood', 'harmonic', 'metallic', 'harmonic', 'wood'],
      pulse: [3, 1, 2, 2, 1, 3],
      pulseSource: '4÷3 Schillinger',
    }),
    // 4. Lo Shu Just Triad (4:5:6)
    cellFromIntegers([4, 5, 6], {
      id: 'starter-456',
      name: '4:5:6 (Lo Shu Seed)',
      mode: 'unified',
      rootHz: 220,
      defaultSpectrum: 'harmonic',
      pulse: [2, 1, 1, 2],
      pulseSource: '3÷2 Schillinger',
    }),
    // 5. Septimal Undecimal Trio (6:7:11)
    cellFromIntegers([6, 7, 11], {
      id: 'starter-6711',
      name: '6:7:11 (Septimal-11)',
      mode: 'klangfarben',
      rootHz: 220,
      spectra: ['wood', 'metallic', 'harmonic'],
      pulse: [3, 2, 2, 3],
      pulseSource: '5÷2',
    }),
  ];
}
