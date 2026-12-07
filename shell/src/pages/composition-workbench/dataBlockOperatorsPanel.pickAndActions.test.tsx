import { act, fireEvent, screen, userEvent } from '@test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PacketBlock } from './dataBlock';
import {
  allIdsOf,
  button,
  getDesk,
  items,
  noteValue,
  oldDataBlock,
  open,
  pitchOf,
  rowY,
  seedNote,
  selectedIdsOf,
  selectNote,
  versions,
} from './dataBlockOperatorsPanelTestHarness';
import { redo, resetHistory, undo } from './history';
import { clearNoteClipboard } from './noteClipboard';
import { readNoteEditor } from './noteEditorChannel';
import { freezeNotesProperties } from './notesProperties';

vi.mock('./audio/AudioEngineProvider', () => ({
  useAudioEngine: () => ({
    playing: false,
    play: async () => undefined,
    subscribe: () => () => undefined,
    setTransport: () => undefined,
    stopAll: () => undefined,
  }),
}));

beforeEach(() => {
  localStorage.clear();
  resetHistory();
  clearNoteClipboard();
});

describe('pick-pitch mode (Invert and Make all pitches equal)', () => {
  const banner = () => screen.queryByTestId('roll-pick-banner');

  /** Selects the E4 note only (the middle of the three). */
  async function openWithE4() {
    const roll = await open(oldDataBlock());
    selectNote(roll, /^E4 · 2\.000 qn/, 140, 64);
    expect(roll).toHaveAccessibleName(/, 1 selected/);
    return roll;
  }

  it('Invert enters the mode, a click on a pitch row sets the axis and applies, the selection is kept', async () => {
    const roll = await openWithE4();
    await userEvent.click(button('Invert'));
    expect(banner()).toHaveTextContent(/Click a pitch/);
    expect(roll).toHaveAttribute('data-picking');
    expect(screen.getByText('Pick a pitch in the roll.')).toBeInTheDocument();
    // Nothing is written until the pick.
    expect(getDesk().dataBlocks[0].lineage).toBeUndefined();
    expect(roll).toHaveAccessibleName(/, 1 selected/);
    // The row under the pointer is highlighted.
    fireEvent.pointerMove(roll, { clientX: 300, clientY: rowY(62), pointerId: 1 });
    expect(screen.getByTestId('roll-pick-row')).toHaveAttribute('data-midi', '62');
    // D4 (6200) is the axis: E4 (6400) mirrors to C4 (6000).
    fireEvent.pointerDown(roll, { clientX: 300, clientY: rowY(62), pointerId: 1 });
    fireEvent.pointerUp(roll, { clientX: 300, clientY: rowY(62), pointerId: 1 });
    expect(pitchOf('n2')).toEqual([6000]);
    expect(pitchOf('n1')).toEqual([6000]);
    expect(pitchOf('n3')).toEqual([6700]);
    expect(items()).toHaveLength(3);
    expect(banner()).toBeNull();
    // The pick click did not change the selection (still the one note) and is one undo step.
    expect(roll).toHaveAccessibleName(/, 1 selected/);
    expect(versions().map((version) => version.operation)).toEqual([
      'original',
      'transform-invert',
    ]);
    act(() => undo());
    expect(pitchOf('n2')).toEqual([6400]);
  });

  it('a press on a note or on a key is a pick too, not a selection or a draw', async () => {
    const roll = await openWithE4();
    await userEvent.click(button('Invert'));
    // Press on the C4 note: the axis is C4 (6000), the selection stays on E4, nothing is added.
    fireEvent.pointerDown(screen.getByTitle(/^C4 · 0\.000 qn/), {
      clientX: 20,
      clientY: rowY(60),
      pointerId: 1,
    });
    expect(pitchOf('n2')).toEqual([5600]);
    expect(roll).toHaveAccessibleName(/, 1 selected/);
    expect(items()).toHaveLength(3);
    // The keys gutter: a second pick on key 62 (D4) as the axis; E4 is now 5600 -> 6800.
    await userEvent.click(button('Invert'));
    const key = document.querySelector('[data-midi="62"]') as HTMLElement;
    fireEvent.pointerDown(key, { clientX: 5, clientY: 5, pointerId: 1 });
    expect(pitchOf('n2')).toEqual([6800]);
    expect(roll).toHaveAccessibleName(/, 1 selected/);
  });

  it('presses on the velocity lane and the ruler while a pick waits are swallowed: selection and pick stay', async () => {
    const roll = await openWithE4();
    await userEvent.click(button('Invert'));
    const lane = screen.getByRole('group', { name: 'Velocity lane' });
    fireEvent.pointerDown(lane, { clientX: 400, clientY: 10, pointerId: 1 });
    fireEvent.pointerUp(lane, { clientX: 400, clientY: 10, pointerId: 1 });
    const ruler = screen.getByTestId('roll-ruler');
    fireEvent.pointerDown(ruler, { clientX: 400, clientY: 5, pointerId: 1 });
    fireEvent.pointerUp(ruler, { clientX: 400, clientY: 5, pointerId: 1 });
    expect(banner()).toBeInTheDocument();
    expect(roll).toHaveAccessibleName(/, 1 selected/);
    expect(getDesk().dataBlocks[0].lineage).toBeUndefined();
    expect(pitchOf('n2')).toEqual([6400]);
  });

  it('Escape cancels with no edit, keeps the selection and the mode ends', async () => {
    const roll = await openWithE4();
    await userEvent.click(button('Invert'));
    fireEvent.keyDown(roll, { key: 'Escape' });
    expect(banner()).toBeNull();
    expect(roll).not.toHaveAttribute('data-picking');
    expect(roll).toHaveAccessibleName(/, 1 selected/);
    expect(getDesk().dataBlocks[0].lineage).toBeUndefined();
    // A later click on the roll is an ordinary click again (it clears the selection).
    fireEvent.pointerDown(roll, { clientX: 400, clientY: rowY(80), pointerId: 1 });
    fireEvent.pointerUp(roll, { clientX: 400, clientY: rowY(80), pointerId: 1 });
    expect(roll).toHaveAccessibleName(/, 0 selected/);
  });

  it('Enter applies the default axis (the middle of the notes)', async () => {
    const roll = await open(oldDataBlock());
    await userEvent.click(button('Invert'));
    fireEvent.keyDown(roll, { key: 'Enter' });
    // C4 6000, E4 6400, G4 6700: the middle 6350 swaps C4 and G4 and sends E4 to 6300.
    expect(['n1', 'n2', 'n3'].map(pitchOf)).toEqual([[6700], [6300], [6000]]);
    expect(banner()).toBeNull();
    expect(versions().map((version) => version.operation)).toEqual([
      'original',
      'transform-invert',
    ]);
  });

  it('clears stale outside focus when Invert is clicked so Enter applies the middle default', async () => {
    await open(oldDataBlock());
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    try {
      outside.focus();
      await userEvent.click(button('Invert'));
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Enter' });
      expect(['n1', 'n2', 'n3'].map(pitchOf)).toEqual([[6700], [6300], [6000]]);
      expect(versions().map((version) => version.operation)).toEqual([
        'original',
        'transform-invert',
      ]);
    } finally {
      outside.remove();
    }
  });

  it('Enter during a pick is ignored from an unrelated control outside the editor and panel', async () => {
    const roll = await open(oldDataBlock());
    await userEvent.click(button('Invert'));
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    try {
      outside.focus();
      fireEvent.keyDown(outside, { key: 'Enter' });
      expect(banner()).not.toBeNull();
      expect(['n1', 'n2', 'n3'].map(pitchOf)).toEqual([[6000], [6400], [6700]]);
      // From the panel's own button the default still applies.
      fireEvent.keyDown(button('Cancel pick'), { key: 'Enter' });
      expect(banner()).toBeNull();
      expect(['n1', 'n2', 'n3'].map(pitchOf)).toEqual([[6700], [6300], [6000]]);
    } finally {
      outside.remove();
    }
    expect(roll).toBeInTheDocument();
  });

  it('switching the tool cancels the pick without an edit', async () => {
    const roll = await openWithE4();
    await userEvent.click(button('Invert'));
    await userEvent.click(screen.getByRole('button', { name: /^Tool:/ }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Time/ }));
    expect(banner()).toBeNull();
    expect(roll).not.toHaveAttribute('data-picking');
    expect(getDesk().dataBlocks[0].lineage).toBeUndefined();
    expect(readNoteEditor('old')!.picking).toBeNull();
  });

  it('the panel Cancel button and another action both end a waiting pick', async () => {
    await openWithE4();
    await userEvent.click(button('Invert'));
    await userEvent.click(button('Cancel pick'));
    expect(banner()).toBeNull();
    await userEvent.click(button('Invert'));
    await userEvent.click(button('Octave up'));
    expect(banner()).toBeNull();
    expect(pitchOf('n2')).toEqual([7600]);
  });

  it('Make all pitches equal: pick a row; Escape cancels with no edit', async () => {
    const roll = await openWithE4();
    await userEvent.click(button('Make all pitches equal'));
    expect(banner()).toHaveTextContent(/every note that pitch/);
    // Enter has no default here: it changes nothing and the mode stays.
    fireEvent.keyDown(roll, { key: 'Enter' });
    expect(banner()).not.toBeNull();
    fireEvent.keyDown(roll, { key: 'Escape' });
    expect(banner()).toBeNull();
    expect(getDesk().dataBlocks[0].lineage).toBeUndefined();
    await userEvent.click(button('Make all pitches equal'));
    fireEvent.pointerDown(roll, { clientX: 300, clientY: rowY(72), pointerId: 1 });
    expect(pitchOf('n2')).toEqual([7200]);
    expect(pitchOf('n1')).toEqual([6000]);
    expect(roll).toHaveAccessibleName(/, 1 selected/);
    expect(versions().at(-1)?.operation).toBe('transform-equal-pitch');
  });

  it('the typed Make all equal controls apply duration and velocity as their own versions', async () => {
    await open(oldDataBlock([seedNote('n1', 0, 6000, 1, 0.4), seedNote('n2', 2, 6400, 2, 0.9)]));
    const length = screen.getByRole('textbox', { name: 'Equal duration' });
    await userEvent.type(length, '1/8');
    await userEvent.click(button('Make all durations equal'));
    expect(noteValue('n1').duration.quarterNotes).toEqual({ numerator: 1, denominator: 2 });
    expect(noteValue('n2').duration.quarterNotes).toEqual({ numerator: 1, denominator: 2 });
    expect(versions().at(-1)?.operation).toBe('transform-equal-duration');
    const velocity = screen.getByRole('textbox', { name: 'Equal velocity' });
    await userEvent.type(velocity, '60%');
    await userEvent.click(button('Make all velocities equal'));
    expect(noteValue('n1').velocity).toBe(0.6);
    expect(noteValue('n2').velocity).toBe(0.6);
    expect(versions().at(-1)?.operation).toBe('transform-equal-velocity');
    // Blank means the first note's: a refusal message for nonsense, nothing written.
    const count = versions().length;
    await userEvent.type(length, 'abc');
    await userEvent.click(button('Make all durations equal'));
    expect(screen.getByRole('alert')).toHaveTextContent(/quarter notes/);
    expect(versions()).toHaveLength(count);
  });
});

describe('the end-to-end path of every existing action button (real editor, real panel)', () => {
  it('each of the 11 action buttons changes the packet, creates one version and undoes cleanly', async () => {
    const actions: [string, string][] = [
      ['Scale by 2', 'transform-scale'],
      ['Reverse in time', 'transform-reverse-time'],
      ['Reverse order', 'transform-reverse-order'],
      ['Rotate values', 'transform-rotate-values'],
      ['Rotate durations', 'transform-rotate-durations'],
      ['Rotate in time', 'transform-rotate-time'],
      ['Legato', 'transform-legato'],
      ['Octave up', 'transform-transpose'],
      ['Quantize', 'transform-quantize'],
      ['Duplicate selection', 'transform-duplicate'],
      ['Invert', 'transform-invert'],
    ];
    const roll = await open(
      oldDataBlock([
        seedNote('n1', 0.1, 6000, 0.5),
        seedNote('n2', 2.2, 6400),
        seedNote('n3', 4.3, 6700, 2),
      ])
    );
    const selectPair = () => {
      selectNote(roll, /^E4 · 2\.200 qn/, 160, 64);
      fireEvent.pointerDown(screen.getByTitle(/^C4 · 0\.100 qn/), {
        clientX: 20,
        clientY: rowY(60),
        pointerId: 1,
        shiftKey: true,
      });
      fireEvent.pointerUp(roll, { clientX: 20, clientY: rowY(60), pointerId: 1 });
    };
    const before = getDesk().dataBlocks[0].payload.packet;
    selectPair();
    for (const [name, operation] of actions) {
      await userEvent.click(button(name));
      if (name === 'Invert') {
        fireEvent.keyDown(roll, { key: 'Enter' });
      }
      const after = getDesk().dataBlocks[0].payload.packet;
      expect(after.items).not.toEqual(before.items);
      expect(versions().map((version) => version.operation)).toEqual(['original', operation]);
      act(() => undo());
      expect(getDesk().dataBlocks[0].payload.packet).toEqual(before);
      // Duplicate changes the selection to the copies; re-select the original pair for subsequent checks.
      if (name === 'Duplicate selection') {
        selectPair();
      }
    }
  });
});

describe('the rotation session through the real editor and panel', () => {
  const frozenAqhae = () => {
    const seed = oldDataBlock();
    const held = freezeNotesProperties(seed.payload.packet);
    const notes = [
      seedNote('q', 0, 6900, 1),
      seedNote('h', 1, 6900, 2),
      seedNote('e', 3, 6900, 0.5),
    ];
    return {
      ...seed,
      payload: { kind: 'packet', packet: { ...held, items: notes } },
    } as PacketBlock;
  };
  const sound = () =>
    items().reduce((sum, item) => {
      const duration = noteValue(item.id).duration.quarterNotes;
      return sum + duration.numerator / duration.denominator;
    }, 0);

  async function openSelectedAqhae() {
    const roll = await open(frozenAqhae());
    const picks: [RegExp, number, number][] = [
      [/^A4 · 0\.000 qn/, 20, 69],
      [/^A4 · 1\.000 qn/, 80, 69],
      [/^A4 · 3\.000 qn/, 210, 69],
    ];
    picks.forEach(([title, x, midi], index) => {
      fireEvent.pointerDown(screen.getByTitle(title), {
        clientX: x,
        clientY: rowY(midi),
        pointerId: 1,
        shiftKey: index > 0,
      });
      fireEvent.pointerUp(roll, { clientX: x, clientY: rowY(midi), pointerId: 1 });
    });
    expect(roll).toHaveAccessibleName(/, 3 selected/);
    const snap = readNoteEditor('old')!.snapUnit;
    const amount = screen.getByRole('textbox', { name: 'Rotate amount' });
    await userEvent.clear(amount);
    // Half a quarter per press, whatever the grid is.
    await userEvent.type(amount, String(Math.round(0.5 / snap)));
    return roll;
  }

  it('splits and rejoins across presses and a full cycle restores the original notes', async () => {
    const roll = await openSelectedAqhae();
    const originals = items();
    const counts: number[] = [];
    for (let press = 0; press < 7; press += 1) {
      await userEvent.click(button('Rotate in time'));
      counts.push(items().length);
      expect(sound()).toBe(3.5);
      expect(selectedIdsOf()).toEqual(allIdsOf());
    }
    expect(counts).toEqual([3, 4, 4, 4, 3, 4, 3]);
    expect(items().map((item) => item.id)).toEqual(['q', 'h', 'e']);
    expect(roll).toHaveAccessibleName(/, 3 selected/);
    // Same values as at the start (provenance is stamped by each commit).
    expect(items().map((item) => item.value)).toEqual(originals.map((item) => item.value));
    // Each press was its own version and its own undo step.
    expect(
      versions().filter((version) => version.operation === 'transform-rotate-time')
    ).toHaveLength(7);
  });

  it('rotating back by the same total restores the notes, with the same ids', async () => {
    await openSelectedAqhae();
    const originals = items();
    for (let press = 0; press < 3; press += 1) {
      await userEvent.click(button('Rotate in time'));
    }
    expect(items()).toHaveLength(4);
    const amount = screen.getByRole('textbox', { name: 'Rotate amount' });
    await userEvent.clear(amount);
    await userEvent.type(amount, String(-Math.round(0.5 / readNoteEditor('old')!.snapUnit)));
    for (let press = 0; press < 3; press += 1) {
      await userEvent.click(button('Rotate in time'));
    }
    expect(items().map((item) => item.id)).toEqual(['q', 'h', 'e']);
    expect(items().map((item) => item.value)).toEqual(originals.map((item) => item.value));
  });

  it('another edit ends the session: the pieces stay separate notes', async () => {
    await openSelectedAqhae();
    for (let press = 0; press < 3; press += 1) {
      await userEvent.click(button('Rotate in time'));
    }
    expect(items()).toHaveLength(4);
    await userEvent.click(button('Octave up'));
    for (let press = 0; press < 4; press += 1) {
      await userEvent.click(button('Rotate in time'));
    }
    // With the session the 4th press after press 3 would have rejoined h; it never does now.
    expect(items().length).toBeGreaterThanOrEqual(4);
    expect(sound()).toBe(3.5);
  });

  it('undo then redo of a press ends the session (and an untouched run keeps it)', async () => {
    await openSelectedAqhae();
    for (let press = 0; press < 2; press += 1) {
      await userEvent.click(button('Rotate in time'));
    }
    expect(items()).toHaveLength(4);
    act(() => undo());
    expect(items()).toHaveLength(3);
    act(() => redo());
    expect(items()).toHaveLength(4);
    for (let press = 0; press < 3; press += 1) {
      await userEvent.click(button('Rotate in time'));
    }
    // Five presses in all: an unbroken session would show the rejoined 3 notes here.
    expect(items().length).toBeGreaterThanOrEqual(4);
    expect(sound()).toBe(3.5);
  });
});
