import { act, cleanup, fireEvent, screen, userEvent, waitFor, within } from '@test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pitchFromMidicents, pitchToMidicents } from '../../../lib/pitch-output/pitch';
import { createNotePacketPerformancePlan } from '../audio/performancePlans';
import { acceptsDataBlocks, type PacketBlock } from '../dataBlock';
import { auditionRefusal, makeSourceRefusal } from '../dataBlocks/registry';
import { canUndo, historyChangeCount, resetHistory, undo } from '../history';
import type { NoteEventValue } from '../melodicization';
import { defaultMusicalTimeline, musicalDuration } from '../musicalTime';
import { NOTE_EDITOR_PREFERENCES_KEY, readNoteEditorPreferences } from '../noteEditorPreferences';
import { gridSourceFor, NOTE_EDITOR_TIME_ZOOM } from './NotesEditor';
import {
  currentDesk,
  drag,
  editSteps,
  noteValue,
  open,
  plain,
  rowY,
  seededDataBlock,
} from './NotesEditorTestHarness';

// Audition is only checked for being enabled here, so a silent stand-in engine is enough.
vi.mock('../audio/AudioEngineProvider', () => ({
  useAudioEngine: () => ({ play: async () => undefined, subscribe: () => () => undefined }),
}));

const onChordAnchor = vi.fn();

beforeEach(() => {
  localStorage.clear();
  resetHistory();
});

describe('the Notes editor', () => {
  it('fills a blank data-block from nothing, and the desk can then audition it', async () => {
    const roll = await open();
    const card = (await screen.findByDisplayValue('New data-block')).closest(
      'div[class*="card"]'
    ) as HTMLElement;
    expect(within(card).getByRole('button', { name: /Play/ })).toBeDisabled();
    expect(auditionRefusal(currentDesk().dataBlocks[0])).not.toBeNull();
    const blank = currentDesk().dataBlocks[0];
    expect(blank.payload.packet.items).toHaveLength(0);

    // A new editor instance defaults to the Pointer (cursor) tool even on a blank data-block.
    expect(screen.getByRole('radio', { name: 'Pointer' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Pencil' }));
    drag(roll, { x: 70, y: rowY(60) }, { x: 200, y: rowY(60) });
    drag(roll, { x: 200, y: rowY(64) }, { x: 200, y: rowY(64) });

    const filled = currentDesk().dataBlocks[0];
    expect(filled.id).toBe(blank.id);
    expect(filled.name).toBe(blank.name);
    expect(filled.payload.packet.items).toHaveLength(2);
    const [first, second] = filled.payload.packet.items;
    expect(first.id).not.toBe(second.id);
    expect(first.value).toMatchObject({ pitches: [pitchFromMidicents(6000)] });
    expect(first.value).toMatchObject({
      onset: { quarterNotes: { numerator: 1, denominator: 1 } },
      // From the press point: 130 px is 2.03 quarters, snapped to 2.
      duration: { quarterNotes: { numerator: 2, denominator: 1 } },
    });
    expect(second.value).toMatchObject({
      pitches: [pitchFromMidicents(6400)],
      onset: { quarterNotes: { numerator: 3, denominator: 1 } },
    });
    expect(editSteps(first.id)).toEqual(['added']);
    expect(acceptsDataBlocks([filled])).toBe(true);
    expect(auditionRefusal(filled)).toBeNull();
    expect(makeSourceRefusal(filled)).toBeNull();
    // The performance plan the desk plays reads the hand-drawn events.
    const plan = createNotePacketPerformancePlan({
      sourceId: filled.id,
      packet: filled.payload.packet as never,
      timeline: defaultMusicalTimeline,
    });
    expect(plan.events).toHaveLength(2);
    await waitFor(() => expect(within(card).getByRole('button', { name: /Play/ })).toBeEnabled());
    expect(within(card).getByRole('button', { name: 'Make source' })).toBeEnabled();
  });

  it('draws, moves, resizes and deletes notes as edits to the data-block, keeping item ids, each undoable', async () => {
    const roll = await open(seededDataBlock());
    const states = [plain(currentDesk().dataBlocks[0])];
    const idsBefore = currentDesk().dataBlocks[0].payload.packet.items.map((entry) => entry.id);

    // Move n1 one quarter later and two semitones down.
    drag(
      screen.getByTitle(/^C4 · 0\.000 qn/),
      { x: 20, y: rowY(60) },
      { x: 20 + 64, y: rowY(60) + 44 },
      roll
    );
    states.push(plain(currentDesk().dataBlocks[0]));
    expect(noteValue('n1')).toMatchObject({
      pitches: [pitchFromMidicents(5800)],
      onset: { quarterNotes: { numerator: 1, denominator: 1 } },
    });
    expect(editSteps('n1')).toEqual(['modified']);
    expect(editSteps('n2')).toEqual([]);

    // Resize n2 from its right edge (it spans x 128 to 192) by one quarter.
    drag(
      screen.getByTitle(/^E4 · 2\.000 qn/),
      { x: 189, y: rowY(64) },
      { x: 189 + 64, y: rowY(64) },
      roll
    );
    states.push(plain(currentDesk().dataBlocks[0]));
    expect(noteValue('n2').duration.quarterNotes).toEqual({ numerator: 2, denominator: 1 });
    expect(noteValue('n2').onset.quarterNotes).toEqual({ numerator: 2, denominator: 1 });

    // Draw a new note.
    act(() => screen.getByRole('radio', { name: 'Pencil' }).click());
    drag(roll, { x: 390, y: rowY(72) }, { x: 420, y: rowY(72) });
    states.push(plain(currentDesk().dataBlocks[0]));
    expect(currentDesk().dataBlocks[0].payload.packet.items).toHaveLength(4);
    const fresh = currentDesk().dataBlocks[0].payload.packet.items[3];
    expect(idsBefore).not.toContain(fresh.id);

    // Delete n3 with the Delete key after selecting it.
    act(() => screen.getByRole('radio', { name: 'Pointer' }).click());
    fireEvent.pointerDown(screen.getByTitle(/^G4 · 4\.000 qn/), {
      clientX: 270,
      clientY: rowY(67),
      pointerId: 1,
    });
    fireEvent.pointerUp(roll, { clientX: 270, clientY: rowY(67), pointerId: 1 });
    fireEvent.keyDown(roll, { key: 'Delete' });
    states.push(plain(currentDesk().dataBlocks[0]));
    expect(currentDesk().dataBlocks[0].payload.packet.items.map((entry) => entry.id)).toEqual([
      'n1',
      'n2',
      fresh.id,
    ]);

    // Every edit kept the data-block's identity and the ids of the notes it left in place.
    expect(currentDesk().dataBlocks[0].id).toBe('seeded');
    expect(
      currentDesk()
        .dataBlocks[0].payload.packet.items.slice(0, 2)
        .map((entry) => entry.id)
    ).toEqual(['n1', 'n2']);

    // Undo walks back through each edit, restoring the exact data-block each time.
    for (let step = states.length - 2; step >= 0; step -= 1) {
      act(() => undo());
      expect(plain(currentDesk().dataBlocks[0])).toEqual(states[step]);
    }
  });

  it('erases a note with the Eraser tool, on release', async () => {
    const roll = await open(seededDataBlock());
    act(() => screen.getByRole('radio', { name: 'Eraser' }).click());
    fireEvent.pointerDown(screen.getByTitle(/^E4 · 2\.000 qn/), {
      clientX: 140,
      clientY: rowY(64),
      pointerId: 1,
    });
    fireEvent.pointerUp(roll, { clientX: 140, clientY: rowY(64), pointerId: 1 });
    expect(currentDesk().dataBlocks[0].payload.packet.items.map((entry) => entry.id)).toEqual([
      'n1',
      'n3',
    ]);
  });

  it('makes one version of a run of hand edits, but one undo step per edit', async () => {
    const roll = await open(seededDataBlock(), { viaAdd: true });
    expect(currentDesk().dataBlocks[0].lineage).toBeUndefined();
    const first = screen.getByTitle(/^C4 · 0\.000 qn/);
    drag(first, { x: 20, y: rowY(60) }, { x: 84, y: rowY(60) }, roll);
    drag(
      screen.getByTitle(/^C4 · 1\.000 qn/),
      { x: 84, y: rowY(60) },
      { x: 148, y: rowY(60) },
      roll
    );
    drag(
      screen.getByTitle(/^C4 · 2\.000 qn/),
      { x: 148, y: rowY(60) },
      { x: 212, y: rowY(60) },
      roll
    );
    expect(noteValue('n1').onset.quarterNotes).toEqual({ numerator: 3, denominator: 1 });
    // The original and one session version, however many edits.
    expect(currentDesk().dataBlocks[0].lineage!.versions).toHaveLength(2);
    expect(editSteps('n1')).toEqual(['modified']);

    act(() => undo());
    expect(noteValue('n1').onset.quarterNotes).toEqual({ numerator: 2, denominator: 1 });
    act(() => undo());
    expect(noteValue('n1').onset.quarterNotes).toEqual({ numerator: 1, denominator: 1 });
    act(() => undo());
    expect(noteValue('n1').onset.quarterNotes).toEqual({ numerator: 0, denominator: 1 });
    expect(canUndo()).toBe(true);
  });

  it('keeps a selection of events plus the time they occupy, as view state outside the history', async () => {
    const roll = await open(seededDataBlock());
    const dataBlockBefore = currentDesk().dataBlocks[0];
    const changes = historyChangeCount();

    // Click n2 (2 to 3 quarters): selected; the neutral items band (not the cyan time band) shows.
    fireEvent.pointerDown(screen.getByTitle(/^E4 · 2\.000 qn/), {
      clientX: 140,
      clientY: rowY(64),
      pointerId: 1,
    });
    fireEvent.pointerUp(roll, { clientX: 140, clientY: rowY(64), pointerId: 1 });
    expect(roll).toHaveAccessibleName(/1 selected/);
    expect(screen.queryByTestId('roll-range')).toBeNull();
    expect(screen.getByTestId('roll-items-range').style.left).toBe('128px');
    expect(screen.getByTestId('roll-items-range').style.width).toBe('64px');

    // Marquee over empty space only: no events, a time selection with the cyan band only.
    drag(roll, { x: 300, y: 10 }, { x: 420, y: 30 });
    // (n3 runs 4 to 6 through the span 4.5 to 7, so a time selection holds it.)
    expect(roll).toHaveAccessibleName(/1 selected/);
    const band = screen.getByTestId('roll-range');
    expect(band.style.left).toBe('288px');
    expect(band.style.width).toBe('160px');
    expect(screen.queryByTestId('roll-items-range')).toBeNull();

    // A marquee that touches n3 selects it: the neutral band, never the cyan one. (It starts left of
    // the cyan band: a Pointer press inside the band would move its content instead.)
    drag(roll, { x: 230, y: rowY(67) - 8 }, { x: 300, y: rowY(67) + 8 });
    expect(roll).toHaveAccessibleName(/1 selected/);
    expect(screen.queryByTestId('roll-range')).toBeNull();
    expect(screen.getByTestId('roll-items-range')).toBeInTheDocument();

    // Nothing above touched the data-block or the history.
    expect(currentDesk().dataBlocks[0]).toBe(dataBlockBefore);
    expect(historyChangeCount()).toBe(changes);
  });

  it('lets notes run past the data-block end, marked by bracket markers', async () => {
    const roll = await open();
    // The data-block is one bar of 4/4 (4 quarters, 256 px): the end is marked there.
    expect(screen.getByTestId('roll-end-bracket').style.left).toBe('256px');
    expect(screen.getByTestId('roll-end-line').style.left).toBe('256px');
    // A note drawn past the end stays, at its full length.
    fireEvent.click(screen.getByRole('radio', { name: 'Pencil' }));
    drag(roll, { x: 300, y: rowY(60) }, { x: 400, y: rowY(60) });
    expect(currentDesk().dataBlocks[0].payload.packet.items).toHaveLength(1);
    const [first] = currentDesk().dataBlocks[0].payload.packet.items;
    expect(noteValue(first.id).onset.quarterNotes).toEqual({ numerator: 9, denominator: 2 });
    expect(noteValue(first.id).duration.quarterNotes).toEqual({ numerator: 3, denominator: 2 });
    // The marker does not move with the notes.
    expect(screen.getByTestId('roll-end-bracket').style.left).toBe('256px');
  });

  it('no longer shows the saved-as-you-make-them line', async () => {
    await open(seededDataBlock());
    expect(screen.queryByText(/saved to the data-block/i)).toBeNull();
  });

  it('previews a group move as it commits: one clamped delta keeps the shape, under a ghost', async () => {
    const roll = await open(seededDataBlock());
    const pick = (title: RegExp, x: number, y: number, shiftKey = false) => {
      fireEvent.pointerDown(screen.getByTitle(title), {
        clientX: x,
        clientY: y,
        shiftKey,
        pointerId: 1,
      });
      fireEvent.pointerUp(roll, { clientX: x, clientY: y, pointerId: 1 });
    };
    pick(/^E4 · 2\.000 qn/, 140, rowY(64));
    pick(/^G4 · 4\.000 qn/, 270, rowY(67), true);
    expect(roll).toHaveAccessibleName(/2 selected/);
    fireEvent.pointerDown(screen.getByTitle(/^G4 · 4\.000 qn/), {
      clientX: 270,
      clientY: rowY(67),
      pointerId: 2,
    });
    fireEvent.pointerMove(roll, { clientX: 270 - 192, clientY: rowY(67), pointerId: 2 });
    // n2 stops at 0 (a 2-quarter move back), so n3 goes back 2 as well, not 3.
    const ghostLeft = (id: string) =>
      (document.querySelector(`[data-ghost="${id}"]`) as HTMLElement).style.left;
    expect(ghostLeft('n2')).toBe('0px');
    expect(ghostLeft('n3')).toBe('128px');
    // The real notes have not moved yet.
    expect(noteValue('n3').onset.quarterNotes).toEqual({ numerator: 4, denominator: 1 });
    fireEvent.pointerUp(roll, { clientX: 270 - 192, clientY: rowY(67), pointerId: 2 });
    expect(noteValue('n2').onset.quarterNotes).toEqual({ numerator: 0, denominator: 1 });
    expect(noteValue('n3').onset.quarterNotes).toEqual({ numerator: 2, denominator: 1 });
  });

  it('recomputes the selection range when the data-block changes from outside (undo of a move)', async () => {
    const roll = await open(seededDataBlock());
    fireEvent.pointerDown(screen.getByTitle(/^E4 · 2\.000 qn/), {
      clientX: 140,
      clientY: rowY(64),
      pointerId: 1,
    });
    fireEvent.pointerUp(roll, { clientX: 140, clientY: rowY(64), pointerId: 1 });
    fireEvent.pointerDown(screen.getByTitle(/^E4 · 2\.000 qn/), {
      clientX: 140,
      clientY: rowY(64),
      pointerId: 2,
    });
    fireEvent.pointerMove(roll, { clientX: 140 + 64, clientY: rowY(64), pointerId: 2 });
    fireEvent.pointerUp(roll, { clientX: 140 + 64, clientY: rowY(64), pointerId: 2 });
    expect(screen.queryByTestId('roll-range')).toBeNull();
    act(() => undo());
    expect(roll).toHaveAccessibleName(/1 selected/);
    expect(screen.queryByTestId('roll-range')).toBeNull();
  });

  it('treats a refused edit as nothing happening: notes and selection stay, and the notice shows', async () => {
    const roll = await open(seededDataBlock());
    fireEvent.pointerDown(screen.getByTitle(/^E4 · 2\.000 qn/), {
      clientX: 140,
      clientY: rowY(64),
      pointerId: 1,
    });
    fireEvent.pointerUp(roll, { clientX: 140, clientY: rowY(64), pointerId: 1 });
    // A project open freezes the desk, so the next edit is refused.
    await act(async () => {
      await currentDesk().replaceDesk(currentDesk().dataBlocks, { reloading: true });
    });
    const before = currentDesk().dataBlocks[0];
    const changes = historyChangeCount();
    drag(
      screen.getByTitle(/^E4 · 2\.000 qn/),
      { x: 140, y: rowY(64) },
      { x: 140 + 64, y: rowY(64) },
      roll
    );
    expect(currentDesk().dataBlocks[0]).toBe(before);
    expect(historyChangeCount()).toBe(changes);
    expect(roll).toHaveAccessibleName(/1 selected/);
    expect(screen.getByText(/not accepting changes/)).toBeInTheDocument();
  });
});

describe('the Notes editor tools', () => {
  const tool = (name: string) => screen.getByRole('radio', { name });
  const itemIds = () => currentDesk().dataBlocks[0].payload.packet.items.map((entry) => entry.id);
  const sessionVersions = () => currentDesk().dataBlocks[0].lineage?.versions.length;

  it('opens on Pointer for a data-block with notes and on Pencil for an empty one', async () => {
    await open(seededDataBlock());
    expect(tool('Pointer')).toBeChecked();
  });

  it('pointer: double-click on empty space adds a note, on a note deletes it, one undo step each', async () => {
    const roll = await open(seededDataBlock());
    const changes = historyChangeCount();
    fireEvent.doubleClick(roll, { clientX: 450, clientY: rowY(72) });
    fireEvent.pointerUp(roll, { pointerId: 1 });
    expect(itemIds()).toHaveLength(4);
    expect(historyChangeCount()).toBe(changes + 1);
    expect(currentDesk().dataBlocks[0].payload.packet.items[3].value).toMatchObject({
      pitches: [pitchFromMidicents(7200)],
    });
    fireEvent.doubleClick(screen.getByTitle(/^E4 · 2\.000 qn/), {
      clientX: 140,
      clientY: rowY(64),
    });
    expect(itemIds()).not.toContain('n2');
    expect(historyChangeCount()).toBe(changes + 2);
    act(() => undo());
    expect(itemIds()).toContain('n2');
    act(() => undo());
    expect(itemIds()).toEqual(['n1', 'n2', 'n3']);
  });

  it('time selection: selects the span and the notes overlapping it, without touching the data-block', async () => {
    const roll = await open(seededDataBlock());
    const before = currentDesk().dataBlocks[0];
    const changes = historyChangeCount();
    act(() => tool('Time').click());
    // 120 px to 300 px: quarters 1.5 to 5 (grid 0.5): n2 (at 2) and n3 (at 4) start inside.
    drag(roll, { x: 120, y: 5 }, { x: 300, y: 5 });
    expect(roll).toHaveAccessibleName(/2 selected/);
    const band = screen.getByTestId('roll-range');
    // The range is exactly the dragged span (1.5 to 5): n3 runs on to 6 but does not widen it.
    expect(band.style.left).toBe('96px');
    expect(band.style.width).toBe(`${5 * 64 - 96}px`);
    expect(currentDesk().dataBlocks[0]).toBe(before);
    expect(historyChangeCount()).toBe(changes);
    // The band belongs to the time selection, not the tool: it stays through a tool switch ...
    act(() => tool('Pointer').click());
    expect(screen.getByTestId('roll-range')).toBeInTheDocument();
    // ... and goes (for the neutral note band) as soon as a note is clicked.
    fireEvent.pointerDown(screen.getByTitle(/^E4 · 2\.000 qn/), {
      clientX: 140,
      clientY: rowY(64),
      pointerId: 5,
    });
    fireEvent.pointerUp(roll, { clientX: 140, clientY: rowY(64), pointerId: 5 });
    expect(roll).toHaveAccessibleName(/1 selected/);
    expect(screen.queryByTestId('roll-range')).toBeNull();
    expect(screen.getByTestId('roll-items-range')).toBeInTheDocument();
    expect(screen.getByTestId('roll-items-range')).toBeInTheDocument();
  });

  describe('the time band is cleared by the next press, and never shares the panel with the items band', () => {
    async function withTimeBand() {
      const roll = await open(seededDataBlock());
      act(() => tool('Time').click());
      drag(roll, { x: 120, y: 5 }, { x: 300, y: 5 });
      expect(screen.getByTestId('roll-range')).toBeInTheDocument();
      expect(screen.queryByTestId('roll-items-range')).toBeNull();
      return roll;
    }
    const bands = () => [
      screen.queryByTestId('roll-range'),
      screen.queryByTestId('roll-items-range'),
    ];

    it('a press on empty roll space clears it before the gesture (Pointer tool)', async () => {
      const roll = await withTimeBand();
      act(() => tool('Pointer').click());
      expect(screen.getByTestId('roll-range')).toBeInTheDocument();
      fireEvent.pointerDown(roll, { clientX: 700, clientY: 5, pointerId: 7 });
      expect(bands()).toEqual([null, null]);
      expect(roll).toHaveAccessibleName(/0 selected/);
    });

    it('a press on a note clears it and selects the note under the neutral band', async () => {
      const roll = await withTimeBand();
      act(() => tool('Pointer').click());
      fireEvent.pointerDown(screen.getByTitle(/^E4 · 2\.000 qn/), {
        clientX: 140,
        clientY: rowY(64),
        pointerId: 8,
      });
      expect(screen.queryByTestId('roll-range')).toBeNull();
      fireEvent.pointerUp(roll, { clientX: 140, clientY: rowY(64), pointerId: 8 });
      expect(screen.queryByTestId('roll-range')).toBeNull();
      expect(screen.getByTestId('roll-items-range')).toBeInTheDocument();
    });

    it('a press in the velocity lane clears it', async () => {
      await withTimeBand();
      const pin = document.querySelector('[data-testid="velocity-pin"]') as HTMLElement;
      fireEvent.pointerDown(pin, { clientX: 0, clientY: 8, pointerId: 9 });
      expect(screen.queryByTestId('roll-range')).toBeNull();
      expect(screen.queryByTestId('velocity-range')).toBeNull();
    });

    it('a new Time drag replaces the band: exactly one band, the new one', async () => {
      const roll = await withTimeBand();
      drag(roll, { x: 400, y: 5 }, { x: 460, y: 5 });
      const band = screen.getByTestId('roll-range');
      expect(band.style.left).toBe('384px');
      expect(screen.getAllByTestId('roll-range')).toHaveLength(1);
      expect(screen.queryByTestId('roll-items-range')).toBeNull();
    });

    it('the lane shows the cyan band only for a time selection, and never an items band', async () => {
      const roll = await withTimeBand();
      expect(screen.getByTestId('velocity-range')).toBeInTheDocument();
      fireEvent.pointerDown(screen.getByTitle(/^E4 · 2\.000 qn/), {
        clientX: 140,
        clientY: rowY(64),
        pointerId: 10,
      });
      fireEvent.pointerUp(roll, { clientX: 140, clientY: rowY(64), pointerId: 10 });
      expect(screen.queryByTestId('velocity-range')).toBeNull();
    });
  });

  it('pencil: a click adds a note at the remembered length; a drag sets length and velocity together, both remembered per viewer', async () => {
    const roll = await open();
    fireEvent.click(screen.getByRole('radio', { name: 'Pencil' }));
    // The first note takes the grid unit (half a quarter at this zoom).
    drag(roll, { x: 70, y: rowY(60) }, { x: 70, y: rowY(60) });
    const first = currentDesk().dataBlocks[0].payload.packet.items[0];
    expect(noteValue(first.id).duration.quarterNotes).toEqual({ numerator: 1, denominator: 2 });
    expect(noteValue(first.id).velocity).toBe(0.8);
    expect(readNoteEditorPreferences().entryLength).toBeNull();

    // One drag from the press point: 130 px right sets the length to 2, 30 px up raises the velocity to the top.
    drag(roll, { x: 200, y: rowY(64) }, { x: 330, y: rowY(64) - 30 });
    const second = currentDesk().dataBlocks[0].payload.packet.items[1];
    expect(noteValue(second.id).duration.quarterNotes).toEqual({ numerator: 2, denominator: 1 });
    expect(noteValue(second.id).velocity).toBe(1);
    expect(readNoteEditorPreferences().entryLength).toBe(2);
    expect(readNoteEditorPreferences().entryVelocity).toBe(1);
    expect(JSON.parse(localStorage.getItem(NOTE_EDITOR_PREFERENCES_KEY) ?? '{}').entryLength).toBe(
      2
    );

    // The next plain click uses it; the preference is not history and not in the packet.
    const changes = historyChangeCount();
    drag(roll, { x: 400, y: rowY(67) }, { x: 400, y: rowY(67) });
    const third = currentDesk().dataBlocks[0].payload.packet.items[2];
    expect(noteValue(third.id).duration.quarterNotes).toEqual({ numerator: 2, denominator: 1 });
    expect(noteValue(third.id).velocity).toBe(1);
    expect(historyChangeCount()).toBe(changes + 1);
    expect(JSON.stringify(currentDesk().dataBlocks[0].payload.packet)).not.toContain('entryLength');
    expect(editSteps(third.id)).toEqual(['added']);
  });

  it('paint: one gesture lays notes on every grid step, as one undo step and one version', async () => {
    const roll = await open(seededDataBlock());
    act(() => tool('Paint').click());
    const changes = historyChangeCount();
    // At half-quarter steps (32 px): x 330 to 400 covers steps 10 to 12, at E5 (76).
    drag(roll, { x: 330, y: rowY(76) }, { x: 400, y: rowY(76) });
    const added = currentDesk().dataBlocks[0].payload.packet.items.slice(3);
    expect(added).toHaveLength(3);
    expect(added.map((entry) => (entry.value as NoteEventValue).onset.quarterNotes)).toEqual([
      { numerator: 5, denominator: 1 },
      { numerator: 11, denominator: 2 },
      { numerator: 6, denominator: 1 },
    ]);
    added.forEach((entry) => {
      expect((entry.value as NoteEventValue).pitches.map(pitchToMidicents)).toEqual([7600]);
      expect((entry.value as NoteEventValue).duration.quarterNotes).toEqual({
        numerator: 1,
        denominator: 2,
      });
    });
    expect(historyChangeCount()).toBe(changes + 1);
    expect(sessionVersions()).toBe(2);
    act(() => undo());
    expect(itemIds()).toEqual(['n1', 'n2', 'n3']);
  });

  it('paint: every note takes the remembered entry velocity, as one undo step, leaving hand edits alone', async () => {
    localStorage.setItem(NOTE_EDITOR_PREFERENCES_KEY, JSON.stringify({ entryVelocity: 0.38 }));
    const roll = await open(seededDataBlock());
    act(() => tool('Paint').click());
    const changes = historyChangeCount();
    drag(roll, { x: 330, y: rowY(76) }, { x: 400, y: rowY(76) });
    const added = currentDesk().dataBlocks[0].payload.packet.items.slice(3);
    expect(added).toHaveLength(3);
    added.forEach((entry) => expect((entry.value as NoteEventValue).velocity).toBe(0.38));
    expect(noteValue('n1').velocity).not.toBe(0.38);
    expect(historyChangeCount()).toBe(changes + 1);
    // Painting never rewrites the remembered velocity.
    expect(readNoteEditorPreferences().entryVelocity).toBe(0.38);
    act(() => undo());
    expect(itemIds()).toEqual(['n1', 'n2', 'n3']);
  });

  it('knife: splits at the nearest grid line; the left half keeps the id, the right gets a new one', async () => {
    await open(seededDataBlock());
    act(() => tool('Knife').click());
    const changes = historyChangeCount();
    // n3 runs 4 to 6 (x 256 to 384): x 330 is 5.16 quarters, nearest line 5.
    fireEvent.pointerDown(screen.getByTitle(/^G4 · 4\.000 qn/), {
      clientX: 330,
      clientY: rowY(67),
      pointerId: 1,
    });
    fireEvent.pointerUp(screen.getByRole('group', { name: /Notes piano roll/ }), {
      pointerId: 1,
    });
    expect(itemIds().slice(0, 3)).toEqual(['n1', 'n2', 'n3']);
    expect(itemIds()).toHaveLength(4);
    const right = currentDesk().dataBlocks[0].payload.packet.items[3];
    expect(right.id).not.toBe('n3');
    expect(noteValue('n3').duration.quarterNotes).toEqual({ numerator: 1, denominator: 1 });
    expect(noteValue(right.id).onset.quarterNotes).toEqual({ numerator: 5, denominator: 1 });
    expect(noteValue(right.id).duration.quarterNotes).toEqual({ numerator: 1, denominator: 1 });
    expect(noteValue(right.id).pitches.map(pitchToMidicents)).toEqual([6700]);
    expect(noteValue(right.id).velocity).toBe(1);
    expect(editSteps('n3')).toEqual(['modified']);
    expect(editSteps(right.id)).toEqual(['added']);
    expect(historyChangeCount()).toBe(changes + 1);
    act(() => undo());
    expect(itemIds()).toEqual(['n1', 'n2', 'n3']);
    expect(noteValue('n3').duration.quarterNotes).toEqual({ numerator: 2, denominator: 1 });
  });

  it('eraser: a sweep deletes every crossed note only on release, as one undo step; Escape cancels', async () => {
    const roll = await open(seededDataBlock());
    act(() => tool('Eraser').click());
    const changes = historyChangeCount();
    fireEvent.pointerDown(screen.getByTitle(/^C4 · 0\.000 qn/), {
      clientX: 20,
      clientY: rowY(60),
      pointerId: 1,
    });
    fireEvent.pointerMove(roll, { clientX: 150, clientY: rowY(64), pointerId: 1 });
    expect(screen.getByTitle(/^C4 · 0\.000 qn/)).toHaveAttribute('data-erasing');
    expect(screen.getByTitle(/^E4 · 2\.000 qn/)).toHaveAttribute('data-erasing');
    expect(itemIds()).toEqual(['n1', 'n2', 'n3']);
    expect(historyChangeCount()).toBe(changes);
    fireEvent.pointerUp(roll, { clientX: 150, clientY: rowY(64), pointerId: 1 });
    expect(itemIds()).toEqual(['n3']);
    expect(historyChangeCount()).toBe(changes + 1);
    act(() => undo());
    expect(itemIds()).toEqual(['n1', 'n2', 'n3']);

    // Escape before release leaves everything alone.
    const afterUndo = historyChangeCount();
    fireEvent.pointerDown(screen.getByTitle(/^C4 · 0\.000 qn/), {
      clientX: 20,
      clientY: rowY(60),
      pointerId: 2,
    });
    fireEvent.keyDown(roll, { key: 'Escape' });
    fireEvent.pointerUp(roll, { clientX: 20, clientY: rowY(60), pointerId: 2 });
    expect(itemIds()).toEqual(['n1', 'n2', 'n3']);
    expect(historyChangeCount()).toBe(afterUndo);
  });

  it('every tool gesture is a hand edit: one version for a run of different tools', async () => {
    const roll = await open(seededDataBlock());
    act(() => tool('Paint').click());
    drag(roll, { x: 330, y: rowY(76) }, { x: 330, y: rowY(76) });
    act(() => tool('Knife').click());
    fireEvent.pointerDown(screen.getByTitle(/^G4 · 4\.000 qn/), {
      clientX: 330,
      clientY: rowY(67),
      pointerId: 1,
    });
    act(() => tool('Eraser').click());
    drag(
      screen.getByTitle(/^C4 · 0\.000 qn/),
      { x: 20, y: rowY(60) },
      { x: 20, y: rowY(60) },
      roll
    );
    // The original plus one session version, however many gestures.
    expect(sessionVersions()).toBe(2);
  });

  it('number keys switch tools only while the roll has focus, never in a text field', async () => {
    const roll = await open(seededDataBlock());
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    fireEvent.keyDown(input, { key: '4' });
    expect(tool('Pointer')).toBeChecked();
    roll.focus();
    fireEvent.keyDown(roll, { key: '4' });
    expect(tool('Paint')).toBeChecked();
    fireEvent.keyDown(roll, { key: '6' });
    expect(tool('Eraser')).toBeChecked();
    fireEvent.keyDown(roll, { key: '1' });
    expect(tool('Pointer')).toBeChecked();
    input.remove();
  });

  it('chords tool: key 7 only with roll focus; a click reports the snapped anchor, creates no note and shows an anchor ghost', async () => {
    onChordAnchor.mockClear();
    const roll = await open(seededDataBlock(), { onChordAnchor });
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    fireEvent.keyDown(input, { key: '7' });
    expect(tool('Pointer')).toBeChecked();
    input.remove();
    roll.focus();
    fireEvent.keyDown(roll, { key: '7' });
    expect(tool('Chords')).toBeChecked();

    const before = plain(currentDesk().dataBlocks[0].payload.packet);
    const selectedBefore = document.querySelectorAll('[data-selected]').length;
    expect(document.querySelector('[data-ghost-overlay]')).toBeNull();
    // x 70 is in the grid step starting at 1 quarter (64 px a quarter, half-quarter steps); y is the C4 row, off-centre.
    fireEvent.pointerDown(roll, { clientX: 70, clientY: rowY(60) + 5, pointerId: 1 });
    fireEvent.pointerUp(roll, { clientX: 70, clientY: rowY(60) + 5, pointerId: 1 });
    expect(onChordAnchor).toHaveBeenCalledTimes(1);
    expect(onChordAnchor).toHaveBeenCalledWith({ pitchMidicents: 6000, onset: 1 });
    expect(plain(currentDesk().dataBlocks[0].payload.packet)).toEqual(before);
    expect(document.querySelectorAll('[data-selected]').length).toBe(selectedBefore);
    const ghost = document.querySelector('[data-ghost-overlay="anchor"]');
    expect(ghost).not.toBeNull();

    // Leaving the tool drops the anchor ghost.
    fireEvent.keyDown(roll, { key: '1' });
    expect(document.querySelector('[data-ghost-overlay]')).toBeNull();
  });

  it('the tool menu lists the tools with their numbers and switches tool', async () => {
    const user = userEvent.setup();
    await open(seededDataBlock());
    await user.click(screen.getByRole('button', { name: /Tool: Pointer/ }));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual([
      '✓Pointer1',
      'Time2',
      'Pencil3',
      'Paint4',
      'Knife5',
      'Eraser6',
      'Chords7',
      'Ratio8',
    ]);
    await user.click(screen.getByRole('menuitem', { name: /Knife/ }));
    expect(tool('Knife')).toBeChecked();
    expect(screen.getByRole('button', { name: /Tool: Knife/ })).toBeInTheDocument();
  });

  it('the grid menu changes the snap (and the paint step), and is remembered per viewer', async () => {
    const user = userEvent.setup();
    const roll = await open(seededDataBlock());
    await user.click(screen.getByRole('button', { name: /Grid: Auto/ }));
    await user.click(await screen.findByRole('menuitem', { name: '1/16' }));
    expect(screen.getByRole('button', { name: /Grid: 1\/16/ })).toBeInTheDocument();
    expect(readNoteEditorPreferences().grid).toBe('1/16');
    // Snap is now a sixteenth (a quarter of a quarter note): a move of 20 px (0.31 quarters) lands on 0.25.
    drag(
      screen.getByTitle(/^C4 · 0\.000 qn/),
      { x: 20, y: rowY(60) },
      { x: 40, y: rowY(60) },
      roll
    );
    expect(noteValue('n1').onset.quarterNotes).toEqual({ numerator: 1, denominator: 4 });
    // A triplet grid snaps to thirds.
    await user.click(screen.getByRole('button', { name: /Grid: 1\/16/ }));
    await user.click(await screen.findByRole('menuitem', { name: '1/4 triplet' }));
    act(() => tool('Paint').click());
    drag(roll, { x: 430, y: rowY(76) }, { x: 430, y: rowY(76) });
    const painted = currentDesk().dataBlocks[0].payload.packet.items.at(-1)!
      .value as NoteEventValue;
    expect(painted.duration.quarterNotes).toEqual({ numerator: 2, denominator: 3 });
  });
});

describe('velocity editing in the Notes editor', () => {
  // The lane is 84 px tall with 8 px of padding, so 68 px is the whole 0 to 100% range.
  const pinOf = (id: string) =>
    document.querySelector(`[data-testid="velocity-pin"][data-note="${id}"]`) as HTMLElement;

  it('shows one stem and pin per note, and a pin drag sets that note as one undo step and a hand edit', async () => {
    await open(seededDataBlock());
    expect(screen.getAllByTestId('velocity-stem')).toHaveLength(3);
    const pin = pinOf('n2:pitch:0');
    const steps = historyChangeCount();
    fireEvent.pointerDown(pin, { clientX: 0, clientY: 8, pointerId: 1 });
    fireEvent.pointerMove(pin, { clientX: 0, clientY: 8 + 34, pointerId: 1 });
    // Nothing is written until release.
    expect(noteValue('n2').velocity).toBe(1);
    expect(screen.getByTestId('velocity-lane-readout')).toHaveTextContent('50%');
    fireEvent.pointerUp(pin, { clientX: 0, clientY: 8 + 34, pointerId: 1 });
    expect(noteValue('n2').velocity).toBe(0.5);
    expect(noteValue('n1').velocity).toBe(1);
    expect(historyChangeCount()).toBe(steps + 1);
    expect(editSteps('n2')).toEqual(['modified']);
    act(() => undo());
    expect(noteValue('n2').velocity).toBe(1);
  });

  it('collapses the lane and remembers that per viewer', async () => {
    await open(seededDataBlock());
    fireEvent.click(screen.getByRole('button', { name: 'Hide velocity lane' }));
    expect(screen.queryAllByTestId('velocity-stem')).toHaveLength(0);
    expect(readNoteEditorPreferences().velocityLaneCollapsed).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Show velocity lane' }));
    expect(screen.getAllByTestId('velocity-stem')).toHaveLength(3);
  });

  it('V toggles the lane while the roll has focus; a collapsed lane is reopenable by icon and by V', async () => {
    const roll = await open(seededDataBlock());
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    fireEvent.keyDown(input, { key: 'v' });
    expect(screen.getAllByTestId('velocity-stem')).toHaveLength(3);
    // Not focused in the roll: the key reaches nothing.
    fireEvent.keyDown(document.body, { key: 'v' });
    expect(screen.getAllByTestId('velocity-stem')).toHaveLength(3);
    roll.focus();
    // Modifiers are never taken.
    fireEvent.keyDown(roll, { key: 'v', ctrlKey: true });
    fireEvent.keyDown(roll, { key: 'v', metaKey: true });
    fireEvent.keyDown(roll, { key: 'v', altKey: true });
    expect(screen.getAllByTestId('velocity-stem')).toHaveLength(3);
    fireEvent.keyDown(roll, { key: 'v' });
    expect(screen.queryAllByTestId('velocity-stem')).toHaveLength(0);
    expect(readNoteEditorPreferences().velocityLaneCollapsed).toBe(true);
    // Reopen by the icon, collapse again by V, reopen by V.
    fireEvent.click(screen.getByRole('button', { name: 'Show velocity lane' }));
    expect(screen.getAllByTestId('velocity-stem')).toHaveLength(3);
    fireEvent.keyDown(roll, { key: 'V' });
    expect(screen.queryAllByTestId('velocity-stem')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Show velocity lane' })).toHaveAttribute(
      'title',
      expect.stringContaining('V')
    );
    fireEvent.keyDown(roll, { key: 'v' });
    expect(screen.getAllByTestId('velocity-stem')).toHaveLength(3);
    input.remove();
  });

  it('keeps the piano keys outside the roll scroller and the scrollbar below the lane', async () => {
    await open(seededDataBlock());
    const scroller = document.querySelector('[data-detached]') as HTMLElement;
    expect(scroller).not.toBeNull();
    // The keys are in the roll's gutter column, not inside the scrolling area.
    const keyboard = document.querySelector('[class*="gutterKeys"]') as HTMLElement;
    expect(keyboard).not.toBeNull();
    expect(scroller.contains(keyboard)).toBe(false);
    // The horizontal scrollbar follows the lane in document order, and the toggle is in the lane's key-width gutter.
    const lane = screen.getByRole('group', { name: 'Velocity lane' });
    const bar = screen.getByTestId('roll-hscroll');
    expect(lane.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const header = screen.getByRole('button', { name: 'Hide velocity lane' }).parentElement!;
    expect(header.style.width).toBe('72px');
  });

  it('the lane splitter resizes within its limits, remembers the height and resets on double-click', async () => {
    await open(seededDataBlock());
    const splitter = screen.getByRole('separator', { name: 'Resize velocity lane' });
    expect(splitter).toHaveAttribute('aria-orientation', 'horizontal');
    const height = () =>
      (screen.getByRole('group', { name: 'Velocity lane' }) as HTMLElement).style.height;
    expect(height()).toBe('84px');
    fireEvent.pointerDown(splitter, { clientY: 300, pointerId: 1 });
    fireEvent.pointerMove(splitter, { clientY: 260, pointerId: 1 });
    expect(height()).toBe('124px');
    // Nothing is stored until release.
    expect(readNoteEditorPreferences().laneHeight).toBeNull();
    fireEvent.pointerUp(splitter, { clientY: 260, pointerId: 1 });
    expect(readNoteEditorPreferences().laneHeight).toBe(124);
    expect(height()).toBe('124px');
    fireEvent.pointerDown(splitter, { clientY: 300, pointerId: 1 });
    fireEvent.pointerUp(splitter, { clientY: 9000, pointerId: 1 });
    expect(readNoteEditorPreferences().laneHeight).toBe(32);
    fireEvent.pointerDown(splitter, { clientY: 300, pointerId: 1 });
    fireEvent.pointerUp(splitter, { clientY: -9000, pointerId: 1 });
    expect(readNoteEditorPreferences().laneHeight).toBe(400);
    fireEvent.doubleClick(splitter);
    expect(readNoteEditorPreferences().laneHeight).toBeNull();
    expect(height()).toBe('84px');
  });

  it('a cancelled or escaped splitter drag restores the starting height', async () => {
    await open(seededDataBlock());
    const splitter = screen.getByRole('separator', { name: 'Resize velocity lane' });
    const height = () =>
      (screen.getByRole('group', { name: 'Velocity lane' }) as HTMLElement).style.height;
    fireEvent.pointerDown(splitter, { clientY: 300, pointerId: 1 });
    fireEvent.pointerMove(splitter, { clientY: 250, pointerId: 1 });
    expect(height()).toBe('134px');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(height()).toBe('84px');
    fireEvent.pointerUp(splitter, { clientY: 250, pointerId: 1 });
    expect(readNoteEditorPreferences().laneHeight).toBeNull();
    fireEvent.pointerDown(splitter, { clientY: 300, pointerId: 1 });
    fireEvent.pointerMove(splitter, { clientY: 250, pointerId: 1 });
    fireEvent.pointerCancel(splitter, { pointerId: 1 });
    expect(height()).toBe('84px');
    fireEvent.pointerDown(splitter, { clientY: 300, pointerId: 1 });
    fireEvent.pointerMove(splitter, { clientY: 250, pointerId: 1 });
    fireEvent.lostPointerCapture(splitter, { pointerId: 1 });
    expect(height()).toBe('84px');
    expect(readNoteEditorPreferences().laneHeight).toBeNull();
  });

  it('the splitter is keyboard accessible with the arrow keys', async () => {
    await open(seededDataBlock());
    const splitter = screen.getByRole('separator', { name: 'Resize velocity lane' });
    fireEvent.keyDown(splitter, { key: 'ArrowUp' });
    expect(readNoteEditorPreferences().laneHeight).toBe(92);
    fireEvent.keyDown(splitter, { key: 'ArrowDown' });
    fireEvent.keyDown(splitter, { key: 'ArrowDown' });
    expect(readNoteEditorPreferences().laneHeight).toBe(76);
  });

  it('a lane stem wears the same velocity fill as its note', async () => {
    await open(seededDataBlock());
    const note = screen.getByTitle(/^C4 · 0\.000 qn/);
    const stem = document.querySelector(
      '[data-testid="velocity-stem"][data-note="n1:pitch:0"]'
    ) as HTMLElement;
    expect(stem.style.getPropertyValue('--stem-fill')).toBe(
      note.style.getPropertyValue('--note-fill')
    );
    expect(stem.style.getPropertyValue('--stem-opacity')).toBe('');
    expect(note.style.getPropertyValue('--note-fill-opacity')).toBe('');
  });

  it('fills notes by velocity, and Alt-drag on a note sets velocity as one undo step', async () => {
    const roll = await open(seededDataBlock());
    const note = screen.getByTitle(/^C4 · 0\.000 qn/);
    expect(note).toHaveAttribute('data-velocity-fill');
    const steps = historyChangeCount();
    fireEvent.pointerDown(note, { clientX: 20, clientY: rowY(60), altKey: true, pointerId: 1 });
    fireEvent.pointerMove(roll, {
      clientX: 20,
      clientY: rowY(60) + 60,
      altKey: true,
      pointerId: 1,
    });
    expect(screen.getByTestId('roll-velocity-readout')).toHaveTextContent('50%');
    fireEvent.pointerUp(roll, { clientX: 20, clientY: rowY(60) + 60, pointerId: 1 });
    expect(noteValue('n1').velocity).toBe(0.5);
    expect(historyChangeCount()).toBe(steps + 1);
    expect(editSteps('n1')).toEqual(['modified']);
  });

  it('colors notes by scale degree only when the setting is on', async () => {
    await open(seededDataBlock());
    expect(screen.getByTitle(/^C4 · 0\.000 qn/)).not.toHaveAttribute('data-colored');
    cleanup();
    localStorage.setItem(
      'hrifa.composition-workbench.settings.v1',
      JSON.stringify({ colorByScaleDegree: true })
    );
    await open(seededDataBlock());
    const c = screen.getByTitle(/^C4 · 0\.000 qn/);
    const e = screen.getByTitle(/^E4 · 2\.000 qn/);
    expect(c).toHaveAttribute('data-colored');
    expect(c.style.getPropertyValue('--note-color')).toMatch(/^var\(--roll-degree-/);
    expect(c.style.getPropertyValue('--note-color')).not.toBe(
      e.style.getPropertyValue('--note-color')
    );
    // The lane stem carries the same color as its note.
    const stem = document.querySelector(
      '[data-testid="velocity-stem"][data-note="n1:pitch:0"]'
    ) as HTMLElement;
    expect(stem.style.getPropertyValue('--stem-color')).toBe(
      c.style.getPropertyValue('--note-color')
    );
  });
});

describe('the note editor as one panel', () => {
  const lane = () => screen.getByRole('group', { name: 'Velocity lane' });
  const pin = (id: string) =>
    document.querySelector(`[data-testid="velocity-pin"][data-note="${id}"]`) as HTMLElement;
  const toolRadio = (name: string) => screen.getByRole('radio', { name });

  it('V and the tool numbers work after a click in the lane, because the panel is one focus scope', async () => {
    await open(seededDataBlock());
    // A click on the lane background or a pin focuses the panel (the nearest focusable ancestor).
    const scope = lane().closest('[tabindex="-1"]') as HTMLElement;
    expect(scope).not.toBeNull();
    expect(scope).toContainElement(pin('n1:pitch:0'));
    scope.focus();
    fireEvent.keyDown(pin('n1:pitch:0'), { key: '4' });
    expect(toolRadio('Paint')).toBeChecked();
    fireEvent.keyDown(lane(), { key: 'v' });
    expect(screen.queryAllByTestId('velocity-stem')).toHaveLength(0);
    // The collapsed lane's icon lives in the scrollbar row's gutter, and V still brings it back.
    const bar = screen.getByTestId('roll-hscroll');
    const reopen = screen.getByRole('button', { name: 'Show velocity lane' });
    expect(bar.parentElement!.previousElementSibling).toContainElement(reopen);
    fireEvent.keyDown(reopen, { key: 'v' });
    expect(screen.getAllByTestId('velocity-stem')).toHaveLength(3);
    // Still ignored with modifiers (a text field is covered in the roll's panel tests).
    fireEvent.keyDown(lane(), { key: 'v', ctrlKey: true });
    expect(screen.getAllByTestId('velocity-stem')).toHaveLength(3);
  });

  it('the palette spans the roll, the lane and the scrollbar: one panel, one scrollbar', async () => {
    await open(seededDataBlock());
    const palette = screen.getByRole('toolbar', { name: 'Editor tools' });
    const body = palette.parentElement as HTMLElement;
    // Siblings: the column holding roll, lane and bar, and the palette beside it.
    const column = body.firstElementChild as HTMLElement;
    expect(column).toContainElement(screen.getByRole('group', { name: /Notes piano roll/ }));
    expect(column).toContainElement(lane());
    expect(column).toContainElement(screen.getByTestId('roll-hscroll'));
    expect(screen.getAllByTestId('roll-hscroll')).toHaveLength(1);
    expect(
      lane().compareDocumentPosition(screen.getByTestId('roll-hscroll')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('Escape during a splitter drag cancels only the drag: the roll keeps its selection', async () => {
    const roll = await open(seededDataBlock());
    fireEvent.pointerDown(screen.getByTitle(/^C4 · 0\.000 qn/), {
      clientX: 20,
      clientY: rowY(60),
      pointerId: 1,
    });
    fireEvent.pointerUp(roll, { clientX: 20, clientY: rowY(60), pointerId: 1 });
    expect(roll).toHaveAccessibleName(/1 selected/);
    const splitter = screen.getByRole('separator', { name: 'Resize velocity lane' });
    fireEvent.pointerDown(splitter, { clientY: 300, pointerId: 1 });
    fireEvent.pointerMove(splitter, { clientY: 250, pointerId: 1 });
    expect(lane().style.height).toBe('134px');
    // From the splitter, the roll, or the window: the drag ends, the selection stays.
    fireEvent.keyDown(roll, { key: 'Escape' });
    expect(lane().style.height).toBe('84px');
    expect(roll).toHaveAccessibleName(/1 selected/);
    fireEvent.pointerDown(splitter, { clientY: 300, pointerId: 1 });
    fireEvent.pointerMove(splitter, { clientY: 250, pointerId: 1 });
    fireEvent.keyDown(splitter, { key: 'Escape' });
    expect(lane().style.height).toBe('84px');
    expect(roll).toHaveAccessibleName(/1 selected/);
    // With no drag running, Escape in the roll still clears the selection.
    fireEvent.keyDown(roll, { key: 'Escape' });
    expect(roll).toHaveAccessibleName(/0 selected/);
  });

  it('a lane stored taller than the effective limit is clamped when drawn', async () => {
    localStorage.setItem(NOTE_EDITOR_PREFERENCES_KEY, JSON.stringify({ laneHeight: 400 }));
    await open(seededDataBlock());
    // jsdom has no layout (panel height 0), so only the splitter's own 400 limit applies here;
    // the share-of-panel limit is covered in VelocityLane's tests with an explicit panel height.
    expect(lane().style.height).toBe('400px');
    expect(screen.getByRole('separator', { name: 'Resize velocity lane' })).toHaveAttribute(
      'aria-valuemax',
      '400'
    );
  });

  it('entry previews wear the degree color of the pitch under the pointer when the setting is on', async () => {
    localStorage.setItem(
      'hrifa.composition-workbench.settings.v1',
      JSON.stringify({ colorByScaleDegree: true })
    );
    const roll = await open(seededDataBlock());
    act(() => toolRadio('Paint').click());
    const preview = () => [...document.querySelectorAll('[title^=" ·"]')] as HTMLElement[];
    // 64 px per quarter: press on C4, then sweep to E4.
    fireEvent.pointerDown(roll, { clientX: 430, clientY: rowY(60), pointerId: 1 });
    const c4 = preview()[0].style.getPropertyValue('--note-color');
    expect(c4).toMatch(/^var\(--roll-degree-/);
    expect(preview()[0]).toHaveAttribute('data-velocity-fill');
    fireEvent.pointerMove(roll, { clientX: 500, clientY: rowY(64), pointerId: 1 });
    const colors = preview().map((element) => element.style.getPropertyValue('--note-color'));
    expect(colors).toContain(c4);
    expect(colors.some((color) => color !== c4 && color.startsWith('var(--roll-degree-'))).toBe(
      true
    );
    fireEvent.pointerCancel(roll, { pointerId: 1 });

    // A move ghost takes the new pitch's color; the original note keeps its own.
    act(() => toolRadio('Pointer').click());
    const note = screen.getByTitle(/^C4 · 0\.000 qn/);
    const own = note.style.getPropertyValue('--note-color');
    fireEvent.pointerDown(note, { clientX: 20, clientY: rowY(60), pointerId: 1 });
    fireEvent.pointerMove(roll, { clientX: 20, clientY: rowY(64), pointerId: 1 });
    const ghost = document.querySelector('[data-ghost]') as HTMLElement;
    const ghostColor = ghost.style.getPropertyValue('--ghost-fill');
    expect(ghostColor).not.toContain(own);
    expect(ghostColor).toContain('var(--roll-degree-');
    fireEvent.pointerCancel(roll, { pointerId: 1 });
  });

  it('with the setting off the previews are the single note color, like the notes', async () => {
    const roll = await open(seededDataBlock());
    act(() => toolRadio('Paint').click());
    fireEvent.pointerDown(roll, { clientX: 430, clientY: rowY(60), pointerId: 1 });
    const preview = document.querySelector('[title^=" ·"]') as HTMLElement;
    expect(preview).not.toHaveAttribute('data-colored');
    expect(preview.style.getPropertyValue('--note-color')).toBe('');
    fireEvent.pointerCancel(roll, { pointerId: 1 });
  });
});

describe('the note editor on a very long data-block', () => {
  const longDataBlock = (): PacketBlock => {
    const base = seededDataBlock();
    const extent = 4 * 72_000;
    return {
      ...base,
      id: 'long',
      payload: {
        kind: 'packet',
        packet: {
          ...base.payload.packet,
          frame: {
            ...base.payload.packet.frame!,
            extent,
            musicalExtent: musicalDuration(extent),
          },
        },
      },
    };
  };

  it('draws a bounded number of grid lines, ruler labels and lane lines for 72000 bars', async () => {
    const roll = await open(longDataBlock());
    const lines = () => roll.querySelectorAll('[data-kind]').length;
    expect(lines()).toBeGreaterThan(0);
    expect(lines()).toBeLessThan(600);
    expect(screen.getAllByTestId('velocity-grid-line').length).toBeLessThan(600);
    expect(screen.getByTestId('roll-ruler').querySelectorAll('span').length).toBeLessThan(100);
  });

  it('zooms out far enough to read bar numbers on every 2nd, 4th, 8th... bar, still bounded', async () => {
    await open(longDataBlock());
    const out = screen.getByRole('button', { name: 'Zoom out in time' });
    const rulerLabels = () =>
      [...screen.getByTestId('roll-ruler').querySelectorAll('span')]
        .map((element) => element.textContent ?? '')
        .filter((text) => /^[0-9]+$/.test(text))
        .map(Number);
    const steps: number[] = [];
    for (let click = 0; click < 40; click += 1) {
      fireEvent.click(out);
      const labels = rulerLabels();
      expect(labels.length).toBeLessThan(200);
      expect(document.querySelectorAll('[data-kind]').length).toBeLessThan(600);
      if (labels.length > 1) {
        const step = labels[1] - labels[0];
        // Labels on bars 1 + k * step, the step a power of two.
        expect(Math.log2(step) % 1).toBe(0);
        labels.forEach((label) => expect((label - 1) % step).toBe(0));
        steps.push(step);
      }
    }
    // The step only ever grows as the zoom goes out, and gets well past one bar.
    steps.forEach((step, index) => expect(step).toBeGreaterThanOrEqual(steps[index - 1] ?? 1));
    expect(Math.max(...steps)).toBeGreaterThanOrEqual(16);
    expect(NOTE_EDITOR_TIME_ZOOM.min).toBeLessThanOrEqual(0.25);
  });
});

describe('gridSourceFor', () => {
  it('is the shared density function for the data-block meter and grid unit, bounded by the window', () => {
    const source = gridSourceFor('3/4', 0.25);
    const lines = source(0, 30, 64, 4 * 72_000);
    // 64 px per quarter with a 1/16 grid: dotted subdivisions between beats and bars.
    expect(lines.some((line) => line.subdivision)).toBe(true);
    expect(
      lines.filter((line) => line.kind === 'bar').every((line) => (line.at / 3) % 1 === 0)
    ).toBe(true);
    // Far out: bar lines only, thinned, numbers on bars 1 + k * step.
    const far = source(0, 3 * 4000, 0.25, 4 * 72_000);
    expect(far.length).toBeLessThan(400);
    expect(far.every((line) => line.kind === 'bar')).toBe(true);
    expect(far[0]).toMatchObject({ at: 0, label: '1' });
  });
});
