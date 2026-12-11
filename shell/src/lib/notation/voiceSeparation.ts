import { pitchToMidicents } from '../pitch-output/pitch';
import { inferVoiceExpressions, type NoteExpressionAnnotation } from './expressionInference';
import { createBarAccidentalMemory, spellNoteInMeasure, type KeySpelledNote } from './keySignature';
import {
  assignTwoLines,
  holdsOppositeLines,
  laneLineKeys,
  LEGATO_OVERHANG_RATIO,
  type LineIndex,
} from './lineFollowing';
import {
  canUseStaccatoShorthand,
  decomposeGapToRests,
  quantizeQuarterTo32nd,
  snapNoteDuration,
  splitNoteAcrossBarsAndBeats,
  type MeasureSpan,
  type RhythmicSlice,
} from './rhythmSpelling';
import { detectTupletsInMeasure, type TupletCandidateEvent } from './tupletDetection';
import {
  DEFAULT_ENGRAVE_OPTIONS,
  RAT_ZERO,
  ratAdd,
  ratCmp,
  ratEq,
  ratSub,
  ratToNumber,
  type EngraveOptions,
  type KeySignatureFifths,
  type NotationNoteInput,
  type NotationRational,
  type NoteDurationSpec,
  type ScoreItem,
  type ScoreMeasure,
  type ScoreNote,
  type ScoreTupletSpec,
  type ScoreVoice,
} from './types';

interface PreparedSlice {
  readonly streamId: string;
  readonly sourceNote: NotationNoteInput;
  readonly slice: RhythmicSlice;
  readonly sliceIndex: number;
  readonly totalSlices: number;
  readonly snappedStaccato: boolean;
  readonly expression: NoteExpressionAnnotation | undefined;
  readonly tuplet?: ScoreTupletSpec;
  /** Set only for notes of a two-line stream (`lineFollowing.ts`): 0 = upper, 1 = lower. */
  readonly line?: LineIndex;
}

interface TupletRestEntry {
  readonly line?: LineIndex;
  readonly streamId: string;
  readonly localOnset: NotationRational;
  readonly duration: NotationRational;
  readonly durationSpec: NoteDurationSpec;
  readonly tuplet: ScoreTupletSpec;
}

interface ChordEvent {
  readonly localOnset: NotationRational;
  readonly duration: NotationRational;
  readonly durationSpec: NoteDurationSpec;
  readonly slices: readonly PreparedSlice[];
  readonly tuplet?: ScoreTupletSpec;
  readonly isRest?: boolean;
}

interface RawStreamNoteEntry {
  readonly note: NotationNoteInput;
  readonly candidateDuration: NotationRational;
  readonly candidateStaccato: boolean;
  readonly expression: NoteExpressionAnnotation | undefined;
}

interface RawTupletBucket extends TupletCandidateEvent {
  readonly onset: NotationRational;
  readonly carryTieStop: boolean;
  readonly carryTieStart: boolean;
  readonly entries: readonly RawStreamNoteEntry[];
}

/**
 * Splits a single object's sorted notes into independent monophonic/chordal voice lanes before
 * expression inference and tuplet detection, so simultaneous polyphonic voices inside one object
 * (e.g., 5-against-4 or bass pedal + melody) never corrupt each other's inter-onset intervals or
 * emit bogus cross-voice overlap slurs, while genuine legato overhangs (`<= 25%`) stay in-lane.
 */
export function partitionStreamIntoVoiceLanes(
  exactSorted: readonly NotationNoteInput[]
): readonly (readonly NotationNoteInput[])[] {
  const buckets: {
    readonly onset: NotationRational;
    readonly duration: NotationRational;
    readonly end: NotationRational;
    readonly notes: NotationNoteInput[];
  }[] = [];

  for (const note of exactSorted) {
    let matched = false;
    for (let i = buckets.length - 1; i >= 0; i -= 1) {
      if (!ratEq(buckets[i].onset, note.onset)) {
        break;
      }
      if (ratEq(buckets[i].duration, note.duration)) {
        buckets[i].notes.push(note);
        matched = true;
        break;
      }
    }
    if (!matched) {
      buckets.push({
        onset: note.onset,
        duration: note.duration,
        end: ratAdd(note.onset, note.duration),
        notes: [note],
      });
    }
  }

  const lanes: {
    lastOnset: NotationRational;
    end: NotationRational;
    notes: NotationNoteInput[];
  }[] = [];

  for (const bucket of buckets) {
    // Pass 1: prefer a strictly non-overlapping lane (closest finishing lane first).
    let chosenIdx = -1;
    for (let i = 0; i < lanes.length; i += 1) {
      if (ratCmp(lanes[i].end, bucket.onset) <= 0) {
        if (chosenIdx === -1 || ratCmp(lanes[i].end, lanes[chosenIdx].end) > 0) {
          chosenIdx = i;
        }
      }
    }

    // Pass 2: allow genuine legato overhang (<= 25% of inter-onset, ending before next note ends).
    if (chosenIdx === -1) {
      const bucketOnsetNum = ratToNumber(bucket.onset);
      const bucketEndNum = ratToNumber(bucket.end);
      for (let i = 0; i < lanes.length; i += 1) {
        const lane = lanes[i];
        const laneOnsetNum = ratToNumber(lane.lastOnset);
        const laneEndNum = ratToNumber(lane.end);
        const interOnset = bucketOnsetNum - laneOnsetNum;
        if (interOnset <= 1e-9 || laneEndNum >= bucketEndNum - 1e-9) {
          continue;
        }
        const overhang = laneEndNum - bucketOnsetNum;
        if (overhang > 0 && overhang <= interOnset * LEGATO_OVERHANG_RATIO + 1e-9) {
          chosenIdx = i;
          break;
        }
      }
    }

    if (chosenIdx !== -1) {
      const lane = lanes[chosenIdx];
      lane.notes.push(...bucket.notes);
      lane.lastOnset = bucket.onset;
      if (ratCmp(bucket.end, lane.end) > 0) {
        lane.end = bucket.end;
      }
    } else {
      lanes.push({
        lastOnset: bucket.onset,
        end: bucket.end,
        notes: [...bucket.notes],
      });
    }
  }

  return lanes.map((lane) => lane.notes);
}

function prepareSlicesByMeasure(
  notes: readonly NotationNoteInput[],
  measureGrid: readonly MeasureSpan[],
  opts: EngraveOptions
): {
  readonly slicesByMeasure: ReadonlyMap<number, readonly PreparedSlice[]>;
  readonly tupletRestsByMeasure: ReadonlyMap<number, readonly TupletRestEntry[]>;
} {
  const byStream = new Map<string, NotationNoteInput[]>();
  for (const note of notes) {
    const key = note.sourceObjectId ?? '__default__';
    const existing = byStream.get(key);
    if (existing) {
      existing.push(note);
    } else {
      byStream.set(key, [note]);
    }
  }

  const slicesByMeasure = new Map<number, PreparedSlice[]>();
  const tupletRestsByMeasure = new Map<number, TupletRestEntry[]>();

  // Line of the lane being processed (two-line streams only); stamped on slices and tuplet rests.
  let currentLine: LineIndex | undefined;

  const pushSlice = (measureIndex: number, prepared: PreparedSlice) => {
    const stamped = currentLine === undefined ? prepared : { ...prepared, line: currentLine };
    const barList = slicesByMeasure.get(measureIndex);
    if (barList) {
      barList.push(stamped);
    } else {
      slicesByMeasure.set(measureIndex, [stamped]);
    }
  };

  const pushTupletRest = (measureIndex: number, rest: TupletRestEntry) => {
    const stamped = currentLine === undefined ? rest : { ...rest, line: currentLine };
    const barList = tupletRestsByMeasure.get(measureIndex);
    if (barList) {
      barList.push(stamped);
    } else {
      tupletRestsByMeasure.set(measureIndex, [stamped]);
    }
  };

  let streamCounter = 0;
  for (const [streamId, streamNotes] of byStream) {
    const currentStreamIdx = streamCounter;
    streamCounter += 1;

    // Sort on exact rational onsets first so tuplet detection preserves sub-32nd rationals.
    const exactSorted = [...streamNotes].sort((a, b) => {
      const cmp = ratCmp(a.onset, b.onset);
      if (cmp !== 0) {
        return cmp;
      }
      return pitchToMidicents(a.pitch) - pitchToMidicents(b.pitch);
    });

    // Two-line streams follow each line note to note; every other stream keeps lane partitioning.
    const lineOf = assignTwoLines(exactSorted);
    const voiceLanes = lineOf
      ? [0, 1].map((line) => exactSorted.filter((n) => lineOf.get(n.id) === line))
      : partitionStreamIntoVoiceLanes(exactSorted);

    for (let laneIdx = 0; laneIdx < voiceLanes.length; laneIdx += 1) {
      const laneNotes = voiceLanes[laneIdx];
      currentLine = lineOf ? (laneIdx === 0 ? 0 : 1) : undefined;
      const exactOnsets: NotationRational[] = [];
      const exactMaxDurByOnset = new Map<string, NotationRational>();
      for (const note of laneNotes) {
        const onsetKey = `${note.onset.num}/${note.onset.den}`;
        if (exactOnsets.length === 0 || !ratEq(exactOnsets[exactOnsets.length - 1], note.onset)) {
          exactOnsets.push(note.onset);
        }
        const prevMax = exactMaxDurByOnset.get(onsetKey);
        if (!prevMax || ratCmp(note.duration, prevMax) > 0) {
          exactMaxDurByOnset.set(onsetKey, note.duration);
        }
      }

      const exactNextOnsetMap = new Map<string, NotationRational>();
      for (let i = 0; i < exactOnsets.length - 1; i += 1) {
        const curr = exactOnsets[i];
        exactNextOnsetMap.set(`${curr.num}/${curr.den}`, ratSub(exactOnsets[i + 1], curr));
      }

      const exprMap = inferVoiceExpressions(laneNotes, {
        showDynamics: opts.showDynamics,
        showArticulations: opts.showArticulations,
        staccatoShorthand: opts.staccatoShorthand,
      });

      // Pre-snap 95%-gated durations against this lane's exact inter-onset for tuplet candidacy.
      const rawEntries: RawStreamNoteEntry[] = laneNotes.map((note) => {
        const onsetKey = `${note.onset.num}/${note.onset.den}`;
        const interOnset = exactNextOnsetMap.get(onsetKey);
        const maxDurAtOnset = exactMaxDurByOnset.get(onsetKey) ?? note.duration;
        const allowChordStaccato =
          opts.staccatoShorthand && canUseStaccatoShorthand(maxDurAtOnset, interOnset);

        let candidateDuration = note.duration;
        let candidateStaccato = false;
        if (interOnset && ratCmp(interOnset, RAT_ZERO) > 0) {
          if (allowChordStaccato) {
            candidateDuration = interOnset;
            candidateStaccato = true;
          } else {
            const ratio = ratToNumber(note.duration) / ratToNumber(interOnset);
            if (ratio >= 0.85 && ratio <= 1.25) {
              candidateDuration = interOnset;
            }
          }
        }

        return {
          note,
          candidateDuration,
          candidateStaccato,
          expression: exprMap.get(note.id),
        };
      });

      const laneBuckets: {
        readonly onset: NotationRational;
        readonly duration: NotationRational;
        readonly entries: RawStreamNoteEntry[];
      }[] = [];
      for (const entry of rawEntries) {
        const last = laneBuckets[laneBuckets.length - 1];
        if (
          last &&
          ratEq(last.onset, entry.note.onset) &&
          ratEq(last.duration, entry.candidateDuration)
        ) {
          last.entries.push(entry);
        } else {
          laneBuckets.push({
            onset: entry.note.onset,
            duration: entry.candidateDuration,
            entries: [entry],
          });
        }
      }

      const consumedNoteIds = new Set<string>();
      const consumedNoteMeasures = new Set<string>();
      const unconsumedBarPieces: {
        readonly bar: MeasureSpan;
        readonly piece: RawTupletBucket;
        readonly nextOnsetInBar?: NotationRational;
      }[] = [];

      // Run exact-rational tuplet detection per measure on bar-clipped pieces of this voice lane
      // so notes tied across barlines (e.g., 5/5 quintuplet held into the next bar) stay intact.
      for (const bar of measureGrid) {
        const barCandidates: RawTupletBucket[] = [];
        for (let bIdx = 0; bIdx < laneBuckets.length; bIdx += 1) {
          const bucket = laneBuckets[bIdx];
          const bStart = bucket.onset;
          const bEnd = ratAdd(bStart, bucket.duration);
          if (ratCmp(bEnd, bar.startQuarter) > 0 && ratCmp(bStart, bar.endQuarter) < 0) {
            const clippedStart = ratCmp(bStart, bar.startQuarter) < 0 ? bar.startQuarter : bStart;
            const clippedEnd = ratCmp(bEnd, bar.endQuarter) > 0 ? bar.endQuarter : bEnd;
            const clippedDuration = ratSub(clippedEnd, clippedStart);
            barCandidates.push({
              id: `m${bar.measureIndex}-b${bIdx}`,
              onset: clippedStart,
              localOnset: ratSub(clippedStart, bar.startQuarter),
              duration: clippedDuration,
              carryTieStop: ratCmp(bStart, bar.startQuarter) < 0,
              carryTieStart: ratCmp(bEnd, bar.endQuarter) > 0,
              entries: bucket.entries,
            });
          }
        }
        if (barCandidates.length === 0) {
          continue;
        }

        const detected = detectTupletsInMeasure(
          barCandidates,
          bar.measureIndex,
          bar.timeSignature,
          `s${currentStreamIdx}l${laneIdx}`
        );

        for (const group of detected.groups) {
          const eventPartsById = new Map<
            string,
            {
              readonly event: RawTupletBucket;
              readonly parts: {
                readonly localOnset: NotationRational;
                readonly duration: NotationRational;
                readonly durationSpec: NoteDurationSpec;
                readonly tieStart: boolean;
                readonly tieStop: boolean;
              }[];
            }
          >();

          for (const slice of group.slices) {
            if (slice.kind === 'rest') {
              pushTupletRest(bar.measureIndex, {
                streamId,
                localOnset: slice.localOnset,
                duration: slice.duration,
                durationSpec: slice.durationSpec,
                tuplet: slice.tuplet,
              });
              continue;
            }
            if (!slice.event) {
              continue;
            }
            const part = {
              localOnset: slice.localOnset,
              duration: slice.duration,
              durationSpec: slice.durationSpec,
              tieStart: slice.tieStart,
              tieStop: slice.tieStop,
            };
            const existing = eventPartsById.get(slice.event.id);
            if (existing) {
              existing.parts.push(part);
            } else {
              eventPartsById.set(slice.event.id, { event: slice.event, parts: [part] });
            }
          }

          for (const { event, parts } of eventPartsById.values()) {
            const sliceOffset = event.carryTieStop ? 1 : 0;
            const totalSlices = parts.length + sliceOffset + (event.carryTieStart ? 1 : 0);
            for (let idx = 0; idx < parts.length; idx += 1) {
              const part = parts[idx];
              const sliceObj: RhythmicSlice = {
                measureIndex: bar.measureIndex,
                onset: ratAdd(bar.startQuarter, part.localOnset),
                localOnset: part.localOnset,
                duration: part.duration,
                durationSpec: part.durationSpec,
                tieStart: part.tieStart || (idx === parts.length - 1 && event.carryTieStart),
                tieStop: part.tieStop || (idx === 0 && event.carryTieStop),
              };
              for (const entry of event.entries) {
                consumedNoteIds.add(entry.note.id);
                consumedNoteMeasures.add(`${entry.note.id}@${bar.measureIndex}`);
                pushSlice(bar.measureIndex, {
                  streamId,
                  sourceNote: entry.note,
                  slice: sliceObj,
                  sliceIndex: sliceOffset + idx,
                  totalSlices,
                  snappedStaccato: entry.candidateStaccato,
                  expression: entry.expression,
                  tuplet: group.spec,
                });
              }
            }
          }
        }

        for (let rIdx = 0; rIdx < detected.remainingEvents.length; rIdx += 1) {
          const piece = detected.remainingEvents[rIdx];
          const nextPiece = detected.remainingEvents[rIdx + 1];
          unconsumedBarPieces.push({
            bar,
            piece,
            nextOnsetInBar: nextPiece ? nextPiece.onset : bar.endQuarter,
          });
        }
      }

      // Emit binary 32nd continuation slices for notes that crossed between a tuplet bar and a
      // non-tuplet bar (e.g., quintuplet pickup tied into a whole note in the next measure).
      for (const { bar, piece, nextOnsetInBar } of unconsumedBarPieces) {
        const partialEntries = piece.entries.filter(
          (entry) =>
            consumedNoteIds.has(entry.note.id) &&
            !consumedNoteMeasures.has(`${entry.note.id}@${bar.measureIndex}`)
        );
        if (partialEntries.length === 0) {
          continue;
        }
        const qStart = quantizeQuarterTo32nd(piece.onset);
        const interOnset =
          nextOnsetInBar && ratCmp(nextOnsetInBar, qStart) > 0
            ? ratSub(nextOnsetInBar, qStart)
            : undefined;
        const snapped = snapNoteDuration(piece.duration, interOnset, {
          staccatoShorthand: false,
        });
        const maxDurInBar = ratSub(bar.endQuarter, qStart);
        const clampedDur =
          ratCmp(snapped.duration, maxDurInBar) > 0 ? maxDurInBar : snapped.duration;
        const slices = splitNoteAcrossBarsAndBeats(qStart, clampedDur, [bar]);
        const sliceOffset = piece.carryTieStop ? 1 : 0;
        const totalSlices = slices.length + sliceOffset + (piece.carryTieStart ? 1 : 0);

        for (let idx = 0; idx < slices.length; idx += 1) {
          const base = slices[idx];
          const sliceObj: RhythmicSlice = {
            ...base,
            tieStart: base.tieStart || (idx === slices.length - 1 && piece.carryTieStart),
            tieStop: base.tieStop || (idx === 0 && piece.carryTieStop),
          };
          for (const entry of partialEntries) {
            pushSlice(sliceObj.measureIndex, {
              streamId,
              sourceNote: entry.note,
              slice: sliceObj,
              sliceIndex: sliceOffset + idx,
              totalSlices,
              snappedStaccato: false,
              expression: entry.expression,
            });
          }
        }
      }

      // Fallback to binary 32nd quantization for all notes in this lane never claimed by a tuplet.
      const quantizedRemaining = laneNotes
        .filter((n) => !consumedNoteIds.has(n.id))
        .map((n) => ({
          ...n,
          onset: quantizeQuarterTo32nd(n.onset),
        }))
        .sort((a, b) => {
          const cmp = ratCmp(a.onset, b.onset);
          if (cmp !== 0) {
            return cmp;
          }
          return pitchToMidicents(a.pitch) - pitchToMidicents(b.pitch);
        });

      const distinctOnsets: NotationRational[] = [];
      const maxDurByOnset = new Map<string, NotationRational>();
      for (const note of quantizedRemaining) {
        const onsetKey = `${note.onset.num}/${note.onset.den}`;
        if (
          distinctOnsets.length === 0 ||
          !ratEq(distinctOnsets[distinctOnsets.length - 1], note.onset)
        ) {
          distinctOnsets.push(note.onset);
        }
        const prevMax = maxDurByOnset.get(onsetKey);
        if (!prevMax || ratCmp(note.duration, prevMax) > 0) {
          maxDurByOnset.set(onsetKey, note.duration);
        }
      }

      const nextOnsetMap = new Map<string, NotationRational>();
      for (let i = 0; i < distinctOnsets.length - 1; i += 1) {
        const curr = distinctOnsets[i];
        nextOnsetMap.set(`${curr.num}/${curr.den}`, ratSub(distinctOnsets[i + 1], curr));
      }

      for (const note of quantizedRemaining) {
        const onsetKey = `${note.onset.num}/${note.onset.den}`;
        const interOnset = nextOnsetMap.get(onsetKey);
        const maxDurAtOnset = maxDurByOnset.get(onsetKey) ?? note.duration;
        const allowChordStaccato =
          opts.staccatoShorthand && canUseStaccatoShorthand(maxDurAtOnset, interOnset);

        const snapped = snapNoteDuration(note.duration, interOnset, {
          staccatoShorthand: allowChordStaccato,
        });
        const slices = splitNoteAcrossBarsAndBeats(note.onset, snapped.duration, measureGrid);
        const expr = exprMap.get(note.id);

        for (let idx = 0; idx < slices.length; idx += 1) {
          const slice = slices[idx];
          pushSlice(slice.measureIndex, {
            streamId,
            sourceNote: note,
            slice,
            sliceIndex: idx,
            totalSlices: slices.length,
            snappedStaccato: snapped.staccato,
            expression: expr,
          });
        }
      }
    }
  }

  return { slicesByMeasure, tupletRestsByMeasure };
}

function groupStreamSlicesIntoEvents(
  slices: readonly PreparedSlice[],
  tupletRests: readonly TupletRestEntry[]
): readonly ChordEvent[] {
  const sorted = [...slices].sort((a, b) => {
    const onsetDiff = ratCmp(a.slice.localOnset, b.slice.localOnset);
    if (onsetDiff !== 0) {
      return onsetDiff;
    }
    const durDiff = ratCmp(b.slice.duration, a.slice.duration);
    if (durDiff !== 0) {
      return durDiff;
    }
    return pitchToMidicents(a.sourceNote.pitch) - pitchToMidicents(b.sourceNote.pitch);
  });

  const events: ChordEvent[] = [];
  let i = 0;
  while (i < sorted.length) {
    const head = sorted[i];
    const bucket: PreparedSlice[] = [head];
    let j = i + 1;
    while (
      j < sorted.length &&
      ratEq(sorted[j].slice.localOnset, head.slice.localOnset) &&
      ratEq(sorted[j].slice.duration, head.slice.duration)
    ) {
      bucket.push(sorted[j]);
      j += 1;
    }
    events.push({
      localOnset: head.slice.localOnset,
      duration: head.slice.duration,
      durationSpec: head.slice.durationSpec,
      slices: bucket,
      tuplet: head.tuplet,
    });
    i = j;
  }

  for (const rest of tupletRests) {
    events.push({
      localOnset: rest.localOnset,
      duration: rest.duration,
      durationSpec: rest.durationSpec,
      slices: [],
      tuplet: rest.tuplet,
      isRest: true,
    });
  }

  events.sort((a, b) => ratCmp(a.localOnset, b.localOnset));
  return events;
}

function partitionIntoNonOverlappingLanes(events: readonly ChordEvent[]): readonly ChordEvent[][] {
  const lanes: { end: NotationRational; lastTupletId?: string; events: ChordEvent[] }[] = [];
  for (const event of events) {
    let placed = false;
    const evTupletId = event.tuplet?.id;
    if (evTupletId) {
      for (const lane of lanes) {
        if (lane.lastTupletId === evTupletId && ratCmp(lane.end, event.localOnset) <= 0) {
          lane.events.push(event);
          lane.end = ratAdd(event.localOnset, event.duration);
          lane.lastTupletId = evTupletId;
          placed = true;
          break;
        }
      }
    }
    if (!placed) {
      for (const lane of lanes) {
        if (ratCmp(lane.end, event.localOnset) <= 0) {
          lane.events.push(event);
          lane.end = ratAdd(event.localOnset, event.duration);
          lane.lastTupletId = evTupletId;
          placed = true;
          break;
        }
      }
    }
    if (!placed) {
      lanes.push({
        end: ratAdd(event.localOnset, event.duration),
        lastTupletId: evTupletId,
        events: [event],
      });
    }
  }
  return lanes.map((lane) => lane.events);
}

function laneMeanPitchMidicents(events: readonly ChordEvent[]): number {
  let total = 0;
  let count = 0;
  for (const event of events) {
    for (const slice of event.slices) {
      total += pitchToMidicents(slice.sourceNote.pitch);
      count += 1;
    }
  }
  return count === 0 ? 0 : total / count;
}

function eventsOverlap(a: readonly ChordEvent[], b: readonly ChordEvent[]): boolean {
  for (const ea of a) {
    const aStart = ea.localOnset;
    const aEnd = ratAdd(aStart, ea.duration);
    for (const eb of b) {
      const bStart = eb.localOnset;
      const bEnd = ratAdd(bStart, eb.duration);
      if (ratCmp(aStart, bEnd) < 0 && ratCmp(bStart, aEnd) < 0) {
        return true;
      }
    }
  }
  return false;
}

function canMergeLaneAsChordsOrDisjoint(
  target: readonly ChordEvent[],
  incoming: readonly ChordEvent[]
): boolean {
  for (const inc of incoming) {
    const incStart = inc.localOnset;
    const incEnd = ratAdd(incStart, inc.duration);
    for (const ex of target) {
      const exStart = ex.localOnset;
      const exEnd = ratAdd(exStart, ex.duration);
      if (ratCmp(incStart, exEnd) < 0 && ratCmp(exStart, incEnd) < 0) {
        if (
          inc.isRest ||
          ex.isRest ||
          !ratEq(incStart, exStart) ||
          !ratEq(inc.duration, ex.duration)
        ) {
          return false;
        }
      }
    }
  }
  return true;
}

function mergeEventsIntoVoice(
  target: readonly ChordEvent[],
  incoming: readonly ChordEvent[]
): ChordEvent[] {
  const combined = [...target, ...incoming].sort((a, b) => ratCmp(a.localOnset, b.localOnset));
  const merged: ChordEvent[] = [];
  let i = 0;
  while (i < combined.length) {
    const first = combined[i];
    if (first.isRest) {
      merged.push(first);
      i += 1;
      continue;
    }
    const slices = [...first.slices];
    let j = i + 1;
    while (
      j < combined.length &&
      !combined[j].isRest &&
      ratEq(combined[j].localOnset, first.localOnset) &&
      ratEq(combined[j].duration, first.duration)
    ) {
      slices.push(...combined[j].slices);
      j += 1;
    }
    slices.sort(
      (a, b) => pitchToMidicents(a.sourceNote.pitch) - pitchToMidicents(b.sourceNote.pitch)
    );
    merged.push({
      localOnset: first.localOnset,
      duration: first.duration,
      durationSpec: first.durationSpec,
      slices,
      ...(first.tuplet ? { tuplet: first.tuplet } : {}),
    });
    i = j;
  }
  return merged;
}

function buildVoiceItemsFromEvents(
  events: readonly ChordEvent[],
  bar: MeasureSpan,
  opts: EngraveOptions,
  spelledMap: ReadonlyMap<PreparedSlice, KeySpelledNote>,
  voiceIndex: number
): readonly ScoreItem[] {
  const sorted = [...events].sort((a, b) => ratCmp(a.localOnset, b.localOnset));
  const barLen = ratSub(bar.endQuarter, bar.startQuarter);
  const items: ScoreItem[] = [];
  let cursor = RAT_ZERO;
  let restCounter = 0;

  for (const event of sorted) {
    if (ratCmp(cursor, event.localOnset) < 0) {
      const rests = decomposeGapToRests(cursor, event.localOnset, bar.timeSignature);
      for (const rest of rests) {
        items.push({
          kind: 'rest',
          id: `m${bar.measureIndex}-v${voiceIndex}-r${restCounter}`,
          onset: ratAdd(bar.startQuarter, rest.localOnset),
          duration: rest.duration,
          durationSpec: rest.durationSpec,
        });
        restCounter += 1;
      }
    }

    if (event.isRest) {
      items.push({
        kind: 'rest',
        id: `m${bar.measureIndex}-v${voiceIndex}-r${restCounter}`,
        onset: ratAdd(bar.startQuarter, event.localOnset),
        duration: event.duration,
        durationSpec: event.durationSpec,
        ...(event.tuplet ? { tuplet: event.tuplet } : {}),
      });
      restCounter += 1;
      cursor = ratAdd(event.localOnset, event.duration);
      continue;
    }

    const rawScoreNotes: ScoreNote[] = event.slices.map((entry) => {
      const spelled = spelledMap.get(entry);
      const isFirstSlice = entry.sliceIndex === 0;
      const isLastSlice = entry.sliceIndex === entry.totalSlices - 1;
      const expr = entry.expression;
      const artSet = new Set(isFirstSlice && expr ? expr.articulations : []);
      if (isFirstSlice && entry.snappedStaccato && opts.showArticulations) {
        artSet.add('staccato');
      }

      return {
        id: `${entry.sourceNote.id}@m${bar.measureIndex}.${entry.sliceIndex}`,
        sourceNoteId: entry.sourceNote.id,
        sourceObjectId: entry.sourceNote.sourceObjectId,
        letter: spelled ? spelled.letter : 'C',
        octave: spelled ? spelled.octave : 4,
        printedAccidental: spelled ? spelled.printedAccidental : null,
        activeAccidental: spelled ? spelled.activeAccidental : '',
        deltaCents: spelled ? spelled.deltaCents : 0,
        edo12Alteration: spelled ? spelled.edo12Alteration : null,
        tieStart: entry.slice.tieStart,
        tieStop: entry.slice.tieStop,
        articulations: [...artSet],
        slurStart: isFirstSlice ? Boolean(expr?.slurStart) : false,
        slurStop: isLastSlice ? Boolean(expr?.slurStop) : false,
        dynamic: isFirstSlice ? expr?.dynamic : undefined,
        hairpinStart: isFirstSlice ? expr?.hairpinStart : undefined,
        hairpinStop: isLastSlice ? expr?.hairpinStop : undefined,
        pitch: entry.sourceNote.pitch,
        onset: entry.slice.onset,
        duration: entry.slice.duration,
      };
    });

    if (rawScoreNotes.length === 1) {
      const single = rawScoreNotes[0];
      items.push({
        kind: 'note',
        id: single.id,
        onset: ratAdd(bar.startQuarter, event.localOnset),
        duration: event.duration,
        durationSpec: event.durationSpec,
        note: single,
        ...(event.tuplet ? { tuplet: event.tuplet } : {}),
      });
    } else {
      // Ensure chord noteheads share consistent articulations (staccato only if all agree).
      const hasAccent = rawScoreNotes.some((n) => n.articulations.includes('accent'));
      const allStaccato = rawScoreNotes.every((n) => n.articulations.includes('staccato'));
      const sharedArticulations = [
        ...(hasAccent ? (['accent'] as const) : []),
        ...(allStaccato ? (['staccato'] as const) : []),
      ];
      const unifiedNotes = rawScoreNotes.map((n) => ({
        ...n,
        articulations: sharedArticulations,
      }));
      items.push({
        kind: 'chord',
        id: `m${bar.measureIndex}-v${voiceIndex}-c-${unifiedNotes.map((n) => n.sourceNoteId).join('_')}`,
        onset: ratAdd(bar.startQuarter, event.localOnset),
        duration: event.duration,
        durationSpec: event.durationSpec,
        notes: unifiedNotes,
        ...(event.tuplet ? { tuplet: event.tuplet } : {}),
      });
    }

    cursor = ratAdd(event.localOnset, event.duration);
  }

  if (ratCmp(cursor, barLen) < 0) {
    const trailingRests = decomposeGapToRests(cursor, barLen, bar.timeSignature);
    for (const rest of trailingRests) {
      items.push({
        kind: 'rest',
        id: `m${bar.measureIndex}-v${voiceIndex}-r${restCounter}`,
        onset: ratAdd(bar.startQuarter, rest.localOnset),
        duration: rest.duration,
        durationSpec: rest.durationSpec,
      });
      restCounter += 1;
    }
  }

  return items;
}

/**
 * Separates overlapping object streams and unequal-duration simultaneous notes per measure into
 * strictly non-overlapping, register-ordered polyphonic voices whose items sum to exact measure
 * length. Accidentals are spelled chronologically across all voices of the measure.
 */
export function separateMeasureVoices(
  notes: readonly NotationNoteInput[],
  measureGrid: readonly MeasureSpan[],
  keyFifths: KeySignatureFifths = 0,
  options?: Partial<EngraveOptions>
): readonly ScoreMeasure[] {
  const opts: EngraveOptions = { ...DEFAULT_ENGRAVE_OPTIONS, ...options };
  const { slicesByMeasure, tupletRestsByMeasure } = prepareSlicesByMeasure(
    notes,
    measureGrid,
    opts
  );
  const measures: ScoreMeasure[] = [];

  for (const bar of measureGrid) {
    const barSlices = slicesByMeasure.get(bar.measureIndex) ?? [];
    const barTupletRests = tupletRestsByMeasure.get(bar.measureIndex) ?? [];
    const barLen = ratSub(bar.endQuarter, bar.startQuarter);

    if (barSlices.length === 0) {
      const rests = decomposeGapToRests(RAT_ZERO, barLen, bar.timeSignature);
      measures.push({
        measureIndex: bar.measureIndex,
        startQuarter: bar.startQuarter,
        timeSignature: bar.timeSignature,
        keySignature: keyFifths,
        voices: [
          {
            voiceIndex: 0,
            stemDirection: 'auto',
            items: rests.map((rest, rIdx) => ({
              kind: 'rest',
              id: `m${bar.measureIndex}-v0-r${rIdx}`,
              onset: ratAdd(bar.startQuarter, rest.localOnset),
              duration: rest.duration,
              durationSpec: rest.durationSpec,
            })),
          },
        ],
      });
      continue;
    }

    // Group per stream, then partition each stream into strictly non-overlapping lanes
    const slicesByStream = new Map<string, PreparedSlice[]>();
    for (const slice of barSlices) {
      const bucket = slicesByStream.get(slice.streamId);
      if (bucket) {
        bucket.push(slice);
      } else {
        slicesByStream.set(slice.streamId, [slice]);
      }
    }
    const restsByStream = new Map<string, TupletRestEntry[]>();
    for (const rest of barTupletRests) {
      const bucket = restsByStream.get(rest.streamId);
      if (bucket) {
        bucket.push(rest);
      } else {
        restsByStream.set(rest.streamId, [rest]);
      }
    }

    const allLanes: ChordEvent[][] = [];
    let forcedBuckets: ChordEvent[][] | undefined;
    for (const [streamId, streamSlices] of slicesByStream) {
      const streamRests = restsByStream.get(streamId) ?? [];
      if (streamSlices[0].line !== undefined) {
        // Two-line stream: one event list per line, never fused across lines.
        const byLine = [0, 1].map((line) => [
          ...groupStreamSlicesIntoEvents(
            streamSlices.filter((s) => s.line === line),
            streamRests.filter((r) => r.line === line)
          ),
        ]);
        allLanes.push(...byLine);
        if (slicesByStream.size === 1) {
          forcedBuckets = byLine;
        }
        continue;
      }
      const events = groupStreamSlicesIntoEvents(streamSlices, streamRests);
      const streamLanes = partitionIntoNonOverlappingLanes(events);
      for (const lane of streamLanes) {
        allLanes.push(lane);
      }
    }

    allLanes.sort((a, b) => laneMeanPitchMidicents(b) - laneMeanPitchMidicents(a));

    let anyOverlap = false;
    for (let a = 0; a < allLanes.length && !anyOverlap; a += 1) {
      for (let b = a + 1; b < allLanes.length; b += 1) {
        if (eventsOverlap(allLanes[a], allLanes[b])) {
          anyOverlap = true;
          break;
        }
      }
    }

    let voiceBuckets: ChordEvent[][];
    if (forcedBuckets) {
      voiceBuckets = forcedBuckets;
    } else if (!anyOverlap) {
      let merged = allLanes[0];
      for (let k = 1; k < allLanes.length; k += 1) {
        merged = mergeEventsIntoVoice(merged, allLanes[k]);
      }
      voiceBuckets = [merged];
    } else if (opts.divisi) {
      voiceBuckets = allLanes;
    } else {
      voiceBuckets = [[...allLanes[0]]];
      if (allLanes.length >= 2) {
        voiceBuckets.push([...allLanes[1]]);
      }
      for (let k = 2; k < allLanes.length; k += 1) {
        const lane = allLanes[k];
        let placed = false;
        const laneKeys = laneLineKeys(lane);
        for (let v = 1; v < voiceBuckets.length; v += 1) {
          if (
            !holdsOppositeLines(laneKeys, laneLineKeys(voiceBuckets[v])) &&
            canMergeLaneAsChordsOrDisjoint(voiceBuckets[v], lane)
          ) {
            voiceBuckets[v] = mergeEventsIntoVoice(voiceBuckets[v], lane);
            placed = true;
            break;
          }
        }
        if (!placed) {
          voiceBuckets.push([...lane]);
        }
      }
    }

    // Spell accidentals across all voices in strict chronological order (Finding 1)
    const chronoSlices: { readonly voiceIndex: number; readonly entry: PreparedSlice }[] = [];
    for (let vIdx = 0; vIdx < voiceBuckets.length; vIdx += 1) {
      for (const event of voiceBuckets[vIdx]) {
        for (const entry of event.slices) {
          chronoSlices.push({ voiceIndex: vIdx, entry });
        }
      }
    }
    chronoSlices.sort((a, b) => {
      const onsetDiff = ratCmp(a.entry.slice.localOnset, b.entry.slice.localOnset);
      if (onsetDiff !== 0) {
        return onsetDiff;
      }
      if (a.voiceIndex !== b.voiceIndex) {
        return a.voiceIndex - b.voiceIndex;
      }
      return (
        pitchToMidicents(a.entry.sourceNote.pitch) - pitchToMidicents(b.entry.sourceNote.pitch)
      );
    });

    const barMemory = createBarAccidentalMemory();
    const spelledMap = new Map<PreparedSlice, KeySpelledNote>();
    for (const item of chronoSlices) {
      spelledMap.set(
        item.entry,
        spellNoteInMeasure(
          item.entry.sourceNote.pitch,
          opts.notationId,
          opts.notationRoot,
          keyFifths,
          barMemory,
          item.entry.slice.tieStop
        )
      );
    }

    const voiceCount = voiceBuckets.length;
    const voices: ScoreVoice[] = voiceBuckets.map((events, vIdx) => {
      const stemDirection: 'up' | 'down' | 'auto' =
        voiceCount >= 2 ? (vIdx === 0 ? 'up' : 'down') : 'auto';
      return {
        voiceIndex: vIdx,
        stemDirection,
        items: buildVoiceItemsFromEvents(events, bar, opts, spelledMap, vIdx),
      };
    });

    measures.push({
      measureIndex: bar.measureIndex,
      startQuarter: bar.startQuarter,
      timeSignature: bar.timeSignature,
      keySignature: keyFifths,
      voices,
    });
  }

  return measures;
}
