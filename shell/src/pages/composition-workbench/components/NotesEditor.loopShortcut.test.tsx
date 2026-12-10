import { act, fireEvent, screen } from '@test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import { historyChangeCount, resetHistory, undo } from '../history';
import { readNotesProperties } from '../notesProperties';
import { currentDesk, drag, open, rowY, seededDataBlock } from './NotesEditorTestHarness';

beforeEach(() => {
  localStorage.clear();
  resetHistory();
});

describe('NotesEditor Ctrl+L / Mod+L loop from selection', () => {
  const tool = (name: string) => screen.getByRole('radio', { name });
  const loopRange = () => {
    const props = readNotesProperties(currentDesk().dataBlocks[0].payload.packet);
    return {
      start: props.loopStart.numerator / props.loopStart.denominator,
      end: props.loopEnd.numerator / props.loopEnd.denominator,
    };
  };

  it('sets loop from active time selection, prevents default, and supports undo', async () => {
    const roll = await open(seededDataBlock());
    act(() => tool('Time').click());
    // 64 px per quarter -> quarters 1 to 3.5
    drag(roll, { x: 64, y: 5 }, { x: 224, y: 5 });

    const changes = historyChangeCount();
    roll.focus();
    const notCanceled = fireEvent.keyDown(roll, { key: 'l', code: 'KeyL', ctrlKey: true });
    expect(notCanceled).toBe(false);
    expect(loopRange()).toEqual({ start: 1, end: 3.5 });
    expect(historyChangeCount()).toBe(changes + 1);

    act(() => undo());
    expect(loopRange()).toEqual({ start: 0, end: 8 });
  });

  it('sets loop from selected notes span (Ctrl+L and Cmd+L)', async () => {
    const roll = await open(seededDataBlock());
    const notes = roll.querySelectorAll('[data-info]');
    expect(notes).toHaveLength(3);
    // Click n2 (2..3) and shift-click n3 (4..6)
    fireEvent.pointerDown(notes[1], { button: 0, clientX: 132, clientY: rowY(64), pointerId: 1 });
    fireEvent.pointerUp(notes[1], { button: 0, clientX: 132, clientY: rowY(64), pointerId: 1 });
    fireEvent.pointerDown(notes[2], {
      button: 0,
      clientX: 260,
      clientY: rowY(67),
      pointerId: 2,
      shiftKey: true,
    });
    fireEvent.pointerUp(notes[2], {
      button: 0,
      clientX: 260,
      clientY: rowY(67),
      pointerId: 2,
      shiftKey: true,
    });
    expect(roll).toHaveAccessibleName(/2 selected/);

    roll.focus();
    const notCanceledCtrl = fireEvent.keyDown(roll, { key: 'l', code: 'KeyL', ctrlKey: true });
    expect(notCanceledCtrl).toBe(false);
    expect(loopRange()).toEqual({ start: 2, end: 6 });

    // Click just n1 (0..1) and trigger with Cmd+L (metaKey)
    fireEvent.pointerDown(notes[0], { button: 0, clientX: 8, clientY: rowY(60), pointerId: 3 });
    fireEvent.pointerUp(notes[0], { button: 0, clientX: 8, clientY: rowY(60), pointerId: 3 });
    expect(roll).toHaveAccessibleName(/1 selected/);
    const notCanceledMeta = fireEvent.keyDown(roll, { key: 'L', code: 'KeyL', metaKey: true });
    expect(notCanceledMeta).toBe(false);
    expect(loopRange()).toEqual({ start: 0, end: 1 });
  });

  it('does nothing and does not prevent default when nothing is selected', async () => {
    const roll = await open(seededDataBlock());
    const changes = historyChangeCount();
    roll.focus();
    const notCanceled = fireEvent.keyDown(roll, { key: 'l', code: 'KeyL', ctrlKey: true });
    expect(notCanceled).toBe(true);
    expect(loopRange()).toEqual({ start: 0, end: 8 });
    expect(historyChangeCount()).toBe(changes);
  });
});
