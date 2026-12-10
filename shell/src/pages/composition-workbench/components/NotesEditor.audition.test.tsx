import { fireEvent, render, screen } from '@test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { edoPitch, pitchFromMidicents } from '../../../lib/pitch-output/pitch';
import { AudioEngineProvider } from '../audio/AudioEngineProvider';
import { silentAudioEngine } from '../audio/audioTestUtils';
import { useLiveAudition } from '../audio/liveAudition';
import { PREVIEW_BUS_ID } from '../audio/types';
import { CompositionSettingsProvider } from '../compositionSettings';
import type { StoredDataBlock } from '../dataBlocks/registry';
import { DeskProvider, useDeskSelector } from '../desk';
import { resetHistory } from '../history';
import { writeSceneSession } from '../scene/sceneSession';
import { collectionBlock, objectBlock, sceneBlock, trackBlock } from '../scene/sceneTestHelpers';
import { NotesEditor } from './NotesEditor';
import { drag, rowY, seededDataBlock } from './NotesEditorTestHarness';

function EditorHarness({ dataBlockId }: { dataBlockId: string }) {
  const dataBlock = useDeskSelector((snapshot) =>
    snapshot.dataBlocks.find((entry) => entry.id === dataBlockId)
  );
  return dataBlock ? <NotesEditor dataBlock={dataBlock} onChordAnchor={() => undefined} /> : null;
}

function mountEditor(blocks: StoredDataBlock[], dataBlockId: string) {
  const noteOn = vi.fn().mockResolvedValue(undefined);
  const engine = { ...silentAudioEngine(), noteOn };
  render(
    <AudioEngineProvider engine={engine}>
      <CompositionSettingsProvider>
        <DeskProvider initialDataBlocks={blocks}>
          <EditorHarness dataBlockId={dataBlockId} />
        </DeskProvider>
      </CompositionSettingsProvider>
    </AudioEngineProvider>
  );
  return {
    noteOn,
    roll: screen.getByRole('group', { name: /Notes piano roll/ }),
  };
}

beforeEach(() => {
  localStorage.clear();
  resetHistory();
});

describe('NotesEditor track-aware audition', () => {
  it('routes draw, move, and plain click-select to the active track bus', () => {
    const seeded = seededDataBlock();
    const blocks: StoredDataBlock[] = [
      seeded,
      trackBlock('track-lead', false, 'Lead'),
      objectBlock('obj-lead', {
        primaryDataRef: { id: seeded.id },
        trackRef: { id: 'track-lead' },
      }),
      collectionBlock('root', ['track-lead']),
      sceneBlock('scene-1', 'root'),
    ];
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'obj-lead' });

    const { noteOn, roll } = mountEditor(blocks, seeded.id);

    // 1. Plain click-select auditions on track-lead
    fireEvent.pointerDown(screen.getByTitle(/^C4 · 0\.000 qn/), {
      clientX: 20,
      clientY: rowY(60),
      pointerId: 1,
    });
    fireEvent.pointerUp(roll, { clientX: 20, clientY: rowY(60), pointerId: 1 });
    expect(noteOn).toHaveBeenCalledWith(
      'track-lead',
      'notes-editor-select:0',
      pitchFromMidicents(6000),
      1,
      undefined
    );

    // 2. Shift+click toggle-add auditions only the newly added note on track-lead
    noteOn.mockClear();
    fireEvent.pointerDown(screen.getByTitle(/^E4 · 2\.000 qn/), {
      clientX: 140,
      clientY: rowY(64),
      shiftKey: true,
      pointerId: 1,
    });
    fireEvent.pointerUp(roll, {
      clientX: 140,
      clientY: rowY(64),
      shiftKey: true,
      pointerId: 1,
    });
    expect(noteOn).toHaveBeenCalledTimes(1);
    expect(noteOn).toHaveBeenCalledWith(
      'track-lead',
      'notes-editor-select:0',
      pitchFromMidicents(6400),
      1,
      undefined
    );

    // 3. Move pitch auditions on track-lead
    noteOn.mockClear();
    drag(
      screen.getByTitle(/^C4 · 0\.000 qn/),
      { x: 20, y: rowY(60) },
      { x: 20, y: rowY(60) + 44 },
      roll
    );
    expect(noteOn).toHaveBeenCalledWith(
      'track-lead',
      'notes-editor-move:0',
      pitchFromMidicents(5800),
      1,
      undefined
    );

    // 4. Draw note auditions on track-lead
    noteOn.mockClear();
    fireEvent.click(screen.getByRole('radio', { name: 'Pencil' }));
    drag(roll, { x: 390, y: rowY(72) }, { x: 420, y: rowY(72) });
    expect(noteOn).toHaveBeenCalledWith(
      'track-lead',
      'notes-editor-draw:0',
      pitchFromMidicents(7200),
      0.8,
      undefined
    );
  });

  it('falls back to PREVIEW_BUS_ID when the data-block is unplaced on the Desk', () => {
    const seeded = seededDataBlock();
    const { noteOn, roll } = mountEditor([seeded], seeded.id);

    fireEvent.pointerDown(screen.getByTitle(/^C4 · 0\.000 qn/), {
      clientX: 20,
      clientY: rowY(60),
      pointerId: 1,
    });
    fireEvent.pointerUp(roll, { clientX: 20, clientY: rowY(60), pointerId: 1 });
    expect(noteOn).toHaveBeenCalledWith(
      PREVIEW_BUS_ID,
      'notes-editor-select:0',
      pitchFromMidicents(6000),
      1,
      undefined
    );
  });
});

describe('useLiveAudition bus routing', () => {
  it('tracks dynamic defaultBusId and routes auditionOnBus to explicit busId', () => {
    const noteOn = vi.fn().mockResolvedValue(undefined);
    const engine = { ...silentAudioEngine(), noteOn };
    const apiRef: { current: ReturnType<typeof useLiveAudition> | null } = { current: null };
    function Probe({ busId }: { busId: string }) {
      apiRef.current = useLiveAudition(busId);
      return null;
    }

    const { rerender } = render(
      <AudioEngineProvider engine={engine}>
        <Probe busId="track-1" />
      </AudioEngineProvider>
    );

    apiRef.current?.audition('draw', [edoPitch(12, 0)], { velocity: 0.7 });
    expect(noteOn).toHaveBeenLastCalledWith('track-1', 'draw:0', edoPitch(12, 0), 0.7, undefined);

    rerender(
      <AudioEngineProvider engine={engine}>
        <Probe busId="track-2" />
      </AudioEngineProvider>
    );
    apiRef.current?.audition('select', [edoPitch(12, 4)], { velocity: 0.65 });
    expect(noteOn).toHaveBeenLastCalledWith(
      'track-2',
      'select:0',
      edoPitch(12, 4),
      0.65,
      undefined
    );

    apiRef.current?.auditionOnBus('track-9', 'score-click', [edoPitch(12, 7)], { velocity: 0.8 });
    expect(noteOn).toHaveBeenLastCalledWith(
      'track-9',
      'score-click:0',
      edoPitch(12, 7),
      0.8,
      undefined
    );
  });
});
