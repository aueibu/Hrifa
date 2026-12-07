import { act, fireEvent, render, screen, userEvent, waitFor, within } from '@test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pitchFromMidicents } from '../../../lib/pitch-output/pitch';
import { AudioEngineProvider } from '../audio/AudioEngineProvider';
import { silentAudioEngine } from '../audio/audioTestUtils';
import { CompositionSettingsProvider, useCompositionSettingsActions } from '../compositionSettings';
import type { PacketBlock } from '../dataBlock';
import type { StoredDataBlock } from '../dataBlocks/registry';
import { DeskProvider, useDesk } from '../desk';
import { seedDesk } from '../deskTestUtils';
import { canUndo, historyChangeCount, resetHistory, undo } from '../history';
import type { NoteEventValue } from '../melodicization';
import { packet, type DataItem } from '../model';
import { musicalDuration, musicalPosition, rationalToNumber } from '../musicalTime';
import { writeSceneSession } from '../scene/sceneSession';
import {
  collectionBlock,
  modifierOf,
  objectBlock,
  sceneBlock,
  trackBlock,
} from '../scene/sceneTestHelpers';
import { NotesEditor } from './NotesEditor';

let desk: ReturnType<typeof useDesk>;
let settingsActions: ReturnType<typeof useCompositionSettingsActions>;

function Harness() {
  desk = useDesk();
  settingsActions = useCompositionSettingsActions();
  const dataBlock = desk.dataBlocks.find((block) => block.typeId === 'notes');
  return dataBlock ? <NotesEditor dataBlock={dataBlock} /> : null;
}

function makeNote(
  id: string,
  start: number,
  length: number,
  pitchesMc: number[],
  velocity = 0.8
): DataItem<NoteEventValue> {
  return {
    id,
    value: {
      onset: musicalPosition(start),
      interOnset: musicalDuration(length),
      duration: musicalDuration(length),
      pitches: pitchesMc.map((mc) => pitchFromMidicents(mc)),
      velocity,
    },
    label: id,
    provenance: [],
  };
}

function makeNotesBlock(id: string, items: DataItem<NoteEventValue>[]): PacketBlock {
  return {
    schemaVersion: 2,
    typeId: 'notes',
    id,
    name: 'Lead Notes',
    createdAt: '2026-11-11T00:00:00Z',
    payload: {
      kind: 'packet',
      packet: {
        ...packet('events', 'note', items),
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

async function openNotes(blocks: readonly StoredDataBlock[]) {
  await seedDesk([...blocks]);
  render(
    <AudioEngineProvider engine={silentAudioEngine()}>
      <CompositionSettingsProvider>
        <DeskProvider>
          <Harness />
        </DeskProvider>
      </CompositionSettingsProvider>
    </AudioEngineProvider>
  );
  await waitFor(() => expect(desk.loading).toBe(false));
  return screen.findByRole('group', { name: /Notes piano roll/ });
}

const rowY = (midi: number) => (127 - midi) * 22 + 11;

function pickNote(roll: Element, title: RegExp, x: number, y: number, shiftKey = false) {
  fireEvent.pointerDown(screen.getByTitle(title), {
    clientX: x,
    clientY: y,
    shiftKey,
    pointerId: 1,
  });
  fireEvent.pointerUp(roll, { clientX: x, clientY: y, pointerId: 1 });
}

function noteItems(): DataItem<NoteEventValue>[] {
  const block = desk.dataBlocks.find((entry) => entry.typeId === 'notes')!;
  return block.payload.packet.items as DataItem<NoteEventValue>[];
}

function noteOnsetQ(id: string): number {
  const item = noteItems().find((entry) => entry.id === id)!;
  return rationalToNumber(item.value.onset.quarterNotes);
}

beforeEach(() => {
  localStorage.clear();
  resetHistory();
});

describe('SelectionQuickBar', () => {
  it('shows voice count for 2+ selected notes or multi-pitch chord', async () => {
    const roll = await openNotes([
      makeNotesBlock('notes-1', [
        makeNote('n1', 0, 1, [6000]),
        makeNote('n2', 0, 1, [6400]),
        makeNote('n3', 0, 1, [6700]),
      ]),
    ]);

    expect(screen.queryByLabelText('Selection quick-bar')).toBeNull();

    // 1 selected note -> still hidden
    pickNote(roll, /^C4 · 0\.000 qn/, 16, rowY(60));
    expect(screen.queryByLabelText('Selection quick-bar')).toBeNull();

    // 2nd and 3rd selected notes -> appears with "3 selected"
    pickNote(roll, /^E4 · 0\.000 qn/, 16, rowY(64), true);
    pickNote(roll, /^G4 · 0\.000 qn/, 16, rowY(67), true);
    const bar = await screen.findByLabelText('Selection quick-bar');
    expect(within(bar).getByText('3 selected')).toBeInTheDocument();
    expect(within(bar).getByRole('button', { name: 'Strum...' })).toBeInTheDocument();
    expect(within(bar).getByRole('button', { name: 'Humanize...' })).toBeInTheDocument();
  });

  it('counts pitches inside a single multi-pitch chord item', async () => {
    const roll = await openNotes([
      makeNotesBlock('notes-chord', [makeNote('chord-1', 0, 2, [6000, 6400, 6700])]),
    ]);

    expect(screen.queryByLabelText('Selection quick-bar')).toBeNull();
    // Click one pitch of the multi-pitch chord item
    pickNote(roll, /^C4 · 0\.000 qn/, 16, rowY(60));

    const bar = await screen.findByLabelText('Selection quick-bar');
    expect(within(bar).getByText('3 selected')).toBeInTheDocument();
  });

  it('dismisses for current selection and reappears when selection changes', async () => {
    const roll = await openNotes([
      makeNotesBlock('notes-1', [
        makeNote('n1', 0, 1, [6000]),
        makeNote('n2', 0, 1, [6400]),
        makeNote('n3', 1, 1, [6700]),
      ]),
    ]);

    pickNote(roll, /^C4 · 0\.000 qn/, 16, rowY(60));
    pickNote(roll, /^E4 · 0\.000 qn/, 16, rowY(64), true);

    const bar = await screen.findByLabelText('Selection quick-bar');
    await userEvent.click(within(bar).getByRole('button', { name: 'Dismiss selection quick-bar' }));
    expect(screen.queryByLabelText('Selection quick-bar')).toBeNull();

    // Adding a 3rd note changes selectionKey, so the bar reappears
    pickNote(roll, /^G4 · 1\.000 qn/, 80, rowY(67), true);
    expect(await screen.findByLabelText('Selection quick-bar')).toHaveTextContent('3 selected');
  });

  it('hides in Rhythm mode and in read-only Show Output mode', async () => {
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'obj-1' });
    const notes = makeNotesBlock('notes-1', [
      makeNote('n1', 0, 1, [6000]),
      makeNote('n2', 0, 1, [6400]),
    ]);
    const obj = objectBlock(
      'obj-1',
      {
        primaryDataRef: { id: 'notes-1' },
        trackRef: { id: 'track-1' },
        modifiers: [modifierOf('mod-1', 'transpose', {}, { unit: 'cents', cents: 200 })],
      },
      'Clip'
    );
    const track = trackBlock('track-1', false, 'Track 1');
    const col = collectionBlock('col-1', ['track-1', 'obj-1']);
    const scene = sceneBlock('scene-1', 'col-1');

    const roll = await openNotes([scene, col, track, obj, notes]);
    pickNote(roll, /^C4 · 0\.000 qn/, 16, rowY(60));
    pickNote(roll, /^E4 · 0\.000 qn/, 16, rowY(64), true);
    expect(await screen.findByLabelText('Selection quick-bar')).toBeInTheDocument();

    // Switch to Rhythm mode -> hidden
    await userEvent.click(screen.getByRole('button', { name: 'Rhythm' }));
    expect(screen.queryByLabelText('Selection quick-bar')).toBeNull();

    // Back to Pitch mode -> visible again
    await userEvent.click(screen.getByRole('button', { name: 'Pitch' }));
    expect(await screen.findByLabelText('Selection quick-bar')).toBeInTheDocument();

    // Switch to Show Output -> hidden
    await userEvent.click(screen.getByRole('button', { name: /Preview/ }));
    await userEvent.click(await screen.findByText('Show Output'));
    expect(screen.queryByLabelText('Selection quick-bar')).toBeNull();
  });

  it('renders live Strum ghosts, sweep, and source dim without history', async () => {
    const roll = await openNotes([
      makeNotesBlock('notes-1', [
        makeNote('n1', 0, 1, [6000]),
        makeNote('n2', 0, 1, [6400]),
        makeNote('n3', 0, 1, [6700]),
      ]),
    ]);
    pickNote(roll, /^C4 · 0\.000 qn/, 16, rowY(60));
    pickNote(roll, /^E4 · 0\.000 qn/, 16, rowY(64), true);
    pickNote(roll, /^G4 · 0\.000 qn/, 16, rowY(67), true);
    resetHistory();
    const beforeCount = historyChangeCount();

    await userEvent.click(screen.getByRole('button', { name: 'Strum...' }));
    const dialog = await screen.findByRole('dialog', { name: 'Strum selection' });

    // Live preview ghosts + chord sweep appear immediately and source notes dim
    expect(document.querySelectorAll('[data-ghost-overlay="pinned"]').length).toBeGreaterThan(0);
    const trailsSvg = screen.getByTestId('piano-roll-trails');
    expect(trailsSvg.querySelector('[data-trail-sweep="true"]')).not.toBeNull();
    const rollArea = roll.closest('[class*="rollArea"]') as HTMLElement;
    expect(rollArea.style.getPropertyValue('--roll-source-opacity')).toBe('0.48');

    // Scrub/edit Span to 0.5 Q -> ghost positions update live, undo history stays clean
    const spanSpin = within(dialog).getByRole('spinbutton', { name: 'Span of Strum' });
    fireEvent.pointerDown(spanSpin, { button: 0, clientX: 10 });
    fireEvent.pointerUp(spanSpin, { button: 0, clientX: 10, ctrlKey: true });
    const spanInput = await within(dialog).findByRole('textbox', { name: 'Span of Strum' });
    fireEvent.change(spanInput, { target: { value: '0.5' } });
    fireEvent.keyDown(spanInput, { key: 'Enter' });

    await waitFor(() => {
      const ghosts = Array.from(
        document.querySelectorAll<HTMLElement>('[data-ghost-overlay="pinned"]')
      );
      // 0.5 Q * 64 px/Q = 32 px
      expect(ghosts.some((el) => el.style.left === '32px')).toBe(true);
    });
    expect(canUndo()).toBe(false);
    expect(historyChangeCount()).toBe(beforeCount);
  });

  it('closes on Escape and Cancel without dirtying history or selection', async () => {
    const roll = await openNotes([
      makeNotesBlock('notes-1', [makeNote('n1', 0, 1, [6000]), makeNote('n2', 0, 1, [6400])]),
    ]);
    pickNote(roll, /^C4 · 0\.000 qn/, 16, rowY(60));
    pickNote(roll, /^E4 · 0\.000 qn/, 16, rowY(64), true);
    resetHistory();

    // Open and press Escape
    await userEvent.click(screen.getByRole('button', { name: 'Strum...' }));
    expect(await screen.findByRole('dialog', { name: 'Strum selection' })).toBeInTheDocument();
    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Strum selection' })).toBeNull();
    });
    expect(roll).toHaveAccessibleName(/2 selected/);
    expect(screen.getByLabelText('Selection quick-bar')).toBeInTheDocument();
    expect(canUndo()).toBe(false);

    // Open and click Cancel
    await userEvent.click(screen.getByRole('button', { name: 'Strum...' }));
    const dialog = await screen.findByRole('dialog', { name: 'Strum selection' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Strum selection' })).toBeNull();
    expect(roll).toHaveAccessibleName(/2 selected/);
    expect(canUndo()).toBe(false);
  });

  it('commits Strum to desk in ONE undo step and restores original onsets on undo', async () => {
    const roll = await openNotes([
      makeNotesBlock('notes-1', [
        makeNote('n1', 0, 1, [6000]),
        makeNote('n2', 0, 1, [6400]),
        makeNote('n3', 0, 1, [6700]),
      ]),
    ]);
    pickNote(roll, /^C4 · 0\.000 qn/, 16, rowY(60));
    pickNote(roll, /^E4 · 0\.000 qn/, 16, rowY(64), true);
    pickNote(roll, /^G4 · 0\.000 qn/, 16, rowY(67), true);
    resetHistory();
    const beforeCount = historyChangeCount();

    await userEvent.click(screen.getByRole('button', { name: 'Strum...' }));
    const dialog = await screen.findByRole('dialog', { name: 'Strum selection' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply' }));

    expect(screen.queryByRole('dialog', { name: 'Strum selection' })).toBeNull();
    expect(noteOnsetQ('n1')).toBeCloseTo(0, 4);
    expect(noteOnsetQ('n2')).toBeCloseTo(0.0625, 4);
    expect(noteOnsetQ('n3')).toBeCloseTo(0.125, 4);
    expect(canUndo()).toBe(true);
    expect(historyChangeCount() - beforeCount).toBe(1);

    act(() => {
      undo();
    });
    await waitFor(() => {
      expect(noteOnsetQ('n2')).toBe(0);
      expect(noteOnsetQ('n3')).toBe(0);
    });
  });

  it('uses project BPM for Finger Jitter ms, re-rolls seed, commits once', async () => {
    const roll = await openNotes([
      makeNotesBlock('notes-1', [
        makeNote('n1', 2, 1, [6000], 0.8),
        makeNote('n2', 2, 1, [6400], 0.8),
      ]),
    ]);
    pickNote(roll, /^C4 · 2\.000 qn/, 140, rowY(60));
    pickNote(roll, /^E4 · 2\.000 qn/, 140, rowY(64), true);
    resetHistory();

    await userEvent.click(screen.getByRole('button', { name: 'Humanize...' }));
    const dialog = await screen.findByRole('dialog', { name: 'Humanize selection' });

    // Switch Unit -> Milliseconds
    const unitInput = within(dialog).getByRole('combobox', { name: 'Unit of Humanize' });
    await userEvent.click(unitInput);
    await userEvent.click(await screen.findByRole('option', { name: 'Milliseconds' }));

    const ghostDeltaPx = () => {
      const ghosts = Array.from(
        document.querySelectorAll<HTMLElement>('[data-ghost-overlay="pinned"]')
      );
      return ghosts.map((el) => Math.abs(parseFloat(el.style.left) - 128));
    };

    // At 60 BPM vs 180 BPM, ms->beats scales 3x
    act(() => {
      settingsActions.updateTransport({ tempo: 60 });
    });
    const deltasAt60 = ghostDeltaPx();
    expect(deltasAt60.length).toBeGreaterThan(0);

    act(() => {
      settingsActions.updateTransport({ tempo: 180 });
    });
    const deltasAt180 = ghostDeltaPx();
    expect(deltasAt180[0] / deltasAt60[0]).toBeCloseTo(3, 1);

    // Re-roll seed updates seed value, and closing & re-opening rolls a fresh seed every time
    const seedSpin = within(dialog).getByRole('spinbutton', { name: 'Seed of Humanize' });
    const seedBefore = seedSpin.getAttribute('aria-valuenow');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Re-roll' }));
    const seedAfterReroll = seedSpin.getAttribute('aria-valuenow');
    expect(seedAfterReroll).not.toBe(seedBefore);

    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await userEvent.click(screen.getByRole('button', { name: 'Humanize...' }));
    const reopened = await screen.findByRole('dialog', { name: 'Humanize selection' });
    const reopenedSeed = within(reopened)
      .getByRole('spinbutton', { name: 'Seed of Humanize' })
      .getAttribute('aria-valuenow');
    expect(reopenedSeed).not.toBe(seedAfterReroll);

    // Apply commits in ONE undo step
    resetHistory();
    const beforeApply = historyChangeCount();
    await userEvent.click(within(reopened).getByRole('button', { name: 'Apply' }));
    expect(screen.queryByRole('dialog', { name: 'Humanize selection' })).toBeNull();
    expect(historyChangeCount() - beforeApply).toBe(1);
    expect(noteOnsetQ('n1')).not.toBe(2);
    expect(noteItems().find((entry) => entry.id === 'n1')!.value.velocity).not.toBe(0.8);
    act(() => {
      undo();
    });
    await waitFor(() => {
      expect(noteOnsetQ('n1')).toBe(2);
      expect(noteItems().find((entry) => entry.id === 'n1')!.value.velocity).toBe(0.8);
    });
  });

  it('commits chord Strum keeping exploded voices selected and closes outside', async () => {
    const roll = await openNotes([
      makeNotesBlock('notes-chord', [makeNote('chord-1', 0, 2, [6000, 6400, 6700])]),
    ]);
    pickNote(roll, /^C4 · 0\.000 qn/, 16, rowY(60));
    resetHistory();

    await userEvent.click(screen.getByRole('button', { name: 'Strum...' }));
    expect(await screen.findByRole('dialog', { name: 'Strum selection' })).toBeInTheDocument();

    // Multi-pitch chord item emits sweep curve in live preview
    expect(
      screen.getByTestId('piano-roll-trails').querySelector('[data-trail-sweep="true"]')
    ).not.toBeNull();

    // Click outside closes the popover without committing
    fireEvent.pointerDown(roll);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Strum selection' })).toBeNull();
    });
    expect(canUndo()).toBe(false);

    // Re-open and Apply -> explodes chord-1 into 3 voices in one undo step, keeping them selected
    await userEvent.click(screen.getByRole('button', { name: 'Strum...' }));
    const dialog = await screen.findByRole('dialog', { name: 'Strum selection' });
    const beforeApply = historyChangeCount();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply' }));

    expect(historyChangeCount() - beforeApply).toBe(1);
    expect(noteItems().map((item) => item.id)).toEqual(['chord-1:v0', 'chord-1:v1', 'chord-1:v2']);
    expect(roll).toHaveAccessibleName(/3 selected/);
    expect(noteOnsetQ('chord-1:v0')).toBeCloseTo(0, 4);
    expect(noteOnsetQ('chord-1:v1')).toBeCloseTo(0.0625, 4);
    expect(noteOnsetQ('chord-1:v2')).toBeCloseTo(0.125, 4);
    act(() => {
      undo();
    });
    await waitFor(() => {
      expect(noteItems().map((item) => item.id)).toEqual(['chord-1']);
    });
  });

  it('can be dragged by its grip or popover header, flips below near top, and resets on double-click', async () => {
    const roll = await openNotes([
      makeNotesBlock('notes-1', [
        makeNote('n1', 0, 1, [6000]),
        makeNote('n2', 0, 1, [6400]),
        makeNote('n3', 1, 1, [6700]),
      ]),
    ]);
    pickNote(roll, /^C4 · 0\.000 qn/, 16, rowY(60));
    pickNote(roll, /^E4 · 0\.000 qn/, 16, rowY(64), true);

    const bar = await screen.findByLabelText('Selection quick-bar');
    const rollArea = bar.parentElement as HTMLElement;
    vi.spyOn(rollArea, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 500));
    vi.spyOn(bar, 'getBoundingClientRect').mockReturnValue(new DOMRect(280, 360, 240, 28));

    // Drag grip handle near the top-left of the roll area
    const handle = within(bar).getByTestId('quick-bar-drag-handle');
    fireEvent.pointerDown(handle, { button: 0, clientX: 300, clientY: 370 });
    fireEvent.pointerMove(window, { clientX: 60, clientY: 20 });
    fireEvent.pointerUp(window, { clientX: 60, clientY: 20 });

    expect(bar).toHaveAttribute('data-positioned', 'true');
    expect(bar.style.left).toBe('40px');
    expect(bar.style.top).toBe('10px');

    // Opening Strum near the top edge auto-flips the popover below the bar
    await userEvent.click(within(bar).getByRole('button', { name: 'Strum...' }));
    const dialog = await screen.findByRole('dialog', { name: 'Strum selection' });
    expect(dialog).toHaveAttribute('data-placement', 'below');

    // Dragging the popover header repositions without closing the dialog
    vi.spyOn(bar, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 10, 240, 28));
    const titleEl = within(dialog).getByText('Strum');
    fireEvent.pointerDown(titleEl, { button: 0, clientX: 100, clientY: 50 });
    fireEvent.pointerMove(window, { clientX: 300, clientY: 350 });
    fireEvent.pointerUp(window, { clientX: 300, clientY: 350 });

    expect(screen.getByRole('dialog', { name: 'Strum selection' })).toBeInTheDocument();
    expect(bar.style.left).toBe('240px');
    expect(bar.style.top).toBe('310px');

    // Double-clicking the grip handle resets to default bottom-centered placement
    fireEvent.doubleClick(handle);
    expect(bar).not.toHaveAttribute('data-positioned');
  });

  it('closes on Escape even when a Select or Switch inside the popover has focus', async () => {
    const roll = await openNotes([
      makeNotesBlock('notes-1', [makeNote('n1', 0, 1, [6000]), makeNote('n2', 0, 1, [6400])]),
    ]);
    pickNote(roll, /^C4 · 0\.000 qn/, 16, rowY(60));
    pickNote(roll, /^E4 · 0\.000 qn/, 16, rowY(64), true);

    await userEvent.click(screen.getByRole('button', { name: 'Strum...' }));
    const dialog = await screen.findByRole('dialog', { name: 'Strum selection' });

    // Pick an option from Direction Select -> focus stays on readOnly combobox input
    const dirSelect = within(dialog).getByRole('combobox', { name: 'Direction of Strum' });
    await userEvent.click(dirSelect);
    await userEvent.click(await screen.findByRole('option', { name: 'Down' }));
    dirSelect.focus();

    fireEvent.keyDown(dirSelect, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Strum selection' })).toBeNull();
    });
    expect(roll).toHaveAccessibleName(/2 selected/);

    // Focus Switch and press Escape -> closes popover cleanly
    await userEvent.click(screen.getByRole('button', { name: 'Strum...' }));
    const dialog2 = await screen.findByRole('dialog', { name: 'Strum selection' });
    const preserveSwitch = within(dialog2).getByRole('switch', { name: 'Preserve end of Strum' });
    preserveSwitch.focus();
    fireEvent.keyDown(preserveSwitch, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Strum selection' })).toBeNull();
    });
  });

  it('excludes unselected chord notes at the same beat from live Strum preview sweeps', async () => {
    const roll = await openNotes([
      makeNotesBlock('notes-1', [
        makeNote('n1', 0, 1, [6000]),
        makeNote('n2', 0, 1, [6400]),
        makeNote('n3', 0, 1, [6700]),
      ]),
    ]);
    // Select only C4 and E4; leave G4 unselected at the same beat 0
    pickNote(roll, /^C4 · 0\.000 qn/, 16, rowY(60));
    pickNote(roll, /^E4 · 0\.000 qn/, 16, rowY(64), true);

    await userEvent.click(screen.getByRole('button', { name: 'Strum...' }));
    await screen.findByRole('dialog', { name: 'Strum selection' });

    // Sweep path only spans C4..E4 (y from row 64 to row 60), never reaching unselected G4 (row 67)
    const sweep = screen
      .getByTestId('piano-roll-trails')
      .querySelector('[data-trail-sweep="true"]');
    expect(sweep).not.toBeNull();
    const d = sweep!.getAttribute('d') ?? '';
    // rowY(67) = (127-67)*22 + 11 = 1331; rowY(64) = 1397; rowY(60) = 1485
    expect(d).not.toContain('1331');
  });
});
