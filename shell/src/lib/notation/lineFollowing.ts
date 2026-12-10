import { pitchToMidicents } from '../pitch-output/pitch';
import {
  RAT_ZERO,
  ratAdd,
  ratCmp,
  ratEq,
  ratToNumber,
  type NotationNoteInput,
  type NotationRational,
} from './types';

/** Line index: 0 = upper line (voice 0, stems up), 1 = lower line (voice 1, stems down). */
export type LineIndex = 0 | 1;

/** An overhang up to this share of the inter-onset time is legato, not a second line. */
export const LEGATO_OVERHANG_RATIO = 0.25;

interface Span {
  readonly onset: NotationRational;
  readonly end: NotationRational;
}

/**
 * True when `prev` overhangs the start of `next` by legato amounts (same test the lane splitter
 * uses): `prev` ends after `next` starts, within the overhang ratio, and before `next` ends.
 */
export function isLegatoOverhang(prev: Span, next: Span): boolean {
  const inter = ratToNumber(next.onset) - ratToNumber(prev.onset);
  const overhang = ratToNumber(prev.end) - ratToNumber(next.onset);
  return (
    inter > 1e-9 &&
    ratToNumber(prev.end) < ratToNumber(next.end) - 1e-9 &&
    overhang > 0 &&
    overhang <= inter * LEGATO_OVERHANG_RATIO + 1e-9
  );
}

function byOnsetThenPitch(a: NotationNoteInput, b: NotationNoteInput): number {
  const cmp = ratCmp(a.onset, b.onset);
  return cmp !== 0 ? cmp : pitchToMidicents(a.pitch) - pitchToMidicents(b.pitch);
}

/**
 * Rule 1 of the two-line contract: a stream is two-line when at most two notes ever sound at once
 * and, at least once, a note starts or ends while another note of the stream is sounding (the two
 * notes do not share both onset and end). Pure; works on exact rationals.
 */
export function isTwoLineStream(notes: readonly NotationNoteInput[]): boolean {
  const sorted = [...notes].sort(byOnsetThenPitch);
  let active: Span[] = [];
  let separate = false;
  for (const note of sorted) {
    const end = ratAdd(note.onset, note.duration);
    const span = { onset: note.onset, end };
    active = active.filter((a) => ratCmp(a.end, note.onset) > 0 && !isLegatoOverhang(a, span));
    if (active.length >= 2) {
      return false;
    }
    for (const a of active) {
      if (!(ratEq(a.onset, note.onset) && ratEq(a.end, end))) {
        separate = true;
      }
    }
    active.push({ onset: note.onset, end });
  }
  return separate;
}

/**
 * Unison of different durations: look at the first stream note starting at or after the shorter
 * note's end and before the longer one's end. Returns true when it is higher than the unison (the
 * shorter note goes to the upper line), false when lower, `undefined` when there is none, it
 * equals the unison, or the durations are equal (keep the default choice).
 */
function unisonShorterGoesUpper(
  sorted: readonly NotationNoteInput[],
  from: number,
  a: NotationNoteInput,
  b: NotationNoteInput
): boolean | undefined {
  const aEnd = ratAdd(a.onset, a.duration);
  const bEnd = ratAdd(b.onset, b.duration);
  const c = ratCmp(aEnd, bEnd);
  if (c === 0) {
    return undefined;
  }
  const shorterEnd = c < 0 ? aEnd : bEnd;
  const longerEnd = c < 0 ? bEnd : aEnd;
  const unison = pitchToMidicents(a.pitch);
  for (let k = from; k < sorted.length; k += 1) {
    const n = sorted[k];
    if (ratCmp(n.onset, shorterEnd) >= 0 && ratCmp(n.onset, longerEnd) < 0) {
      const p = pitchToMidicents(n.pitch);
      return p === unison ? undefined : p > unison;
    }
  }
  return undefined;
}

/**
 * Rule 2: assigns each note of a two-line stream to the upper (0) or lower (1) line, following each
 * line from note to note. Returns `undefined` when the stream is not two-line.
 * - Two notes starting together: higher to upper, lower to lower (a unison gives one to each).
 * - A note starting alone goes to the line not sounding; if both are free, to the line whose last
 *   pitch is nearest (a line with no pitch yet is infinitely far; a tie goes to upper).
 * - Finally, if line 0's mean pitch is below line 1's, the two labels are swapped for every note
 *   (equal means: no swap), so the upper line is always voice 0.
 */
export function assignTwoLines(
  notes: readonly NotationNoteInput[]
): ReadonlyMap<string, LineIndex> | undefined {
  if (!isTwoLineStream(notes)) {
    return undefined;
  }
  const sorted = [...notes].sort(byOnsetThenPitch);
  const lineOf = new Map<string, LineIndex>();
  const ends: NotationRational[] = [RAT_ZERO, RAT_ZERO];
  const starts: NotationRational[] = [RAT_ZERO, RAT_ZERO];
  const lastPitch: (number | undefined)[] = [undefined, undefined];
  const place = (note: NotationNoteInput, line: LineIndex) => {
    lineOf.set(note.id, line);
    starts[line] = note.onset;
    ends[line] = ratAdd(note.onset, note.duration);
    lastPitch[line] = pitchToMidicents(note.pitch);
  };

  let i = 0;
  while (i < sorted.length) {
    let j = i + 1;
    while (j < sorted.length && ratEq(sorted[j].onset, sorted[i].onset)) {
      j += 1;
    }
    const onset = sorted[i].onset;
    if (j - i >= 2) {
      // Sorted ascending by pitch: first is the lower note.
      let lowerIdx = i;
      let upperIdx = i + 1;
      const a = sorted[i];
      const b = sorted[i + 1];
      if (pitchToMidicents(a.pitch) === pitchToMidicents(b.pitch)) {
        const flip = unisonShorterGoesUpper(sorted, j, a, b);
        if (flip !== undefined) {
          // The shorter note takes the upper line when the stream next rises, else the lower line.
          const aEnd = ratAdd(a.onset, a.duration);
          const bEnd = ratAdd(b.onset, b.duration);
          const shorterIsA = ratCmp(aEnd, bEnd) < 0;
          const shorter = shorterIsA ? i : i + 1;
          const longer = shorterIsA ? i + 1 : i;
          lowerIdx = flip ? longer : shorter;
          upperIdx = flip ? shorter : longer;
        }
      }
      place(sorted[lowerIdx], 1);
      place(sorted[upperIdx], 0);
    } else {
      const note = sorted[i];
      const span = { onset, end: ratAdd(onset, note.duration) };
      const ended = (l: LineIndex) => ratCmp(ends[l], onset) <= 0;
      const free = (l: LineIndex) =>
        ended(l) || isLegatoOverhang({ onset: starts[l], end: ends[l] }, span);
      const free0 = free(0);
      const free1 = free(1);
      let line: LineIndex = 0;
      if (free0 && !free1) {
        line = 0;
      } else if (free1 && !free0) {
        line = 1;
      } else if (free0 && free1 && ended(0) !== ended(1)) {
        // One line truly ended, the other only overhangs by legato: the ended line takes the note.
        line = ended(0) ? 0 : 1;
      } else {
        const p = pitchToMidicents(note.pitch);
        const d0 = lastPitch[0] === undefined ? Infinity : Math.abs(p - lastPitch[0]);
        const d1 = lastPitch[1] === undefined ? Infinity : Math.abs(p - lastPitch[1]);
        line = d1 < d0 ? 1 : 0;
      }
      place(note, line);
    }
    i = j;
  }
  // The first lone note always lands on line 0, so a stream that opens in its lower part would be
  // labeled backwards: if line 0 ends up with the lower mean pitch, swap the labels of every note.
  const sum = [0, 0];
  const count = [0, 0];
  for (const n of notes) {
    const line = lineOf.get(n.id);
    if (line !== undefined) {
      sum[line] += pitchToMidicents(n.pitch);
      count[line] += 1;
    }
  }
  if (count[0] > 0 && count[1] > 0 && sum[0] / count[0] < sum[1] / count[1]) {
    for (const [id, line] of lineOf) {
      lineOf.set(id, line === 0 ? 1 : 0);
    }
  }
  return lineOf;
}

interface LineTaggedLane {
  readonly slices: readonly { readonly streamId: string; readonly line?: LineIndex }[];
}

/** Keys `streamId:line` of the two-line slices a lane (list of chord events) holds. */
export function laneLineKeys(lane: readonly LineTaggedLane[]): Set<string> {
  const keys = new Set<string>();
  for (const event of lane) {
    for (const s of event.slices) {
      if (s.line !== undefined) {
        keys.add(`${s.streamId}:${s.line}`);
      }
    }
  }
  return keys;
}

/** True when `a` holds a line of a two-line stream whose other line `b` holds. */
export function holdsOppositeLines(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  for (const key of a) {
    const at = key.lastIndexOf(':');
    const other = `${key.slice(0, at)}:${key.endsWith(':0') ? 1 : 0}`;
    if (b.has(other)) {
      return true;
    }
  }
  return false;
}
