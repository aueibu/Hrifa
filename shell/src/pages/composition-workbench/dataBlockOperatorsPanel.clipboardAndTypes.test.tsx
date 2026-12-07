import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, userEvent, within } from '@test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import { pitchFromMidicents } from '../../lib/pitch-output/pitch';
import { AudioEngineProvider } from './audio/AudioEngineProvider';
import { silentAudioEngine } from './audio/audioTestUtils';
import { CompositionInspector } from './components/CompositionInspector';
import { DataBlockOperatorsPanel } from './components/DataBlockOperatorsPanel';
import { NotesEditor } from './components/NotesEditor';
import { CompositionSettingsProvider } from './compositionSettings';
import type { PacketBlock } from './dataBlock';
import {
  button,
  getDesk,
  items,
  noteValue,
  oldDataBlock,
  open,
  pitchOf,
  rowY,
  seedNote,
  selectNote,
  setDeskStore,
  versions,
} from './dataBlockOperatorsPanelTestHarness';
import { DATA_BLOCK_SCHEMA_VERSION } from './dataBlocks/registry';
import { DeskProvider, useDeskSelector, useDeskStore } from './desk';
import { resetHistory, undo } from './history';
import type { NoteEventValue } from './melodicization';
import { packet } from './model';
import { clearNoteClipboard } from './noteClipboard';
import { readNoteEditor } from './noteEditorChannel';

beforeEach(() => {
  localStorage.clear();
  resetHistory();
  clearNoteClipboard();
});

/** Two data-blocks on the desk, one open at a time, to cross the clipboard and the pick between them. */
function TwoDataBlocks() {
  setDeskStore(useDeskStore());
  const [active, setActive] = useState('old');
  const dataBlock = useDeskSelector((snapshot) =>
    snapshot.dataBlocks.find((entry) => entry.id === active)
  );
  return (
    <>
      <button type="button" onClick={() => setActive('two')}>
        Show second
      </button>
      <button type="button" onClick={() => setActive('old')}>
        Show first
      </button>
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

describe('copy and paste across data-blocks', () => {
  const second = () =>
    ({ ...oldDataBlock([seedNote('m1', 1, 7200, 1, 0.3)]), id: 'two', name: 'two' }) as PacketBlock;
  const dataBlockOf = (id: string) => getDesk().dataBlocks.find((entry) => entry.id === id)!;
  const itemsOf = (id: string) => dataBlockOf(id).payload.packet.items;

  async function openTwo() {
    render(
      <AudioEngineProvider engine={silentAudioEngine()}>
        <CompositionSettingsProvider>
          <DeskProvider initialDataBlocks={[oldDataBlock(), second()]}>
            <TwoDataBlocks />
          </DeskProvider>
        </CompositionSettingsProvider>
      </AudioEngineProvider>
    );
    return screen.findByRole('group', { name: /Notes piano roll/ });
  }

  it('Ctrl+C then Ctrl+V crosses data-blocks: relative layout, fresh ids, selected, one version and undo step', async () => {
    const roll = await openTwo();
    // Select n1 (C4 at 0) and n2 (E4 at 2) and copy.
    selectNote(roll, /^C4 · 0\.000 qn/, 20, 60);
    fireEvent.pointerDown(screen.getByTitle(/^E4 · 2\.000 qn/), {
      clientX: 140,
      clientY: rowY(64),
      pointerId: 1,
      shiftKey: true,
    });
    fireEvent.pointerUp(roll, { clientX: 140, clientY: rowY(64), pointerId: 1 });
    expect(roll).toHaveAccessibleName(/, 2 selected/);
    const copyVersions = versions().length;
    fireEvent.keyDown(roll, { key: 'c', ctrlKey: true });
    expect(screen.getByText('Copied 2 notes.')).toBeInTheDocument();
    // Copy writes nothing.
    expect(versions()).toHaveLength(copyVersions);
    expect(dataBlockOf('old').lineage).toBeUndefined();
    // The second data-block: select its one note (at 1) and paste: the copy lands at that note's start.
    await userEvent.click(screen.getByRole('button', { name: 'Show second' }));
    const roll2 = await screen.findByRole('group', { name: /Notes piano roll/ });
    selectNote(roll2, /^C5 · 1\.000 qn/, 80, 72);
    fireEvent.keyDown(roll2, { key: 'v', ctrlKey: true });
    const pasted = itemsOf('two').slice(1);
    expect(itemsOf('two')).toHaveLength(3);
    expect(pasted.map((entry) => entry.id)).not.toContain('n1');
    expect(new Set(itemsOf('two').map((entry) => entry.id)).size).toBe(3);
    const onsets = pasted.map((entry) => {
      const q = (entry.value as NoteEventValue).onset.quarterNotes;
      return q.numerator / q.denominator;
    });
    expect(onsets).toEqual([1, 3]);
    expect(pasted.map((entry) => (entry.value as NoteEventValue).pitches)).toEqual([
      [pitchFromMidicents(6000)],
      [pitchFromMidicents(6400)],
    ]);
    // The pasted notes are the selection; the original note is not.
    expect(roll2).toHaveAccessibleName(/, 2 selected/);
    expect([...readNoteEditor('two')!.selection.ids].sort()).toEqual(
      pasted.map((entry) => entry.id).sort()
    );
    const ops = dataBlockOf('two').lineage!.versions.map((version) => version.operation);
    expect(ops).toEqual(['original', 'transform-paste']);
    act(() => undo());
    expect(itemsOf('two')).toHaveLength(1);
    // The first data-block was never touched.
    expect(itemsOf('old')).toHaveLength(3);
  });

  it('the Copy and Paste buttons do the same; Paste is disabled until something was copied', async () => {
    const roll = await openTwo();
    expect(button('Paste notes')).toBeDisabled();
    // Nothing selected: Copy says so and writes nothing.
    await userEvent.click(button('Copy notes'));
    expect(screen.getByRole('alert')).toHaveTextContent('Select the notes to copy first.');
    expect(button('Paste notes')).toBeDisabled();
    selectNote(roll, /^G4 · 4\.000 qn/, 260, 67);
    await userEvent.click(button('Copy notes'));
    expect(screen.getByText('Copied 1 note.')).toBeInTheDocument();
    expect(button('Paste notes')).toBeEnabled();
    await userEvent.click(button('Paste notes'));
    // Pasted at the selected note's start (4) on the same pitch: that is the note already there, and
    // two notes of one onset and pitch are one note, so nothing changes and no version is made.
    expect(itemsOf('old')).toHaveLength(3);
    expect(screen.getByText('Those notes are already in the data-block.')).toBeInTheDocument();
    expect(roll).toHaveAccessibleName(/, 1 selected/);
    expect(dataBlockOf('old').lineage).toBeUndefined();
    // Select nothing: the paste lands at the data-block start, a new note there (Cmd+V works too).
    fireEvent.keyDown(roll, { key: 'Escape' });
    fireEvent.keyDown(roll, { key: 'v', metaKey: true });
    expect(itemsOf('old')).toHaveLength(4);
    expect(dataBlockOf('old').lineage!.versions.at(-1)?.operation).toBe('transform-paste');
  });

  it('is not taken while typing in a field, and plain or modified-by-shift keys are left alone', async () => {
    const roll = await openTwo();
    selectNote(roll, /^G4 · 4\.000 qn/, 260, 67);
    const field = screen.getByRole('textbox', { name: 'Scale factor' });
    fireEvent.keyDown(field, { key: 'c', ctrlKey: true });
    expect(screen.queryByText('Copied 1 note.')).toBeNull();
    fireEvent.keyDown(roll, { key: 'c' });
    fireEvent.keyDown(roll, { key: 'c', ctrlKey: true, shiftKey: true });
    expect(screen.queryByText('Copied 1 note.')).toBeNull();
    fireEvent.keyDown(roll, { key: 'c', ctrlKey: true });
    expect(screen.getByText('Copied 1 note.')).toBeInTheDocument();
    fireEvent.keyDown(field, { key: 'v', ctrlKey: true });
    expect(itemsOf('old')).toHaveLength(3);
  });

  it('a held Ctrl+V (auto-repeat) pastes once', async () => {
    const roll = await openTwo();
    selectNote(roll, /^G4 · 4\.000 qn/, 260, 67);
    fireEvent.keyDown(roll, { key: 'c', ctrlKey: true });
    // Nothing selected: the paste lands at the data-block start (not on top of the copied note).
    fireEvent.keyDown(roll, { key: 'Escape' });
    fireEvent.keyDown(roll, { key: 'v', ctrlKey: true });
    expect(itemsOf('old')).toHaveLength(4);
    fireEvent.keyDown(roll, { key: 'v', ctrlKey: true, repeat: true });
    fireEvent.keyDown(roll, { key: 'v', ctrlKey: true, repeat: true });
    expect(itemsOf('old')).toHaveLength(4);
    expect(
      dataBlockOf('old').lineage!.versions.filter((v) => v.operation === 'transform-paste')
    ).toHaveLength(1);
    // A fresh press pastes onto the pasted note's own start and pitch: merged into it, nothing new.
    fireEvent.keyDown(roll, { key: 'v', ctrlKey: true });
    expect(itemsOf('old')).toHaveLength(4);
  });

  it('pasting into an empty selection lands at the data-block start; the data-block length never grows', async () => {
    const roll = await openTwo();
    selectNote(roll, /^G4 · 4\.000 qn/, 260, 67);
    fireEvent.keyDown(roll, { key: 'c', ctrlKey: true });
    await userEvent.click(screen.getByRole('button', { name: 'Show second' }));
    const roll2 = await screen.findByRole('group', { name: /Notes piano roll/ });
    // A click on empty space clears the selection.
    fireEvent.pointerDown(roll2, { clientX: 400, clientY: rowY(100), pointerId: 1 });
    fireEvent.pointerUp(roll2, { clientX: 400, clientY: rowY(100), pointerId: 1 });
    const before = dataBlockOf('two').payload.packet;
    fireEvent.keyDown(roll2, { key: 'v', ctrlKey: true });
    const added = itemsOf('two')[1].value as NoteEventValue;
    expect(added.onset.quarterNotes).toEqual({ numerator: 0, denominator: 1 });
    expect(dataBlockOf('two').payload.packet.frame).toEqual(before.frame);
  });

  it('switching data-blocks cancels a waiting pick', async () => {
    const roll = await openTwo();
    selectNote(roll, /^E4 · 2\.000 qn/, 140, 64);
    await userEvent.click(button('Invert'));
    expect(screen.getByTestId('roll-pick-banner')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show second' }));
    await screen.findByRole('group', { name: /Notes piano roll/ });
    expect(screen.queryByTestId('roll-pick-banner')).toBeNull();
    expect(readNoteEditor('two')!.picking).toBeNull();
    expect(dataBlockOf('old').lineage).toBeUndefined();
  });
});

describe('the actions panel sections', () => {
  const header = (name: string) =>
    within(screen.getByRole('group', { name: 'Operators' })).getByRole('button', { name });

  it('groups the controls into Time, Pitch, Values and Clipboard, all open at first', async () => {
    await open(oldDataBlock());
    const group = screen.getByRole('group', { name: 'Operators' });
    for (const name of ['Time', 'Pitch', 'Values', 'Clipboard']) {
      expect(within(group).getByRole('button', { name })).toHaveAttribute('aria-expanded', 'true');
    }
    // Every action is reachable under its section.
    const section = (id: string) => group.querySelector(`[data-section="${id}"]`) as HTMLElement;
    for (const name of ['Scale by 2', 'Reverse in time', 'Rotate values', 'Legato', 'Quantize']) {
      expect(within(section('time')).getByRole('button', { name })).toBeInTheDocument();
    }
    for (const name of ['Octave up', 'Invert', 'Make all pitches equal']) {
      expect(within(section('pitch')).getByRole('button', { name })).toBeInTheDocument();
    }
    for (const name of ['Make all durations equal', 'Make all velocities equal']) {
      expect(within(section('values')).getByRole('button', { name })).toBeInTheDocument();
    }
    for (const name of ['Duplicate selection', 'Copy notes', 'Paste notes']) {
      expect(within(section('clipboard')).getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('collapses sections independently (several open at once) and remembers it per viewer', async () => {
    await open(oldDataBlock());
    await userEvent.click(header('Time'));
    await userEvent.click(header('Values'));
    expect(header('Time')).toHaveAttribute('aria-expanded', 'false');
    expect(header('Pitch')).toHaveAttribute('aria-expanded', 'true');
    expect(header('Clipboard')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByRole('button', { name: 'Legato' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Octave up' })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('hrifa.note-editor.v1') ?? '{}').actionSections).toEqual(
      ['pitch', 'clipboard']
    );
    // Never part of the history or a project: nothing was committed, and the key is outside the
    // workbench prefix.
    expect(getDesk().dataBlocks[0].lineage).toBeUndefined();
    expect('hrifa.note-editor.v1'.startsWith('hrifa.composition-workbench.')).toBe(false);
    // Remembered: a fresh mount finds the same sections closed.
    cleanup();
    await open(oldDataBlock());
    expect(header('Time')).toHaveAttribute('aria-expanded', 'false');
    expect(header('Pitch')).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(header('Time'));
    expect(await screen.findByRole('button', { name: 'Legato' })).toBeInTheDocument();
  });

  it('pressing a header moves no focus and keeps the selection; actions still work one version each', async () => {
    const roll = await open(oldDataBlock());
    selectNote(roll, /^E4 · 2\.000 qn/, 140, 64);
    expect(roll).toHaveAccessibleName(/, 1 selected/);
    expect(fireEvent.mouseDown(header('Pitch'))).toBe(false);
    await userEvent.click(header('Pitch'));
    await userEvent.click(header('Pitch'));
    expect(roll).toHaveAccessibleName(/, 1 selected/);
    expect(getDesk().dataBlocks[0].lineage).toBeUndefined();
    await userEvent.click(button('Octave up'));
    expect(versions().map((version) => version.operation)).toEqual([
      'original',
      'transform-transpose',
    ]);
    expect(roll).toHaveAccessibleName(/, 1 selected/);
  });
});

describe('same-pitch overlaps from the transforms', () => {
  const ops = () => versions().map((version) => version.operation);
  const lengthOf = (id: string) => {
    const duration = noteValue(id).duration.quarterNotes;
    return duration.numerator / duration.denominator;
  };

  it('transposing a note onto a shorter note of the same onset overwrites it, in one version and one undo step', async () => {
    const roll = await open(
      oldDataBlock([
        seedNote('a', 0, 6000, 1, 0.4),
        seedNote('b', 0, 6100, 2, 0.9),
        seedNote('c', 4, 6700),
      ])
    );
    // b is the two-quarter note at 0: select it.
    fireEvent.pointerDown(screen.getByTitle(/ · 0\.000 qn · 2\.000 qn$/), {
      clientX: 60,
      clientY: rowY(61),
      pointerId: 1,
    });
    fireEvent.pointerUp(roll, { clientX: 60, clientY: rowY(61), pointerId: 1 });
    expect(roll).toHaveAccessibleName(/, 1 selected/);
    const field = screen.getByRole('textbox', { name: 'Transpose semitones' });
    await userEvent.clear(field);
    await userEvent.type(field, '-1');
    await userEvent.click(button('Transpose by semitones'));
    // The transposed note (2 quarters) covers a (1 quarter) completely: a is gone, b stays as it is.
    expect(items().map((item) => item.id)).toEqual(['b', 'c']);
    expect(noteValue('b').velocity).toBe(0.9);
    expect(lengthOf('b')).toBe(2);
    expect(ops()).toEqual(['original', 'transform-transpose']);
    // The transposed note stays selected.
    expect([...readNoteEditor('old')!.selection.ids]).toEqual(['b']);
    expect(roll).toHaveAccessibleName(/, 1 selected/);
    act(() => undo());
    expect(items().map((item) => item.id)).toEqual(['a', 'b', 'c']);
  });

  it('Duplicate onto a shorter note that is already there overwrites it, one step', async () => {
    const roll = await open(
      oldDataBlock([seedNote('a', 0, 6000, 1), seedNote('b', 1, 6000, 0.5), seedNote('c', 4, 6700)])
    );
    selectNote(roll, /^C4 · 0\.000 qn · 1\.000 qn$/, 30, 60);
    expect(roll).toHaveAccessibleName(/, 1 selected/);
    await userEvent.click(button('Duplicate selection'));
    // The copy (1 to 2) covers the half-quarter note b (1 to 1.5) completely: b is gone.
    const copy = items().find((item) => !['a', 'b', 'c'].includes(item.id))!;
    expect(items().map((item) => item.id)).toEqual(['a', 'c', copy.id]);
    expect(ops()).toEqual(['original', 'transform-duplicate']);
    expect([...readNoteEditor('old')!.selection.ids]).toEqual([copy.id]);
  });
});

describe('operators for non-notes data-block types', () => {
  function InspectorOnlyHarness() {
    setDeskStore(useDeskStore());
    const block = useDeskSelector((snapshot) => snapshot.dataBlocks[0]);
    return block ? <DataBlockOperatorsPanel dataBlock={block} /> : null;
  }

  function renderBlock(block: PacketBlock) {
    render(
      <AudioEngineProvider engine={silentAudioEngine()}>
        <CompositionSettingsProvider>
          <DeskProvider initialDataBlocks={[block]}>
            <InspectorOnlyHarness />
          </DeskProvider>
        </CompositionSettingsProvider>
      </AudioEngineProvider>
    );
  }

  it('shows Time, Values, Clipboard (not Pitch) for a rhythm block and runs Scale by 2', async () => {
    renderBlock({
      schemaVersion: DATA_BLOCK_SCHEMA_VERSION,
      typeId: 'rhythm',
      id: 'r1',
      name: 'Clave',
      createdAt: '2026-11-27T00:00:00Z',
      payload: {
        kind: 'packet',
        packet: packet('list', 'duration', [
          { id: 'd1', value: 3, provenance: [] },
          { id: 'd2', value: 2, provenance: [] },
        ]),
      },
    });
    expect(document.querySelector('[data-section="time"]')).toBeInTheDocument();
    expect(document.querySelector('[data-section="values"]')).toBeInTheDocument();
    expect(document.querySelector('[data-section="clipboard"]')).toBeInTheDocument();
    expect(document.querySelector('[data-section="pitch"]')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Scale by 2' }));
    expect(getDesk().dataBlocks[0].payload.packet.items.map((i) => i.value)).toEqual([6, 4]);
    expect(getDesk().dataBlocks[0].lineage?.versions.map((v) => v.operation)).toEqual([
      'original',
      'transform-scale',
    ]);
  });

  it('shows Pitch & Clipboard for pitch-set and transposes items', async () => {
    renderBlock({
      schemaVersion: DATA_BLOCK_SCHEMA_VERSION,
      typeId: 'pitch-set',
      id: 'ps1',
      name: 'Triad',
      createdAt: '2026-11-27T00:00:00Z',
      payload: {
        kind: 'packet',
        packet: packet('list', 'pitch', [
          { id: 'p1', value: 6000, provenance: [] },
          { id: 'p2', value: 6400, provenance: [] },
        ]),
      },
    });
    expect(document.querySelector('[data-section="pitch"]')).toBeInTheDocument();
    expect(document.querySelector('[data-section="time"]')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Octave up' }));
    expect(getDesk().dataBlocks[0].payload.packet.items.map((i) => i.value)).toEqual([7200, 7600]);
  });

  it('shows Values & Clipboard for values block and runs Offset -1 preset', async () => {
    renderBlock({
      schemaVersion: DATA_BLOCK_SCHEMA_VERSION,
      typeId: 'values',
      id: 'val1',
      name: 'Nums',
      createdAt: '2026-11-27T00:00:00Z',
      payload: {
        kind: 'packet',
        packet: packet('list', 'integer', [
          { id: 'v1', value: 5, provenance: [] },
          { id: 'v2', value: 9, provenance: [] },
        ]),
      },
    });
    expect(document.querySelector('[data-section="values"]')).toBeInTheDocument();
    expect(document.querySelector('[data-section="pitch"]')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Offset minus 1' }));
    expect(getDesk().dataBlocks[0].payload.packet.items.map((i) => i.value)).toEqual([4, 8]);
  });

  it('shows Values & Clipboard for bank blocks and reverses nested entries', async () => {
    renderBlock({
      schemaVersion: DATA_BLOCK_SCHEMA_VERSION,
      typeId: 'bank',
      id: 'bk1',
      name: 'Bank',
      createdAt: '2026-11-27T00:00:00Z',
      payload: {
        kind: 'packet',
        packet: packet('bank', 'interval', [
          { id: 'b1', value: [2, 1], provenance: [] },
          { id: 'b2', value: [3, 2, 1], provenance: [] },
        ]),
      },
    });
    expect(document.querySelector('[data-section="values"]')).toBeInTheDocument();
    expect(document.querySelector('[data-section="clipboard"]')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reverse order' }));
    expect(getDesk().dataBlocks[0].payload.packet.items.map((i) => i.value)).toEqual([
      [3, 2, 1],
      [2, 1],
    ]);

    // Switching List order scope to Within rows flips elements inside each row instead.
    await userEvent.click(screen.getByRole('radio', { name: 'Within rows' }));
    await userEvent.click(screen.getByRole('button', { name: 'Reverse order' }));
    expect(getDesk().dataBlocks[0].payload.packet.items.map((i) => i.value)).toEqual([
      [1, 2, 3],
      [1, 2],
    ]);
  });

  it('supports Negative Harmony mode on Invert in the panel (C E G -> G Eb C)', async () => {
    const roll = await open(oldDataBlock());
    await userEvent.click(screen.getByRole('radio', { name: 'Negative' }));
    await userEvent.click(button('Invert'));
    // Click C4 (midi 60) as the Tonic axis.
    fireEvent.pointerDown(roll, { clientX: 200, clientY: rowY(60), pointerId: 1 });
    fireEvent.pointerUp(roll, { clientX: 200, clientY: rowY(60), pointerId: 1 });
    expect(['n1', 'n2', 'n3'].map(pitchOf)).toEqual([[6700], [6300], [6000]]);
  });

  it('shows a calm empty state for an unknown or operator-less data-block type', () => {
    renderBlock({
      schemaVersion: DATA_BLOCK_SCHEMA_VERSION,
      typeId: 'unknown-type',
      id: 'unk1',
      name: 'Unknown',
      createdAt: '2026-11-27T00:00:00Z',
      payload: {
        kind: 'packet',
        packet: packet('list', 'symbol', []),
      },
    });
    expect(screen.getByText('No operators for this data-block type.')).toBeInTheDocument();
    expect(document.querySelector('[data-section]')).toBeNull();
  });
});

describe('typed fields in the operators panel (W-148)', () => {
  it('Enter only confirms the typed value; only Apply runs the operator', async () => {
    const roll = await open(oldDataBlock());
    selectNote(roll, /^C4 · 0\.000 qn/, 20, 60);
    const field = screen.getByRole('textbox', { name: 'Transpose semitones' });
    await userEvent.clear(field);
    await userEvent.type(field, '2{Enter}');
    expect(versions().map((v) => v.operation)).not.toContain('transform-transpose');
    expect(pitchOf('n1')).toEqual([6000]);
    await userEvent.click(button('Transpose by semitones'));
    expect(versions().map((v) => v.operation)).toContain('transform-transpose');
    expect(pitchOf('n1')).toEqual([6200]);
  });
});
