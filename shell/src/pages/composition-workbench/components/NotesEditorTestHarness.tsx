import { act, fireEvent, render, screen } from '@test-utils';
import { pitchFromMidicents } from '../../../lib/pitch-output/pitch';
import { AudioEngineProvider } from '../audio/AudioEngineProvider';
import { silentAudioEngine } from '../audio/audioTestUtils';
import { CompositionSettingsProvider } from '../compositionSettings';
import { type PacketBlock } from '../dataBlock';
import {
  DeskProvider,
  useDeskActions,
  useDeskSelector,
  useDeskStore,
  type DeskActions,
  type DeskSnapshot,
} from '../desk';
import type { NoteEventValue } from '../melodicization';
import { packet, type DataItem } from '../model';
import { musicalDuration, musicalPosition, rational } from '../musicalTime';
import { DeskView } from './DeskView';
import { NotesEditor } from './NotesEditor';

type ChordAnchorHandler = (anchor: { pitchMidicents: number; onset: number }) => void;

let activeDeskReader: (() => DeskSnapshot & DeskActions) | null = null;

/** Returns the active desk snapshot and actions bound by the latest `open()` call. */
export function currentDesk(): DeskSnapshot & DeskActions {
  if (!activeDeskReader) {
    throw new Error('NotesEditorTestHarness: open() must be called before accessing the desk');
  }
  return activeDeskReader();
}

function Harness({ onChordAnchor }: { onChordAnchor?: ChordAnchorHandler }) {
  const store = useDeskStore();
  const actions = useDeskActions();
  activeDeskReader = () => ({ ...store.get(), ...actions });
  const dataBlock = useDeskSelector((snapshot) => snapshot.dataBlocks[0]);
  return (
    <>
      {dataBlock && (
        <NotesEditor dataBlock={dataBlock} onChordAnchor={onChordAnchor ?? (() => undefined)} />
      )}
      {dataBlock && <DeskView onMakeSource={() => undefined} />}
    </>
  );
}

export const plain = <T,>(value: T) => JSON.parse(JSON.stringify(value)) as T;

export function noteValue(id: string): NoteEventValue {
  const item = currentDesk().dataBlocks[0].payload.packet.items.find((entry) => entry.id === id);
  if (!item) {
    throw new Error(`Note ${id} not found`);
  }
  return item.value as NoteEventValue;
}

export function seedNote(
  id: string,
  start: number,
  length: number,
  midicents: number
): DataItem<NoteEventValue> {
  return {
    id,
    value: {
      onset: musicalPosition(start),
      interOnset: musicalDuration(length),
      duration: musicalDuration(length),
      pitches: [pitchFromMidicents(midicents)],
      velocity: 1,
    },
    label: id,
    provenance: [],
  };
}

/**
 * Mounts the NotesEditor harness synchronously via `DeskProvider initialDataBlocks`.
 * Pass `viaAdd: true` when a test needs `addDataBlock` recorded on the undo stack.
 */
export async function open(
  seed?: PacketBlock,
  options?: {
    viaAdd?: boolean;
    onChordAnchor?: ChordAnchorHandler;
  }
) {
  const initialDataBlocks = seed && !options?.viaAdd ? [seed] : [];
  render(
    <AudioEngineProvider engine={silentAudioEngine()}>
      <CompositionSettingsProvider>
        <DeskProvider initialDataBlocks={initialDataBlocks}>
          <Harness onChordAnchor={options?.onChordAnchor} />
        </DeskProvider>
      </CompositionSettingsProvider>
    </AudioEngineProvider>
  );
  if (!seed) {
    act(() => {
      currentDesk().addBlankDataBlock('notes', rational(4));
    });
  } else if (options?.viaAdd) {
    act(() => {
      currentDesk().addDataBlock(seed);
    });
  }
  return screen.getByRole('group', { name: /Notes piano roll/ });
}

/** Three notes in an 8-quarter data-block: C4 at 0, E4 at 2, G4 (two long) at 4. */
export function seededDataBlock(): PacketBlock {
  return {
    schemaVersion: 2,
    typeId: 'notes',
    id: 'seeded',
    name: 'Seeded',
    createdAt: '2026-11-11T00:00:00Z',
    payload: {
      kind: 'packet',
      packet: {
        ...packet('events', 'note', [
          seedNote('n1', 0, 1, 6000),
          seedNote('n2', 2, 1, 6400),
          seedNote('n3', 4, 2, 6700),
        ]),
        frame: {
          topology: 'linear',
          unit: 'quarterNote',
          extent: 8,
          origin: 0,
          musicalExtent: musicalDuration(8),
          musicalOrigin: musicalPosition(0),
        },
      },
    },
  };
}

// jsdom lays nothing out, so the roll's origin is (0, 0): client coordinates are roll coordinates.
// 64 px per quarter (the grid snaps to half a quarter) and 22 px per semitone.
export const rowY = (midi: number) => (127 - midi) * 22 + 11;

export function drag(
  target: Element,
  from: { x: number; y: number },
  to: { x: number; y: number },
  roll: Element = target
) {
  fireEvent.pointerDown(target, { clientX: from.x, clientY: from.y, pointerId: 1 });
  fireEvent.pointerMove(roll, { clientX: to.x, clientY: to.y, pointerId: 1 });
  fireEvent.pointerUp(roll, { clientX: to.x, clientY: to.y, pointerId: 1 });
}

export function editSteps(id: string, dataBlock: PacketBlock = currentDesk().dataBlocks[0]) {
  const item = dataBlock.payload.packet.items.find((entry) => entry.id === id);
  if (!item) {
    throw new Error(`Note ${id} not found`);
  }
  return item.provenance
    .filter((step) => step.transformation === 'edit-notes')
    .map((step) => step.parameters?.change);
}
