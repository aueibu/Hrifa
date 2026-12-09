import {
  QUANTUM_THIRTYSECOND,
  decomposeDuration,
  isSingleDuration,
  measureLengthQuarters,
  validateTimeSignature,
} from './rhythmSpelling';
import {
  RAT_ZERO,
  rat,
  ratAdd,
  ratCmp,
  ratDiv,
  ratEq,
  ratMul,
  ratSub,
  ratToNumber,
  type NotationRational,
  type NoteDurationSpec,
  type ScoreTupletSpec,
  type TimeSignature,
} from './types';

export const MAX_TUPLET_ACTUAL = 15;
const MAX_TUPLET_LCM = MAX_TUPLET_ACTUAL * 8;
export const TUPLET_GATE_MIN_RATIO = 0.85;
export const TUPLET_GATE_MAX_RATIO = 1.25;

export interface TupletCandidateEvent {
  readonly id: string;
  readonly localOnset: NotationRational;
  readonly duration: NotationRational;
}

export interface TupletSlice<T extends TupletCandidateEvent = TupletCandidateEvent> {
  readonly kind: 'event' | 'rest';
  readonly event?: T;
  readonly localOnset: NotationRational;
  readonly duration: NotationRational;
  readonly durationSpec: NoteDurationSpec;
  readonly tieStart: boolean;
  readonly tieStop: boolean;
  readonly tuplet: ScoreTupletSpec;
}

export interface DetectedTupletGroup<T extends TupletCandidateEvent = TupletCandidateEvent> {
  readonly windowStart: NotationRational;
  readonly windowEnd: NotationRational;
  readonly spec: ScoreTupletSpec;
  readonly slices: readonly TupletSlice<T>[];
  readonly consumedEvents: readonly T[];
}

export interface TupletDetectionResult<T extends TupletCandidateEvent = TupletCandidateEvent> {
  readonly groups: readonly DetectedTupletGroup<T>[];
  readonly remainingEvents: readonly T[];
}

interface TimeRange {
  readonly start: NotationRational;
  readonly end: NotationRational;
}

interface CandidateWindow {
  readonly start: NotationRational;
  readonly end: NotationRational;
  readonly isCompound: boolean;
  readonly subMidpoint?: NotationRational;
  readonly isBeatOrLarger: boolean;
}

function gcdInt(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) {
    return 1;
  }
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0 ? 1 : x;
}

function lcmIntCapped(a: number, b: number, cap = MAX_TUPLET_LCM): number {
  if (a === 0 || b === 0) {
    return 0;
  }
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a > cap || b > cap) {
    return cap + 1;
  }
  const reduced = a / gcdInt(a, b);
  if (reduced > cap / b) {
    return cap + 1;
  }
  return reduced * b;
}

function splitPow2AndOdd(n: number): { readonly pow2: number; readonly odd: number } {
  let pow2 = 1;
  let rem = Math.abs(n);
  if (rem === 0) {
    return { pow2: 1, odd: 1 };
  }
  while (rem % 2 === 0) {
    pow2 *= 2;
    rem /= 2;
  }
  return { pow2, odd: rem };
}

function largestPow2LessThan(n: number): number {
  let p = 1;
  while (p * 2 < n) {
    p *= 2;
  }
  return p;
}

function largestCompoundNormalLessThan(n: number): number {
  let p = 3;
  while (p * 2 < n) {
    p *= 2;
  }
  return p < n ? p : 1;
}

function isMultipleOfQuantum(value: NotationRational, quantum: NotationRational): boolean {
  return (
    BigInt(value.num) * BigInt(quantum.den) >= 0n &&
    (BigInt(value.num) * BigInt(quantum.den)) % (BigInt(value.den) * BigInt(quantum.num)) === 0n
  );
}

function isCompoundTriple(ts: TimeSignature): boolean {
  return ts.denominator === 8 && ts.numerator % 3 === 0;
}

function beatStepFor(ts: TimeSignature): NotationRational {
  return isCompoundTriple(ts) ? rat(3, 2) : rat(4, ts.denominator);
}

function primaryBoundariesFor(ts: TimeSignature): readonly NotationRational[] {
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
  return [];
}

function crossesAnyBoundary(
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

function buildCandidateWindows(ts: TimeSignature): readonly CandidateWindow[] {
  const barLen = measureLengthQuarters(ts);
  const beat = beatStepFor(ts);
  const primaries = primaryBoundariesFor(ts);
  const windows: CandidateWindow[] = [];
  const seen = new Set<string>();

  const pushWindow = (
    start: NotationRational,
    end: NotationRational,
    isCompound: boolean,
    isBeatOrLarger: boolean,
    subMidpoint?: NotationRational
  ) => {
    const key = `${start.num}/${start.den}-${end.num}/${end.den}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    windows.push({ start, end, isCompound, isBeatOrLarger, subMidpoint });
  };

  if (isCompoundTriple(ts)) {
    // Compound beats (3/2 q) then eighth-note sub-beats (1/2 q)
    for (let cursor = RAT_ZERO; ratCmp(cursor, barLen) < 0; cursor = ratAdd(cursor, beat)) {
      const end = ratAdd(cursor, beat);
      if (ratCmp(end, barLen) <= 0) {
        pushWindow(cursor, end, true, true);
      }
    }
    const subSpan = rat(1, 2);
    for (let cursor = RAT_ZERO; ratCmp(cursor, barLen) < 0; cursor = ratAdd(cursor, subSpan)) {
      const end = ratAdd(cursor, subSpan);
      if (ratCmp(end, barLen) <= 0) {
        pushWindow(cursor, end, false, false);
      }
    }
    return windows;
  }

  // Whole-bar window (e.g. 4 q in 4/4 for half-note triplets)
  const fourBeats = ratMul(beat, rat(4));
  if (ratEq(barLen, fourBeats)) {
    pushWindow(RAT_ZERO, barLen, false, true, rat(barLen.num, barLen.den * 2));
  }

  // Double-beat windows (e.g. 2 q half-bar in 4/4, 2/4, 3/4, 5/4)
  const twoBeats = ratMul(beat, rat(2));
  if (ratCmp(twoBeats, barLen) <= 0) {
    for (
      let cursor = RAT_ZERO;
      ratCmp(ratAdd(cursor, twoBeats), barLen) <= 0;
      cursor = ratAdd(cursor, beat)
    ) {
      const end = ratAdd(cursor, twoBeats);
      if (!crossesAnyBoundary(cursor, end, primaries)) {
        pushWindow(cursor, end, false, true, ratAdd(cursor, beat));
      }
    }
  }

  // Single-beat windows
  for (let cursor = RAT_ZERO; ratCmp(cursor, barLen) < 0; cursor = ratAdd(cursor, beat)) {
    const end = ratAdd(cursor, beat);
    if (ratCmp(end, barLen) <= 0) {
      const halfBeat = rat(beat.num, beat.den * 2);
      pushWindow(cursor, end, false, true, ratAdd(cursor, halfBeat));
    }
  }

  // Half-beat windows (e.g. 1/2 q for 16th-note triplets)
  const halfBeat = rat(beat.num, beat.den * 2);
  if (ratCmp(halfBeat, rat(1, 2)) >= 0) {
    for (let cursor = RAT_ZERO; ratCmp(cursor, barLen) < 0; cursor = ratAdd(cursor, halfBeat)) {
      const end = ratAdd(cursor, halfBeat);
      if (ratCmp(end, barLen) <= 0) {
        const quarterBeat = rat(halfBeat.num, halfBeat.den * 2);
        pushWindow(cursor, end, false, false, ratAdd(cursor, quarterBeat));
      }
    }
  }

  // Quarter-beat windows (e.g. 1/4 q for 32nd-note triplets)
  const quarterBeat = rat(beat.num, beat.den * 4);
  if (ratCmp(quarterBeat, rat(1, 4)) >= 0) {
    for (let cursor = RAT_ZERO; ratCmp(cursor, barLen) < 0; cursor = ratAdd(cursor, quarterBeat)) {
      const end = ratAdd(cursor, quarterBeat);
      if (ratCmp(end, barLen) <= 0) {
        pushWindow(cursor, end, false, false);
      }
    }
  }

  return windows;
}

function isWithinGateWindow(raw: NotationRational, target: NotationRational): boolean {
  if (ratCmp(target, RAT_ZERO) <= 0 || ratCmp(raw, RAT_ZERO) <= 0) {
    return false;
  }
  const ratio = ratToNumber(raw) / ratToNumber(target);
  return ratio >= TUPLET_GATE_MIN_RATIO && ratio <= TUPLET_GATE_MAX_RATIO;
}

function snapDurationForWindow(
  rawDuration: NotationRational,
  nextBoundary: NotationRational,
  onsetLcmDen: number,
  wSpan: NotationRational
): NotationRational {
  const relRaw = ratDiv(rawDuration, wSpan);
  const rawOdd = splitPow2AndOdd(relRaw.den).odd;
  const onsetOdd = splitPow2AndOdd(onsetLcmDen).odd;

  // Keep already-clean exact durations whose denominator already matches the window's odd grid.
  if (
    rawOdd <= MAX_TUPLET_ACTUAL &&
    relRaw.den <= MAX_TUPLET_ACTUAL &&
    (rawOdd === 1 || onsetOdd === 1 || rawOdd === onsetOdd)
  ) {
    return rawDuration;
  }

  // Try snapping gated note (e.g. 90%–95%) against the available inter-onset / window-end slot.
  if (isWithinGateWindow(rawDuration, nextBoundary)) {
    const relSlot = ratDiv(nextBoundary, wSpan);
    if (splitPow2AndOdd(relSlot.den).odd <= MAX_TUPLET_ACTUAL && relSlot.den <= MAX_TUPLET_ACTUAL) {
      return nextBoundary;
    }
  }

  // Otherwise try snapping to an integer multiple of the window's onset grid unit.
  if (onsetOdd >= 3 && onsetOdd <= MAX_TUPLET_ACTUAL && onsetLcmDen <= MAX_TUPLET_ACTUAL) {
    const unit = ratDiv(wSpan, rat(onsetLcmDen));
    const units = Math.max(1, Math.round(ratToNumber(rawDuration) / ratToNumber(unit)));
    const candidate = ratMul(unit, rat(units));
    if (ratCmp(candidate, nextBoundary) <= 0 && isWithinGateWindow(rawDuration, candidate)) {
      return candidate;
    }
  }

  return rawDuration;
}

function computeWindowOddFactor(
  events: readonly { readonly localOnset: NotationRational; readonly duration: NotationRational }[],
  start: NotationRational,
  end: NotationRational
): { readonly lcmDen: number; readonly pow2: number; readonly odd: number } {
  const span = ratSub(end, start);
  let lcmDen = 1;
  for (const ev of events) {
    const relOnset = ratDiv(ratSub(ev.localOnset, start), span);
    const relDur = ratDiv(ev.duration, span);
    lcmDen = lcmIntCapped(lcmDen, relOnset.den);
    lcmDen = lcmIntCapped(lcmDen, relDur.den);
    if (lcmDen > MAX_TUPLET_LCM) {
      return { lcmDen, pow2: 1, odd: lcmDen };
    }
  }
  const split = splitPow2AndOdd(lcmDen);
  return { lcmDen, pow2: split.pow2, odd: split.odd };
}

function shouldDeferToSubWindows(
  window: CandidateWindow,
  resolvedEvents: readonly {
    readonly localOnset: NotationRational;
    readonly duration: NotationRational;
  }[],
  pow2: number
): boolean {
  const mid = window.subMidpoint;
  if (!mid) {
    return false;
  }

  // If any event crosses the midpoint, a sub-window cannot contain it.
  for (const ev of resolvedEvents) {
    const evEnd = ratAdd(ev.localOnset, ev.duration);
    if (ratCmp(ev.localOnset, mid) < 0 && ratCmp(mid, evEnd) < 0) {
      return false;
    }
  }

  const leftEvents = resolvedEvents.filter((ev) => ratCmp(ev.localOnset, mid) < 0);
  const rightEvents = resolvedEvents.filter((ev) => ratCmp(ev.localOnset, mid) >= 0);

  const leftOdd =
    leftEvents.length > 0 ? computeWindowOddFactor(leftEvents, window.start, mid).odd : 1;
  const rightOdd =
    rightEvents.length > 0 ? computeWindowOddFactor(rightEvents, mid, window.end).odd : 1;

  // Never swallow a binary half + tuplet half into a coarse tuplet spanning both halves.
  if (leftOdd === 1 || rightOdd === 1) {
    return true;
  }

  // For multi-beat windows (e.g. 2 q or 4 q), never merge two separate beat-level triplets into 6:4.
  if (window.isBeatOrLarger && ratCmp(ratSub(window.end, window.start), rat(2)) >= 0 && pow2 > 1) {
    return true;
  }

  return false;
}

function buildTupletSlices<T extends TupletCandidateEvent>(
  resolvedEvents: readonly {
    readonly event: T;
    readonly localOnset: NotationRational;
    readonly duration: NotationRational;
  }[],
  wStart: NotationRational,
  wEnd: NotationRational,
  spec: ScoreTupletSpec
): readonly TupletSlice<T>[] {
  const slices: TupletSlice<T>[] = [];
  const scaleToWritten = rat(spec.actual, spec.normal);
  const scaleToSounding = rat(spec.normal, spec.actual);

  const pushRestGap = (gapStart: NotationRational, gapEnd: NotationRational) => {
    const gapSounding = ratSub(gapEnd, gapStart);
    if (ratCmp(gapSounding, RAT_ZERO) <= 0) {
      return;
    }
    const gapWritten = ratMul(gapSounding, scaleToWritten);
    const singleSpec = isSingleDuration(gapWritten);
    if (singleSpec) {
      slices.push({
        kind: 'rest',
        localOnset: gapStart,
        duration: gapSounding,
        durationSpec: singleSpec,
        tieStart: false,
        tieStop: false,
        tuplet: spec,
      });
      return;
    }
    const parts = decomposeDuration(gapWritten);
    let cursor = gapStart;
    for (const part of parts) {
      const partSounding = ratMul(part.quarters, scaleToSounding);
      slices.push({
        kind: 'rest',
        localOnset: cursor,
        duration: partSounding,
        durationSpec: part.spec,
        tieStart: false,
        tieStop: false,
        tuplet: spec,
      });
      cursor = ratAdd(cursor, partSounding);
    }
  };

  let cursor = wStart;
  for (const item of resolvedEvents) {
    if (ratCmp(cursor, item.localOnset) < 0) {
      pushRestGap(cursor, item.localOnset);
    }

    const writtenDur = ratMul(item.duration, scaleToWritten);
    const singleSpec = isSingleDuration(writtenDur);
    if (singleSpec) {
      slices.push({
        kind: 'event',
        event: item.event,
        localOnset: item.localOnset,
        duration: item.duration,
        durationSpec: singleSpec,
        tieStart: false,
        tieStop: false,
        tuplet: spec,
      });
    } else {
      const parts = decomposeDuration(writtenDur);
      let partCursor = item.localOnset;
      for (let i = 0; i < parts.length; i += 1) {
        const part = parts[i];
        const partSounding = ratMul(part.quarters, scaleToSounding);
        slices.push({
          kind: 'event',
          event: item.event,
          localOnset: partCursor,
          duration: partSounding,
          durationSpec: part.spec,
          tieStart: i < parts.length - 1,
          tieStop: i > 0,
          tuplet: spec,
        });
        partCursor = ratAdd(partCursor, partSounding);
      }
    }

    cursor = ratAdd(item.localOnset, item.duration);
  }

  if (ratCmp(cursor, wEnd) < 0) {
    pushRestGap(cursor, wEnd);
  }

  return slices;
}

/**
 * Detects exact-rational single-level tuplets (`3 <= actual <= 15`) within metric windows of a
 * measure for a single non-overlapping stream/lane. Handles 95%-gated Rhythm-track durations and
 * emits tuplet rests for internal gaps. Irregular/jittered denominators (`> 15`) are left
 * untouched so callers fall back cleanly to binary 32nd quantization.
 */
export function detectTupletsInMeasure<T extends TupletCandidateEvent>(
  events: readonly T[],
  measureIndex: number,
  timeSignature: TimeSignature,
  streamKey = 'v0'
): TupletDetectionResult<T> {
  validateTimeSignature(timeSignature);
  if (events.length === 0) {
    return { groups: [], remainingEvents: [] };
  }

  const barLen = measureLengthQuarters(timeSignature);
  const sorted = [...events].sort((a, b) => ratCmp(a.localOnset, b.localOnset));
  const candidateWindows = buildCandidateWindows(timeSignature);

  const acceptedRanges: TimeRange[] = [];
  const consumedIds = new Set<string>();
  const groups: DetectedTupletGroup<T>[] = [];
  let tupletSeq = 0;

  for (const window of candidateWindows) {
    if (
      acceptedRanges.some(
        (range) => ratCmp(range.start, window.end) < 0 && ratCmp(window.start, range.end) < 0
      )
    ) {
      continue;
    }

    if (ratCmp(window.end, barLen) > 0) {
      continue;
    }

    const overlapping = sorted.filter((ev) => {
      if (consumedIds.has(ev.id)) {
        return false;
      }
      const evEnd = ratAdd(ev.localOnset, ev.duration);
      return ratCmp(evEnd, window.start) > 0 && ratCmp(ev.localOnset, window.end) < 0;
    });

    if (overlapping.length === 0) {
      continue;
    }

    // All overlapping events must stay strictly inside [window.start, window.end).
    let crossesOutside = false;
    for (const ev of overlapping) {
      const evEnd = ratAdd(ev.localOnset, ev.duration);
      if (ratCmp(ev.localOnset, window.start) < 0 || ratCmp(evEnd, window.end) > 0) {
        crossesOutside = true;
        break;
      }
    }
    if (crossesOutside) {
      continue;
    }

    const wSpan = ratSub(window.end, window.start);
    let onsetLcmDen = 1;
    let onsetTooFine = false;
    for (const ev of overlapping) {
      const relOnset = ratDiv(ratSub(ev.localOnset, window.start), wSpan);
      if (relOnset.den > MAX_TUPLET_ACTUAL) {
        onsetTooFine = true;
        break;
      }
      onsetLcmDen = lcmIntCapped(onsetLcmDen, relOnset.den, MAX_TUPLET_ACTUAL);
      if (onsetLcmDen > MAX_TUPLET_ACTUAL) {
        onsetTooFine = true;
        break;
      }
    }
    if (onsetTooFine) {
      continue;
    }

    // Snap 95%-gated durations within the window before testing the denominator LCM.
    const resolvedEvents: {
      readonly event: T;
      readonly localOnset: NotationRational;
      readonly duration: NotationRational;
    }[] = [];
    let overlapConflict = false;
    for (let i = 0; i < overlapping.length; i += 1) {
      const ev = overlapping[i];
      const nextBoundary =
        i + 1 < overlapping.length
          ? ratSub(overlapping[i + 1].localOnset, ev.localOnset)
          : ratSub(window.end, ev.localOnset);

      if (ratCmp(nextBoundary, RAT_ZERO) <= 0) {
        overlapConflict = true;
        break;
      }

      const snappedDur = snapDurationForWindow(ev.duration, nextBoundary, onsetLcmDen, wSpan);
      const snappedEnd = ratAdd(ev.localOnset, snappedDur);
      const maxEnd = i + 1 < overlapping.length ? overlapping[i + 1].localOnset : window.end;
      if (ratCmp(snappedEnd, maxEnd) > 0) {
        overlapConflict = true;
        break;
      }

      resolvedEvents.push({
        event: ev,
        localOnset: ev.localOnset,
        duration: snappedDur,
      });
    }
    if (overlapConflict) {
      continue;
    }

    const { lcmDen, pow2, odd } = computeWindowOddFactor(resolvedEvents, window.start, window.end);
    if (odd < 3 || odd > MAX_TUPLET_ACTUAL || lcmDen > MAX_TUPLET_ACTUAL) {
      continue;
    }

    if (shouldDeferToSubWindows(window, resolvedEvents, pow2)) {
      continue;
    }

    const actual = lcmDen;
    const normal = window.isCompound
      ? largestCompoundNormalLessThan(actual)
      : largestPow2LessThan(actual);
    if (normal <= 0 || normal >= actual) {
      continue;
    }

    const unitQuarters = ratDiv(wSpan, rat(normal));
    if (
      ratCmp(unitQuarters, QUANTUM_THIRTYSECOND) < 0 ||
      !isMultipleOfQuantum(unitQuarters, QUANTUM_THIRTYSECOND)
    ) {
      continue;
    }

    const spec: ScoreTupletSpec = {
      id: `m${measureIndex}-${streamKey}-t${tupletSeq}`,
      actual,
      normal,
      unitQuarters,
      bracketed: true,
    };
    tupletSeq += 1;

    const slices = buildTupletSlices(resolvedEvents, window.start, window.end, spec);
    groups.push({
      windowStart: window.start,
      windowEnd: window.end,
      spec,
      slices,
      consumedEvents: overlapping,
    });

    acceptedRanges.push({ start: window.start, end: window.end });
    for (const ev of overlapping) {
      consumedIds.add(ev.id);
    }
  }

  groups.sort((a, b) => ratCmp(a.windowStart, b.windowStart));
  const remainingEvents = sorted.filter((ev) => !consumedIds.has(ev.id));

  return { groups, remainingEvents };
}
