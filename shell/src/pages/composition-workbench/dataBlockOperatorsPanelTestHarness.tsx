import { fireEvent, render, screen } from '@test-utils';
import { pitchFromMidicents, pitchToMidicents } from '../../lib/pitch-output/pitch';
import * as audioEngineProviderMod from './audio/AudioEngineProvider';
import { silentAudioEngine } from './audio/audioTestUtils';
import { CompositionInspector } from './components/CompositionInspector';
import { NotesEditor } from './components/NotesEditor';
import { CompositionSettingsProvider } from './compositionSettings';
import type { PacketBlock } from './dataBlock';
import { DeskProvider, useDeskSelector, useDeskStore } from './desk';
import type { NoteEventValue } from './melodicization';
import { packet, type DataItem } from './model';
import { musicalDuration, musicalPosition, rationalFromNumber } from './musicalTime';
import { readNoteEditor } from './noteEditorChannel';

let activeStore: ReturnType<typeof useDeskStore>;

export function getDesk() {
  return activeStore.get();
}

export function setDeskStore(store: ReturnType<typeof useDeskStore>) {
  activeStore = store;
}

/** The editor and the data-block inspector side by side, as the workbench lays them out. */
export function Harness() {
  activeStore = useDeskStore();
  const dataBlock = useDeskSelector((snapshot) => snapshot.dataBlocks[0]);
  return (
    <>
      {dataBlock && <NotesEditor dataBlock={dataBlock} />}
      <CompositionInspector
        selected={{ kind: 'canvas' }}
        activeInstanceId={null}
        dataBlockId={dataBlock?.id ?? null}
        outputs={[]}
        instances={[]}
        routes={{}}
        onRemoveNode={() => undefined}
        onNodeSlot={() => undefined}
        onRouteTreatment={() => undefined}
      />
    </>
  );
}

export function seedNote(
  id: string,
  start: number,
  midicents: number,
  length = 1,
  velocity = 1
): DataItem<NoteEventValue> {
  return {
    id,
    value: {
      onset: { quarterNotes: rationalFromNumber(start) },
      interOnset: { quarterNotes: rationalFromNumber(length) },
      duration: { quarterNotes: rationalFromNumber(length) },
      pitches: [pitchFromMidicents(midicents)],
      velocity,
    },
    label: id,
    provenance: [],
  };
}

/** An old data-block (frame only, no stored properties): C4 at 0, E4 at 2, G4 at 4, one quarter each. */
export function oldDataBlock(
  notes = [seedNote('n1', 0, 6000), seedNote('n2', 2, 6400), seedNote('n3', 4, 6700)]
) {
  return {
    schemaVersion: 2,
    typeId: 'notes',
    id: 'old',
    name: 'old',
    createdAt: '2026-11-11T00:00:00Z',
    payload: {
      kind: 'packet',
      packet: {
        ...packet('events', 'note', notes),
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
  } as PacketBlock;
}

export async function open(seed: PacketBlock) {
  const tree = (
    <CompositionSettingsProvider>
      <DeskProvider initialDataBlocks={[seed]}>
        <Harness />
      </DeskProvider>
    </CompositionSettingsProvider>
  );
  // Some callers (e.g. dataBlockOperatorsPanel.test.tsx) still mock ./audio/AudioEngineProvider without AudioEngineProvider.
  const Provider = Object.keys(audioEngineProviderMod).includes('AudioEngineProvider')
    ? audioEngineProviderMod.AudioEngineProvider
    : undefined;
  render(Provider ? <Provider engine={silentAudioEngine()}>{tree}</Provider> : tree);
  return screen.findByRole('group', { name: /Notes piano roll/ });
}

export const rowY = (midi: number) => (127 - midi) * 22 + 11;
export const button = (name: string) => screen.getByRole('button', { name });
export const items = () => activeStore.get().dataBlocks[0].payload.packet.items;
export const noteValue = (id: string) =>
  items().find((item) => item.id === id)!.value as NoteEventValue;
export const pitchOf = (id: string) => noteValue(id).pitches.map(pitchToMidicents);
export const versions = () => activeStore.get().dataBlocks[0].lineage?.versions ?? [];

/** Clicks a note in the roll (select), leaving it as the only selected note. */
export function selectNote(roll: HTMLElement, title: RegExp, x: number, midi: number) {
  fireEvent.pointerDown(screen.getByTitle(title), {
    clientX: x,
    clientY: rowY(midi),
    pointerId: 1,
  });
  fireEvent.pointerUp(roll, { clientX: x, clientY: rowY(midi), pointerId: 1 });
}

export const selectedIdsOf = () => [...readNoteEditor('old')!.selection.ids].sort();
export const allIdsOf = () =>
  items()
    .map((item) => item.id)
    .sort();
