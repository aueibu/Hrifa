import { act, memo } from 'react';
import { render, screen } from '@test-utils';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import {
  useIsNoteChord,
  useIsNoteHovered,
  useIsNotePinned,
  useIsNoteSounding,
  useLab,
  useLabSlow,
  useLiveChord,
  useLiveHover,
  useLivePin,
  useLivePreview,
  useLiveSelected,
  useLiveSounding,
  useLiveSoundingChords,
  useViz,
} from './context';
import { LabProvider } from './LabProvider';
import { initialState } from './labState';
import {
  EMPTY_NUM_ARRAY,
  EMPTY_NUM_SET,
  EMPTY_PITCH_ARRAY,
  EMPTY_STR_SET,
  applyLiveAction,
  createLabLiveStore,
  isLiveAction,
} from './liveStore';

describe('LabLiveStore (pure)', () => {
  it('enforces value-equality no-op guards across all setters and clearPointers', () => {
    const store = createLabLiveStore();
    const onChange = vi.fn();
    store.subscribeReact(onChange);

    // initial empty state already cleared -> no-op
    store.clearPointers();
    store.setHover(null);
    store.setPin(null);
    store.setChordHover(null);
    store.setChordPick(null);
    store.setPreview(null);
    store.setSounding({ idx: [], marks: [], ghosts: [], pitches: [], chords: [] });
    expect(onChange).toHaveBeenCalledTimes(0);

    store.setHover(2);
    store.setHover(2);
    expect(onChange).toHaveBeenCalledTimes(1);

    store.setPin(4);
    store.setPin(4);
    expect(onChange).toHaveBeenCalledTimes(2);

    store.setChordHover(new Set([1, 3]), [0, 386]);
    store.setChordHover(new Set([3, 1]), [0, 386]);
    expect(onChange).toHaveBeenCalledTimes(3);

    store.setChordPick(new Set([0, 4, 7]));
    store.setChordPick(new Set([7, 4, 0]));
    expect(onChange).toHaveBeenCalledTimes(4);

    store.setPreview([1, 2, 5]);
    store.setPreview([1, 2, 5]);
    expect(onChange).toHaveBeenCalledTimes(5);

    store.clearPointers();
    store.clearPointers();
    expect(onChange).toHaveBeenCalledTimes(6);

    const snap = store.get();
    expect(snap.hover).toBeNull();
    expect(snap.pin).toBeNull();
    expect(snap.chord).toBe(EMPTY_NUM_SET);
    expect(snap.sounding).toBe(EMPTY_NUM_SET);
    expect(snap.soundingMarks).toBe(EMPTY_NUM_SET);
    expect(snap.soundingGhosts).toBe(EMPTY_NUM_ARRAY);
    expect(snap.soundingPitches).toBe(EMPTY_PITCH_ARRAY);
    expect(snap.soundingChords).toBe(EMPTY_STR_SET);
  });

  it('checks sounding equality across all subfields and preserves unchanged slice identities', () => {
    const store = createLabLiveStore();
    const onChange = vi.fn();
    store.subscribeReact(onChange);

    store.setSounding({
      idx: [1, 4],
      marks: [2],
      ghosts: [315.6],
      pitches: [{ c: 0, src: 1 }],
      chords: ['c1'],
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    const first = store.get();

    // Equivalent values with fresh arrays/order -> zero notifications
    store.setSounding({
      idx: [4, 1],
      marks: [2],
      ghosts: [315.6],
      pitches: [{ c: 0, src: 1 }],
      chords: ['c1'],
    });
    expect(onChange).toHaveBeenCalledTimes(1);

    // Changing only chords preserves sounding Set reference
    store.setSounding({
      idx: [1, 4],
      marks: [2],
      ghosts: [315.6],
      pitches: [{ c: 0, src: 1 }],
      chords: ['c1', 'c2'],
    });
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(store.get().sounding).toBe(first.sounding);
    expect(store.get().soundingMarks).toBe(first.soundingMarks);
    expect([...store.get().soundingChords]).toEqual(['c1', 'c2']);
  });

  it('handles togglePin and chordHover ?? chordPick precedence', () => {
    const store = createLabLiveStore();

    store.togglePin(3);
    expect(store.get().pin).toBe(3);
    store.togglePin(3);
    expect(store.get().pin).toBeNull();
    store.togglePin(5);
    expect(store.get().pin).toBe(5);

    store.setChordPick(new Set([0, 4, 7]));
    expect([...store.get().chord]).toEqual([0, 4, 7]);

    // Hover overrides pick
    store.setChordHover(new Set([2, 5, 9]), [200, 500, 900]);
    expect([...store.get().chord]).toEqual([2, 5, 9]);
    expect(store.get().chordHoverPitches).toEqual([200, 500, 900]);

    // Non-null empty chordHover still overrides chordPick
    store.setChordHover(new Set());
    expect(store.get().chord).toBe(EMPTY_NUM_SET);

    // Clearing chordHover falls back to chordPick
    store.setChordHover(null);
    expect([...store.get().chord]).toEqual([0, 4, 7]);
    expect(store.get().chordHoverPitches).toBeNull();
  });

  it('classifies and applies live actions accurately', () => {
    const store = createLabLiveStore();
    expect(isLiveAction({ type: 'hover', i: 1 })).toBe(true);
    expect(isLiveAction({ type: 'pin', i: 1 })).toBe(true);
    expect(isLiveAction({ type: 'pin/toggle', i: 1 })).toBe(true);
    expect(isLiveAction({ type: 'chord/hover', set: null })).toBe(true);
    expect(isLiveAction({ type: 'chord/pick', set: null })).toBe(true);
    expect(isLiveAction({ type: 'preview', idx: null })).toBe(true);
    expect(isLiveAction({ type: 'sounding', idx: [] })).toBe(true);
    expect(isLiveAction({ type: 'mode/set', mode: 1 })).toBe(false);
    expect(isLiveAction({ type: 'tab/switch', index: 0 })).toBe(false);

    applyLiveAction(store, { type: 'hover', i: 6 });
    applyLiveAction(store, { type: 'pin/toggle', i: 2 });
    applyLiveAction(store, { type: 'chord/pick', set: new Set([1, 2]) });
    applyLiveAction(store, { type: 'preview', idx: [0, 3] });
    applyLiveAction(store, { type: 'sounding', idx: [4], chords: ['sh1'] });

    const snap = store.get();
    expect(snap.hover).toBe(6);
    expect(snap.pin).toBe(2);
    expect([...snap.chord]).toEqual([1, 2]);
    expect(snap.preview).toEqual([0, 3]);
    expect([...snap.sounding]).toEqual([4]);
    expect([...snap.soundingChords]).toEqual(['sh1']);
  });
});

describe('LabProvider slow/live split', () => {
  beforeEach(() => window.localStorage.clear());

  it('keeps useLabSlow() and useViz() render count at 1 across all live updates', () => {
    let slowRenders = 0;
    let vizRenders = 0;
    let note3HoverRenders = 0;
    let api!: ReturnType<typeof useLabSlow>;

    const SlowProbe = memo(function SlowProbe() {
      slowRenders += 1;
      api = useLabSlow();
      return <div data-testid="slow-mode">{api.mode}</div>;
    });

    const VizProbe = memo(function VizProbe() {
      vizRenders += 1;
      const viz = useViz();
      return <div data-testid="viz-ring">{viz.view('viz1')}</div>;
    });

    const Note3HoverProbe = memo(function Note3HoverProbe() {
      note3HoverRenders += 1;
      const hovered = useIsNoteHovered(3);
      const pinned = useIsNotePinned(3);
      const sounding = useIsNoteSounding(3);
      const chord = useIsNoteChord(3);
      return (
        <div data-testid="note3">
          {`${hovered ? 'H' : '-'}${pinned ? 'P' : '-'}${sounding ? 'S' : '-'}${chord ? 'C' : '-'}`}
        </div>
      );
    });

    render(
      <LabProvider frozen>
        <SlowProbe />
        <VizProbe />
        <Note3HoverProbe />
      </LabProvider>
    );

    expect(slowRenders).toBe(1);
    expect(vizRenders).toBe(1);
    expect(note3HoverRenders).toBe(1);
    expect(screen.getByTestId('note3').textContent).toBe('----');

    // Hovering note 5 does NOT re-render slow probe, viz probe, OR Note3HoverProbe
    act(() => {
      api.setHover(5);
    });
    expect(slowRenders).toBe(1);
    expect(vizRenders).toBe(1);
    expect(note3HoverRenders).toBe(1);

    // Hovering note 3 flips Note3HoverProbe boolean once
    act(() => {
      api.setHover(3);
    });
    expect(slowRenders).toBe(1);
    expect(vizRenders).toBe(1);
    expect(note3HoverRenders).toBe(2);
    expect(screen.getByTestId('note3').textContent).toBe('H---');

    // Leaving note 3 to note 6 flips Note3HoverProbe back to false
    act(() => {
      api.setHover(6);
    });
    expect(note3HoverRenders).toBe(3);
    expect(screen.getByTestId('note3').textContent).toBe('----');

    // Other live actions: setPin, pinNote, setChord, pickChord, setPreview, dispatch(sounding)
    act(() => {
      api.setPin(3);
      api.pinNote(3);
      api.pinNote(3);
      api.setChord(new Set([3, 7]), [300, 700]);
      api.pickChord(new Set([1, 3]));
      api.setPreview([0, 3]);
      api.dispatch({ type: 'sounding', idx: [3], marks: [1], ghosts: [250], chords: ['c1'] });
    });
    expect(slowRenders).toBe(1);
    expect(vizRenders).toBe(1);
    expect(screen.getByTestId('note3').textContent).toBe('-PSC');
  });

  it('resets liveStore synchronously via pointerEpoch on tab switch and field change', () => {
    let api!: ReturnType<typeof useLabSlow>;
    const seenHoverByTab: Array<{ tabId: string; hover: number | null }> = [];

    function Probe() {
      api = useLabSlow();
      const hover = useLiveHover();
      const pin = useLivePin();
      const chord = useLiveChord();
      const preview = useLivePreview();
      const selected = useLiveSelected();
      const sounding = useLiveSounding();
      const soundingChords = useLiveSoundingChords();
      seenHoverByTab.push({ tabId: api.tab.id, hover });
      return (
        <div data-testid="state">
          {`${api.tab.id}|h=${hover}|p=${pin}|c=${[...chord].join(',')}|pr=${preview?.join(',') ?? ''}|sel=${selected.size}|s=${[...sounding].join(',')}|sc=${[...soundingChords].join(',')}`}
        </div>
      );
    }

    render(
      <LabProvider frozen>
        <Probe />
      </LabProvider>
    );

    act(() => {
      api.setHover(2);
      api.setPin(4);
      api.pickChord(new Set([1, 2]));
      api.setPreview([0, 1]);
      api.dispatch({ type: 'sounding', idx: [3], chords: ['x'] });
    });
    expect(screen.getByTestId('state').textContent).toBe('t1|h=2|p=4|c=1,2|pr=0,1|sel=2|s=3|sc=x');

    // Tab add triggers clearPointers() -> pointerEpoch increments -> cleared on the very same render
    act(() => {
      api.dispatch({ type: 'tab/add' });
    });
    expect(seenHoverByTab[seenHoverByTab.length - 1]).toEqual({ tabId: 't2', hover: null });
    expect(screen.getByTestId('state').textContent).toMatch(
      /^t2\|h=null\|p=null\|c=\|pr=\|sel=\d+\|s=\|sc=$/
    );

    // Set pointers on t2, then switch back to t1 -> cleared synchronously
    act(() => {
      api.setHover(1);
      api.dispatch({ type: 'sounding', idx: [2] });
    });
    expect(screen.getByTestId('state').textContent).toContain('t2|h=1|');

    act(() => {
      api.dispatch({ type: 'tab/switch', index: 0 });
    });
    expect(seenHoverByTab[seenHoverByTab.length - 1]).toEqual({ tabId: 't1', hover: null });

    // Field change on active tab also clears pointers synchronously
    act(() => {
      api.setHover(3);
      api.setChord(new Set([0, 2]));
    });
    act(() => {
      api.dispatch({ type: 'gen/preset', name: '12-EDO' });
    });
    expect(seenHoverByTab[seenHoverByTab.length - 1]?.hover).toBeNull();
    const stateText = screen.getByTestId('state').textContent;
    expect(stateText).toContain('t1|h=null|p=null|c=|');
  });

  it('seeds liveStore from initial prop and honors frozen mode', () => {
    const base = initialState();
    const seeded = {
      ...base,
      hover: 4,
      pin: 2,
      chordPick: new Set([1, 5]),
      preview: [0, 2, 4],
      sounding: new Set([3]),
      soundingChords: ['sh9'],
    };

    let slow!: ReturnType<typeof useLabSlow>;
    let lab!: ReturnType<typeof useLab>;
    function Probe() {
      slow = useLabSlow();
      lab = useLab();
      return (
        <div data-testid="seeded">
          {`${lab.hover}|${lab.pin}|${[...lab.chord].join(',')}|${[...lab.selected].join(',')}|${[...lab.sounding].join(',')}|${[...lab.soundingChords].join(',')}`}
        </div>
      );
    }

    render(
      <LabProvider initial={seeded} frozen>
        <Probe />
      </LabProvider>
    );

    expect(slow.frozen).toBe(true);
    expect(slow.audio.enabled).toBe(false);
    expect(screen.getByTestId('seeded').textContent).toBe('4|2|1,5|0,2,4|3|sh9');

    // Backwards-compatible useLab().state carries live fields too
    expect(lab.state.hover).toBe(4);
    expect([...lab.state.sounding]).toEqual([3]);
    expect(lab.state.soundingChords).toEqual(['sh9']);

    // Nothing persisted in frozen mode
    act(() => {
      slow.setMode(1);
      slow.setHover(6);
    });
    expect(window.localStorage.length).toBe(0);
    expect(lab.hover).toBe(6);
  });
});
