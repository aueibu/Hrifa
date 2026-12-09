import { pitchToMidicents } from '../pitch-output/pitch';
import { inferVoiceExpressions, type NoteExpressionAnnotation } from './expressionInference';
import { createBarAccidentalMemory, spellNoteInMeasure, type KeySpelledNote } from './keySignature';
import {
  canUseStaccatoShorthand,
  decomposeGapToRests,
  quantizeQuarterTo32nd,
  snapNoteDuration,
  splitNoteAcrossBarsAndBeats,
  type MeasureSpan,
  type RhythmicSlice,
} from './rhythmSpelling';
import {
  DEFAULT_ENGRAVE_OPTIONS,
  RAT_ZERO,
  ratAdd,
  ratCmp,
  ratEq,
  ratSub,
  type EngraveOptions,
  type KeySignatureFifths,
  type NotationNoteInput,
  type NotationRational,
  type NoteDurationSpec,
  type ScoreItem,
  type ScoreMeasure,
  type ScoreNote,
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
}

interface ChordEvent {
  readonly localOnset: NotationRational;
  readonly duration: NotationRational;
  readonly durationSpec: NoteDurationSpec;
  readonly slices: readonly PreparedSlice[];
}

function prepareSlicesByMeasure(
  notes: readonly NotationNoteInput[],
  measureGrid: readonly MeasureSpan[],
  opts: EngraveOptions
): ReadonlyMap<number, readonly PreparedSlice[]> {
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

  for (const [streamId, streamNotes] of byStream) {
    // Quantize onsets to 32nd-note grid so expression inference and slicing share exact alignment.
    const normalized = streamNotes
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
    for (const note of normalized) {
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

    const exprMap = inferVoiceExpressions(normalized, {
      showDynamics: opts.showDynamics,
      showArticulations: opts.showArticulations,
      staccatoShorthand: opts.staccatoShorthand,
    });

    for (const note of normalized) {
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
        const prepared: PreparedSlice = {
          streamId,
          sourceNote: note,
          slice,
          sliceIndex: idx,
          totalSlices: slices.length,
          snappedStaccato: snapped.staccato,
          expression: expr,
        };
        const barList = slicesByMeasure.get(slice.measureIndex);
        if (barList) {
          barList.push(prepared);
        } else {
          slicesByMeasure.set(slice.measureIndex, [prepared]);
        }
      }
    }
  }

  return slicesByMeasure;
}

function groupStreamSlicesIntoEvents(slices: readonly PreparedSlice[]): readonly ChordEvent[] {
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
    });
    i = j;
  }
  return events;
}

function partitionIntoNonOverlappingLanes(events: readonly ChordEvent[]): readonly ChordEvent[][] {
  const lanes: { end: NotationRational; events: ChordEvent[] }[] = [];
  for (const event of events) {
    let placed = false;
    for (const lane of lanes) {
      if (ratCmp(lane.end, event.localOnset) <= 0) {
        lane.events.push(event);
        lane.end = ratAdd(event.localOnset, event.duration);
        placed = true;
        break;
      }
    }
    if (!placed) {
      lanes.push({
        end: ratAdd(event.localOnset, event.duration),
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
        if (!ratEq(incStart, exStart) || !ratEq(inc.duration, ex.duration)) {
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
    const slices = [...first.slices];
    let j = i + 1;
    while (
      j < combined.length &&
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
  const slicesByMeasure = prepareSlicesByMeasure(notes, measureGrid, opts);
  const measures: ScoreMeasure[] = [];

  for (const bar of measureGrid) {
    const barSlices = slicesByMeasure.get(bar.measureIndex) ?? [];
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

    const allLanes: ChordEvent[][] = [];
    for (const streamSlices of slicesByStream.values()) {
      const events = groupStreamSlicesIntoEvents(streamSlices);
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
    if (!anyOverlap) {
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
        for (let v = 1; v < voiceBuckets.length; v += 1) {
          if (canMergeLaneAsChordsOrDisjoint(voiceBuckets[v], lane)) {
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
      let stemDirection: 'up' | 'down' | 'auto' = 'auto';
      if (voiceCount === 2) {
        stemDirection = vIdx === 0 ? 'up' : 'down';
      } else if (voiceCount > 2) {
        stemDirection = vIdx === 0 ? 'up' : vIdx === 1 ? 'down' : 'auto';
      }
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
