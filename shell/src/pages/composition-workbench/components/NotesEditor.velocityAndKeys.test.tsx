import { act, fireEvent, screen } from '@test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pitchToMidicents } from '../../../lib/pitch-output/pitch';
import { historyChangeCount, resetHistory, undo } from '../history';
import { readNoteEditor } from '../noteEditorChannel';
import {
  currentDesk,
  drag,
  editSteps,
  noteValue,
  open,
  rowY,
  seededDataBlock,
  seedNote,
} from './NotesEditorTestHarness';

// Audition is only checked for being enabled here, so a silent stand-in engine is enough.
vi.mock('../audio/AudioEngineProvider', () => ({
  useAudioEngine: () => ({ play: async () => undefined, subscribe: () => () => undefined }),
}));

beforeEach(() => {
  localStorage.clear();
  resetHistory();
});

describe('velocity lane tools in the editor', () => {
  // jsdom lays nothing out: lane x is the timeline x (64 px per quarter), y runs from the track top
  // (84 px tall, 8 px padding: 100% at y 8, 0% at y 76). n1 at x 0, n2 at 128, n3 at 256, all 100%.
  const tool = (name: string) => screen.getByRole('radio', { name });
  const track = () => screen.getByRole('group', { name: 'Velocity lane' });
  const velocityOf = (id: string) => noteValue(id).velocity;
  const ids = () => currentDesk().dataBlocks[0].payload.packet.items.map((entry) => entry.id);
  const sessionVersions = () => currentDesk().dataBlocks[0].lineage?.versions.length;
  const lanePress = (x: number, y: number, extra: object = {}) =>
    fireEvent.pointerDown(track(), { clientX: x, clientY: y, pointerId: 1, ...extra });
  const laneMove = (x: number, y: number, extra: object = {}) =>
    fireEvent.pointerMove(track(), { clientX: x, clientY: y, pointerId: 1, ...extra });
  const laneRelease = (x: number, y: number, extra: object = {}) =>
    fireEvent.pointerUp(track(), { clientX: x, clientY: y, pointerId: 1, ...extra });
  const laneSweep = (from: [number, number], to: [number, number], extra: object = {}) => {
    lanePress(from[0], from[1], extra);
    laneMove(to[0], to[1], extra);
    laneRelease(to[0], to[1], extra);
  };

  describe('Pointer', () => {
    it('a box over velocity heads selects those notes; shift adds; a press on empty space clears', async () => {
      const roll = await open(seededDataBlock());
      laneSweep([100, 0], [140, 83]);
      expect(roll).toHaveAccessibleName(/1 selected/);
      laneSweep([240, 0], [280, 83], { shiftKey: true });
      expect(roll).toHaveAccessibleName(/2 selected/);
      // The selection is the roll's: Delete removes exactly those notes.
      fireEvent.keyDown(roll, { key: 'Delete' });
      expect(ids()).toEqual(['n1']);
      act(() => undo());
      lanePress(60, 40);
      laneRelease(60, 40);
      expect(roll).toHaveAccessibleName(/0 selected/);
    });

    it('a box that catches no pin is not a time selection', async () => {
      const roll = await open(seededDataBlock());
      laneSweep([40, 10], [90, 60]);
      expect(roll).toHaveAccessibleName(/0 selected/);
      expect(screen.queryByTestId('velocity-range')).toBeNull();
      expect(screen.queryByTestId('roll-range')).toBeNull();
    });
  });

  describe('Time', () => {
    async function laneTimeSelected() {
      const roll = await open(seededDataBlock());
      act(() => tool('Time').click());
      // 120 to 300 px: quarters 1.5 to 5, so n2 (2) and n3 (4 to 6) overlap it.
      laneSweep([120, 30], [300, 30]);
      return roll;
    }

    it('selects a span like the roll: the same band in both, the notes overlapping it', async () => {
      const roll = await laneTimeSelected();
      expect(screen.getByTestId('velocity-range').style.left).toBe('96px');
      expect(screen.getByTestId('roll-range').style.left).toBe('96px');
      expect(screen.getByTestId('roll-range').style.width).toBe(`${5 * 64 - 96}px`);
      expect(roll).toHaveAccessibleName(/2 selected/);
    });

    it('a press elsewhere in the lane clears the band first and starts a new span', async () => {
      await laneTimeSelected();
      laneSweep([0, 30], [60, 30]);
      expect(screen.getByTestId('velocity-range').style.left).toBe('0px');
      expect(screen.getAllByTestId('velocity-range')).toHaveLength(1);
    });

    it('a press inside the band moves its content: one undo step, a hand edit, the band follows', async () => {
      const roll = await laneTimeSelected();
      const changes = historyChangeCount();
      laneSweep([200, 30], [200 + 256, 30]);
      // n2 (2 to 3) and n3 (4 to 6, cut at 5) moved 4 later, overwriting what they landed on.
      expect(historyChangeCount()).toBe(changes + 1);
      expect(screen.getByTestId('velocity-range').style.left).toBe(`${5.5 * 64}px`);
      expect(screen.getByTestId('roll-range').style.left).toBe(`${5.5 * 64}px`);
      expect(sessionVersions()).toBe(2);
      expect(editSteps('n2')).toEqual(['modified']);
      expect(roll).toHaveAccessibleName(/selected/);
      act(() => undo());
      expect(ids()).toEqual(['n1', 'n2', 'n3']);
      expect(screen.getByTestId('velocity-range').style.left).toBe('96px');
    });

    it('Escape cancels the move: nothing commits and the band stays', async () => {
      await laneTimeSelected();
      const before = currentDesk().dataBlocks[0];
      const changes = historyChangeCount();
      lanePress(200, 30);
      laneMove(200 + 256, 30);
      expect(screen.getByTestId('velocity-range-preview').style.left).toBe(`${5.5 * 64}px`);
      fireEvent.keyDown(track(), { key: 'Escape' });
      laneRelease(200 + 256, 30);
      expect(currentDesk().dataBlocks[0]).toBe(before);
      expect(historyChangeCount()).toBe(changes);
      expect(screen.getByTestId('velocity-range').style.left).toBe('96px');
    });

    it('a press inside the band that never moves clears it and edits nothing', async () => {
      const roll = await laneTimeSelected();
      const before = currentDesk().dataBlocks[0];
      lanePress(200, 30);
      laneRelease(200, 30);
      expect(currentDesk().dataBlocks[0]).toBe(before);
      expect(roll).toHaveAccessibleName(/0 selected/);
    });
  });

  describe('Pencil', () => {
    it('draws the y at each head crossed: one undo step, a hand edit, the selection kept; a readout while drawing', async () => {
      const roll = await open(seededDataBlock());
      act(() => tool('Pencil').click());
      const changes = historyChangeCount();
      lanePress(0, 42);
      laneMove(256, 42);
      expect(screen.getByTestId('velocity-gesture-readout')).toHaveTextContent('50%');
      expect(historyChangeCount()).toBe(changes);
      laneRelease(256, 42);
      expect([velocityOf('n1'), velocityOf('n2'), velocityOf('n3')]).toEqual([0.5, 0.5, 0.5]);
      expect(historyChangeCount()).toBe(changes + 1);
      expect(sessionVersions()).toBe(2);
      expect(editSteps('n2')).toEqual(['modified']);
      expect(roll).toHaveAccessibleName(/0 selected/);
      act(() => undo());
      expect([velocityOf('n1'), velocityOf('n2'), velocityOf('n3')]).toEqual([1, 1, 1]);
    });

    it('a sloped fast drag sets every head in between from the line', async () => {
      await open(seededDataBlock());
      act(() => tool('Pencil').click());
      laneSweep([0, 8], [256, 76]);
      expect([velocityOf('n1'), velocityOf('n2'), velocityOf('n3')]).toEqual([1, 0.5, 0]);
    });

    it('Escape cancels and a drag that crosses no head, or changes nothing, does not commit', async () => {
      await open(seededDataBlock());
      act(() => tool('Pencil').click());
      const before = currentDesk().dataBlocks[0];
      const changes = historyChangeCount();
      lanePress(0, 42);
      laneMove(256, 42);
      fireEvent.keyDown(track(), { key: 'Escape' });
      laneRelease(256, 42);
      laneSweep([60, 42], [90, 42]);
      // Drawing the value the notes already have (100%) is no change.
      laneSweep([0, 8], [256, 8]);
      expect(currentDesk().dataBlocks[0]).toBe(before);
      expect(historyChangeCount()).toBe(changes);
    });
  });

  describe('Paint can', () => {
    it('ramps the heads between press and release as one undo step and keeps a dashed secondary selection', async () => {
      await open(seededDataBlock());
      act(() => tool('Paint').click());
      const changes = historyChangeCount();
      lanePress(0, 8);
      laneMove(256, 76);
      expect(screen.getByTestId('velocity-ramp')).toBeInTheDocument();
      expect(historyChangeCount()).toBe(changes);
      laneRelease(256, 76);
      expect([velocityOf('n1'), velocityOf('n2'), velocityOf('n3')]).toEqual([1, 0.5, 0]);
      expect(historyChangeCount()).toBe(changes + 1);
      expect(sessionVersions()).toBe(2);
      expect(editSteps('n2')).toEqual(['modified']);
      // Stays after release.
      expect(screen.getByTestId('velocity-ramp')).toHaveAttribute('data-ids', 'n1,n2,n3');
    });

    it('a plain right-button drag curves it as ONE more step re-applied from the original endpoints; undo returns to the straight ramp', async () => {
      await open(seededDataBlock());
      act(() => tool('Paint').click());
      laneSweep([0, 8], [256, 76]);
      const changes = historyChangeCount();
      const flags = { button: 2, pointerId: 2 };
      laneSweep([100, 40], [100, 16], flags);
      expect(fireEvent.contextMenu(track())).toBe(false);
      expect(historyChangeCount()).toBe(changes + 1);
      expect(velocityOf('n1')).toBe(1);
      expect(velocityOf('n3')).toBe(0);
      expect(velocityOf('n2')).toBeCloseTo(1 - Math.sqrt(0.5), 3);
      expect(screen.getByTestId('velocity-ramp')).toBeInTheDocument();
      // Again, further: re-applied from the originals (curve 2), not from the values on screen.
      laneSweep([100, 40], [100, 16], flags);
      expect(velocityOf('n2')).toBeCloseTo(1 - 0.5 ** 0.25, 3);
      expect(historyChangeCount()).toBe(changes + 2);
      act(() => undo());
      expect(velocityOf('n2')).toBeCloseTo(1 - Math.sqrt(0.5), 3);
      act(() => undo());
      expect(velocityOf('n2')).toBe(0.5);
    });

    it('the ramp ends on Escape and on a tool change', async () => {
      const roll = await open(seededDataBlock());
      const make = () => {
        act(() => tool('Paint').click());
        laneSweep([0, 8], [256, 76]);
        expect(screen.getByTestId('velocity-ramp')).toBeInTheDocument();
      };
      make();
      fireEvent.keyDown(roll, { key: 'Escape' });
      expect(screen.queryByTestId('velocity-ramp')).toBeNull();

      act(() => tool('Pointer').click());
      act(() => tool('Paint').click());
      laneSweep([0, 8], [256, 8]);
      // Changing the tool and coming back finds no ramp.
      act(() => tool('Pencil').click());
      act(() => tool('Paint').click());
      expect(screen.queryByTestId('velocity-ramp')).toBeNull();
    });

    it('another edit ends it (the notes are no longer the ones the ramp wrote)', async () => {
      const roll = await open(seededDataBlock());
      act(() => tool('Paint').click());
      laneSweep([0, 8], [256, 76]);
      expect(screen.getByTestId('velocity-ramp')).toBeInTheDocument();
      act(() =>
        currentDesk().commitDataBlockEditById(
          currentDesk().dataBlocks[0].id,
          {
            ...currentDesk().dataBlocks[0].payload.packet,
            items: currentDesk().dataBlocks[0].payload.packet.items.slice(0, 2),
          },
          'outside-edit'
        )
      );
      expect(screen.queryByTestId('velocity-ramp')).toBeNull();
      expect(roll).toBeInTheDocument();
    });

    it('a left press on a pin with notes selected starts a fresh ramp; a second left drag replaces the first; right-click without a ramp keeps the menu', async () => {
      const roll = await open(seededDataBlock());
      // Select n2 first.
      fireEvent.pointerDown(screen.getByTitle(/^E4 · 2\.000 qn/), {
        clientX: 150,
        clientY: rowY(64),
        pointerId: 1,
      });
      fireEvent.pointerUp(roll, { clientX: 150, clientY: rowY(64), pointerId: 1 });
      act(() => tool('Paint').click());
      laneSweep([0, 8], [256, 76]);
      expect(screen.getByTestId('velocity-ramp')).toHaveAttribute('data-ids', 'n1,n2,n3');
      // A press on the pin of n2 (in the lane, selection active): the old ramp is gone at the press.
      const pin = screen
        .getAllByTestId('velocity-pin')
        .find((el) => el.dataset.note?.startsWith('n2'))!;
      fireEvent.pointerDown(pin, { clientX: 128, clientY: 8, pointerId: 1 });
      expect(screen.getByTestId('velocity-ramp')).toHaveAttribute('data-ids', 'n2');
      laneMove(256, 76);
      laneRelease(256, 76);
      // A fresh ramp over n2 and n3 only (this drag's x range), not the selection or the old ramp.
      expect(screen.getByTestId('velocity-ramp')).toHaveAttribute('data-ids', 'n2,n3');
      expect(velocityOf('n2')).toBe(1);
      expect(velocityOf('n3')).toBe(0);
      expect(velocityOf('n1')).toBe(1);
      // A second left drag replaces it.
      laneSweep([0, 76], [128, 8]);
      expect(screen.getByTestId('velocity-ramp')).toHaveAttribute('data-ids', 'n1,n2');
      expect(velocityOf('n1')).toBe(0);
      expect(velocityOf('n2')).toBe(1);
      // A press that catches nothing leaves no ramp (the old one does not come back), and then a
      // plain right-click is the browser's.
      laneSweep([60, 8], [90, 76]);
      expect(screen.queryByTestId('velocity-ramp')).toBeNull();
      lanePress(100, 40, { button: 2, pointerId: 2 });
      expect(fireEvent.contextMenu(track())).toBe(true);
    });

    it("the ramp's Escape is ignored from an unrelated control outside the editor", async () => {
      await open(seededDataBlock());
      act(() => tool('Paint').click());
      laneSweep([0, 8], [256, 76]);
      const outside = document.createElement('button');
      document.body.appendChild(outside);
      try {
        outside.focus();
        fireEvent.keyDown(outside, { key: 'Escape' });
        expect(screen.getByTestId('velocity-ramp')).toBeInTheDocument();
        fireEvent.keyDown(track(), { key: 'Escape' });
        expect(screen.queryByTestId('velocity-ramp')).toBeNull();
      } finally {
        outside.remove();
      }
    });

    it('a ramp that changes nothing commits nothing, and Escape cancels a drag', async () => {
      await open(seededDataBlock());
      act(() => tool('Paint').click());
      const before = currentDesk().dataBlocks[0];
      const changes = historyChangeCount();
      laneSweep([0, 8], [256, 8]);
      lanePress(0, 8);
      laneMove(256, 76);
      fireEvent.keyDown(track(), { key: 'Escape' });
      laneRelease(256, 76);
      expect(currentDesk().dataBlocks[0]).toBe(before);
      expect(historyChangeCount()).toBe(changes);
    });
  });

  describe('Eraser and Knife', () => {
    it.each(['Eraser', 'Knife'])('%s does nothing in the lane', async (name) => {
      const roll = await open(seededDataBlock());
      act(() => tool(name).click());
      const before = currentDesk().dataBlocks[0];
      laneSweep([0, 8], [256, 76]);
      laneSweep([100, 0], [140, 83]);
      expect(currentDesk().dataBlocks[0]).toBe(before);
      expect(roll).toHaveAccessibleName(/0 selected/);
    });
  });
});

describe('editor polish: left-edge resize, cursors, the ramp-curve menu and no duplicate notes', () => {
  const tool = (name: string) => screen.getByRole('radio', { name });
  const track = () => screen.getByRole('group', { name: 'Velocity lane' });
  const ids = () => currentDesk().dataBlocks[0].payload.packet.items.map((entry) => entry.id);
  const startOf = (id: string) => {
    const onset = noteValue(id).onset.quarterNotes;
    return onset.numerator / onset.denominator;
  };
  const lengthOf = (id: string) => {
    const duration = noteValue(id).duration.quarterNotes;
    return duration.numerator / duration.denominator;
  };

  it('opts the roll and the lane into the tool cursors', async () => {
    const roll = await open(seededDataBlock());
    expect(roll).toHaveAttribute('data-cursors');
    expect(track()).toHaveAttribute('data-cursors');
    expect(roll.style.getPropertyValue('--cursor-pencil')).toContain('data:image/svg+xml');
    expect(track().style.getPropertyValue('--cursor-paint')).toContain('data:image/svg+xml');
  });

  describe('resize from the left edge', () => {
    it('changes the start and the length with the end fixed: a hand edit, one undo step', async () => {
      const roll = await open(seededDataBlock());
      const changes = historyChangeCount();
      // n2 spans x 128 to 192; its first 6 px is the left edge. One quarter to the left.
      drag(
        screen.getByTitle(/^E4 · 2\.000 qn/),
        { x: 130, y: rowY(64) },
        { x: 130 - 64, y: rowY(64) },
        roll
      );
      expect(startOf('n2')).toBe(1);
      expect(lengthOf('n2')).toBe(2);
      expect(startOf('n2') + lengthOf('n2')).toBe(3);
      expect(editSteps('n2')).toEqual(['modified']);
      expect(editSteps('n1')).toEqual([]);
      expect(historyChangeCount()).toBe(changes + 1);
      act(() => undo());
      expect(startOf('n2')).toBe(2);
      expect(lengthOf('n2')).toBe(1);
    });

    it('applies to the whole selection by the same snapped delta, and a note at 0 cannot grow left', async () => {
      const roll = await open(seededDataBlock());
      fireEvent.pointerDown(screen.getByTitle(/^C4 · 0\.000 qn/), {
        clientX: 30,
        clientY: rowY(60),
        pointerId: 1,
      });
      fireEvent.pointerUp(roll, { clientX: 30, clientY: rowY(60), pointerId: 1 });
      fireEvent.pointerDown(screen.getByTitle(/^E4 · 2\.000 qn/), {
        clientX: 150,
        clientY: rowY(64),
        pointerId: 1,
        shiftKey: true,
      });
      fireEvent.pointerUp(roll, { clientX: 150, clientY: rowY(64), pointerId: 1 });
      expect(roll).toHaveAccessibleName(/2 selected/);
      const changes = historyChangeCount();
      drag(
        screen.getByTitle(/^E4 · 2\.000 qn/),
        { x: 130, y: rowY(64) },
        { x: 130 + 32, y: rowY(64) },
        roll
      );
      expect(startOf('n1')).toBe(0.5);
      expect(lengthOf('n1')).toBe(0.5);
      expect(startOf('n2')).toBe(2.5);
      expect(lengthOf('n2')).toBe(0.5);
      expect(startOf('n3')).toBe(4);
      expect(historyChangeCount()).toBe(changes + 1);
      expect(roll).toHaveAccessibleName(/2 selected/);
      act(() => undo());
      fireEvent.keyDown(roll, { key: 'Escape' });
      const before = currentDesk().dataBlocks[0];
      drag(
        screen.getByTitle(/^C4 · 0\.000 qn/),
        { x: 2, y: rowY(60) },
        { x: 2 - 64, y: rowY(60) },
        roll
      );
      expect(currentDesk().dataBlocks[0]).toBe(before);
    });

    it('shows a ghost while dragging and Escape cancels it: no edit, no history', async () => {
      const roll = await open(seededDataBlock());
      const before = currentDesk().dataBlocks[0];
      const changes = historyChangeCount();
      fireEvent.pointerDown(screen.getByTitle(/^E4 · 2\.000 qn/), {
        clientX: 130,
        clientY: rowY(64),
        pointerId: 1,
      });
      fireEvent.pointerMove(roll, { clientX: 130 - 64, clientY: rowY(64), pointerId: 1 });
      const ghost = document.querySelector('[data-ghost="n2"]') as HTMLElement;
      expect(ghost.style.left).toBe('64px');
      expect(ghost.style.width).toBe('128px');
      fireEvent.keyDown(roll, { key: 'Escape' });
      expect(document.querySelector('[data-ghost]')).toBeNull();
      fireEvent.pointerUp(roll, { clientX: 130 - 64, clientY: rowY(64), pointerId: 1 });
      expect(currentDesk().dataBlocks[0]).toBe(before);
      expect(historyChangeCount()).toBe(changes);
    });
  });

  describe('no duplicate notes: merged inside the same version and undo step', () => {
    it('moving a note onto another merges it into the first: the survivor is selected', async () => {
      const roll = await open(seededDataBlock());
      const changes = historyChangeCount();
      // n2 (E4 at 2) moved to n1 place (C4 at 0): two quarters back, four semitones down.
      drag(
        screen.getByTitle(/^E4 · 2\.000 qn/),
        { x: 160, y: rowY(64) },
        { x: 160 - 128, y: rowY(64) + 88 },
        roll
      );
      expect(ids()).toEqual(['n1', 'n3']);
      expect(historyChangeCount()).toBe(changes + 1);
      expect(currentDesk().dataBlocks[0].lineage?.versions.length).toBe(2);
      expect(roll).toHaveAccessibleName(/1 selected/);
      act(() => undo());
      expect(ids()).toEqual(['n1', 'n2', 'n3']);
    });

    it('the pencil over a shorter note covers it instead of stacking a copy', async () => {
      const roll = await open(seededDataBlock());
      act(() => tool('Pencil').click());
      const changes = historyChangeCount();
      drag(roll, { x: 10, y: rowY(60) }, { x: 10 + 128, y: rowY(60) });
      // The new 2-quarter C4 covers n1 (0 to 1) completely: n1 is overwritten, not stacked.
      expect(ids()).toHaveLength(3);
      expect(ids()).not.toContain('n1');
      expect(historyChangeCount()).toBe(changes + 1);
    });

    it('a Ctrl-drag copy that lands exactly on an existing note writes nothing', async () => {
      const roll = await open(seededDataBlock());
      const before = currentDesk().dataBlocks[0];
      const changes = historyChangeCount();
      const flags = { pointerId: 1, ctrlKey: true };
      fireEvent.pointerDown(screen.getByTitle(/^E4 · 2\.000 qn/), {
        clientX: 160,
        clientY: rowY(64),
        ...flags,
      });
      fireEvent.pointerMove(roll, { clientX: 160 - 128, clientY: rowY(64) + 88, ...flags });
      fireEvent.pointerUp(roll, { clientX: 160 - 128, clientY: rowY(64) + 88, ...flags });
      expect(ids()).toEqual(['n1', 'n2', 'n3']);
      expect(currentDesk().dataBlocks[0].payload.packet.items).toEqual(before.payload.packet.items);
      expect(historyChangeCount()).toBe(changes);
    });
  });

  describe('the ramp curve gesture, in the real flow', () => {
    const lanePress = (x: number, y: number, extra: object = {}) =>
      fireEvent.pointerDown(track(), { clientX: x, clientY: y, pointerId: 1, ...extra });
    const laneMove = (x: number, y: number, extra: object = {}) =>
      fireEvent.pointerMove(track(), { clientX: x, clientY: y, pointerId: 1, ...extra });
    const laneRelease = (x: number, y: number, extra: object = {}) =>
      fireEvent.pointerUp(track(), { clientX: x, clientY: y, pointerId: 1, ...extra });

    it('stays valid after the paint release with a selection, and a drag that leaves the lane still curves it and swallows the menu', async () => {
      const roll = await open(seededDataBlock());
      // A selection first (n2), then the ramp.
      fireEvent.pointerDown(screen.getByTitle(/^E4 · 2\.000 qn/), {
        clientX: 150,
        clientY: rowY(64),
        pointerId: 1,
      });
      fireEvent.pointerUp(roll, { clientX: 150, clientY: rowY(64), pointerId: 1 });
      act(() => tool('Paint').click());
      lanePress(0, 8);
      laneMove(256, 76);
      laneRelease(256, 76);
      expect(screen.getByTestId('velocity-ramp')).toBeInTheDocument();
      const changes = historyChangeCount();
      // The right button goes down in the lane (a plain right drag, no Alt), the drag runs up out of the
      // lane over the roll, and the release and its contextmenu land on the roll.
      lanePress(100, 40, { button: 2, pointerId: 2 });
      fireEvent.pointerMove(roll, { clientX: 100, clientY: -60, pointerId: 2 });
      fireEvent.pointerUp(roll, { button: 2, clientX: 100, clientY: -60, pointerId: 2 });
      expect(fireEvent.contextMenu(roll)).toBe(false);
      expect(screen.queryByRole('menu')).toBeNull();
      expect(historyChangeCount()).toBe(changes + 1);
      expect(screen.getByTestId('velocity-ramp')).toBeInTheDocument();
      // A second plain right drag works the same on the window, and the ramp is still active for it.
      const again = { button: 2, pointerId: 3 };
      lanePress(100, 40, again);
      fireEvent.pointerMove(document.body, { clientX: 100, clientY: 200, pointerId: 3 });
      fireEvent.pointerUp(window, { button: 2, clientX: 100, clientY: 200, pointerId: 3 });
      expect(fireEvent.contextMenu(document.body)).toBe(false);
      expect(historyChangeCount()).toBe(changes + 2);
      // Everything was swallowed once: the browser menu is back for the next right-click.
      expect(fireEvent.contextMenu(document.body)).toBe(true);
    });
  });
});

describe('same-pitch overlaps through the editor', () => {
  const ids = () => currentDesk().dataBlocks[0].payload.packet.items.map((entry) => entry.id);
  const spanOf = (id: string) => {
    const value = noteValue(id);
    const start = value.onset.quarterNotes.numerator / value.onset.quarterNotes.denominator;
    return [start, value.duration.quarterNotes.numerator / value.duration.quarterNotes.denominator];
  };

  it('a quarter dragged onto beat 2 of a whole note makes q, q, h in one undo step', async () => {
    const base = seededDataBlock();
    const roll = await open({
      ...base,
      payload: {
        kind: 'packet',
        packet: {
          ...base.payload.packet,
          items: [seedNote('w', 0, 4, 6000), seedNote('d', 6, 1, 6000)],
        },
      },
    });
    const changes = historyChangeCount();
    // d (6 to 7) dragged five quarters left lands on beat 2 (1 to 2) of the whole note.
    drag(
      screen.getAllByTitle(/^C4 · 6\.000 qn/)[0],
      { x: 6 * 64 + 20, y: rowY(60) },
      { x: 6 * 64 + 20 - 5 * 64, y: rowY(60) },
      roll
    );
    expect(historyChangeCount()).toBe(changes + 1);
    expect(ids()).toHaveLength(3);
    const spans = ids()
      .map(spanOf)
      .sort((a, b) => a[0] - b[0]);
    expect(spans).toEqual([
      [0, 1],
      [1, 1],
      [2, 2],
    ]);
    // The dragged note stays selected; the created piece is not.
    expect(roll).toHaveAccessibleName(/1 selected/);
    expect(spanOf('w')).toEqual([0, 1]);
    expect(spanOf('d')).toEqual([1, 1]);
    act(() => undo());
    expect(ids()).toEqual(['w', 'd']);
  });
});

describe('keyboard note editing', () => {
  const ids = () => currentDesk().dataBlocks[0].payload.packet.items.map((entry) => entry.id);
  const startOf = (id: string) => {
    const onset = noteValue(id).onset.quarterNotes;
    return onset.numerator / onset.denominator;
  };
  const lengthOf = (id: string) => {
    const duration = noteValue(id).duration.quarterNotes;
    return duration.numerator / duration.denominator;
  };
  const pitchOf = (id: string) => pitchToMidicents(noteValue(id).pitches[0]);

  /** A click on a note (selects it alone), released over the roll. */
  function select(roll: Element, title: RegExp, x: number, y: number) {
    fireEvent.pointerDown(screen.getByTitle(title), { clientX: x, clientY: y, pointerId: 1 });
    fireEvent.pointerUp(roll, { clientX: x, clientY: y, pointerId: 1 });
  }
  const selectN1 = (roll: Element) => select(roll, /^C4 · 0\.000 qn/, 20, rowY(60));
  const selectN2 = (roll: Element) => select(roll, /^E4 · 2\.000 qn/, 140, rowY(64));

  /** Returns false when the key was taken (its default prevented). */
  const press = (target: Element, init: KeyboardEventInit) => fireEvent.keyDown(target, init);

  it('Left/Right move by one grid division (half a quarter here), one undo step per press, clamped at 0', async () => {
    const roll = await open(seededDataBlock());
    selectN2(roll);
    const changes = historyChangeCount();
    expect(press(roll, { key: 'ArrowRight' })).toBe(false);
    expect(startOf('n2')).toBe(2.5);
    expect(press(roll, { key: 'ArrowLeft' })).toBe(false);
    press(roll, { key: 'ArrowLeft' });
    expect(startOf('n2')).toBe(1.5);
    expect(historyChangeCount()).toBe(changes + 3);
    expect(roll).toHaveAccessibleName(/1 selected/);
    expect(currentDesk().dataBlocks[0].lineage?.versions.length).toBe(2);
    act(() => undo());
    expect(startOf('n2')).toBe(2);
    // Clamped at the data-block start: n1 sits at 0 and does not move (and writes nothing).
    selectN1(roll);
    const before = historyChangeCount();
    expect(press(roll, { key: 'ArrowLeft' })).toBe(false);
    expect(startOf('n1')).toBe(0);
    expect(historyChangeCount()).toBe(before);
  });

  it('Up/Down move one semitone and Shift+Up/Down one octave', async () => {
    const roll = await open(seededDataBlock());
    selectN2(roll);
    press(roll, { key: 'ArrowUp' });
    expect(pitchOf('n2')).toBe(6500);
    press(roll, { key: 'ArrowDown' });
    press(roll, { key: 'ArrowDown' });
    expect(pitchOf('n2')).toBe(6300);
    press(roll, { key: 'ArrowUp', shiftKey: true });
    expect(pitchOf('n2')).toBe(7500);
    press(roll, { key: 'ArrowDown', shiftKey: true });
    press(roll, { key: 'ArrowDown', shiftKey: true });
    expect(pitchOf('n2')).toBe(5100);
  });

  it('refuses a group move at the keyboard ends without moving part of it', async () => {
    const base = seededDataBlock();
    const roll = await open({
      ...base,
      payload: {
        kind: 'packet',
        packet: {
          ...base.payload.packet,
          items: [seedNote('lo', 0, 1, 500), seedNote('hi', 1, 1, 6000)],
        },
      },
    });
    // A marquee over both notes.
    drag(roll, { x: 1, y: rowY(65) }, { x: 190, y: rowY(4) });
    expect(roll).toHaveAccessibleName(/2 selected/);
    const changes = historyChangeCount();
    expect(press(roll, { key: 'ArrowDown', shiftKey: true })).toBe(false);
    expect(historyChangeCount()).toBe(changes);
    expect(pitchOf('lo')).toBe(500);
    expect(pitchOf('hi')).toBe(6000);
    // The move that fits is one undo step for the whole group.
    press(roll, { key: 'ArrowUp' });
    expect([pitchOf('lo'), pitchOf('hi')]).toEqual([600, 6100]);
    expect(historyChangeCount()).toBe(changes + 1);
  });

  it('Shift+Left/Right nudge by the grid unit over 8 (1/32 of a quarter on a 1/8 grid), off the grid', async () => {
    const roll = await open(seededDataBlock());
    selectN2(roll);
    // The editor snaps to half a quarter here (Ctrl+Right lengthens by 0.5), so a nudge is 1/16.
    press(roll, { key: 'ArrowRight', shiftKey: true });
    expect(startOf('n2')).toBe(2.0625);
    press(roll, { key: 'ArrowLeft', shiftKey: true });
    press(roll, { key: 'ArrowLeft', shiftKey: true });
    expect(startOf('n2')).toBe(1.9375);
  });

  it('Ctrl/Cmd+Left/Right lengthen and shorten by a division, never below one', async () => {
    const roll = await open(seededDataBlock());
    selectN2(roll);
    press(roll, { key: 'ArrowRight', ctrlKey: true });
    expect(lengthOf('n2')).toBe(1.5);
    press(roll, { key: 'ArrowLeft', metaKey: true });
    press(roll, { key: 'ArrowLeft', ctrlKey: true });
    expect(lengthOf('n2')).toBe(0.5);
    const changes = historyChangeCount();
    expect(press(roll, { key: 'ArrowLeft', ctrlKey: true })).toBe(false);
    expect(lengthOf('n2')).toBe(0.5);
    expect(historyChangeCount()).toBe(changes);
  });

  it('Alt+Left/Right walk the selection (onset, then pitch high to low) and stay at the ends', async () => {
    const base = seededDataBlock();
    const roll = await open({
      ...base,
      payload: {
        kind: 'packet',
        packet: {
          ...base.payload.packet,
          items: [
            seedNote('c', 0, 1, 6000),
            seedNote('e', 0, 1, 6400),
            seedNote('g', 0, 1, 6700),
            seedNote('next', 2, 1, 6000),
          ],
        },
      },
    });
    const changes = historyChangeCount();
    const walk = () => {
      const titles = [...document.querySelectorAll('[data-selected]')].map((node) =>
        node.getAttribute('title')?.slice(0, 2)
      );
      return [...new Set(titles)];
    };
    // Nothing selected: Alt+Right takes the first note (the top of the first chord).
    expect(press(roll, { key: 'ArrowRight', altKey: true })).toBe(false);
    expect(roll).toHaveAccessibleName(/1 selected/);
    expect(walk()).toEqual(['G4']);
    press(roll, { key: 'ArrowRight', altKey: true });
    expect(walk()).toEqual(['E4']);
    press(roll, { key: 'ArrowRight', altKey: true });
    expect(walk()).toEqual(['C4']);
    press(roll, { key: 'ArrowRight', altKey: true });
    expect(screen.getByTitle(/^C4 · 2\.000 qn/)).toHaveAttribute('data-selected');
    press(roll, { key: 'ArrowRight', altKey: true });
    expect(screen.getByTitle(/^C4 · 2\.000 qn/)).toHaveAttribute('data-selected');
    // Left walks back.
    press(roll, { key: 'ArrowLeft', altKey: true });
    expect(screen.getByTitle(/^C4 · 0\.000 qn/)).toHaveAttribute('data-selected');
    // Navigation never edits the data-block.
    expect(historyChangeCount()).toBe(changes);
    // The Alt keyup after an Alt+arrow must not reach the browser's menu bar (once).
    expect(fireEvent.keyUp(roll, { key: 'Alt' })).toBe(false);
    expect(fireEvent.keyUp(roll, { key: 'Alt' })).toBe(true);
  });

  it('Alt+Right on a multi-selection selects the first of them alone; Alt+Left the last', async () => {
    const base = seededDataBlock();
    const roll = await open({
      ...base,
      payload: {
        kind: 'packet',
        packet: {
          ...base.payload.packet,
          items: [
            seedNote('c', 0, 1, 6000),
            seedNote('e', 0, 1, 6400),
            seedNote('g', 0, 1, 6700),
            seedNote('next', 2, 1, 6000),
          ],
        },
      },
    });
    // A marquee over the whole chord (x 0 to 60 px, all pitches).
    drag(roll, { x: 1, y: rowY(70) }, { x: 60, y: rowY(55) });
    expect(roll).toHaveAccessibleName(/3 selected/);
    press(roll, { key: 'ArrowRight', altKey: true });
    expect(roll).toHaveAccessibleName(/1 selected/);
    expect(screen.getByTitle(/^G4 · 0\.000 qn/)).toHaveAttribute('data-selected');
    drag(roll, { x: 60, y: rowY(55) }, { x: 1, y: rowY(70) });
    expect(roll).toHaveAccessibleName(/3 selected/);
    press(roll, { key: 'ArrowLeft', altKey: true });
    expect(screen.getByTitle(/^C4 · 0\.000 qn/)).toHaveAttribute('data-selected');
  });

  it('Alt+Left with nothing selected takes the last note', async () => {
    const roll = await open(seededDataBlock());
    press(roll, { key: 'ArrowLeft', altKey: true });
    expect(screen.getByTitle(/^G4 · 4\.000 qn/)).toHaveAttribute('data-selected');
  });

  it('moving onto a same-pitch note applies the overlap rule in the same undo step', async () => {
    const base = seededDataBlock();
    const roll = await open({
      ...base,
      payload: {
        kind: 'packet',
        packet: {
          ...base.payload.packet,
          items: [seedNote('w', 0, 4, 6000), seedNote('d', 4, 1, 6000)],
        },
      },
    });
    select(roll, /^C4 · 4.000 qn/, 4 * 64 + 20, rowY(60));
    const changes = historyChangeCount();
    // One press (an auto-repeat one too) puts d at 3.5 to 4.5, over the end of the whole note: d
    // is new ground for w (they only touched), so w is shortened to make room.
    press(roll, { key: 'ArrowLeft', repeat: true });
    expect(historyChangeCount()).toBe(changes + 1);
    expect(startOf('d')).toBe(3.5);
    expect(ids()).toEqual(['w', 'd']);
    expect([startOf('w'), lengthOf('w')]).toEqual([0, 3.5]);
    // The selection stays on the moved note.
    expect(roll).toHaveAccessibleName(/1 selected/);
  });

  it('leaves an old overlapping same-pitch pair alone when one of them is nudged', async () => {
    const base = seededDataBlock();
    const roll = await open({
      ...base,
      payload: {
        kind: 'packet',
        packet: {
          ...base.payload.packet,
          items: [seedNote('w', 0, 4, 6000), seedNote('d', 2, 1, 6000)],
        },
      },
    });
    select(roll, /^C4 · 2.000 qn/, 2 * 64 + 20, rowY(60));
    press(roll, { key: 'ArrowLeft' });
    expect(startOf('d')).toBe(1.5);
    expect(ids()).toEqual(['w', 'd']);
    expect([startOf('w'), lengthOf('w')]).toEqual([0, 4]);
  });

  it('two presses before a re-render still advance two steps (no stale selection)', async () => {
    const base = seededDataBlock();
    const roll = await open({
      ...base,
      payload: {
        kind: 'packet',
        packet: {
          ...base.payload.packet,
          items: [
            seedNote('c', 0, 1, 6000),
            seedNote('e', 0, 1, 6400),
            seedNote('g', 0, 1, 6700),
            seedNote('next', 2, 1, 6000),
          ],
        },
      },
    });
    act(() => {
      press(roll, { key: 'ArrowRight', altKey: true });
      press(roll, { key: 'ArrowRight', altKey: true });
    });
    expect(screen.getByTitle(/^E4 · 0\.000 qn/)).toHaveAttribute('data-selected');
    expect(screen.getByTitle(/^G4 · 0\.000 qn/)).not.toHaveAttribute('data-selected');
  });

  it('a move right after a merge acts on the surviving note', async () => {
    const base = seededDataBlock();
    const roll = await open({
      ...base,
      payload: {
        kind: 'packet',
        packet: {
          ...base.payload.packet,
          items: [seedNote('a', 0, 1, 6000), seedNote('b', 0, 1, 6100)],
        },
      },
    });
    select(roll, /^C♯4 · 0\.000 qn/, 20, rowY(61));
    act(() => {
      // b steps down onto a (identical span: it merges into a), then the next press moves a.
      press(roll, { key: 'ArrowDown' });
      press(roll, { key: 'ArrowRight' });
    });
    expect(ids()).toEqual(['a']);
    expect(startOf('a')).toBe(0.5);
    // The survivor is what stays selected: the second press followed the edit against the first
    // press's result (not a stale render), so the selection did not fall away.
    expect(readNoteEditor('seeded')!.selection.ids).toEqual(['a']);
  });

  it('announces Alt navigation to assistive technology', async () => {
    const base = seededDataBlock();
    const roll = await open({
      ...base,
      payload: {
        kind: 'packet',
        packet: {
          ...base.payload.packet,
          items: [
            seedNote('c', 0, 1, 6000),
            seedNote('g', 0, 1, 6700),
            seedNote('next', 5, 1, 6000),
          ],
        },
      },
    });
    const status = screen.getByTestId('note-announcement');
    expect(status).toHaveAttribute('aria-live', 'polite');
    press(roll, { key: 'ArrowRight', altKey: true });
    expect(status).toHaveTextContent('G4 at bar 1 beat 1, selected, 1 of 3');
    press(roll, { key: 'ArrowRight', altKey: true });
    press(roll, { key: 'ArrowRight', altKey: true });
    expect(status).toHaveTextContent('C4 at bar 2 beat 2, selected, 3 of 3');
  });

  it('is ignored in text fields and during a pitch pick, and does nothing with a time selection', async () => {
    const roll = await open(seededDataBlock());
    selectN2(roll);
    // The field lives INSIDE the roll area, so the editor's own text-field guard is what refuses it.
    const input = document.createElement('input');
    roll.append(input);
    input.focus();
    expect(document.activeElement).toBe(input);
    const changes = historyChangeCount();
    expect(fireEvent.keyDown(input, { key: 'ArrowRight' })).toBe(true);
    expect(fireEvent.keyDown(input, { key: 'ArrowLeft', altKey: true })).toBe(true);
    expect(startOf('n2')).toBe(2);
    expect(historyChangeCount()).toBe(changes);
    input.remove();
    // A pick waits: edits are ignored, but the browser's Alt+Left (Back) is still swallowed.
    act(() => {
      readNoteEditor('seeded')!.beginPick?.({ actionId: 'invert', hint: 'Pick', onPick: () => {} });
    });
    expect(press(roll, { key: 'ArrowRight' })).toBe(true);
    expect(startOf('n2')).toBe(2);
    expect(press(roll, { key: 'ArrowLeft', altKey: true })).toBe(false);
    act(() => {
      readNoteEditor('seeded')!.cancelPick?.();
    });
    expect(historyChangeCount()).toBe(changes);
    // A time selection: the arrows take the key and do nothing.
    act(() => screen.getByRole('radio', { name: 'Time' }).click());
    drag(roll, { x: 128, y: 5 }, { x: 256, y: 5 });
    expect(screen.getByTestId('roll-range')).toBeInTheDocument();
    expect(press(roll, { key: 'ArrowRight' })).toBe(false);
    expect(startOf('n2')).toBe(2);
    expect(historyChangeCount()).toBe(changes);
  });

  it('is ignored while a pointer drag is running, and live again after it ends', async () => {
    const roll = await open(seededDataBlock());
    selectN2(roll);
    fireEvent.pointerDown(screen.getByTitle(/^E4 · 2\.000 qn/), {
      clientX: 160,
      clientY: rowY(64),
      pointerId: 2,
    });
    expect(press(roll, { key: 'ArrowRight' })).toBe(true);
    expect(startOf('n2')).toBe(2);
    fireEvent.pointerUp(roll, { clientX: 160, clientY: rowY(64), pointerId: 2 });
    expect(press(roll, { key: 'ArrowRight' })).toBe(false);
    expect(startOf('n2')).toBe(2.5);
  });

  it('a lost release (pen, touch or mouse) is recovered by the next move with no button down', async () => {
    const roll = await open(seededDataBlock());
    selectN2(roll);
    for (const pointerType of ['pen', 'touch', 'mouse']) {
      fireEvent.pointerDown(screen.getByTitle(/^E4 · 2\.000 qn/), {
        clientX: 160,
        clientY: rowY(64),
        pointerId: 3,
        pointerType,
      });
      expect(press(roll, { key: 'ArrowUp' })).toBe(true);
      fireEvent.pointerMove(window, { pointerId: 3, pointerType, buttons: 0 });
      expect(press(roll, { key: 'ArrowUp' })).toBe(false);
      press(roll, { key: 'ArrowDown' });
    }
    expect(pitchOf('n2')).toBe(6400);
    // The other releases: lost capture and window blur.
    fireEvent.pointerDown(document.querySelector('[title*="· 2.000 qn"]')!, { pointerId: 4 });
    expect(press(roll, { key: 'ArrowUp' })).toBe(true);
    fireEvent(window, new Event('lostpointercapture'));
    expect(press(roll, { key: 'ArrowUp' })).toBe(false);
    fireEvent.pointerDown(document.querySelector('[title*="· 2.000 qn"]')!, { pointerId: 5 });
    fireEvent.blur(window);
    expect(press(roll, { key: 'ArrowUp' })).toBe(false);
  });

  it('leaves other modified arrows alone and keeps the existing shortcuts working', async () => {
    const roll = await open(seededDataBlock());
    selectN2(roll);
    expect(press(roll, { key: 'ArrowUp', altKey: true })).toBe(true);
    expect(press(roll, { key: 'ArrowUp', ctrlKey: true })).toBe(true);
    expect(startOf('n2')).toBe(2);
    expect(pitchOf('n2')).toBe(6400);
    press(roll, { key: ']' });
    expect(noteValue('n2').velocity).toBe(1);
    press(roll, { key: 'Delete' });
    expect(ids()).toEqual(['n1', 'n3']);
  });
});
