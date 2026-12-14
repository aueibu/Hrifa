/**
 * What the components read: the slow lab state + derived analyses (`LabSlowContext`), the live pointer/sounding store
 * (`LabLiveContext` + granular selectors), and the backwards-compatible `useLab()` hook combining both. No JSX.
 */
import { createContext, useContext, useMemo, useSyncExternalStore, type Dispatch } from 'react';
import type { IntervalPairs } from '../../../lib/harmonic-field';
import type { HarmonicSeams } from '../../../lib/pitch-output/seams';
import type { PreviewKind, PreviewTarget } from '../audio/plan';
import type { Base, ChordModel, KeysData, SpectrumData, StripDev, edoOf, dissOf } from './derive';
import type { Action, LabState, SoundingPitch, Tab } from './labState';
import type { VizId, VizView } from './layout';
import type { LabLiveState, LabLiveStore } from './liveStore';
import type { VizSettings } from './vizState';

/** What sounds now, as the audio hook last reported it: the lit field notes and the ghost pitches (cents). */
export interface SoundingSnap {
  idx: ReadonlySet<number>;
  ghosts: readonly number[];
}

export interface LabAudio {
  /** False when frozen: nothing sounds. */
  enabled: boolean;
  /** A computer key or dock key goes down (slot = position on the dock) or up. */
  press: (slot: number) => void;
  release: (slot: number) => void;
  /** One short note at a field note's own pitch (the field table's play button). */
  playNote: (fieldIndex: number) => void;
  playScale: () => void;
  /** These field notes one after another as a scale (a key's notes, root first), each at its own pitch, in the preview direction. */
  playFieldScale: (fieldIndices: readonly number[]) => void;
  /** The highlighted chord, or the whole subset when none is highlighted. */
  playChord: () => void;
  /** These field notes together, as a chord at their own pitch above 1/1 (a clicked chord chip); Parallel puts `rootIdx`'s note on 1/1. */
  playFieldChord: (fieldIndices: Iterable<number>, rootIdx?: number) => void;
  /** Exact pitches (cents above 1/1) together, as heard even when the field lacks them; lights the field notes they coincide with. */
  playCents: (
    cents: readonly number[],
    light?: readonly number[],
    chords?: readonly string[]
  ) => void;
  /**
   * Mode grid preview (Ctrl/Cmd+click listed, Shift+click pure, both): mode `mode` of the subset, or just its degree
   * `degree` when given. Listed = the nearest field notes, pure = the mode's exact intervals from 1/1.
   */
  playModePreview: (mode: number, kind: PreviewKind, degree?: number) => void;
  /** Tuner strip preview: a note's listed pitch, its target (note minus `dev` cents), or both held 1.5x. */
  playStripPreview: (fieldIndex: number, dev: number, kind: PreviewKind) => void;
  /**
   * The mode, mode degree or strip note the pointer (or focus) is on, or null: holding 1 / 2 / 3 there plays its listed /
   * pure / both tones for as long as the key is down.
   */
  setPreviewTarget: (target: PreviewTarget | null) => void;
  /** The pointer left `target`: forgotten only when it is still the current target. */
  clearPreviewTarget: (target: PreviewTarget) => void;
  /** A digit key went down (`id` = its physical key): start its preview on the current target. False when there is none. */
  holdPreview: (id: string, digit: string) => boolean;
  /** That key went up: stop its preview. */
  releasePreview: (id: string) => void;
  /** Panic: silence everything now. */
  stopAll: () => void;
  /** Hz a pitch of `cents` above 1/1 sounds at, with the current 1/1 Hz setting. */
  hzAt: (cents: number) => number;
  /** True when this browser has Web Audio and the lab is not frozen: the reverb and impulse controls are disabled otherwise. */
  audioAvailable: boolean;
  /**
   * While on, the lab-wide `sounding` report is held back (every view listens to it, and a sweep with a key held starts a sound per note);
   * `subscribeSounding` and `soundingSnapshot` still carry it, for the one view that wants the lights (the chord library's ring).
   * Turning it off sends the current state to the lab. Optional: a test double need not have it.
   */
  setLightSuppressed?: (on: boolean) => void;
  subscribeSounding?: (listener: () => void) => () => void;
  soundingSnapshot?: () => SoundingSnap;
  /**
   * Reverb impulse (A1, H-31): decode and check a picked file; on success it becomes the Custom impulse (kept in IndexedDB, the
   * preset switches to Custom) and the result is null, otherwise a one-line reason and nothing changes.
   */
  loadImpulse: (file: File) => Promise<string | null>;
  /** Delete the stored impulse; a Custom preset goes back to Hall. */
  removeImpulse: () => Promise<void>;
}

export interface VizApi {
  view: (id: VizId) => VizView;
  setView: (id: VizId, v: VizView) => void;
  settings: (id: VizId) => VizSettings;
  patch: (id: VizId, p: Partial<VizSettings>) => void;
}

/** Analyses of the active tab, computed once per change of field, subset or mode (null where a size cap applies). */
export interface Analyses {
  spectrum: SpectrumData | null;
  /** The interval pairs (matrix) of the subset (null for an empty subset or above the 32-note cap). */
  pairs: IntervalPairs | null;
  chords: ChordModel | null;
  keys: KeysData | null;
  edo: ReturnType<typeof edoOf>;
  diss: ReturnType<typeof dissOf>;
}

/** Slow lab state, derived analyses, and referentially stable callbacks (never changes on live hover/sounding ticks). */
export interface LabSlow {
  state: LabState;
  dispatch: Dispatch<Action>;
  tab: Tab;
  base: Base;
  /** Deviation of every field note from the strip's reference, and the caption that says what it is. */
  strip: { devs: StripDev[]; caption: string };
  an: Analyses;
  setHover: (i: number | null) => void;
  setPin: (i: number | null) => void;
  /** `pitches`: the card's real pitches (cents above 1/1, stacked octaves kept) for the Live roughness view; none = the field notes. */
  setChord: (s: ReadonlySet<number> | null, pitches?: readonly number[]) => void;
  pickChord: (s: ReadonlySet<number> | null) => void;
  mode: number;
  setMode: (m: number) => void;
  setPreview: (s: readonly number[] | null) => void;
  /** Plain click on a note anywhere: toggle it in the subset (it does not pin). */
  clickNote: (i: number) => void;
  /** Alt+click (Alt+Enter) on a note anywhere: pin it in the inspector, or unpin it if it is pinned (it does not toggle). */
  pinNote: (i: number) => void;
  audio: LabAudio;
  viz: VizApi;
  /** Frozen (tests, an embedding): nothing is stored and nothing sounds. */
  frozen: boolean;
  /** The last write to storage failed (full or blocked): what is on screen may not survive a reload. */
  storeFailed: boolean;
  /** The generator the active tab belongs to (an `OwnerKey`), null for an unsaved generator with no subsets. */
  owner: string | null;
  /** The tab's inputs differ from its generator's (the "modified" dot). */
  modified: boolean;
  /** Why Update preset would do nothing right now (shown as the disabled reason), or null when it can run. */
  updateBlocker: string | null;
  canUpdate: boolean;
  liveStore: LabLiveStore;
  seams: HarmonicSeams;
}

export interface Lab extends LabSlow {
  /** Field index pointed at and pinned (the inspector shows hover, else pin). */
  hover: number | null;
  pin: number | null;
  /** Notes of the highlighted chord (a hovered chip, else a clicked one). */
  chord: ReadonlySet<number>;
  /** The hovered chord's real pitches when its card gave them. */
  chordHoverPitches: readonly number[] | null;
  chordPicked: ReadonlySet<number> | null;
  /** A saved subset pointed at; null when none. */
  preview: readonly number[] | null;
  /** What the ring, strip and views show as selected: the preview, else the real selection. */
  selected: ReadonlySet<number>;
  /** Field indices that sound now. */
  sounding: ReadonlySet<number>;
  /** Strip marks lit alone (a pure target tone that is no field note); only the tuner strip shows them. */
  soundingMarks: ReadonlySet<number>;
  /** Sounding pitches (cents above 1/1) that match no field note: drawn as ghost marks. */
  soundingGhosts: readonly number[];
  /** Every sounding pitch as played (cents above 1/1, stacked octaves kept) with the field note it lights (-1 none). */
  soundingPitches: readonly SoundingPitch[];
  /** Shelf chord ids that sound now: their cards light. */
  soundingChords: ReadonlySet<string>;
}

export const LabSlowContext = createContext<LabSlow | null>(null);
export const LabLiveContext = createContext<LabLiveStore | null>(null);

export function useLabSlow(): LabSlow {
  const v = useContext(LabSlowContext);
  if (!v) {
    throw new Error('LabSlowContext missing');
  }
  return v;
}

export function useLiveStore(): LabLiveStore {
  const store = useContext(LabLiveContext);
  if (!store) {
    throw new Error('LabLiveContext missing');
  }
  return store;
}

export function useLiveSelect<T>(selector: (live: LabLiveState) => T): T {
  const store = useLiveStore();
  return useSyncExternalStore(
    store.subscribeReact,
    () => selector(store.get()),
    () => selector(store.get())
  );
}

export const useLiveHover = (): number | null => useLiveSelect((s) => s.hover);
export const useLivePin = (): number | null => useLiveSelect((s) => s.pin);
export const useLiveChord = (): ReadonlySet<number> => useLiveSelect((s) => s.chord);
export const useLiveChordPicked = (): ReadonlySet<number> | null =>
  useLiveSelect((s) => s.chordPick);
export const useLiveChordHoverPitches = (): readonly number[] | null =>
  useLiveSelect((s) => s.chordHoverPitches);
export const useLivePreview = (): readonly number[] | null => useLiveSelect((s) => s.preview);
export const useLiveSounding = (): ReadonlySet<number> => useLiveSelect((s) => s.sounding);
export const useLiveSoundingMarks = (): ReadonlySet<number> =>
  useLiveSelect((s) => s.soundingMarks);
export const useLiveSoundingGhosts = (): readonly number[] =>
  useLiveSelect((s) => s.soundingGhosts);
export const useLiveSoundingPitches = (): readonly SoundingPitch[] =>
  useLiveSelect((s) => s.soundingPitches);
export const useLiveSoundingChords = (): ReadonlySet<string> =>
  useLiveSelect((s) => s.soundingChords);

export function useLiveSelected(): ReadonlySet<number> {
  const { base } = useLabSlow();
  const preview = useLivePreview();
  return useMemo(() => (preview ? new Set(preview) : base.selected), [preview, base.selected]);
}

export const useIsNoteHovered = (i: number): boolean => useLiveSelect((s) => s.hover === i);
export const useIsNotePinned = (i: number): boolean => useLiveSelect((s) => s.pin === i);
export const useIsNoteSounding = (i: number): boolean => useLiveSelect((s) => s.sounding.has(i));
export const useIsNoteChord = (i: number): boolean => useLiveSelect((s) => s.chord.has(i));

const EMPTY_CHORD_IDS: readonly string[] = Object.freeze([]);

export function useLab(): Lab {
  const slow = useLabSlow();
  const store = useLiveStore();
  const live = useSyncExternalStore(store.subscribeReact, store.get, store.get);
  const selected = useMemo<ReadonlySet<number>>(
    () => (live.preview ? new Set(live.preview) : slow.base.selected),
    [live.preview, slow.base.selected]
  );
  const state = useMemo<LabState>(
    () => ({
      ...slow.state,
      hover: live.hover,
      pin: live.pin,
      chordHover: live.chordHover,
      chordHoverPitches: live.chordHoverPitches,
      chordPick: live.chordPick,
      preview: live.preview,
      sounding: live.sounding,
      soundingMarks: live.soundingMarks,
      soundingGhosts: live.soundingGhosts,
      soundingPitches: live.soundingPitches,
      soundingChords: live.soundingChords.size === 0 ? EMPTY_CHORD_IDS : [...live.soundingChords],
    }),
    [slow.state, live]
  );
  return useMemo<Lab>(
    () => ({
      ...slow,
      state,
      hover: live.hover,
      pin: live.pin,
      chord: live.chord,
      chordHoverPitches: live.chordHoverPitches,
      chordPicked: live.chordPick,
      preview: live.preview,
      selected,
      sounding: live.sounding,
      soundingMarks: live.soundingMarks,
      soundingGhosts: live.soundingGhosts,
      soundingPitches: live.soundingPitches,
      soundingChords: live.soundingChords,
    }),
    [slow, state, live, selected]
  );
}

export const useViz = (): VizApi => useLabSlow().viz;
export const useLabSeams = (): HarmonicSeams => useLabSlow().seams;
