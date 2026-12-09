import {
  DEFAULT_ENGRAVE_OPTIONS,
  DEFAULT_TIME_SIGNATURE,
  RAT_ZERO,
  assignGrandStaffHands,
  buildMeasureGrid,
  inferTrackClef,
  rat,
  ratAdd,
  ratCmp,
  ratMax,
  resolveKeySignature,
  separateMeasureVoices,
  type EngraveOptions,
  type MeterChange,
  type NotationNoteInput,
  type NotationRational,
  type ScoreBracketGroup,
  type ScoreDocument,
  type ScoreStaff,
  type TimeSignature,
  type TrackClefSetting,
} from '../../../lib/notation';
import type { PitchSet } from '../chordInput/pitchSet';
import { auditionBlock } from '../dataBlocks/audition';
import { defaultAuditionContext } from '../dataBlocks/auditionPlans';
import { defaultAuditionSettings, type StoredDataBlock } from '../dataBlocks/registry';
import type { NoteEventValue } from '../melodicization';
import type { DataPacket, Provenance } from '../model';
import type { Rational } from '../musicalTime';
import {
  BARE_RHYTHM_SCENE_SOUND,
  auditionObjectPlan,
  createSceneEvaluator,
  type SceneEvaluation,
} from './evaluateScene';
import {
  chainPlacement,
  collectionDataOf,
  objectChain,
  objectDataOf,
  resolvedObjectFields,
  sceneDataOf,
  trackDataOf,
  type ObjectData,
} from './sceneTypes';

export type ScoreScope = 'clip' | 'custom' | 'full';
export type ScoreSourceMode = 'realized' | 'raw';

export interface BuildScoreDocumentInput {
  readonly blocks: readonly StoredDataBlock[];
  readonly sceneId: string | null;
  readonly evaluation?: SceneEvaluation | null;
  readonly scope: ScoreScope;
  readonly sourceMode: ScoreSourceMode;
  readonly focusedObjectId?: string | null;
  readonly customTrackIds?: readonly string[];
  readonly customObjectIds?: readonly string[];
  readonly timeSignature?: TimeSignature;
  readonly meterChanges?: readonly MeterChange[];
  readonly pitchSet?: Pick<PitchSet, 'edo' | 'pcs'> | null;
  readonly options?: Partial<EngraveOptions>;
}

interface TrackEntry {
  readonly id: string;
  readonly label: string;
  readonly clef: TrackClefSetting | undefined;
  readonly isDrumTrack: boolean;
  readonly ancestorCollectionIds: readonly string[];
  readonly objects: readonly StoredDataBlock[];
  readonly isVirtualClip?: boolean;
}

interface CollectionMeta {
  readonly id: string;
  readonly name: string;
}

const RAW_AUDITION_CONTEXT = {
  ...defaultAuditionContext,
  rhythmSound: BARE_RHYTHM_SCENE_SOUND,
};

let fallbackScoreEvaluator: ReturnType<typeof createSceneEvaluator> | null = null;

function toNotationRat(value: Rational): NotationRational {
  return rat(value.numerator, value.denominator);
}

function eventObjectId(provenance: readonly Provenance[]): string | null {
  for (let i = provenance.length - 1; i >= 0; i -= 1) {
    if (provenance[i].transformation === 'scene-object') {
      return provenance[i].sourceNodeInstance;
    }
  }
  return provenance.length > 0 ? provenance[provenance.length - 1].sourceNodeInstance : null;
}

function worldStartOf(
  byId: ReadonlyMap<string, StoredDataBlock>,
  objectId: string
): NotationRational {
  const chain = objectChain(byId, objectId);
  if (chain === null || chain.length === 0) {
    return RAT_ZERO;
  }
  return toNotationRat(chainPlacement(chain).start);
}

function isDrumSynthPatch(
  synthPatch: { readonly kind: string; readonly instrumentId?: string } | undefined
): boolean {
  return synthPatch?.kind === 'preset' && synthPatch.instrumentId === 'sound.drum';
}

function collectSceneHierarchy(
  blocks: readonly StoredDataBlock[],
  byId: ReadonlyMap<string, StoredDataBlock>,
  rootCollectionId: string
): { readonly tracks: TrackEntry[]; readonly collections: CollectionMeta[] } {
  const objectsByTrack = new Map<string, StoredDataBlock[]>();
  for (const block of blocks) {
    const trackId = objectDataOf(block)?.trackRef?.id;
    if (trackId !== undefined) {
      const existing = objectsByTrack.get(trackId);
      if (existing) {
        existing.push(block);
      } else {
        objectsByTrack.set(trackId, [block]);
      }
    }
  }

  const tracks: TrackEntry[] = [];
  const collections: CollectionMeta[] = [];
  const seenCollections = new Set<string>();
  const seenTracks = new Set<string>();

  const walk = (id: string, ancestors: readonly string[]) => {
    const block = byId.get(id);
    if (!block) {
      return;
    }
    const track = trackDataOf(block);
    if (track) {
      if (track.isReturn === true || seenTracks.has(id)) {
        return;
      }
      seenTracks.add(id);
      tracks.push({
        id,
        label: block.name,
        clef: track.clef,
        isDrumTrack: isDrumSynthPatch(track.synthPatch),
        ancestorCollectionIds: ancestors,
        objects: objectsByTrack.get(id) ?? [],
      });
      return;
    }
    const collection = collectionDataOf(block);
    if (collection) {
      if (seenCollections.has(id)) {
        return;
      }
      seenCollections.add(id);
      const isRoot = id === rootCollectionId;
      if (!isRoot) {
        collections.push({ id, name: block.name });
      }
      const nextAncestors = isRoot ? ancestors : [...ancestors, id];
      for (const member of collection.memberRefs) {
        walk(member.id, nextAncestors);
      }
    }
  };

  walk(rootCollectionId, []);
  return { tracks, collections };
}

function filterTracksByScope(
  tracks: readonly TrackEntry[],
  byId: ReadonlyMap<string, StoredDataBlock>,
  input: BuildScoreDocumentInput
): TrackEntry[] {
  if (input.scope === 'full') {
    return [...tracks];
  }
  if (input.scope === 'clip') {
    if (!input.focusedObjectId) {
      return [];
    }
    const focusedBlock = byId.get(input.focusedObjectId);
    const focusedData = objectDataOf(focusedBlock);
    if (!focusedBlock || !focusedData) {
      return [];
    }
    const hostTrackId = focusedData.trackRef?.id;
    if (hostTrackId !== undefined) {
      const host = tracks.find((t) => t.id === hostTrackId);
      if (!host) {
        return [];
      }
      return [{ ...host, objects: [focusedBlock] }];
    }
    return [
      {
        id: focusedBlock.id,
        label: focusedBlock.name,
        clef: undefined,
        isDrumTrack: false,
        ancestorCollectionIds: [],
        objects: [focusedBlock],
        isVirtualClip: true,
      },
    ];
  }

  const trackSet = input.customTrackIds ? new Set(input.customTrackIds) : null;
  const objectSet = input.customObjectIds ? new Set(input.customObjectIds) : null;
  if (!trackSet && !objectSet) {
    return [];
  }

  const selected: TrackEntry[] = [];
  for (const track of tracks) {
    if (trackSet && trackSet.has(track.id)) {
      selected.push(track);
      continue;
    }
    if (objectSet) {
      const matchedObjects = track.objects.filter((obj) => objectSet.has(obj.id));
      if (matchedObjects.length > 0) {
        selected.push({ ...track, objects: matchedObjects });
      }
    }
  }
  return selected;
}

function extractRawNotesForTrack(
  track: TrackEntry,
  byId: ReadonlyMap<string, StoredDataBlock>
): { readonly notes: NotationNoteInput[]; readonly maxEnd: NotationRational } {
  const notes: NotationNoteInput[] = [];
  let maxEnd = RAT_ZERO;

  for (const objBlock of track.objects) {
    const objData = objectDataOf(objBlock);
    if (!objData) {
      continue;
    }
    const worldStart = worldStartOf(byId, objBlock.id);
    const { effective } = resolvedObjectFields(objData, byId);
    const rawPrimary = effective.primaryDataRef ? byId.get(effective.primaryDataRef.id) : undefined;
    if (!rawPrimary) {
      continue;
    }

    if (
      rawPrimary.payload.kind === 'packet' &&
      rawPrimary.payload.packet.kind === 'events' &&
      rawPrimary.payload.packet.domain === 'note'
    ) {
      const packet = rawPrimary.payload.packet as DataPacket<NoteEventValue>;
      for (const item of packet.items) {
        const onset = ratAdd(worldStart, toNotationRat(item.value.onset.quarterNotes));
        const duration = toNotationRat(item.value.duration.quarterNotes);
        if (ratCmp(onset, RAT_ZERO) < 0 || ratCmp(duration, RAT_ZERO) <= 0) {
          continue;
        }
        maxEnd = ratMax(maxEnd, ratAdd(onset, duration));
        for (let pIdx = 0; pIdx < item.value.pitches.length; pIdx += 1) {
          notes.push({
            id: `${objBlock.id}:raw:${item.id}:${pIdx}`,
            sourceObjectId: objBlock.id,
            pitch: item.value.pitches[pIdx],
            onset,
            duration,
            velocity: item.value.velocity,
            isDrum: track.isDrumTrack,
          });
        }
      }
      continue;
    }

    const built = auditionBlock(
      rawPrimary,
      defaultAuditionSettings,
      undefined,
      RAW_AUDITION_CONTEXT
    );
    if (!built.ok) {
      continue;
    }
    for (const event of built.plan.events) {
      const onset = ratAdd(worldStart, toNotationRat(event.at.quarterNotes));
      const duration = toNotationRat(event.duration.quarterNotes);
      if (ratCmp(onset, RAT_ZERO) < 0 || ratCmp(duration, RAT_ZERO) <= 0) {
        continue;
      }
      maxEnd = ratMax(maxEnd, ratAdd(onset, duration));
      notes.push({
        id: `${objBlock.id}:raw:${event.id}`,
        sourceObjectId: objBlock.id,
        pitch: event.pitch,
        onset,
        duration,
        velocity: event.velocity,
        isDrum: track.isDrumTrack || event.instrumentId === 'sound.drum',
      });
    }
  }

  return { notes, maxEnd };
}

function extractRealizedNotesForTrack(
  track: TrackEntry,
  evaluation: SceneEvaluation | null,
  allowUntrackedBusEvents: boolean
): { readonly notes: NotationNoteInput[]; readonly maxEnd: NotationRational } {
  if (!evaluation) {
    return { notes: [], maxEnd: RAT_ZERO };
  }
  const objectIds = new Set(track.objects.map((obj) => obj.id));
  const notes: NotationNoteInput[] = [];
  let maxEnd = RAT_ZERO;

  for (const event of evaluation.plan.events) {
    const sourceObjectId = eventObjectId(event.provenance);
    const matchesObject = sourceObjectId !== null && objectIds.has(sourceObjectId);
    const matchesTrack =
      event.busId === track.id &&
      (matchesObject || (sourceObjectId === null && allowUntrackedBusEvents));
    // Library objects in clip mode have no host track (`busId === 'preview'` or `''`)
    const matchesVirtualClip = !matchesTrack && matchesObject && track.id === sourceObjectId;
    if (!matchesTrack && !matchesVirtualClip) {
      continue;
    }
    const onset = toNotationRat(event.at.quarterNotes);
    const duration = toNotationRat(event.duration.quarterNotes);
    if (ratCmp(onset, RAT_ZERO) < 0 || ratCmp(duration, RAT_ZERO) <= 0) {
      continue;
    }
    maxEnd = ratMax(maxEnd, ratAdd(onset, duration));
    notes.push({
      id: event.id,
      sourceObjectId: sourceObjectId ?? undefined,
      pitch: event.pitch,
      onset,
      duration,
      velocity: event.velocity,
      isDrum: track.isDrumTrack || event.instrumentId === 'sound.drum',
    });
  }

  return { notes, maxEnd };
}

function objectExtentEnd(
  byId: ReadonlyMap<string, StoredDataBlock>,
  objBlock: StoredDataBlock
): NotationRational {
  const data: ObjectData | null = objectDataOf(objBlock);
  if (!data) {
    return RAT_ZERO;
  }
  return ratAdd(worldStartOf(byId, objBlock.id), toNotationRat(data.timeSpan.duration));
}

/**
 * Pure adapter from Composition Workbench scene blocks (+ evaluated performance plan or raw
 * data-blocks) into a `ScoreDocument` IR ready for engraving (`src/lib/notation/`).
 */
export function buildScoreDocument(input: BuildScoreDocumentInput): ScoreDocument {
  const opts: EngraveOptions = { ...DEFAULT_ENGRAVE_OPTIONS, ...input.options };
  const pitchSet12EdoPcs =
    input.pitchSet && input.pitchSet.edo === 12 ? input.pitchSet.pcs : undefined;
  const keySignature = resolveKeySignature(opts.keySignature, pitchSet12EdoPcs);

  const emptyDoc: ScoreDocument = {
    staves: [],
    bracketGroups: [],
    totalQuarters: RAT_ZERO,
    keySignature,
    notationId: opts.notationId,
    notationRoot: opts.notationRoot,
  };

  if (input.sceneId === null && input.scope !== 'clip') {
    return emptyDoc;
  }

  const byId = new Map(input.blocks.map((block) => [block.id, block]));
  const scene = input.sceneId !== null ? sceneDataOf(byId.get(input.sceneId)) : null;
  const rootId = scene?.rootCollectionRef?.id ?? null;
  if ((!scene || rootId === null) && input.scope !== 'clip') {
    return emptyDoc;
  }

  const { tracks: allTracks, collections } =
    scene && rootId !== null
      ? collectSceneHierarchy(input.blocks, byId, rootId)
      : { tracks: [], collections: [] };
  const includedTracks = filterTracksByScope(allTracks, byId, input);
  if (includedTracks.length === 0) {
    return emptyDoc;
  }

  const needsSceneEvaluation =
    input.sourceMode === 'realized' &&
    input.sceneId !== null &&
    includedTracks.some((track) => !track.isVirtualClip);
  let evaluation: SceneEvaluation | null = null;
  if (needsSceneEvaluation) {
    if (input.evaluation !== undefined) {
      evaluation = input.evaluation;
    } else if (input.sceneId !== null) {
      fallbackScoreEvaluator ??= createSceneEvaluator();
      evaluation = fallbackScoreEvaluator.evaluate(input.blocks, input.sceneId, {
        includeMuted: true,
      });
    }
  }

  const trackNotesList: {
    readonly track: TrackEntry;
    readonly notes: NotationNoteInput[];
  }[] = [];

  let totalQuarters =
    input.sourceMode === 'realized' && input.scope === 'full' && evaluation
      ? toNotationRat(evaluation.plan.duration.quarterNotes)
      : RAT_ZERO;

  for (const track of includedTracks) {
    for (const objBlock of track.objects) {
      if (input.sourceMode === 'realized') {
        totalQuarters = ratMax(totalQuarters, objectExtentEnd(byId, objBlock));
      }
    }
    let trackEvaluation = evaluation;
    if (input.sourceMode === 'realized' && track.isVirtualClip) {
      const auditioned = auditionObjectPlan(input.blocks, track.id);
      trackEvaluation = auditioned.ok
        ? { plan: auditioned.plan, warnings: auditioned.plan.warnings, objects: {} }
        : null;
      if (auditioned.ok) {
        totalQuarters = ratMax(totalQuarters, toNotationRat(auditioned.plan.duration.quarterNotes));
      }
    }
    const extracted =
      input.sourceMode === 'realized'
        ? extractRealizedNotesForTrack(track, trackEvaluation, input.scope === 'full')
        : extractRawNotesForTrack(track, byId);
    totalQuarters = ratMax(totalQuarters, extracted.maxEnd);
    trackNotesList.push({ track, notes: extracted.notes });
  }

  const defaultTimeSignature = input.timeSignature ?? DEFAULT_TIME_SIGNATURE;
  const measureGrid = buildMeasureGrid(
    totalQuarters,
    input.meterChanges ?? [],
    defaultTimeSignature
  );
  const docTotalQuarters =
    measureGrid.length > 0 ? measureGrid[measureGrid.length - 1].endQuarter : RAT_ZERO;

  const staves: ScoreStaff[] = [];
  const bracketGroups: ScoreBracketGroup[] = [];
  const staffIdsByCollection = new Map<string, string[]>();

  const recordCollectionStaff = (ancestors: readonly string[], staffId: string) => {
    for (const colId of ancestors) {
      const list = staffIdsByCollection.get(colId);
      if (list) {
        list.push(staffId);
      } else {
        staffIdsByCollection.set(colId, [staffId]);
      }
    }
  };

  for (const { track, notes } of trackNotesList) {
    const resolvedClef = inferTrackClef(notes, {
      clef: track.clef,
      isDrumTrack: track.isDrumTrack,
    });

    if (resolvedClef === 'grand') {
      const { upper, lower } = assignGrandStaffHands(notes);
      const upperId = `${track.id}:upper`;
      const lowerId = `${track.id}:lower`;
      staves.push(
        {
          id: upperId,
          trackId: track.id,
          label: track.label,
          clef: 'treble',
          hand: 'upper',
          measures: separateMeasureVoices(upper, measureGrid, keySignature, opts),
        },
        {
          id: lowerId,
          trackId: track.id,
          label: track.label,
          clef: 'bass',
          hand: 'lower',
          measures: separateMeasureVoices(lower, measureGrid, keySignature, opts),
        }
      );
      bracketGroups.push({
        id: `${track.id}:brace`,
        label: track.label,
        kind: 'brace',
        staffIds: [upperId, lowerId],
      });
      recordCollectionStaff(track.ancestorCollectionIds, upperId);
      recordCollectionStaff(track.ancestorCollectionIds, lowerId);
    } else {
      staves.push({
        id: track.id,
        trackId: track.id,
        label: track.label,
        clef: resolvedClef,
        measures: separateMeasureVoices(notes, measureGrid, keySignature, opts),
      });
      recordCollectionStaff(track.ancestorCollectionIds, track.id);
    }
  }

  for (const col of collections) {
    const staffIds = staffIdsByCollection.get(col.id);
    if (staffIds && staffIds.length > 0) {
      bracketGroups.push({
        id: col.id,
        label: col.name,
        kind: 'bracket',
        staffIds,
      });
    }
  }

  return {
    staves,
    bracketGroups,
    totalQuarters: docTotalQuarters,
    keySignature,
    notationId: opts.notationId,
    notationRoot: opts.notationRoot,
  };
}
