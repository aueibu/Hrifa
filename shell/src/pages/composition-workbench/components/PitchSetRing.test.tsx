import { act, fireEvent, render, screen, userEvent, waitFor, within } from '@test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioEngineProvider } from '../audio/AudioEngineProvider';
import { silentAudioEngine } from '../audio/audioTestUtils';
import { transportStore } from '../audio/transportStore';
import { CompositionSettingsProvider } from '../compositionSettings';
import type { PacketBlock } from '../dataBlock';
import type { StoredDataBlock } from '../dataBlocks/registry';
import { PITCH_SET_TYPE_ID } from '../dataBlocks/types/pitchSet';
import { DeskProvider, useDesk } from '../desk';
import { seedDesk } from '../deskTestUtils';
import { historyChangeCount, resetHistory, undo } from '../history';
import {
  NOTE_EDITOR_PREFERENCES_KEY,
  readNoteEditorPreferences,
  writeNoteEditorPreferences,
} from '../noteEditorPreferences';
import { HARMONIC_SOLIDIFY_ID, SNAP_TO_PITCH_SET_ID } from '../scene/modifiers';
import { SceneEvaluationProvider } from '../scene/SceneEvaluationContext';
import { writeSceneSession } from '../scene/sceneSession';
import {
  collectionBlock,
  modifierOf,
  notesBlock,
  objectBlock,
  pitchSetBlock,
  sceneBlock,
  trackBlock,
} from '../scene/sceneTestHelpers';
import { objectDataOf } from '../scene/sceneTypes';
import { useLiveSoundingCents } from '../scene/soundingPitches';
import { ModifierChainStrip } from './ModifierChainStrip';
import { NotesEditor } from './NotesEditor';
import { PitchSetRingControl } from './PitchSetRingControl';
import {
  PITCH_SET_PRESETS,
  buildPitchSetPacket,
  buildRingDisplayNotes,
  circularDistanceCents,
  extractNotePacketCents,
  formatPitchSetText,
  nearestPitchEntry,
  parsePitchSetText,
  readPitchSetEntries,
  togglePitchAtCents,
} from './pitchSetRingModel';
import { SequenceEditor } from './SequenceEditor';

let desk: ReturnType<typeof useDesk>;

function StripHarness({ dataBlockId }: { dataBlockId: string }) {
  desk = useDesk();
  return <ModifierChainStrip dataBlockId={dataBlockId} />;
}

function NotesHarness() {
  desk = useDesk();
  const dataBlock = desk.dataBlocks.find((block) => block.typeId === 'notes');
  return dataBlock ? <NotesEditor dataBlock={dataBlock} /> : null;
}

function SequenceHarness() {
  desk = useDesk();
  const dataBlock = desk.dataBlocks.find((block) => block.typeId === PITCH_SET_TYPE_ID);
  return dataBlock ? <SequenceEditor dataBlock={dataBlock} /> : null;
}

async function renderWithDesk(blocks: readonly StoredDataBlock[], ui: React.ReactNode) {
  await seedDesk([...blocks]);
  render(
    <AudioEngineProvider engine={silentAudioEngine()}>
      <CompositionSettingsProvider>
        <DeskProvider>{ui}</DeskProvider>
      </CompositionSettingsProvider>
    </AudioEngineProvider>
  );
  await waitFor(() => expect(desk.loading).toBe(false));
}

beforeEach(() => {
  localStorage.clear();
  resetHistory();
  writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'obj-1' });
});

describe('pitchSetRingModel', () => {
  it('parses JI ratios, note names, explicit cents, plain cents, and midicents, and rejects invalid tokens', () => {
    const ji = parsePitchSetText('1/1, 9/8, 5/4, 3/2');
    expect(ji.ok).toBe(true);
    const jiEntries = ji.ok ? ji.entries : [];
    expect(jiEntries.map((e) => e.label)).toEqual(['1/1', '9/8', '5/4', '3/2']);
    expect(jiEntries[2].cents).toBeCloseTo(386.3137, 3);

    const notes = parsePitchSetText('c, Eb, F♯, b♭4');
    expect(notes.ok).toBe(true);
    const noteEntries = notes.ok ? notes.entries : [];
    expect(noteEntries.map((e) => [e.label, e.cents])).toEqual([
      ['C', 0],
      ['Eb', 300],
      ['F#', 600],
      ['Bb4', 1000],
    ]);

    const mixedCents = parsePitchSetText('386.3c, 500, 6000, 6701.96');
    expect(mixedCents.ok).toBe(true);
    const mixedEntries = mixedCents.ok ? mixedCents.entries : [];
    expect(mixedEntries.map((e) => e.label)).toEqual(['1/1', '386.3c', '500c', '3/2']);

    const bad = parsePitchSetText('1/1, nope');
    expect(bad.ok).toBe(false);
  });

  it('toggles entries, round-trips packets, builds ring notes, and extracts note cents', () => {
    const start = [...PITCH_SET_PRESETS[0].entries];
    const removed = togglePitchAtCents(start, 386.31, 12);
    expect(removed).toHaveLength(6);
    expect(removed.some((e) => e.label === '5/4')).toBe(false);

    const addedFreehand = togglePitchAtCents(removed, 350.1234, 12);
    expect(addedFreehand).toHaveLength(7);
    const added = addedFreehand.find((e) => Math.abs(e.cents - 350.12) < 0.01);
    expect(added?.cents).toBe(350.12);
    expect(added?.label).toBe('350c');

    const packet = buildPitchSetPacket(start);
    const roundTripped = readPitchSetEntries(packet);
    expect(formatPitchSetText(roundTripped)).toBe('1/1, 9/8, 5/4, 4/3, 3/2, 5/3, 15/8');

    // Updating an existing Pitch Set packet preserves encoding, role, frame, and warnings
    const customBase = {
      ...packet,
      encoding: 'note-name' as const,
      role: 'pitchMaterial' as const,
      frame: { topology: 'cyclic' as const, extent: 1200 },
    };
    const updatedFromBase = buildPitchSetPacket(start.slice(0, 3), customBase);
    expect(updatedFromBase.encoding).toBe('note-name');
    expect(updatedFromBase.role).toBe('pitchMaterial');
    expect(updatedFromBase.frame).toEqual({ topology: 'cyclic', extent: 1200 });
    expect(updatedFromBase.items).toHaveLength(3);

    const display19 = buildRingDisplayNotes(start, 'edo', 19);
    expect(display19.selected.size).toBe(7);
    expect(display19.notes.length).toBeGreaterThan(7);

    const displayFree = buildRingDisplayNotes(start, 'free');
    expect(displayFree.notes).toHaveLength(7);
    expect(displayFree.selected.size).toBe(7);

    const clip = notesBlock('n-1', [
      { at: 0, pitches: [6000, 6700] },
      { at: 1, pitches: [6315] },
    ]);
    expect(extractNotePacketCents(clip.payload.packet)).toEqual([0, 315, 700]);
    expect(extractNotePacketCents(clip.payload.packet, 1200, ['n-1-1'])).toEqual([315]);

    const nearest = nearestPitchEntry(start, 700);
    expect(nearest?.label).toBe('3/2');
    expect(circularDistanceCents(nearest?.cents ?? 0, 700)).toBeCloseTo(1.955, 2);
    expect(nearestPitchEntry([], 700)).toBeNull();
  });
});

describe('Option A: Inline modifier Pitch Set Ring in ModifierPopover', () => {
  it('shows inline ring with clip overlay, commits dot/preset edits in one undo step, and creates + links via + New', async () => {
    const ps = pitchSetBlock('ps-1', [6000, 6386.31, 6701.96], 'JI Triad');
    const notes = notesBlock('notes-1', [{ at: 0, pitches: [6000, 6315] }], 'Lead');
    const obj = objectBlock(
      'obj-1',
      {
        primaryDataRef: { id: 'notes-1' },
        trackRef: { id: 'track-1' },
        modifiers: [
          modifierOf('mod-snap', SNAP_TO_PITCH_SET_ID, { set: 'ps-1' }),
          modifierOf('mod-snap-empty', SNAP_TO_PITCH_SET_ID, {}),
        ],
      },
      'Lead Clip'
    );
    const track = trackBlock('track-1', false, 'Track 1');
    const col = collectionBlock('col-1', ['track-1', 'obj-1']);
    const scene = sceneBlock('scene-1', 'col-1');

    await renderWithDesk(
      [scene, col, track, obj, notes, ps],
      <StripHarness dataBlockId="notes-1" />
    );

    const snapChips = await screen.findAllByRole('button', { name: /Snap to Pitch Set/ });
    await userEvent.click(snapChips[0]);

    const dialog = await screen.findByRole('dialog', { name: 'Snap to Pitch Set modifier' });
    expect(
      within(dialog).getByRole('group', { name: 'Pitch set ring with 3 active pitches' })
    ).toBeInTheDocument();
    expect(within(dialog).getAllByTestId('clip-ring-tick')).toHaveLength(2);
    expect(within(dialog).getAllByTestId('clip-snap-line')).toHaveLength(1);

    const beforeHistory = historyChangeCount();
    const dot98 = within(dialog).getByRole('button', { name: /9\/8/ });
    await userEvent.click(dot98);

    await waitFor(() => {
      const updatedPs = desk.dataBlocks.find((b) => b.id === 'ps-1') as PacketBlock;
      expect(readPitchSetEntries(updatedPs.payload.packet)).toHaveLength(4);
    });
    expect(historyChangeCount()).toBe(beforeHistory + 1);

    act(() => {
      undo();
    });
    await waitFor(() => {
      const revertedPs = desk.dataBlocks.find((b) => b.id === 'ps-1') as PacketBlock;
      expect(readPitchSetEntries(revertedPs.payload.packet)).toHaveLength(3);
    });

    // Open unlinked Snap modifier and click "+ New"
    await userEvent.click(snapChips[1]);
    const emptyDialog = await screen.findByRole('dialog', { name: 'Snap to Pitch Set modifier' });
    const countBeforeNew = desk.dataBlocks.length;

    await userEvent.click(
      within(emptyDialog).getByRole('button', {
        name: 'New Pitch set for Pitch set of Snap to Pitch Set',
      })
    );

    await waitFor(() => {
      expect(desk.dataBlocks.length).toBe(countBeforeNew + 1);
      const updatedObj = objectDataOf(desk.allDataBlocks.find((b) => b.id === 'obj-1'));
      expect(updatedObj?.modifiers[1].refs.set?.id).toBeTruthy();
    });
    expect(
      within(emptyDialog).getByRole('group', { name: 'Pitch set ring with 7 active pitches' })
    ).toBeInTheDocument();

    // One undo reverts both the created Pitch Set block and the modifier reference link
    act(() => {
      undo();
    });
    await waitFor(() => {
      expect(desk.dataBlocks.length).toBe(countBeforeNew);
      const revertedObj = objectDataOf(desk.allDataBlocks.find((b) => b.id === 'obj-1'));
      expect(revertedObj?.modifiers[1].refs.set).toBeNull();
    });
  });
});

describe('Option B: Floating draggable PitchRingRadar in NotesEditor', () => {
  it('opens from header Ring button, plots Harmonic Solidify output, commits one undo step, drags, resets, and closes on Escape', async () => {
    const ps = pitchSetBlock('ps-1', [6000, 6701.96], 'Fifth');
    const notes = notesBlock('notes-1', [{ at: 0, pitches: [6000] }], 'Lead');
    const obj = objectBlock(
      'obj-1',
      {
        primaryDataRef: { id: 'notes-1' },
        trackRef: { id: 'track-1' },
        modifiers: [
          modifierOf('mod-hs', HARMONIC_SOLIDIFY_ID, {}, { anchor: 1, count: 3, stride: 1 }),
        ],
      },
      'Lead Clip'
    );
    const track = trackBlock('track-1', false, 'Track 1');
    const col = collectionBlock('col-1', ['track-1', 'obj-1']);
    const scene = sceneBlock('scene-1', 'col-1');

    await renderWithDesk([scene, col, track, obj, notes, ps], <NotesHarness />);

    const ringBtn = await screen.findByRole('button', { name: 'Ring' });
    expect(ringBtn).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(ringBtn);
    expect(ringBtn).toHaveAttribute('aria-pressed', 'true');

    const radar = await screen.findByRole('dialog', { name: 'Pitch Ring radar' });
    // Harmonic Solidify from C4 with anchor=1, count=3 produces 1/1 (0c) and 3/2 (701.96c)
    expect(within(radar).getAllByTestId('clip-ring-tick')).toHaveLength(2);
    expect(within(radar).getByText('Modifier output')).toBeInTheDocument();

    const historyBefore = historyChangeCount();
    const dot54 = within(radar).getByRole('button', { name: /5\/4/ });
    await userEvent.click(dot54);

    await waitFor(() => {
      const updatedPs = desk.dataBlocks.find((b) => b.id === 'ps-1') as PacketBlock;
      expect(readPitchSetEntries(updatedPs.payload.packet)).toHaveLength(3);
    });
    expect(historyChangeCount()).toBe(historyBefore + 1);

    act(() => {
      undo();
    });
    await waitFor(() => {
      const revertedPs = desk.dataBlocks.find((b) => b.id === 'ps-1') as PacketBlock;
      expect(readPitchSetEntries(revertedPs.payload.packet)).toHaveLength(2);
    });

    // Dragging repositions, double-clicking header resets
    const handle = within(radar).getByTestId('pitch-ring-drag-handle');
    fireEvent.pointerDown(handle, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 140, clientY: 125 });
    fireEvent.pointerUp(window);
    expect(radar.style.left).not.toBe('');
    expect(radar.style.top).not.toBe('');

    fireEvent.doubleClick(handle);
    expect(radar.style.left).toBe('');
    expect(radar.style.top).toBe('');

    // Dragging the bottom-right corner resizes the radar width; double-click resets it
    const resizeHandle = within(radar).getByTestId('pitch-ring-resize-handle');
    fireEvent.pointerDown(resizeHandle, { button: 0, clientX: 296, clientY: 200 });
    fireEvent.pointerMove(window, { clientX: 376, clientY: 240 });
    fireEvent.pointerUp(window);
    expect(radar.style.width).toBe('376px');

    fireEvent.doubleClick(resizeHandle);
    expect(radar.style.width).toBe('');

    // Click + scroll wheel on the title bar adjusts idle opacity and shows the pop-up readout
    const titleEl = within(radar).getByText(/Pitch Ring/);
    fireEvent.pointerDown(titleEl, { button: 0, clientX: 120, clientY: 20 });
    fireEvent.wheel(titleEl, { deltaY: -100, buttons: 1 });
    fireEvent.pointerUp(window);
    expect(within(radar).getByTestId('pitch-ring-opacity-readout')).toHaveTextContent(
      'Opacity 41%'
    );
    expect(radar.style.getPropertyValue('--radar-idle-opacity')).toBe('0.41');

    // Plain scroll wheel after releasing pointer does NOT adjust opacity
    fireEvent.wheel(titleEl, { deltaY: -100, buttons: 0 });
    expect(radar.style.getPropertyValue('--radar-idle-opacity')).toBe('0.41');

    // Selecting "None (radar only)" does not clobber Piano Roll's tuningRowSource and persists on reopen
    act(() => {
      writeNoteEditorPreferences({
        ...readNoteEditorPreferences(),
        tuningRowSource: 'project-edo',
      });
    });
    const sourceSelect = within(radar).getByRole('combobox', {
      name: 'Desk pitch set for radar',
    });
    await userEvent.click(sourceSelect);
    await userEvent.click(await screen.findByRole('option', { name: 'None (radar only)' }));
    expect(readNoteEditorPreferences().tuningRowSource).toBe('project-edo');
    expect(localStorage.getItem(NOTE_EDITOR_PREFERENCES_KEY)).toContain('project-edo');

    // Escape when focus is outside the radar (e.g. on Piano Roll or a sibling overlay) does NOT close the radar
    const outsideBtn = document.createElement('button');
    document.body.appendChild(outsideBtn);
    outsideBtn.focus();
    act(() => {
      fireEvent.keyDown(outsideBtn, { key: 'Escape' });
    });
    expect(screen.getByRole('dialog', { name: 'Pitch Ring radar' })).toBeInTheDocument();
    outsideBtn.remove();

    // Escape while a docker is maximized yields to fullscreen restore even when focus is inside the radar
    const maximizedHost = document.createElement('div');
    maximizedHost.setAttribute('data-maximized', 'true');
    document.body.appendChild(maximizedHost);
    radar.focus();
    act(() => {
      fireEvent.keyDown(radar, { key: 'Escape' });
    });
    expect(screen.getByRole('dialog', { name: 'Pitch Ring radar' })).toBeInTheDocument();
    maximizedHost.remove();

    // Escape when focus is inside the radar (and not maximized) closes cleanly
    radar.focus();
    act(() => {
      fireEvent.keyDown(radar, { key: 'Escape' });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Pitch Ring radar' })).toBeNull();
    });

    // Reopening remembers "None (radar only)"
    await userEvent.click(ringBtn);
    const reopened = await screen.findByRole('dialog', { name: 'Pitch Ring radar' });
    expect(
      within(reopened).getByRole('combobox', { name: 'Desk pitch set for radar' })
    ).toHaveValue('None (radar only)');
  });
});

describe('Option C: Split Pitch Set SequenceEditor', () => {
  it('renders Ring + Item List split, loads presets in one undo step, and rejects invalid text inline', async () => {
    const ps = pitchSetBlock('ps-1', [6000, 6700], 'My Set');
    await renderWithDesk([ps], <SequenceHarness />);

    const region = await screen.findByRole('region', { name: 'Pitch set sequence editor' });
    expect(
      within(region).getByRole('group', { name: 'Pitch set ring with 2 active pitches' })
    ).toBeInTheDocument();
    expect(within(region).getByRole('list', { name: 'Sequence items' })).toBeInTheDocument();

    const historyBefore = historyChangeCount();
    const presetInput = within(region).getByRole('combobox', { name: 'Load pitch set preset' });
    await userEvent.click(presetInput);
    await userEvent.click(await screen.findByRole('option', { name: '5-Limit JI Major' }));

    await waitFor(() => {
      const updated = desk.dataBlocks.find((b) => b.id === 'ps-1') as PacketBlock;
      expect(updated.payload.packet.items).toHaveLength(7);
      expect(within(region).getAllByRole('listitem')).toHaveLength(7);
    });
    expect(historyChangeCount()).toBe(historyBefore + 1);

    act(() => {
      undo();
    });
    await waitFor(() => {
      const reverted = desk.dataBlocks.find((b) => b.id === 'ps-1') as PacketBlock;
      expect(reverted.payload.packet.items).toHaveLength(2);
      expect(within(region).getAllByRole('listitem')).toHaveLength(2);
    });

    // Invalid text shows concise inline error without mutating desk
    const textInput = within(region).getByRole('textbox', { name: 'Pitch set ratios or notes' });
    await userEvent.clear(textInput);
    await userEvent.type(textInput, 'bad_token{Enter}');
    expect(within(region).getByRole('status')).toHaveTextContent(/Unrecognized pitch/);
    expect(
      (desk.dataBlocks.find((b) => b.id === 'ps-1') as PacketBlock).payload.packet.items
    ).toHaveLength(2);
  });
});

describe('Live sounding dots on PitchSetRingControl & PitchRingRadar', () => {
  it('lights matching pitch-set dots green and shows ghosts for out-of-set soundingCents', () => {
    const entries = [
      { cents: 0, label: '1/1' },
      { cents: 386.31, label: '5/4' },
      { cents: 701.96, label: '3/2' },
    ];
    const { rerender } = render(
      <PitchSetRingControl entries={entries} soundingCents={[0, 350, 700]} />
    );

    const dot11 = screen.getByRole('button', { name: /1\/1.*sounding/ });
    const dot32 = screen.getByRole('button', { name: /3\/2.*sounding/ });
    const dot54 = screen.getByRole('button', { name: /5\/4/ });
    expect(dot11.getAttribute('class')).toMatch(/dotLit/);
    expect(dot32.getAttribute('class')).toMatch(/dotLit/);
    expect(dot54.getAttribute('aria-label')).not.toContain('sounding');
    expect(screen.getByTestId('ring-ghost')).toHaveAttribute('aria-label', 'Sounding pitch 350c');

    rerender(<PitchSetRingControl entries={entries} soundingCents={[]} />);
    const dot11Stopped = screen.getByRole('button', { name: /1\/1/ });
    expect(dot11Stopped.getAttribute('class')).not.toMatch(/dotLit/);
    expect(screen.queryByTestId('ring-ghost')).toBeNull();
  });

  it('updates useLiveSoundingCents on pitch-set change only', async () => {
    let latestCents: readonly number[] = [];
    let renderCount = 0;
    function Probe() {
      renderCount += 1;
      latestCents = useLiveSoundingCents();
      return null;
    }

    const standalone = render(<Probe />);
    expect(latestCents).toEqual([]);
    standalone.unmount();

    transportStore.reset();
    renderCount = 0;
    const notes = notesBlock(
      'notes-1',
      [
        { at: 0, length: 1, pitches: [6000, 6700] },
        { at: 1, length: 1, pitches: [6400] },
      ],
      'Lead'
    );
    const track = trackBlock('track-1', false, 'Track 1');
    const obj = objectBlock(
      'obj-1',
      { primaryDataRef: { id: 'notes-1' }, trackRef: { id: 'track-1' } },
      'Clip'
    );
    const col = collectionBlock('col-1', ['track-1', 'obj-1']);
    const scene = sceneBlock('scene-1', 'col-1');

    let rafCallbacks = new Map<number, (nowMs: number) => void>();
    let nextRafId = 1;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      const id = nextRafId;
      nextRafId += 1;
      rafCallbacks.set(id, cb);
      return id;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      rafCallbacks.delete(id);
    });

    await seedDesk([scene, col, track, obj, notes]);
    render(
      <AudioEngineProvider engine={silentAudioEngine()}>
        <CompositionSettingsProvider>
          <DeskProvider>
            <SceneEvaluationProvider>
              <Probe />
            </SceneEvaluationProvider>
          </DeskProvider>
        </CompositionSettingsProvider>
      </AudioEngineProvider>
    );
    await waitFor(() => expect(renderCount).toBeGreaterThan(0));
    expect(latestCents).toEqual([]);
    expect(rafCallbacks.size).toBe(0);

    const flushFrame = (nowMs: number) => {
      const pending = Array.from(rafCallbacks.entries());
      rafCallbacks = new Map();
      for (const [, cb] of pending) {
        cb(nowMs);
      }
    };

    act(() => {
      transportStore.setPlayheadQuarters(0.25);
      transportStore.setPlaying(true);
    });
    await waitFor(() => expect(latestCents).toEqual([0, 700]));

    const rendersAfterStart = renderCount;
    // Frame inside the same note [0, 1) must NOT trigger a React re-render
    act(() => {
      transportStore.setPlayheadQuartersSilent(0.5);
      flushFrame(100);
    });
    expect(renderCount).toBe(rendersAfterStart);
    expect(latestCents).toEqual([0, 700]);

    // Moving into second note [1, 2) updates to [400]
    act(() => {
      transportStore.setPlayheadQuartersSilent(1.25);
      flushFrame(150);
    });
    expect(latestCents).toEqual([400]);

    act(() => {
      transportStore.setPlaying(false);
    });
    expect(latestCents).toEqual([]);
    expect(rafCallbacks.size).toBe(0);

    vi.restoreAllMocks();
    transportStore.reset();
  });

  it('lights PitchRingRadar dots during live playback and clears when stopped', async () => {
    transportStore.reset();
    const ps = pitchSetBlock('ps-1', [6000, 6386.31, 6701.96], 'JI Triad');
    const notes = notesBlock(
      'notes-1',
      [
        { at: 0, length: 1, pitches: [6000, 6701.96] },
        { at: 1, length: 1, pitches: [6350] },
      ],
      'Lead'
    );
    const obj = objectBlock(
      'obj-1',
      { primaryDataRef: { id: 'notes-1' }, trackRef: { id: 'track-1' } },
      'Lead Clip'
    );
    const track = trackBlock('track-1', false, 'Track 1');
    const col = collectionBlock('col-1', ['track-1', 'obj-1']);
    const scene = sceneBlock('scene-1', 'col-1');

    await renderWithDesk(
      [scene, col, track, obj, notes, ps],
      <SceneEvaluationProvider>
        <NotesHarness />
      </SceneEvaluationProvider>
    );

    await userEvent.click(await screen.findByRole('button', { name: 'Ring' }));
    const radar = await screen.findByRole('dialog', { name: 'Pitch Ring radar' });

    const dot11Idle = within(radar).getByRole('button', { name: /1\/1/ });
    expect(dot11Idle.getAttribute('class')).not.toMatch(/dotLit/);

    act(() => {
      transportStore.setPlayheadQuarters(0.25);
      transportStore.setPlaying(true);
    });

    await waitFor(() => {
      const dot11Lit = within(radar).getByRole('button', { name: /1\/1.*sounding/ });
      const dot32Lit = within(radar).getByRole('button', { name: /3\/2.*sounding/ });
      expect(dot11Lit.getAttribute('class')).toMatch(/dotLit/);
      expect(dot32Lit.getAttribute('class')).toMatch(/dotLit/);
    });
    const dot54 = within(radar).getByRole('button', { name: /5\/4/ });
    expect(dot54.getAttribute('aria-label')).not.toContain('sounding');

    act(() => {
      transportStore.setPlaying(false);
    });
    await waitFor(() => {
      const dot11Stopped = within(radar).getByRole('button', { name: /1\/1/ });
      expect(dot11Stopped.getAttribute('class')).not.toMatch(/dotLit/);
    });
    transportStore.reset();
  });
});
