import { edoPitch } from '../../lib/pitch-output/pitch';
import {
  STORAGE_KEY as settingsStorageKey,
  defaultCompositionSettings,
  defaultProjectPitchSet,
} from './compositionSettings';
import {
  DATA_BLOCK_SCHEMA_VERSION,
  type RecordBlock,
  type StoredDataBlock,
} from './dataBlocks/registry';
import { makeNotesBlock } from './demoBlocks';
import type { DemoProjectMeta } from './demoProjects';
import type { ProjectRecord } from './deskStore';
import { rational } from './musicalTime';
import {
  COLLECTION_TYPE_ID,
  OBJECT_TYPE_ID,
  SCENE_TYPE_ID,
  TRACK_TYPE_ID,
  blankObjectData,
  type CollectionData,
  type ObjectData,
  type SceneData,
  type TrackData,
} from './scene/sceneTypes';

// Bach chorale BWV 66.6, notes only: [midi, onset quarters, duration quarters, part 0..3 = S A T B].
// Onsets are shifted +3 quarters so the one-beat pickup sits on beat 4 of bar 1 (no pickup bars here).
const NOTES: readonly ChoraleNote[] = [
  [73, 3, 0.5, 0],
  [64, 3, 1, 1],
  [57, 3, 0.5, 2],
  [57, 3, 0.5, 3],
  [71, 3.5, 0.5, 0],
  [59, 3.5, 0.5, 2],
  [56, 3.5, 0.5, 3],
  [69, 4, 1, 0],
  [66, 4, 1, 1],
  [61, 4, 1, 2],
  [54, 4, 1, 3],
  [71, 5, 1, 0],
  [64, 5, 1, 1],
  [59, 5, 1, 2],
  [56, 5, 1, 3],
  [73, 6, 1, 0],
  [64, 6, 1, 1],
  [57, 6, 1, 2],
  [57, 6, 1, 3],
  [76, 7, 1, 0],
  [64, 7, 1, 1],
  [59, 7, 1, 2],
  [56, 7, 1, 3],
  [73, 8, 1, 0],
  [64, 8, 0.5, 1],
  [57, 8, 0.5, 2],
  [57, 8, 0.5, 3],
  [69, 8.5, 0.5, 1],
  [64, 8.5, 0.5, 2],
  [49, 8.5, 0.5, 3],
  [71, 9, 1, 0],
  [68, 9, 1, 1],
  [64, 9, 0.5, 2],
  [52, 9, 1, 3],
  [62, 9.5, 0.5, 2],
  [69, 10, 1, 0],
  [64, 10, 1, 1],
  [61, 10, 1, 2],
  [45, 10, 1, 3],
  [73, 11, 1, 0],
  [68, 11, 1, 1],
  [61, 11, 1, 2],
  [53, 11, 1, 3],
  [69, 12, 0.5, 0],
  [66, 12, 0.5, 1],
  [61, 12, 0.5, 2],
  [54, 12, 0.5, 3],
  [71, 12.5, 0.5, 0],
  [68, 12.5, 0.5, 1],
  [62, 12.5, 0.5, 2],
  [47, 12.5, 0.5, 3],
  [68, 13, 1, 0],
  [65, 13, 1, 1],
  [61, 13, 0.5, 2],
  [49, 13, 1, 3],
  [59, 13.5, 0.5, 2],
  [66, 14, 1, 0],
  [61, 14, 1, 1],
  [57, 14, 1, 2],
  [42, 14, 1, 3],
  [69, 15, 1, 0],
  [66, 15, 1, 1],
  [61, 15, 1, 2],
  [54, 15, 1, 3],
  [71, 16, 1, 0],
  [66, 16, 1, 1],
  [59, 16, 1, 2],
  [56, 16, 0.5, 3],
  [54, 16.5, 0.5, 3],
  [71, 17, 1, 0],
  [64, 17, 1, 1],
  [59, 17, 1, 2],
  [56, 17, 0.5, 3],
  [57, 17.5, 0.5, 3],
  [66, 18, 1, 0],
  [63, 18, 1, 1],
  [59, 18, 0.5, 2],
  [59, 18, 0.5, 3],
  [57, 18.5, 0.5, 2],
  [47, 18.5, 0.5, 3],
  [64, 19, 1, 0],
  [61, 19, 1, 1],
  [56, 19, 1, 2],
  [49, 19, 1, 3],
  [69, 20, 1, 0],
  [61, 20, 0.5, 1],
  [54, 20, 0.5, 2],
  [54, 20, 1, 3],
  [66, 20.5, 0.5, 1],
  [62, 20.5, 0.5, 2],
  [71, 21, 1, 0],
  [64, 21, 1, 1],
  [61, 21, 0.5, 2],
  [56, 21, 1, 3],
  [59, 21.5, 0.5, 2],
  [73, 22, 1, 0],
  [64, 22, 1, 1],
  [57, 22, 1, 2],
  [57, 22, 1, 3],
  [73, 23, 1, 0],
  [69, 23, 1, 1],
  [64, 23, 1, 2],
  [57, 23, 1, 3],
  [69, 24, 1, 0],
  [66, 24, 1, 1],
  [62, 24, 1, 2],
  [62, 24, 1, 3],
  [71, 25, 1, 0],
  [66, 25, 1, 1],
  [62, 25, 1, 2],
  [59, 25, 1, 3],
  [73, 26, 1, 0],
  [68, 26, 1, 1],
  [61, 26, 1, 2],
  [53, 26, 1, 3],
  [69, 27, 1, 0],
  [66, 27, 1, 1],
  [61, 27, 1, 2],
  [54, 27, 1, 3],
  [68, 28, 1, 0],
  [66, 28, 0.5, 1],
  [62, 28, 0.5, 2],
  [47, 28, 0.5, 3],
  [65, 28.5, 0.5, 1],
  [61, 28.5, 1, 2],
  [49, 28.5, 0.5, 3],
  [66, 29, 1, 0],
  [66, 29, 0.5, 1],
  [50, 29, 1, 3],
  [59, 29.5, 0.5, 2],
  [54, 29.5, 0.5, 1],
  [68, 30, 2, 0],
  [61, 30, 2, 1],
  [53, 30, 2, 2],
  [49, 30, 2, 3],
  [66, 32, 2, 0],
  [61, 32, 0.5, 1],
  [54, 32, 1, 2],
  [46, 32, 2, 3],
  [62, 32.5, 0.5, 1],
  [64, 33, 2, 1],
  [61, 33, 2, 2],
  [66, 34, 1, 0],
  [47, 34, 1, 3],
  [66, 35, 2, 0],
  [62, 35, 0.5, 1],
  [59, 35, 0.5, 2],
  [49, 35, 1, 3],
  [61, 35.5, 0.5, 1],
  [58, 35.5, 0.5, 2],
  [59, 36, 0.5, 1],
  [59, 36, 1, 2],
  [50, 36, 1, 3],
  [61, 36.5, 0.5, 1],
  [66, 37, 0.5, 0],
  [62, 37, 1, 1],
  [59, 37, 1, 2],
  [47, 37, 1, 3],
  [65, 37.5, 0.5, 0],
  [66, 38, 1, 0],
  [61, 38, 1, 1],
  [58, 38, 1, 2],
  [54, 38, 1, 3],
];

export type ChoraleNote = readonly [number, number, number, number];

export interface ChoraleSpec {
  /** Demo project id; the record id is `demo:<id>`. */
  readonly id: string;
  readonly name: string;
  readonly notes: readonly ChoraleNote[];
  readonly keyFifths: number;
  readonly lengthQuarters: number;
  /** Block id prefix; defaults to `demo-<id>`. */
  readonly prefix?: string;
  readonly sceneName?: string;
  readonly recordName?: string;
}

/** Two-track (treble S+A, bass T+B) chorale project, one notes item per note. */
export function buildChoraleProject(spec: ChoraleSpec, now = new Date()): ProjectRecord {
  const { notes: NOTES, lengthQuarters: LENGTH, keyFifths } = spec;
  const P = spec.prefix ?? `demo-${spec.id}`;
  const createdAt = now.toISOString();
  // One notes item per note (one pitch each) so the splitter sees two lines per staff, not chords.
  const notesFor = (parts: readonly number[]) =>
    NOTES.filter((n) => parts.includes(n[3])).map(([midi, onset, duration]) => ({
      onset,
      duration,
      pitches: [edoPitch(12, midi - 60)],
      velocity: 0.8,
    }));
  const makeRecord = (id: string, typeId: string, name: string, data: unknown): RecordBlock => ({
    schemaVersion: DATA_BLOCK_SCHEMA_VERSION,
    id,
    typeId,
    name,
    createdAt,
    payload: { kind: 'record', data },
  });
  const makeObj = (id: string, name: string, trackId: string, dataId: string) =>
    makeRecord(id, OBJECT_TYPE_ID, name, {
      ...blankObjectData(),
      trackRef: { id: trackId },
      timeSpan: { start: rational(0), duration: rational(LENGTH) },
      primaryDataRef: { id: dataId },
      mapping: 'loop',
    } satisfies ObjectData);
  const track = (clef: 'treble' | 'bass', color: TrackData['color']): TrackData => ({
    mute: false,
    color,
    gainDb: -3,
    pan: 0,
    clef,
  });
  const sceneData: SceneData = { rootCollectionRef: { id: `${P}-root` }, markers: [] };
  const rootData: CollectionData = {
    memberRefs: [{ id: `${P}-trk-treble` }, { id: `${P}-trk-bass` }],
    mute: false,
  };
  const desk: StoredDataBlock[] = [
    makeNotesBlock(`${P}-notes-treble`, 'Soprano + Alto', createdAt, LENGTH, notesFor([0, 1])),
    makeNotesBlock(`${P}-notes-bass`, 'Tenor + Bass', createdAt, LENGTH, notesFor([2, 3])),
    makeRecord(`${P}-scene`, SCENE_TYPE_ID, spec.sceneName ?? `${spec.name} Scene`, sceneData),
    makeRecord(`${P}-root`, COLLECTION_TYPE_ID, 'Scene Collection', rootData),
    makeRecord(`${P}-trk-treble`, TRACK_TYPE_ID, 'Treble', track('treble', 'blue')),
    makeRecord(`${P}-trk-bass`, TRACK_TYPE_ID, 'Bass', track('bass', 'teal')),
    makeObj(`${P}-obj-treble`, 'Soprano + Alto', `${P}-trk-treble`, `${P}-notes-treble`),
    makeObj(`${P}-obj-bass`, 'Tenor + Bass', `${P}-trk-bass`, `${P}-notes-bass`),
  ];
  const settings = {
    ...defaultCompositionSettings,
    edo: 12,
    keySignature: keyFifths,
    pitchSet: defaultProjectPitchSet(12),
  };
  return {
    id: `demo:${spec.id}`,
    name: spec.recordName ?? `Demo: ${spec.name}`,
    savedAt: createdAt,
    entries: { [settingsStorageKey]: JSON.stringify(settings) },
    desk,
  };
}

function buildBachChorale(now = new Date()): ProjectRecord {
  return buildChoraleProject(
    {
      id: 'bach-chorale-bwv66-6',
      name: 'Bach Chorale BWV 66.6',
      notes: NOTES,
      keyFifths: 3,
      lengthQuarters: 40,
      prefix: 'demo-bach',
      sceneName: 'Bach Chorale Scene',
    },
    now
  );
}

export const BACH_CHORALE_DEMO: DemoProjectMeta = {
  id: 'bach-chorale-bwv66-6',
  name: 'Bach Chorale BWV 66.6 (voice splitter)',
  description:
    'Two staves with two voices each (soprano + alto, tenor + bass) for checking the Score panel voice splitter. Chorale bar 1 is Workbench bar 2.',
  defaultSceneSession: { activeSceneId: 'demo-bach-scene', selectedId: null },
  build: buildBachChorale,
};
