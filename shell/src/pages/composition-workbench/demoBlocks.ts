/** Notes-block helper shared by the demo projects (`demoProjects.ts`, `demoChorales.ts`); its own file so the demos never import each other. */
import type { Pitch } from '../../lib/pitch-output/pitch';
import { DATA_BLOCK_SCHEMA_VERSION, type PacketBlock } from './dataBlocks/registry';
import { blankFrame } from './dataBlocks/types/blank';
import { NOTES_TYPE_ID } from './dataBlocks/types/notes';
import type { NoteEventValue } from './melodicization';
import type { DataItem, DataPacket } from './model';
import { musicalDuration, musicalPosition, rational } from './musicalTime';
import { DEFAULT_TIME_SIGNATURE, withNotesProperties } from './notesProperties';

export interface DemoNoteSpec {
  onset: number;
  duration: number;
  pitches: Pitch[];
  velocity?: number;
}

export function makeNotesBlock(
  id: string,
  name: string,
  createdAt: string,
  lengthQuarters: number,
  specs: readonly DemoNoteSpec[]
): PacketBlock {
  const length = rational(lengthQuarters);
  const items: DataItem<NoteEventValue>[] = specs.map((spec, index) => {
    const nextOnset = specs[index + 1]?.onset ?? lengthQuarters;
    const interOnset = Math.max(1 / 16, nextOnset - spec.onset);
    return {
      id: `${id}:note:${index}`,
      value: {
        onset: musicalPosition(Math.round(spec.onset * 4), 4),
        interOnset: musicalDuration(Math.round(interOnset * 4), 4),
        duration: musicalDuration(Math.round(spec.duration * 4), 4),
        pitches: spec.pitches,
        velocity: spec.velocity ?? 0.8,
      },
      provenance: [],
    };
  });
  const base: DataPacket = {
    kind: 'events',
    domain: 'note',
    items,
    warnings: [],
    frame: blankFrame(length),
  };
  return {
    schemaVersion: DATA_BLOCK_SCHEMA_VERSION,
    id,
    typeId: NOTES_TYPE_ID,
    name,
    createdAt,
    payload: {
      kind: 'packet',
      packet: withNotesProperties(base, {
        length,
        start: rational(0),
        loopOn: true,
        loopStart: rational(0),
        loopEnd: length,
        timeSignature: DEFAULT_TIME_SIGNATURE,
      }),
    },
  };
}
