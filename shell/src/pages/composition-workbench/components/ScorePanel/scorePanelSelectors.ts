import type { StaffClef } from '../../../../lib/notation';
import { pitchEquals } from '../../../../lib/pitch-output/pitch';
import type { StoredDataBlock } from '../../dataBlocks/registry';
import type { SceneEvaluation } from '../../scene/evaluateScene';
import { computeSceneMixRouting } from '../../scene/mixRouting';
import {
  COLLECTION_TYPE_ID,
  OBJECT_TYPE_ID,
  SCENE_TYPE_ID,
  TRACK_TYPE_ID,
  objectDataOf,
} from '../../scene/sceneTypes';
import type { ScoreScope } from '../../scene/scoreAdapter';
import type { RenderedScoreLayout, ScoreNoteAnchor } from './vexflowRenderer';

export const CLEF_LABELS: Readonly<Record<StaffClef, string>> = {
  treble: 'Treble',
  'treble-8va': 'Treble 8va',
  'treble-8vb': 'Treble 8vb',
  alto: 'Alto',
  tenor: 'Tenor',
  bass: 'Bass',
  'bass-8vb': 'Bass 8vb',
  percussion: 'Percussion',
};

const NON_SCORE_MIX_FIELDS_BY_TYPE: Readonly<Record<string, ReadonlySet<string>>> = {
  [SCENE_TYPE_ID]: new Set(['masterGainDb', 'masterMute']),
  [COLLECTION_TYPE_ID]: new Set(['gainDb', 'pan', 'inserts', 'sends', 'mute', 'solo']),
  [TRACK_TYPE_ID]: new Set(['gainDb', 'pan', 'inserts', 'sends', 'mute', 'solo']),
  [OBJECT_TYPE_ID]: new Set(['mute']),
};

export interface ScoreMuteState {
  readonly mutedTrackIds: readonly string[];
  readonly mutedObjectIds: readonly string[];
}

const EMPTY_MUTE_STATE: ScoreMuteState = { mutedTrackIds: [], mutedObjectIds: [] };

export function selectScoreMuteState(
  allBlocks: readonly StoredDataBlock[],
  sceneId: string | null
): ScoreMuteState {
  if (!sceneId) {
    return EMPTY_MUTE_STATE;
  }
  const routing = computeSceneMixRouting(allBlocks, sceneId);
  const mutedTracks: string[] = [];
  const mutedTrackSet = new Set<string>();
  for (const bus of routing.buses.values()) {
    if (bus.kind === 'track' && !bus.audible) {
      mutedTracks.push(bus.id);
      mutedTrackSet.add(bus.id);
    }
  }
  const mutedObjects: string[] = [];
  for (const block of allBlocks) {
    const obj = objectDataOf(block);
    if (!obj) {
      continue;
    }
    const hostTrackId = obj.trackRef?.id;
    if (obj.mute === true || (hostTrackId !== undefined && mutedTrackSet.has(hostTrackId))) {
      mutedObjects.push(block.id);
    }
  }
  if (mutedTracks.length === 0 && mutedObjects.length === 0) {
    return EMPTY_MUTE_STATE;
  }
  return { mutedTrackIds: mutedTracks, mutedObjectIds: mutedObjects };
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a === b || (a.length === b.length && a.every((item, idx) => item === b[idx]));
}

export function sameScoreMuteState(a: ScoreMuteState, b: ScoreMuteState): boolean {
  return (
    a === b ||
    (sameIds(a.mutedTrackIds, b.mutedTrackIds) && sameIds(a.mutedObjectIds, b.mutedObjectIds))
  );
}

export const EMPTY_IDS: readonly string[] = [];

export const EMPTY_LAYOUT: RenderedScoreLayout = {
  svg: null,
  width: 0,
  height: 0,
  staves: [],
  measures: [],
  noteAnchors: [],
  timeMap: { totalQuarters: 0, minX: 0, maxX: 0, segments: [] },
};

export function selectScoreBlocks(
  allBlocks: readonly StoredDataBlock[],
  sceneId: string | null,
  clipObjectId: string | null
): readonly StoredDataBlock[] {
  const byId = new Map<string, StoredDataBlock>();
  for (const b of allBlocks) {
    byId.set(b.id, b);
  }
  const keep = new Set<string>();
  const visitedObjects = new WeakSet<object>();
  const visitRefs = (value: unknown) => {
    if (!value || typeof value !== 'object') {
      return;
    }
    if (visitedObjects.has(value)) {
      return;
    }
    visitedObjects.add(value);
    if (Array.isArray(value)) {
      for (const item of value) {
        visitRefs(item);
      }
      return;
    }
    const rec = value as Record<string, unknown>;
    if (typeof rec.id === 'string' && byId.has(rec.id) && !keep.has(rec.id)) {
      keep.add(rec.id);
      const target = byId.get(rec.id);
      if (target && target.payload.kind === 'record') {
        visitRefs(target.payload.data);
      }
    }
    for (const child of Object.values(rec)) {
      visitRefs(child);
    }
  };
  for (const rootId of [sceneId, clipObjectId]) {
    if (rootId && byId.has(rootId) && !keep.has(rootId)) {
      keep.add(rootId);
      const root = byId.get(rootId);
      if (root && root.payload.kind === 'record') {
        visitRefs(root.payload.data);
      }
    }
  }
  if (sceneId) {
    for (const b of allBlocks) {
      if (b.typeId === OBJECT_TYPE_ID && b.payload.kind === 'record') {
        const data = b.payload.data as Record<string, unknown>;
        const trackRef = data.trackRef as { id?: string } | null | undefined;
        if (trackRef?.id && keep.has(trackRef.id) && !keep.has(b.id)) {
          keep.add(b.id);
          visitRefs(data);
        }
      }
    }
  }
  return allBlocks.filter((b) => keep.has(b.id));
}

export function sameScoreEvaluation(a: SceneEvaluation | null, b: SceneEvaluation | null): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  const evA = a.plan.events;
  const evB = b.plan.events;
  if (evA.length !== evB.length) {
    return false;
  }
  for (let i = 0; i < evA.length; i += 1) {
    const x = evA[i];
    const y = evB[i];
    if (
      x.id !== y.id ||
      x.busId !== y.busId ||
      x.velocity !== y.velocity ||
      !pitchEquals(x.pitch, y.pitch) ||
      x.at.quarterNotes.numerator !== y.at.quarterNotes.numerator ||
      x.at.quarterNotes.denominator !== y.at.quarterNotes.denominator ||
      x.duration.quarterNotes.numerator !== y.duration.quarterNotes.numerator ||
      x.duration.quarterNotes.denominator !== y.duration.quarterNotes.denominator
    ) {
      return false;
    }
  }
  return true;
}

function sameScoreRecordData(
  typeId: string,
  a: Record<string, unknown>,
  b: Record<string, unknown>
): boolean {
  if (a === b) {
    return true;
  }
  const ignored = NON_SCORE_MIX_FIELDS_BY_TYPE[typeId];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (ignored?.has(key)) {
      continue;
    }
    if (!Object.is(a[key], b[key])) {
      return false;
    }
  }
  return true;
}

function sameScoreBlock(a: StoredDataBlock, b: StoredDataBlock): boolean {
  if (a === b) {
    return true;
  }
  if (
    a.id !== b.id ||
    a.typeId !== b.typeId ||
    a.name !== b.name ||
    a.schemaVersion !== b.schemaVersion
  ) {
    return false;
  }
  if (a.payload.kind === 'record' && b.payload.kind === 'record') {
    return sameScoreRecordData(
      a.typeId,
      a.payload.data as Record<string, unknown>,
      b.payload.data as Record<string, unknown>
    );
  }
  return a.payload === b.payload;
}

export function sameScoreBlocks(
  a: readonly StoredDataBlock[],
  b: readonly StoredDataBlock[]
): boolean {
  return (
    a === b || (a.length === b.length && a.every((block, idx) => sameScoreBlock(block, b[idx])))
  );
}

function formatCentsSuffix(deltaCents: number): string {
  if (Math.abs(deltaCents) < 0.05) {
    return '';
  }
  const sign = deltaCents > 0 ? '+' : '';
  return `${sign}${deltaCents.toFixed(1)}c`;
}

export function formatBeatInMeasure(beat: number): string {
  const rounded = Number(beat.toFixed(2));
  return `Beat ${rounded}`;
}

export function formatDurationBeats(quarters: number): string {
  const rounded = Number(quarters.toFixed(3));
  return `${rounded}q`;
}

export function formatAnchorPitchMeta(anchor: ScoreNoteAnchor): string {
  const parts: string[] = [];
  const cents = formatCentsSuffix(anchor.deltaCents);
  if (cents) {
    parts.push(cents);
  }
  if (anchor.pitchDetail) {
    parts.push(anchor.pitchDetail);
  }
  return parts.length > 0 ? `${anchor.label} (${parts.join(' · ')})` : anchor.label;
}

export function scopeLabel(scope: ScoreScope): string {
  if (scope === 'clip') {
    return 'Clip';
  }
  if (scope === 'custom') {
    return 'Custom';
  }
  return 'Full';
}

export function emptyMessageForScope(scope: ScoreScope, hasScene: boolean): string {
  if (scope === 'clip') {
    return 'Select an object clip in the Arranger or Outliner to view its score.';
  }
  if (scope === 'custom') {
    return 'Select tracks or objects in Subset to view a custom score.';
  }
  if (!hasScene) {
    return 'No active scene.';
  }
  return 'No tracks or notes in the active scene.';
}
