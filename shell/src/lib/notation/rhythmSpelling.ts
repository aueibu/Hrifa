import {
  RAT_ZERO,
  rat,
  ratAdd,
  ratCmp,
  ratEq,
  ratMax,
  ratMin,
  ratSub,
  ratToNumber,
  type MeterChange,
  type NoteDurationKind,
  type NoteDurationSpec,
  type NotationRational,
  type TimeSignature,
} from './types';

export const DEFAULT_TIME_SIGNATURE: TimeSignature = { numerator: 4, denominator: 4 };
export const QUANTUM_THIRTYSECOND: NotationRational = rat(1, 8);
export const STACCATO_SHORTHAND_MAX_INTER_ONSET: NotationRational = rat(2);
export const STACCATO_SHORTHAND_MAX_DURATION: NotationRational = rat(1);
export const STACCATO_SHORTHAND_MAX_RATIO = 0.55;

interface DurationEntry {
  readonly quarters: NotationRational;
  readonly spec: NoteDurationSpec;
}

const DURATION_ENTRIES: readonly DurationEntry[] = [
  { quarters: rat(6), spec: { kind: 'whole', dots: 1 } },
  { quarters: rat(4), spec: { kind: 'whole', dots: 0 } },
  { quarters: rat(7, 2), spec: { kind: 'half', dots: 2 } },
  { quarters: rat(3), spec: { kind: 'half', dots: 1 } },
  { quarters: rat(2), spec: { kind: 'half', dots: 0 } },
  { quarters: rat(7, 4), spec: { kind: 'quarter', dots: 2 } },
  { quarters: rat(3, 2), spec: { kind: 'quarter', dots: 1 } },
  { quarters: rat(1), spec: { kind: 'quarter', dots: 0 } },
  { quarters: rat(7, 8), spec: { kind: 'eighth', dots: 2 } },
  { quarters: rat(3, 4), spec: { kind: 'eighth', dots: 1 } },
  { quarters: rat(1, 2), spec: { kind: 'eighth', dots: 0 } },
  { quarters: rat(7, 16), spec: { kind: 'sixteenth', dots: 2 } },
  { quarters: rat(3, 8), spec: { kind: 'sixteenth', dots: 1 } },
  { quarters: rat(1, 4), spec: { kind: 'sixteenth', dots: 0 } },
  { quarters: rat(7, 32), spec: { kind: 'thirtysecond', dots: 2 } },
  { quarters: rat(3, 16), spec: { kind: 'thirtysecond', dots: 1 } },
  { quarters: rat(1, 8), spec: { kind: 'thirtysecond', dots: 0 } },
];

const SNAP_CANDIDATES: readonly NotationRational[] = [
  rat(1, 8),
  rat(3, 16),
  rat(1, 4),
  rat(3, 8),
  rat(1, 2),
  rat(3, 4),
  rat(1),
  rat(5, 4),
  rat(3, 2),
  rat(7, 4),
  rat(2),
  rat(5, 2),
  rat(3),
  rat(7, 2),
  rat(4),
  rat(6),
];

function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0;
}

/** Validates that a time signature has a positive integer numerator and power-of-two denominator. */
export function validateTimeSignature(ts: TimeSignature): void {
  if (!Number.isInteger(ts.numerator) || ts.numerator <= 0) {
    throw new RangeError(`Invalid time signature numerator: ${String(ts.numerator)}`);
  }
  if (!isPowerOfTwo(ts.denominator)) {
    throw new RangeError(`Invalid time signature denominator: ${String(ts.denominator)}`);
  }
}

/** Quantizes a non-negative quarter-beat value to the nearest 32nd-note (`1/8 q`) grid unit. */
export function quantizeQuarterTo32nd(value: NotationRational): NotationRational {
  const units = Math.round((value.num * 8) / value.den);
  return rat(Math.max(0, units), 8);
}

/** Quantizes a positive duration to the 32nd-note (`1/8 q`) grid, clamped to at least `1/8 q`. */
export function quantizeDurationTo32nd(duration: NotationRational): NotationRational {
  const units = Math.max(1, Math.round((duration.num * 8) / duration.den));
  return rat(units, 8);
}

export function durationSpecToQuarters(spec: NoteDurationSpec): NotationRational {
  const baseMap: Record<NoteDurationKind, NotationRational> = {
    whole: rat(4),
    half: rat(2),
    quarter: rat(1),
    eighth: rat(1, 2),
    sixteenth: rat(1, 4),
    thirtysecond: rat(1, 8),
  };
  const base = baseMap[spec.kind];
  if (spec.dots === 0) {
    return base;
  }
  if (spec.dots === 1) {
    return rat(base.num * 3, base.den * 2);
  }
  return rat(base.num * 7, base.den * 4);
}

export function isSingleDuration(duration: NotationRational): NoteDurationSpec | null {
  for (const entry of DURATION_ENTRIES) {
    if (ratEq(entry.quarters, duration)) {
      return entry.spec;
    }
  }
  return null;
}

/**
 * Decomposes an arbitrary positive rational duration into descending standard note/rest values.
 */
export function decomposeDuration(duration: NotationRational): readonly {
  readonly quarters: NotationRational;
  readonly spec: NoteDurationSpec;
}[] {
  if (ratCmp(duration, RAT_ZERO) <= 0) {
    return [];
  }
  const result: { readonly quarters: NotationRational; readonly spec: NoteDurationSpec }[] = [];
  let remaining = quantizeDurationTo32nd(duration);
  while (ratCmp(remaining, QUANTUM_THIRTYSECOND) >= 0) {
    let matched: DurationEntry | null = null;
    for (const entry of DURATION_ENTRIES) {
      if (ratCmp(entry.quarters, remaining) <= 0) {
        matched = entry;
        break;
      }
    }
    if (!matched) {
      break;
    }
    result.push(matched);
    remaining = ratSub(remaining, matched.quarters);
  }
  if (result.length === 0) {
    result.push({ quarters: QUANTUM_THIRTYSECOND, spec: { kind: 'thirtysecond', dots: 0 } });
  }
  return result;
}

export function measureLengthQuarters(ts: TimeSignature): NotationRational {
  validateTimeSignature(ts);
  return rat(ts.numerator * 4, ts.denominator);
}

export interface MeasureSpan {
  readonly measureIndex: number;
  readonly startQuarter: NotationRational;
  readonly endQuarter: NotationRational;
  readonly timeSignature: TimeSignature;
}

/** Builds a contiguous bar timeline covering at least `totalQuarters` (minimum 1 measure). */
export function buildMeasureGrid(
  totalQuarters: NotationRational,
  meterChanges: readonly MeterChange[] = [],
  defaultTimeSignature: TimeSignature = DEFAULT_TIME_SIGNATURE
): readonly MeasureSpan[] {
  validateTimeSignature(defaultTimeSignature);
  const sortedChanges = [...meterChanges].sort((a, b) => a.barIndex - b.barIndex);
  const changeByBar = new Map<number, TimeSignature>();
  for (const change of sortedChanges) {
    if (!Number.isInteger(change.barIndex) || change.barIndex < 0) {
      throw new RangeError(`Invalid meter change barIndex: ${String(change.barIndex)}`);
    }
    validateTimeSignature(change.timeSignature);
    changeByBar.set(change.barIndex, change.timeSignature);
  }

  const spans: MeasureSpan[] = [];
  let cursor = RAT_ZERO;
  let barIndex = 0;
  let activeTs = changeByBar.get(0) ?? defaultTimeSignature;
  const target =
    ratCmp(totalQuarters, RAT_ZERO) > 0 ? totalQuarters : measureLengthQuarters(activeTs);

  while (ratCmp(cursor, target) < 0 || spans.length === 0) {
    const nextTs = changeByBar.get(barIndex);
    if (nextTs) {
      activeTs = nextTs;
    }
    const barLen = measureLengthQuarters(activeTs);
    const endQuarter = ratAdd(cursor, barLen);
    spans.push({
      measureIndex: barIndex,
      startQuarter: cursor,
      endQuarter,
      timeSignature: activeTs,
    });
    cursor = endQuarter;
    barIndex += 1;
  }

  return spans;
}

function snapToCleanGrid(duration: NotationRational): NotationRational {
  const value = ratToNumber(duration);
  if (value <= 0) {
    return QUANTUM_THIRTYSECOND;
  }
  let best = SNAP_CANDIDATES[0];
  let bestDist = Math.abs(value - ratToNumber(best));
  for (let i = 1; i < SNAP_CANDIDATES.length; i += 1) {
    const cand = SNAP_CANDIDATES[i];
    const dist = Math.abs(value - ratToNumber(cand));
    if (dist < bestDist) {
      bestDist = dist;
      best = cand;
    }
  }
  if (value > 6) {
    const units = Math.max(1, Math.round(value * 4));
    return rat(units, 4);
  }
  return best;
}

/**
 * Shared staccato-shorthand eligibility predicate used across rhythm snapping, voice separation,
 * and expression inference so chord noteheads always agree.
 * Bounded to beat-level slots (`interOnset <= 2 q`, `duration < 1 q`, gate `<= 55%`).
 */
export function canUseStaccatoShorthand(
  duration: NotationRational,
  interOnset?: NotationRational
): boolean {
  if (!interOnset || ratCmp(interOnset, RAT_ZERO) <= 0) {
    return false;
  }
  if (ratCmp(interOnset, STACCATO_SHORTHAND_MAX_INTER_ONSET) > 0) {
    return false;
  }
  if (ratCmp(duration, STACCATO_SHORTHAND_MAX_DURATION) >= 0) {
    return false;
  }
  return ratToNumber(duration) / ratToNumber(interOnset) <= STACCATO_SHORTHAND_MAX_RATIO;
}

export interface SnappedDuration {
  readonly duration: NotationRational;
  readonly staccato: boolean;
}

/**
 * Snaps raw performance/synthesized durations cleanly to standard rhythmic values.
 * Short gates stay literal unless `staccatoShorthand` is enabled and `canUseStaccatoShorthand` holds.
 */
export function snapNoteDuration(
  duration: NotationRational,
  interOnset?: NotationRational,
  opts?: { readonly staccatoShorthand?: boolean }
): SnappedDuration {
  if (ratCmp(duration, RAT_ZERO) <= 0) {
    return { duration: QUANTUM_THIRTYSECOND, staccato: false };
  }

  if (interOnset && ratCmp(interOnset, RAT_ZERO) > 0) {
    const snappedInter = snapToCleanGrid(interOnset);
    if (opts?.staccatoShorthand && canUseStaccatoShorthand(duration, interOnset)) {
      return { duration: snappedInter, staccato: true };
    }
    const ratio = ratToNumber(duration) / ratToNumber(interOnset);
    if (ratio >= 0.85 && ratio <= 1.25) {
      return { duration: snappedInter, staccato: false };
    }
  }

  return { duration: snapToCleanGrid(duration), staccato: false };
}

function isMultipleOf(value: NotationRational, step: NotationRational): boolean {
  return (BigInt(value.num) * BigInt(step.den)) % (BigInt(value.den) * BigInt(step.num)) === 0n;
}

function isCompoundTriple(ts: TimeSignature): boolean {
  return ts.denominator === 8 && ts.numerator % 3 === 0;
}

function beatStepFor(ts: TimeSignature): NotationRational {
  return isCompoundTriple(ts) ? rat(3, 2) : rat(4, ts.denominator);
}

function primaryGroupBoundaries(ts: TimeSignature): readonly NotationRational[] {
  const barLen = measureLengthQuarters(ts);
  if (
    (ts.numerator === 4 && ts.denominator === 4) ||
    (ts.numerator === 2 && ts.denominator === 2)
  ) {
    return [rat(2)];
  }
  if (ts.numerator === 5 && ts.denominator === 4) {
    return [rat(3)];
  }
  if (ts.numerator === 7 && ts.denominator === 4) {
    return [rat(4)];
  }
  if (isCompoundTriple(ts)) {
    const step = rat(3, 2);
    const out: NotationRational[] = [];
    let cursor = step;
    while (ratCmp(cursor, barLen) < 0) {
      out.push(cursor);
      cursor = ratAdd(cursor, step);
    }
    return out;
  }
  return [];
}

function stepBoundaries(
  barLen: NotationRational,
  step: NotationRational
): readonly NotationRational[] {
  const out: NotationRational[] = [];
  let cursor = step;
  while (ratCmp(cursor, barLen) < 0) {
    out.push(cursor);
    cursor = ratAdd(cursor, step);
  }
  return out;
}

function hasBoundaryInside(
  start: NotationRational,
  end: NotationRational,
  boundaries: readonly NotationRational[]
): boolean {
  for (const b of boundaries) {
    if (ratCmp(start, b) < 0 && ratCmp(b, end) < 0) {
      return true;
    }
  }
  return false;
}

function canNoteCrossBoundaries(
  localOnset: NotationRational,
  localEnd: NotationRational,
  ts: TimeSignature
): boolean {
  const dur = ratSub(localEnd, localOnset);
  if (!isSingleDuration(dur)) {
    return false;
  }
  const barLen = measureLengthQuarters(ts);
  const primaries = primaryGroupBoundaries(ts);
  const beatStep = beatStepFor(ts);
  const beats = stepBoundaries(barLen, beatStep);

  if (
    (ts.numerator === 4 && ts.denominator === 4) ||
    (ts.numerator === 2 && ts.denominator === 2)
  ) {
    if (hasBoundaryInside(localOnset, localEnd, primaries)) {
      if (ratEq(localOnset, RAT_ZERO)) {
        return true;
      }
      return ratEq(localOnset, rat(1)) && ratEq(localEnd, barLen);
    }
    return true;
  }

  if (hasBoundaryInside(localOnset, localEnd, primaries)) {
    return ratEq(localOnset, RAT_ZERO) && ratEq(localEnd, barLen);
  }
  if (hasBoundaryInside(localOnset, localEnd, beats)) {
    return isMultipleOf(localOnset, beatStep);
  }
  return true;
}

function orderedNoteSplitCandidates(
  localOnset: NotationRational,
  localEnd: NotationRational,
  ts: TimeSignature
): readonly NotationRational[] {
  const barLen = measureLengthQuarters(ts);
  const beatStep = beatStepFor(ts);
  const halfBeatStep = rat(beatStep.num, beatStep.den * 2);

  const inRange = (b: NotationRational) => ratCmp(localOnset, b) < 0 && ratCmp(b, localEnd) < 0;

  const primaries = primaryGroupBoundaries(ts).filter(inRange);
  const beatsDesc = [...stepBoundaries(barLen, beatStep)].filter(inRange).reverse();
  const halfBeatsDesc = [...stepBoundaries(barLen, halfBeatStep)].filter(inRange).reverse();

  const seen = new Set<string>();
  const out: NotationRational[] = [];
  for (const b of [...primaries, ...beatsDesc, ...halfBeatsDesc]) {
    const key = `${b.num}/${b.den}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(b);
    }
  }
  return out;
}

function splitNoteInBar(
  localOnset: NotationRational,
  localEnd: NotationRational,
  ts: TimeSignature
): readonly { readonly localOnset: NotationRational; readonly duration: NotationRational }[] {
  if (canNoteCrossBoundaries(localOnset, localEnd, ts)) {
    return [{ localOnset, duration: ratSub(localEnd, localOnset) }];
  }

  const candidates = orderedNoteSplitCandidates(localOnset, localEnd, ts);
  for (const boundary of candidates) {
    if (canNoteCrossBoundaries(localOnset, boundary, ts)) {
      return [
        { localOnset, duration: ratSub(boundary, localOnset) },
        ...splitNoteInBar(boundary, localEnd, ts),
      ];
    }
  }

  // Fallback within a single sub-beat: decompose cleanly on 32nd grid
  const parts = decomposeDuration(ratSub(localEnd, localOnset));
  const out: { readonly localOnset: NotationRational; readonly duration: NotationRational }[] = [];
  let cursor = localOnset;
  for (const part of parts) {
    out.push({ localOnset: cursor, duration: part.quarters });
    cursor = ratAdd(cursor, part.quarters);
  }
  return out;
}

export interface RhythmicSlice {
  readonly measureIndex: number;
  readonly onset: NotationRational;
  readonly localOnset: NotationRational;
  readonly duration: NotationRational;
  readonly durationSpec: NoteDurationSpec;
  readonly tieStart: boolean;
  readonly tieStop: boolean;
}

/**
 * Quantizes onset/duration to the 32nd-note (`1/8 q`) grid, then splits across measure
 * boundaries and metric beat/midpoint boundaries into tied `NoteDurationSpec` slices.
 */
export function splitNoteAcrossBarsAndBeats(
  onset: NotationRational,
  duration: NotationRational,
  measureGrid: readonly MeasureSpan[]
): readonly RhythmicSlice[] {
  if (measureGrid.length === 0 || ratCmp(duration, RAT_ZERO) <= 0) {
    return [];
  }

  const qOnset = quantizeQuarterTo32nd(onset);
  const qDuration = quantizeDurationTo32nd(duration);
  const end = ratAdd(qOnset, qDuration);

  const rawSegments: {
    readonly measureIndex: number;
    readonly onset: NotationRational;
    readonly localOnset: NotationRational;
    readonly duration: NotationRational;
    readonly durationSpec: NoteDurationSpec;
  }[] = [];

  for (const bar of measureGrid) {
    const segStart = ratMax(qOnset, bar.startQuarter);
    const segEnd = ratMin(end, bar.endQuarter);
    if (ratCmp(segStart, segEnd) >= 0) {
      continue;
    }

    const localStart = ratSub(segStart, bar.startQuarter);
    const localEnd = ratSub(segEnd, bar.startQuarter);
    const metricSegments = splitNoteInBar(localStart, localEnd, bar.timeSignature);

    for (const seg of metricSegments) {
      const parts = decomposeDuration(seg.duration);
      let partLocalOnset = seg.localOnset;
      for (const part of parts) {
        rawSegments.push({
          measureIndex: bar.measureIndex,
          onset: ratAdd(bar.startQuarter, partLocalOnset),
          localOnset: partLocalOnset,
          duration: part.quarters,
          durationSpec: part.spec,
        });
        partLocalOnset = ratAdd(partLocalOnset, part.quarters);
      }
    }
  }

  return rawSegments.map((seg, index) => ({
    ...seg,
    tieStart: index < rawSegments.length - 1,
    tieStop: index > 0,
  }));
}

export interface RestSlice {
  readonly localOnset: NotationRational;
  readonly duration: NotationRational;
  readonly durationSpec: NoteDurationSpec;
}

function isRestSpanValid(
  start: NotationRational,
  end: NotationRational,
  ts: TimeSignature
): boolean {
  const dur = ratSub(end, start);
  const spec = isSingleDuration(dur);
  if (!spec) {
    return false;
  }
  const barLen = measureLengthQuarters(ts);
  if (ratEq(start, RAT_ZERO) && ratEq(end, barLen)) {
    return true;
  }

  // Never emit whole rest for a partial bar or asymmetric meter like 5/4
  if (spec.kind === 'whole') {
    return false;
  }

  const primaries = primaryGroupBoundaries(ts);
  if (hasBoundaryInside(start, end, primaries)) {
    return false;
  }

  const beatStep = beatStepFor(ts);
  const beats = stepBoundaries(barLen, beatStep);
  if (hasBoundaryInside(start, end, beats)) {
    // Allow clean half-bar rests in 4/4 ([0, 2], [2, 4]) and 2-beat rests in 3/4 ([0, 2], [1, 3])
    if (
      (ts.numerator === 4 && ts.denominator === 4) ||
      (ts.numerator === 2 && ts.denominator === 2)
    ) {
      return (
        (ratEq(start, RAT_ZERO) && ratEq(end, rat(2))) ||
        (ratEq(start, rat(2)) && ratEq(end, rat(4)))
      );
    }
    if (ts.numerator === 3 && ts.denominator === 4) {
      return (
        (ratEq(start, RAT_ZERO) && ratEq(end, rat(2))) ||
        (ratEq(start, rat(1)) && ratEq(end, rat(3)))
      );
    }
    if (ts.numerator === 5 && ts.denominator === 4) {
      return (
        (ratEq(start, RAT_ZERO) && ratEq(end, rat(3))) ||
        (ratEq(start, RAT_ZERO) && ratEq(end, rat(2))) ||
        (ratEq(start, rat(1)) && ratEq(end, rat(3))) ||
        (ratEq(start, rat(3)) && ratEq(end, rat(5)))
      );
    }
    return isMultipleOf(start, beatStep) && isMultipleOf(end, beatStep);
  }

  return true;
}

function splitRestInBar(
  start: NotationRational,
  end: NotationRational,
  ts: TimeSignature
): readonly RestSlice[] {
  const dur = ratSub(end, start);
  const spec = isSingleDuration(dur);
  if (spec && isRestSpanValid(start, end, ts)) {
    return [{ localOnset: start, duration: dur, durationSpec: spec }];
  }

  const barLen = measureLengthQuarters(ts);
  const beatStep = beatStepFor(ts);
  const halfBeatStep = rat(beatStep.num, beatStep.den * 2);
  const inRange = (b: NotationRational) => ratCmp(start, b) < 0 && ratCmp(b, end) < 0;

  // Coarsest metric boundaries first, then beats ascending/descending preferring valid strong prefixes
  const primaries = primaryGroupBoundaries(ts).filter(inRange);
  for (const boundary of primaries) {
    return [...splitRestInBar(start, boundary, ts), ...splitRestInBar(boundary, end, ts)];
  }

  const beats = stepBoundaries(barLen, beatStep).filter(inRange);
  const beatsDesc = [...beats].reverse();
  for (const boundary of beatsDesc) {
    if (isRestSpanValid(start, boundary, ts)) {
      return [...splitRestInBar(start, boundary, ts), ...splitRestInBar(boundary, end, ts)];
    }
  }
  if (beats.length > 0) {
    const boundary = beats[0];
    return [...splitRestInBar(start, boundary, ts), ...splitRestInBar(boundary, end, ts)];
  }

  const halfBeats = stepBoundaries(barLen, halfBeatStep).filter(inRange);
  if (halfBeats.length > 0) {
    const boundary = halfBeats[0];
    return [...splitRestInBar(start, boundary, ts), ...splitRestInBar(boundary, end, ts)];
  }

  const parts = decomposeDuration(dur);
  const out: RestSlice[] = [];
  let cursor = start;
  for (const part of parts) {
    out.push({
      localOnset: cursor,
      duration: part.quarters,
      durationSpec: part.spec,
    });
    cursor = ratAdd(cursor, part.quarters);
  }
  return out;
}

/** Decomposes an intra-measure rest gap into clean metric rest values without crossing forbidden midpoints. */
export function decomposeGapToRests(
  gapStartInBar: NotationRational,
  gapEndInBar: NotationRational,
  timeSignature: TimeSignature
): readonly RestSlice[] {
  validateTimeSignature(timeSignature);
  const qStart = quantizeQuarterTo32nd(gapStartInBar);
  const qEnd = quantizeQuarterTo32nd(gapEndInBar);
  if (ratCmp(qEnd, qStart) <= 0) {
    return [];
  }
  return splitRestInBar(qStart, qEnd, timeSignature);
}
