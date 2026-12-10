import { act } from 'react';
import { fireEvent, render, screen, waitFor } from '@test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pitchToMidicents } from '../../../lib/pitch-output/pitch';
import { transportStore } from '../audio/transportStore';
import { CompositionSettingsProvider } from '../compositionSettings';
import type { StoredDataBlock } from '../dataBlocks/registry';
import { DeskProvider, useDeskSelector } from '../desk';
import { seedDesk } from '../deskTestUtils';
import { historyChangeCount, resetHistory, undo } from '../history';
import { rationalToNumber } from '../musicalTime';
import { PIXELS_PER_QUARTER } from '../scene/arrangerGeometry';
import { evaluateScene } from '../scene/evaluateScene';
import { readSceneSession, writeSceneSession } from '../scene/sceneSession';
import {
  collectionBlock,
  notesBlock,
  objectBlock,
  returnTrackBlock,
  sceneBlock,
  trackBlock,
} from '../scene/sceneTestHelpers';
import { setArrangerGridMode } from './ArrangerGridControl';
import { ArrangerPanel } from './ArrangerPanel';
import { OpenDataBlockContext } from './OpenDataBlockContext';
import { mockEngineState } from './sceneEngineMock';

let mockWritable = true;

vi.mock('../audio/AudioEngineProvider', async () => {
  const { mockEngine } = await import('./sceneEngineMock');
  return { useAudioEngine: () => mockEngine };
});

vi.mock('./ScenePanels', async () => {
  const actual = await vi.importActual<typeof import('./ScenePanels')>('./ScenePanels');
  return { ...actual, useSceneWritable: () => mockWritable };
});

const px = (quarters: number) => quarters * PIXELS_PER_QUARTER;
const GUTTER = 14 * 16;
const block = (name: string) => screen.getByRole('button', { name: `Block ${name}` });
const queryBlock = (name: string) => screen.queryByRole('button', { name: `Block ${name}` });
const allBlocks = () => screen.queryAllByRole('button', { name: /^Block / });
const leftOf = (name: string) => Number.parseFloat(block(name).style.left);
const widthOf = (name: string) => Number.parseFloat(block(name).style.width);
const laneRow = (id: string) => document.querySelector(`[data-lane="${id}"]`) as HTMLElement;
const cellOf = (id: string) =>
  document.querySelector(`[data-lane="${id}"] [role="gridcell"]`) as HTMLElement;
const startOf = () => transportStore.getSnapshot().playStartQuarters;
const tool = (name: string) => screen.getByRole('radio', { name });
const scroller = () => screen.getByRole('grid', { name: 'Scene timeline' });

const opened = vi.fn();
let latestBlocks: StoredDataBlock[] = [];

function DeskSpy() {
  latestBlocks = useDeskSelector((s) => s.allDataBlocks);
  return null;
}

function layOutLanes(ids: string[], height = 100) {
  ids.forEach((id, index) => {
    laneRow(id).getBoundingClientRect = () =>
      ({
        top: index * height,
        bottom: (index + 1) * height,
        left: 0,
        right: 1200,
        width: 1200,
        height,
      }) as DOMRect;
  });
}

function noteOnsets(busId?: string) {
  return evaluateScene(latestBlocks, 'scene-1')
    .plan.events.filter((event) => (busId ? event.busId === busId : true))
    .map((event) => ({
      at: rationalToNumber(event.at.quarterNotes),
      pitch: Math.round(pitchToMidicents(event.pitch)),
      busId: event.busId,
    }));
}

async function renderArranger(extraBlocks: StoredDataBlock[] = []) {
  const n1 = notesBlock('da', [
    { at: 0, pitches: [6000], length: 0.5 },
    { at: 1, pitches: [6200], length: 0.5 },
    { at: 2, pitches: [6400], length: 0.5 },
    { at: 3, pitches: [6500], length: 0.5 },
  ]);
  const n2 = notesBlock('db', [
    { at: 0, pitches: [6700], length: 0.5 },
    { at: 2, pitches: [6900], length: 0.5 },
  ]);
  await seedDesk(
    extraBlocks.length > 0
      ? extraBlocks
      : [
          n1,
          n2,
          sceneBlock('scene-1', 'root'),
          collectionBlock('root', ['tm', 'te']),
          trackBlock('tm', false, 'Main'),
          trackBlock('te', false, 'Empty lane'),
          objectBlock(
            'a',
            { start: 4, duration: 4, trackRef: { id: 'tm' }, primaryDataRef: { id: 'da' } },
            'A'
          ),
          objectBlock(
            'b',
            { start: 12, duration: 4, trackRef: { id: 'tm' }, primaryDataRef: { id: 'db' } },
            'B'
          ),
        ]
  );
  writeSceneSession({ activeSceneId: 'scene-1', selectedId: null });
  render(
    <CompositionSettingsProvider>
      <DeskProvider>
        <OpenDataBlockContext.Provider value={opened}>
          <DeskSpy />
          <button type="button">Elsewhere</button>
          <ArrangerPanel />
        </OpenDataBlockContext.Provider>
      </DeskProvider>
    </CompositionSettingsProvider>
  );
  await screen.findByRole('button', { name: 'Block A' });
  scroller().getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 1200, bottom: 400, width: 1200, height: 400 }) as DOMRect;
  Object.defineProperty(scroller(), 'clientWidth', { value: 1200, configurable: true });
}

const press = (el: HTMLElement, quarters: number, clientY = 10, init: PointerEventInit = {}) =>
  fireEvent.pointerDown(el, {
    button: 0,
    clientX: GUTTER + px(quarters),
    clientY,
    pointerId: 1,
    ...init,
  });
const click = (el: HTMLElement, quarters: number, clientY = 10, init: MouseEventInit = {}) =>
  fireEvent.click(el, { button: 0, clientX: GUTTER + px(quarters), clientY, ...init });

beforeEach(() => {
  localStorage.clear();
  resetHistory();
  mockEngineState.reset();
  transportStore.reset();
  opened.mockClear();
  latestBlocks = [];
  mockWritable = true;
});

describe('Arranger tool strip & shortcuts', () => {
  it('exposes Pointer (1), Time (2), and Knife (5), and digit keys switch tools only when focused', async () => {
    await renderArranger();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(tool('Pointer')).toHaveAttribute('aria-checked', 'true');
    expect(tool('Time')).toHaveAttribute('aria-checked', 'false');
    expect(tool('Knife')).toHaveAttribute('aria-checked', 'false');

    fireEvent.keyDown(screen.getByRole('button', { name: 'Elsewhere' }), { key: '2' });
    expect(tool('Pointer')).toHaveAttribute('aria-checked', 'true');

    fireEvent.keyDown(scroller(), { key: '2' });
    expect(tool('Time')).toHaveAttribute('aria-checked', 'true');
    fireEvent.keyDown(scroller(), { key: '5' });
    expect(tool('Knife')).toHaveAttribute('aria-checked', 'true');
    fireEvent.keyDown(scroller(), { key: '1' });
    expect(tool('Pointer')).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(tool('Knife'));
    expect(tool('Knife')).toHaveAttribute('aria-checked', 'true');
    expect(document.activeElement).toBe(scroller());
    const lanes = () => document.querySelector('[data-tool]') as HTMLElement;
    expect(lanes()).toHaveAttribute('data-tool', 'knife');
    expect(lanes().style.getPropertyValue('--cursor-knife')).toContain('data:image/svg+xml');
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: '1' });
    expect(tool('Pointer')).toHaveAttribute('aria-checked', 'true');
  });

  it('a Time-tool click on empty lane space clears the selection', async () => {
    await renderArranger();
    press(block('A'), 5);
    expect(readSceneSession().selectedId).toBe('a');
    fireEvent.keyDown(scroller(), { key: '2' });
    press(cellOf('te'), 2);
    click(cellOf('te'), 2);
    expect(readSceneSession().selectedId).toBeNull();
  });
});

describe('Pointer tool: single click, marquee, multi-selection, drag, duplicate & delete', () => {
  it('selects and opens on single click and moves marker to clip start', async () => {
    await renderArranger();
    press(block('A'), 5);
    click(block('A'), 5);
    expect(readSceneSession().selectedId).toBe('a');
    expect(opened).toHaveBeenLastCalledWith('da');
    expect(startOf()).toBeCloseTo(4, 5);
    press(block('B'), 13);
    click(block('B'), 13);
    expect(readSceneSession().selectedId).toBe('b');
    expect(opened).toHaveBeenLastCalledWith('db');
    expect(opened).toHaveBeenCalledTimes(2);
  });

  it('Pointer marquee drag selects multiple clips across tracks; Delete removes all in one undo step; Undo restores all', async () => {
    await renderArranger([
      notesBlock('da', [{ at: 0, pitches: [6000], length: 0.5 }]),
      sceneBlock('scene-1', 'root'),
      collectionBlock('root', ['tm', 'te']),
      trackBlock('tm', false, 'Main'),
      trackBlock('te', false, 'Second'),
      objectBlock(
        'a',
        { start: 4, duration: 4, trackRef: { id: 'tm' }, primaryDataRef: { id: 'da' } },
        'A'
      ),
      objectBlock(
        'b',
        { start: 12, duration: 4, trackRef: { id: 'tm' }, primaryDataRef: { id: 'da' } },
        'B'
      ),
      objectBlock(
        'c',
        { start: 6, duration: 4, trackRef: { id: 'te' }, primaryDataRef: { id: 'da' } },
        'C'
      ),
    ]);
    layOutLanes(['tm', 'te'], 100);

    // Drag marquee across [3, 13] quarters and across both tracks (y 20 -> 180)
    press(cellOf('tm'), 3, 20);
    expect(screen.queryByTestId('arranger-marquee')).toBeNull();
    fireEvent.pointerMove(window, { clientX: GUTTER + px(13), clientY: 180, pointerId: 1 });
    expect(screen.getByTestId('arranger-marquee')).toBeInTheDocument();

    expect(block('A')).toHaveAttribute('aria-pressed', 'true');
    expect(block('B')).toHaveAttribute('aria-pressed', 'true');
    expect(block('C')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.pointerUp(window, { clientX: GUTTER + px(13), clientY: 180, pointerId: 1 });
    expect(screen.queryByTestId('arranger-marquee')).toBeNull();

    const before = historyChangeCount();
    fireEvent.keyDown(scroller(), { key: 'Delete' });
    await waitFor(() => expect(allBlocks()).toHaveLength(0));
    expect(historyChangeCount()).toBeGreaterThan(before);

    act(() => undo());
    await waitFor(() => expect(allBlocks()).toHaveLength(3));
    expect(block('A')).toBeInTheDocument();
    expect(block('B')).toBeInTheDocument();
    expect(block('C')).toBeInTheDocument();
  });

  it('Shift+click toggles clip in multi-selection; multi-clip drag moves them together in one undo step; plain click narrows', async () => {
    await renderArranger();
    layOutLanes(['tm', 'te'], 100);

    press(block('A'), 5, 50);
    fireEvent.pointerUp(block('A'), {
      button: 0,
      clientX: GUTTER + px(5),
      clientY: 50,
      pointerId: 1,
    });
    expect(block('A')).toHaveAttribute('aria-pressed', 'true');

    // Shift+click B to add it
    press(block('B'), 13, 50, { shiftKey: true });
    fireEvent.pointerUp(block('B'), {
      button: 0,
      clientX: GUTTER + px(13),
      clientY: 50,
      shiftKey: true,
      pointerId: 1,
    });
    expect(block('A')).toHaveAttribute('aria-pressed', 'true');
    expect(block('B')).toHaveAttribute('aria-pressed', 'true');

    // Drag A right by +2 quarters and down onto Second lane (y 50 -> 150)
    const before = historyChangeCount();
    press(block('A'), 5, 50);
    fireEvent.pointerMove(block('A'), { clientX: GUTTER + px(7), clientY: 150, pointerId: 1 });
    // Live transform preview moves B too
    expect(block('B').style.transform).toContain(`translate(${px(2)}px, 100px)`);
    fireEvent.pointerUp(block('A'), {
      button: 0,
      clientX: GUTTER + px(7),
      clientY: 150,
      pointerId: 1,
    });

    await waitFor(() => expect(leftOf('A')).toBe(px(6)));
    expect(leftOf('B')).toBe(px(14));
    expect(laneRow('te').contains(block('A'))).toBe(true);
    expect(laneRow('te').contains(block('B'))).toBe(true);
    expect(historyChangeCount()).toBeGreaterThan(before);

    // Undo restores both clips to original positions and track in one step
    act(() => undo());
    await waitFor(() => expect(leftOf('A')).toBe(px(4)));
    expect(leftOf('B')).toBe(px(12));
    expect(laneRow('tm').contains(block('A'))).toBe(true);
    expect(laneRow('tm').contains(block('B'))).toBe(true);

    // Ctrl+D duplicates both selected clips in one undo step
    const beforeDup = historyChangeCount();
    fireEvent.keyDown(scroller(), { key: 'd', ctrlKey: true });
    await waitFor(() => expect(allBlocks()).toHaveLength(4));
    expect(historyChangeCount()).toBeGreaterThan(beforeDup);

    // Escape clears selection
    fireEvent.keyDown(scroller(), { key: 'Escape' });
    expect(block('A')).toHaveAttribute('aria-pressed', 'false');

    // Re-select A & B, then plain click on A narrows selection to A only
    press(block('A'), 5, 50);
    fireEvent.pointerUp(block('A'), {
      button: 0,
      clientX: GUTTER + px(5),
      clientY: 50,
      pointerId: 1,
    });
    press(block('B'), 13, 50, { shiftKey: true });
    fireEvent.pointerUp(block('B'), {
      button: 0,
      clientX: GUTTER + px(13),
      clientY: 50,
      shiftKey: true,
      pointerId: 1,
    });
    expect(block('B')).toHaveAttribute('aria-pressed', 'true');
    press(block('A'), 5, 50);
    fireEvent.pointerUp(block('A'), {
      button: 0,
      clientX: GUTTER + px(5),
      clientY: 50,
      pointerId: 1,
    });
    expect(block('A')).toHaveAttribute('aria-pressed', 'true');
    expect(block('B')).toHaveAttribute('aria-pressed', 'false');

    // Single-clip Delete removes A and clears session.selectedId
    fireEvent.keyDown(scroller(), { key: 'Delete' });
    await waitFor(() => expect(queryBlock('A')).toBeNull());
    expect(readSceneSession().selectedId).toBeNull();
  });
});

describe('Time Selection tool (2): track-scoped bands, Ctrl+click toggle, band drag/copy, Delete', () => {
  it('draws track-scoped bands only on crossed tracks, toggles tracks with Ctrl+click, moves/copies with zero note shift, and deletes slice', async () => {
    await renderArranger([
      notesBlock('da', [
        { at: 0, pitches: [6000], length: 0.5 },
        { at: 1, pitches: [6200], length: 0.5 },
        { at: 2, pitches: [6400], length: 0.5 },
        { at: 3, pitches: [6500], length: 0.5 },
      ]),
      sceneBlock('scene-1', 'root'),
      collectionBlock('root', ['tm', 'te']),
      trackBlock('tm', false, 'Main'),
      trackBlock('te', false, 'Empty lane'),
      objectBlock(
        'a',
        { start: 0, duration: 4, trackRef: { id: 'tm' }, primaryDataRef: { id: 'da' } },
        'A'
      ),
    ]);
    layOutLanes(['tm', 'te'], 100);
    fireEvent.keyDown(scroller(), { key: '2' });

    // Drag [1, 3] on tm only (y 30 -> 60)
    press(cellOf('tm'), 1, 30);
    fireEvent.pointerMove(window, { clientX: GUTTER + px(3), clientY: 60, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: GUTTER + px(3), clientY: 60, pointerId: 1 });

    let bands = screen.getAllByTestId('arranger-time-range');
    expect(bands).toHaveLength(1);
    expect(bands[0]).toHaveAttribute('data-track-id', 'tm');
    expect(bands[0]).toHaveStyle({ width: `${px(2)}px` });
    expect(startOf()).toBeCloseTo(1, 5);

    // Ctrl+click on te adds te band; Ctrl+click on te again removes it
    press(cellOf('te'), 2, 150, { ctrlKey: true });
    bands = screen.getAllByTestId('arranger-time-range');
    expect(bands.map((el) => el.getAttribute('data-track-id'))).toEqual(['tm', 'te']);
    press(cellOf('te'), 2, 150, { ctrlKey: true });
    bands = screen.getAllByTestId('arranger-time-range');
    expect(bands.map((el) => el.getAttribute('data-track-id'))).toEqual(['tm']);

    // Hovering inside band shows grab, Alt shows copy
    fireEvent.pointerMove(cellOf('tm'), { clientX: GUTTER + px(2), clientY: 50 });
    expect(scroller()).toHaveAttribute('data-band-cursor', 'grab');
    fireEvent.pointerMove(cellOf('tm'), { clientX: GUTTER + px(2), clientY: 50, altKey: true });
    expect(scroller()).toHaveAttribute('data-band-cursor', 'copy');

    // Drag band from [1, 3] on tm right by +5 quarters -> lands at [6, 8] on tm (1 undo step)
    const beforeMove = historyChangeCount();
    press(cellOf('tm'), 2, 50);
    expect(scroller()).toHaveAttribute('data-band-cursor', 'grabbing');
    fireEvent.pointerMove(window, { clientX: GUTTER + px(7), clientY: 50, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: GUTTER + px(7), clientY: 50, pointerId: 1 });
    expect(historyChangeCount()).toBeGreaterThan(beforeMove);

    // Moved slice is at [6, 8], remainders at [0, 1] and [3, 4], with notes at exact musical positions:
    // original notes were 0(6000), 1(6200), 2(6400), 3(6500); slice [1,3] had 1(6200), 2(6400) -> moved +5 to 6(6200), 7(6400)!
    await waitFor(() =>
      expect(noteOnsets('tm')).toEqual([
        { at: 0, pitch: 6000, busId: 'tm' },
        { at: 3, pitch: 6500, busId: 'tm' },
        { at: 6, pitch: 6200, busId: 'tm' },
        { at: 7, pitch: 6400, busId: 'tm' },
      ])
    );

    // Band moved with the slice to [6, 8]
    const movedBand = screen.getByTestId('arranger-time-range');
    expect(movedBand.style.left).toContain(`${px(6)}px`);

    // Alt+drag band from [6, 8] on tm down to te and +2 quarters -> copies slice to te at [8, 10]
    press(cellOf('tm'), 7, 50, { altKey: true });
    fireEvent.pointerMove(window, {
      clientX: GUTTER + px(9),
      clientY: 150,
      altKey: true,
      pointerId: 1,
    });
    fireEvent.pointerUp(window, {
      clientX: GUTTER + px(9),
      clientY: 150,
      altKey: true,
      pointerId: 1,
    });
    await waitFor(() =>
      expect(noteOnsets('te')).toEqual([
        { at: 8, pitch: 6200, busId: 'te' },
        { at: 9, pitch: 6400, busId: 'te' },
      ])
    );
    // Original on tm stays untouched
    expect(noteOnsets('tm')).toHaveLength(4);

    // Delete removes the selected time slice on te in one undo step and clears band
    const beforeDel = historyChangeCount();
    fireEvent.keyDown(scroller(), { key: 'Delete' });
    await waitFor(() => expect(noteOnsets('te')).toEqual([]));
    expect(historyChangeCount()).toBeGreaterThan(beforeDel);
    expect(screen.queryByTestId('arranger-time-range')).toBeNull();
  });

  it('a drag starting on a clip in Time mode draws the band and does not select or open it', async () => {
    await renderArranger();
    fireEvent.keyDown(scroller(), { key: '2' });
    press(block('A'), 5);
    fireEvent.pointerMove(block('A'), { clientX: GUTTER + px(7), clientY: 10, pointerId: 1 });
    fireEvent.click(block('A'), { button: 0, clientX: GUTTER + px(7), clientY: 10 });
    expect(screen.getByTestId('arranger-time-range')).toBeInTheDocument();
    expect(readSceneSession().selectedId).toBeNull();
    expect(opened).not.toHaveBeenCalled();
  });

  it('Ctrl+click on a clip in Time mode toggles its track without selecting, opening, or jumping play-start, and ignores return tracks', async () => {
    await renderArranger([
      notesBlock('da', [{ at: 0, pitches: [6000], length: 0.5 }]),
      sceneBlock('scene-1', 'root'),
      collectionBlock('root', ['tm', 'te', 'ret']),
      trackBlock('tm', false, 'Main'),
      trackBlock('te', false, 'Second'),
      returnTrackBlock('ret', 'Reverb'),
      objectBlock(
        'a',
        { start: 4, duration: 4, trackRef: { id: 'tm' }, primaryDataRef: { id: 'da' } },
        'A'
      ),
      objectBlock(
        'b',
        { start: 4, duration: 4, trackRef: { id: 'te' }, primaryDataRef: { id: 'da' } },
        'B'
      ),
    ]);
    layOutLanes(['tm', 'te'], 100);
    fireEvent.keyDown(scroller(), { key: '2' });

    press(cellOf('tm'), 4, 50);
    fireEvent.pointerMove(window, { clientX: GUTTER + px(8), clientY: 50, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: GUTTER + px(8), clientY: 50, pointerId: 1 });
    const initialStart = startOf();
    expect(screen.getAllByTestId('arranger-time-range')).toHaveLength(1);

    // Ctrl+click clip B on te -> adds te band, no selection, no open, no play-start change
    press(block('B'), 6, 150, { ctrlKey: true });
    click(block('B'), 6, 150, { ctrlKey: true });
    expect(
      screen.getAllByTestId('arranger-time-range').map((el) => el.getAttribute('data-track-id'))
    ).toEqual(['tm', 'te']);
    expect(readSceneSession().selectedId).toBeNull();
    expect(opened).not.toHaveBeenCalled();
    expect(startOf()).toBe(initialStart);

    // Ctrl+click on return track does not add invisible track ID to range
    press(cellOf('ret'), 6, 250, { ctrlKey: true });
    expect(
      screen.getAllByTestId('arranger-time-range').map((el) => el.getAttribute('data-track-id'))
    ).toEqual(['tm', 'te']);
  });

  it('moves an empty Time Selection band cleanly without an error message and suppresses grab cursor when read-only', async () => {
    await renderArranger();
    layOutLanes(['tm', 'te'], 100);
    fireEvent.keyDown(scroller(), { key: '2' });

    // Draw band [0, 2] on empty lane te
    press(cellOf('te'), 0, 150);
    fireEvent.pointerMove(window, { clientX: GUTTER + px(2), clientY: 150, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: GUTTER + px(2), clientY: 150, pointerId: 1 });

    // Drag empty band +3 quarters -> moves cleanly with no status error
    press(cellOf('te'), 1, 150);
    fireEvent.pointerMove(window, { clientX: GUTTER + px(4), clientY: 150, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: GUTTER + px(4), clientY: 150, pointerId: 1 });
    expect(screen.getByTestId('arranger-time-range').style.left).toContain(`${px(3)}px`);
    expect(screen.queryByText(/Nothing in the selected time range/i)).toBeNull();

    // Read-only mode: hovering inside band never shows grab cursor
    mockWritable = false;
    fireEvent.keyDown(scroller(), { key: '1' });
    fireEvent.keyDown(scroller(), { key: '2' });
    press(cellOf('te'), 1, 150);
    fireEvent.pointerMove(window, { clientX: GUTTER + px(3), clientY: 150, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: GUTTER + px(3), clientY: 150, pointerId: 1 });
    fireEvent.pointerMove(cellOf('te'), { clientX: GUTTER + px(2), clientY: 150 });
    expect(scroller()).not.toHaveAttribute('data-band-cursor');
  });

  it('keeps marquee anchor locked during vertical scroll with layout-measured content', async () => {
    await renderArranger([
      notesBlock('da', [{ at: 0, pitches: [6000], length: 0.5 }]),
      sceneBlock('scene-1', 'root'),
      collectionBlock('root', ['tm', 'te']),
      trackBlock('tm', false, 'Main'),
      trackBlock('te', false, 'Second'),
      objectBlock(
        'a',
        { start: 2, duration: 4, trackRef: { id: 'tm' }, primaryDataRef: { id: 'da' } },
        'A'
      ),
      objectBlock(
        'b',
        { start: 2, duration: 4, trackRef: { id: 'te' }, primaryDataRef: { id: 'da' } },
        'B'
      ),
    ]);
    const contentEl = scroller().firstElementChild as HTMLElement;
    let scrollTop = 0;
    contentEl.getBoundingClientRect = () =>
      ({
        left: 0,
        top: -scrollTop,
        right: 1200,
        bottom: 400 - scrollTop,
        width: 1200,
        height: 400,
      }) as DOMRect;
    Object.defineProperty(scroller(), 'scrollTop', {
      get: () => scrollTop,
      configurable: true,
    });

    // Ruler is 28px (1.75rem); tm is [28, 68], te is [68, 108] (2.5rem = 40px each). Press at y=50 (inside tm).
    press(cellOf('tm'), 1, 50);
    // Scroll down 40px mid-drag: tm is now [-12, 28], te is [28, 68], anchor at y=50 is now at clientY=10.
    scrollTop = 40;
    fireEvent.pointerMove(window, { clientX: GUTTER + px(5), clientY: 50, pointerId: 1 });
    expect(block('A')).toHaveAttribute('aria-pressed', 'true');
    expect(block('B')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.pointerUp(window, { clientX: GUTTER + px(5), clientY: 50, pointerId: 1 });
  });
});

describe('Knife tool (5): cut guide & non-destructive split', () => {
  it('shows snapped cut guide on hover and splits a clip in place in one undo step with notes unchanged', async () => {
    await renderArranger([
      notesBlock('da', [
        { at: 0, pitches: [6000], length: 0.5 },
        { at: 1, pitches: [6200], length: 0.5 },
        { at: 2, pitches: [6400], length: 0.5 },
        { at: 3, pitches: [6500], length: 0.5 },
      ]),
      sceneBlock('scene-1', 'root'),
      collectionBlock('root', ['tm', 'te']),
      trackBlock('tm', false, 'Main'),
      trackBlock('te', false, 'Empty lane'),
      objectBlock(
        'a',
        { start: 0, duration: 4, trackRef: { id: 'tm' }, primaryDataRef: { id: 'da' } },
        'A'
      ),
    ]);
    layOutLanes(['tm', 'te'], 100);
    const beforeEvents = noteOnsets('tm');

    fireEvent.keyDown(scroller(), { key: '5' });
    fireEvent.pointerMove(cellOf('tm'), { clientX: GUTTER + px(2.3), clientY: 50 });
    const guide = screen.getByTestId('arranger-knife-guide');
    expect(guide).toHaveAttribute('data-track-id', 'tm');
    expect(guide.style.left).toContain(`${px(2)}px`);

    // Click clip A at ~2.3 quarters -> snaps to 2 and splits A [0,4] into [0,2] and [2,4]
    const beforeSplit = historyChangeCount();
    press(block('A'), 2.3, 50);
    await waitFor(() => expect(allBlocks()).toHaveLength(2));
    expect(historyChangeCount()).toBeGreaterThan(beforeSplit);
    expect(leftOf('A')).toBe(0);
    expect(widthOf('A')).toBe(px(2));
    const rightHalf = block('A.001');
    expect(Number.parseFloat(rightHalf.style.left)).toBe(px(2));
    expect(Number.parseFloat(rightHalf.style.width)).toBe(px(2));
    // Notes stay locked at exact musical positions
    expect(noteOnsets('tm')).toEqual(beforeEvents);
    // Knife does not change selection
    expect(readSceneSession().selectedId).toBeNull();

    // Undo restores single original clip
    act(() => undo());
    await waitFor(() => expect(allBlocks()).toHaveLength(1));
    expect(queryBlock('A.001')).toBeNull();
    expect(widthOf('A')).toBe(px(4));
  });

  it('Knife double-click on clip or empty lane creates no clip; Shift+click cuts unsnapped with data-touch-left and no sharedEdge', async () => {
    await renderArranger([
      notesBlock('da', [{ at: 0, pitches: [6000], length: 0.5 }]),
      sceneBlock('scene-1', 'root'),
      collectionBlock('root', ['tm', 'te']),
      trackBlock('tm', false, 'Main'),
      trackBlock('te', false, 'Empty lane'),
      objectBlock(
        'a',
        { start: 0, duration: 4, trackRef: { id: 'tm' }, primaryDataRef: { id: 'da' } },
        'A'
      ),
    ]);
    layOutLanes(['tm', 'te'], 100);
    fireEvent.keyDown(scroller(), { key: '5' });

    // Double-click empty lane in Knife mode -> creates no clip
    fireEvent.doubleClick(cellOf('te'), { clientX: GUTTER + px(2), clientY: 150 });
    expect(allBlocks()).toHaveLength(1);
    expect(opened).not.toHaveBeenCalled();

    // Double-click clip without moving/splitting (at edge 0, where split fails) -> bubbles no dblclick to lane, opens nothing
    fireEvent.doubleClick(block('A'), { clientX: GUTTER + px(0), clientY: 50 });
    expect(allBlocks()).toHaveLength(1);
    expect(opened).not.toHaveBeenCalled();

    // Shift+click at 2.3 quarters -> unsnapped split into [0, 2.3] and [2.3, 4], right half has data-touch-left="true"
    press(block('A'), 2.3, 50, { shiftKey: true });
    await waitFor(() => expect(allBlocks()).toHaveLength(2));
    expect(widthOf('A')).toBeCloseTo(px(2.3), 2);
    const rightHalf = block('A.001');
    expect(Number.parseFloat(rightHalf.style.left)).toBeCloseTo(px(2.3), 2);
    expect(rightHalf).toHaveAttribute('data-touch-left', 'true');
    // Shared edge handles are not rendered in Knife mode
    expect(document.querySelector('[data-shared-edge]')).toBeNull();
  });

  it('multi-clip Knife split cuts all selected straddling clips in one undo step', async () => {
    await renderArranger([
      notesBlock('da', [{ at: 0, pitches: [6000], length: 0.5 }]),
      sceneBlock('scene-1', 'root'),
      collectionBlock('root', ['tm', 'te']),
      trackBlock('tm', false, 'Main'),
      trackBlock('te', false, 'Second'),
      objectBlock(
        'a',
        { start: 0, duration: 4, trackRef: { id: 'tm' }, primaryDataRef: { id: 'da' } },
        'A'
      ),
      objectBlock(
        'b',
        { start: 0, duration: 4, trackRef: { id: 'te' }, primaryDataRef: { id: 'da' } },
        'B'
      ),
    ]);
    layOutLanes(['tm', 'te'], 100);

    // Select both A and B with marquee
    press(cellOf('tm'), 0.5, 20);
    fireEvent.pointerMove(window, { clientX: GUTTER + px(3.5), clientY: 180, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: GUTTER + px(3.5), clientY: 180, pointerId: 1 });
    expect(block('A')).toHaveAttribute('aria-pressed', 'true');
    expect(block('B')).toHaveAttribute('aria-pressed', 'true');

    // Switch to Knife and click A at beat 2 -> splits both A and B in one undo step
    fireEvent.keyDown(scroller(), { key: '5' });
    const beforeSplit = historyChangeCount();
    press(block('A'), 2, 50);
    await waitFor(() => expect(allBlocks()).toHaveLength(4));
    expect(historyChangeCount()).toBeGreaterThan(beforeSplit);
    expect(widthOf('A')).toBe(px(2));
    expect(widthOf('B')).toBe(px(2));
    expect(block('A.001')).toHaveAttribute('data-touch-left', 'true');
    expect(block('B.001')).toHaveAttribute('data-touch-left', 'true');
    act(() => undo());
    await waitFor(() => expect(allBlocks()).toHaveLength(2));
  });
});

describe('Arranger Grid selector & Ctrl+L loop selection (M3a)', () => {
  it('Arranger grid menu switches snap step for clip drags and Off allows free drag while Shift snaps to beat', async () => {
    setArrangerGridMode('auto');
    try {
      await renderArranger();
      layOutLanes(['tm', 'te'], 100);
      const gridBtn = screen.getByTestId('arranger-grid-menu');
      expect(gridBtn).toHaveTextContent('Grid: Auto');

      // Pick 1/8 (0.5 quarter) and drag clip A by +0.6 quarters -> snaps to 4.5 quarters
      fireEvent.click(gridBtn);
      fireEvent.click(await screen.findByRole('menuitem', { name: '1/8' }));
      expect(screen.getByTestId('arranger-grid-menu')).toHaveTextContent('Grid: 1/8');

      fireEvent.pointerDown(block('A'), {
        button: 0,
        clientX: GUTTER + px(4),
        clientY: 50,
        pointerId: 1,
      });
      fireEvent.pointerMove(block('A'), { clientX: GUTTER + px(4.6), clientY: 50, pointerId: 1 });
      fireEvent.pointerUp(block('A'), { clientX: GUTTER + px(4.6), clientY: 50, pointerId: 1 });
      await waitFor(() => expect(leftOf('A')).toBeCloseTo(px(4.5), 2));

      // Pick Off -> drags freely (4.5 + 0.3 = 4.8); Shift snaps to beat (5)
      fireEvent.click(screen.getByTestId('arranger-grid-menu'));
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Off' }));
      fireEvent.pointerDown(block('A'), {
        button: 0,
        clientX: GUTTER + px(4.5),
        clientY: 50,
        pointerId: 2,
      });
      fireEvent.pointerMove(block('A'), { clientX: GUTTER + px(4.8), clientY: 50, pointerId: 2 });
      fireEvent.pointerUp(block('A'), { clientX: GUTTER + px(4.8), clientY: 50, pointerId: 2 });
      await waitFor(() => expect(leftOf('A')).toBeCloseTo(px(4.8), 1));

      fireEvent.pointerDown(block('A'), {
        button: 0,
        clientX: GUTTER + px(4.8),
        clientY: 50,
        pointerId: 3,
      });
      fireEvent.pointerMove(block('A'), {
        clientX: GUTTER + px(5.2),
        clientY: 50,
        pointerId: 3,
        shiftKey: true,
      });
      fireEvent.pointerUp(block('A'), {
        clientX: GUTTER + px(5.2),
        clientY: 50,
        pointerId: 3,
        shiftKey: true,
      });
      await waitFor(() => expect(leftOf('A')).toBeCloseTo(px(5), 2));
    } finally {
      setArrangerGridMode('auto');
    }
  });

  it('Ctrl+L sets loop from active time selection, else from selected clips', async () => {
    await renderArranger();
    layOutLanes(['tm', 'te'], 100);
    transportStore.reset();

    // Select both A ([4, 8]) and B ([12, 16]) -> Ctrl+L sets loop [4, 16]
    fireEvent.pointerDown(block('A'), {
      button: 0,
      clientX: GUTTER + px(5),
      clientY: 50,
      pointerId: 1,
    });
    fireEvent.pointerUp(block('A'), {
      button: 0,
      clientX: GUTTER + px(5),
      clientY: 50,
      pointerId: 1,
    });
    fireEvent.pointerDown(block('B'), {
      button: 0,
      clientX: GUTTER + px(13),
      clientY: 50,
      pointerId: 2,
      shiftKey: true,
    });
    fireEvent.pointerUp(block('B'), {
      button: 0,
      clientX: GUTTER + px(13),
      clientY: 50,
      pointerId: 2,
      shiftKey: true,
    });

    const loopEvt = new KeyboardEvent('keydown', {
      key: 'l',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    scroller().dispatchEvent(loopEvt);
    expect(loopEvt.defaultPrevented).toBe(true);
    expect(transportStore.getSnapshot().loop).toEqual({
      enabled: true,
      startQuarters: 4,
      endQuarters: 16,
    });

    // Draw Time Selection [1, 5] -> Ctrl+L prefers active time selection
    fireEvent.keyDown(scroller(), { key: '2' });
    fireEvent.pointerDown(cellOf('tm'), {
      button: 0,
      clientX: GUTTER + px(1),
      clientY: 50,
      pointerId: 3,
    });
    fireEvent.pointerMove(window, { clientX: GUTTER + px(5), clientY: 50, pointerId: 3 });
    fireEvent.pointerUp(window, { clientX: GUTTER + px(5), clientY: 50, pointerId: 3 });

    fireEvent.keyDown(scroller(), { key: 'l', ctrlKey: true });
    expect(transportStore.getSnapshot().loop).toEqual({
      enabled: true,
      startQuarters: 1,
      endQuarters: 5,
    });
  });
});
