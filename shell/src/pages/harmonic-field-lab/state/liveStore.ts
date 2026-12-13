/**
 * High-frequency live pointer and sounding store for Harmonic Field Lab (`FOUNDATION-3`, `H-46`).
 * Holds transient pointer/audio state outside the slow `LabReducer` context so hover, pin, chord hover/pick,
 * subset preview, and sounding ticks never re-render slow panels or rebuild `LabSlowContext`.
 */
import { createStore, type ReadonlyStore } from '../../../lib/core/store';
import type { Action, LabState, SoundingPitch } from './labTypes';

export const EMPTY_NUM_SET: ReadonlySet<number> = Object.freeze(new Set<number>());
export const EMPTY_STR_SET: ReadonlySet<string> = Object.freeze(new Set<string>());
export const EMPTY_NUM_ARRAY: readonly number[] = Object.freeze([]);
export const EMPTY_PITCH_ARRAY: readonly SoundingPitch[] = Object.freeze([]);

export interface LabLiveState {
  hover: number | null;
  pin: number | null;
  chordHover: ReadonlySet<number> | null;
  chordPick: ReadonlySet<number> | null;
  chord: ReadonlySet<number>;
  chordHoverPitches: readonly number[] | null;
  preview: readonly number[] | null;
  sounding: ReadonlySet<number>;
  soundingMarks: ReadonlySet<number>;
  soundingGhosts: readonly number[];
  soundingPitches: readonly SoundingPitch[];
  soundingChords: ReadonlySet<string>;
}

export interface SoundingUpdate {
  idx: readonly number[];
  marks?: readonly number[];
  ghosts?: readonly number[];
  pitches?: readonly SoundingPitch[];
  chords?: readonly string[];
}

export interface LabLiveStore extends ReadonlyStore<LabLiveState> {
  setHover(i: number | null): void;
  setPin(i: number | null): void;
  togglePin(i: number): void;
  setChordHover(set: ReadonlySet<number> | null, pitches?: readonly number[]): void;
  setChordPick(set: ReadonlySet<number> | null): void;
  setPreview(idx: readonly number[] | null): void;
  setSounding(a: SoundingUpdate): void;
  clearPointers(): void;
}

const EMPTY_LIVE_STATE: LabLiveState = Object.freeze({
  hover: null,
  pin: null,
  chordHover: null,
  chordPick: null,
  chord: EMPTY_NUM_SET,
  chordHoverPitches: null,
  preview: null,
  sounding: EMPTY_NUM_SET,
  soundingMarks: EMPTY_NUM_SET,
  soundingGhosts: EMPTY_NUM_ARRAY,
  soundingPitches: EMPTY_PITCH_ARRAY,
  soundingChords: EMPTY_STR_SET,
});

function sameSet<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean {
  if (a === b) {
    return true;
  }
  if (a.size !== b.size) {
    return false;
  }
  for (const x of a) {
    if (!b.has(x)) {
      return false;
    }
  }
  return true;
}

function sameNullableSet<T>(a: ReadonlySet<T> | null, b: ReadonlySet<T> | null): boolean {
  if (a === b) {
    return true;
  }
  if (a === null || b === null) {
    return false;
  }
  return sameSet(a, b);
}

function sameNumArray(a: readonly number[], b: readonly number[]): boolean {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

function sameNullableNumArray(a: readonly number[] | null, b: readonly number[] | null): boolean {
  if (a === b) {
    return true;
  }
  if (a === null || b === null) {
    return false;
  }
  return sameNumArray(a, b);
}

function samePitchArray(a: readonly SoundingPitch[], b: readonly SoundingPitch[]): boolean {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i].c !== b[i].c || a[i].src !== b[i].src) {
      return false;
    }
  }
  return true;
}

function normNumSet(s: ReadonlySet<number> | undefined): ReadonlySet<number> {
  return s && s.size > 0 ? s : EMPTY_NUM_SET;
}

function normStrSet(s: ReadonlySet<string> | undefined): ReadonlySet<string> {
  return s && s.size > 0 ? s : EMPTY_STR_SET;
}

function isAllCleared(s: LabLiveState): boolean {
  return (
    s.hover === null &&
    s.pin === null &&
    s.chordHover === null &&
    s.chordPick === null &&
    s.chord === EMPTY_NUM_SET &&
    s.chordHoverPitches === null &&
    s.preview === null &&
    s.sounding === EMPTY_NUM_SET &&
    s.soundingMarks === EMPTY_NUM_SET &&
    s.soundingGhosts === EMPTY_NUM_ARRAY &&
    s.soundingPitches === EMPTY_PITCH_ARRAY &&
    s.soundingChords === EMPTY_STR_SET
  );
}

/** Extract live pointer/sounding fields from a `LabState` snapshot (for seeding `LabProvider`). */
export function liveFromLabState(s: LabState): Partial<LabLiveState> {
  return {
    hover: s.hover,
    pin: s.pin,
    chordHover: s.chordHover,
    chordPick: s.chordPick,
    chordHoverPitches: s.chordHoverPitches,
    preview: s.preview,
    sounding: s.sounding,
    soundingMarks: s.soundingMarks,
    soundingGhosts: s.soundingGhosts,
    soundingPitches: s.soundingPitches,
    soundingChords: s.soundingChords.length === 0 ? EMPTY_STR_SET : new Set(s.soundingChords),
  };
}

/** Create an isolated `LabLiveStore` backed by `createStore` with value-equality no-op guards. */
export function createLabLiveStore(initial?: Partial<LabLiveState>): LabLiveStore {
  const chordHover =
    initial?.chordHover === undefined
      ? null
      : initial.chordHover === null
        ? null
        : initial.chordHover.size === 0
          ? EMPTY_NUM_SET
          : initial.chordHover;
  const chordPick =
    initial?.chordPick === undefined
      ? null
      : initial.chordPick === null
        ? null
        : initial.chordPick.size === 0
          ? EMPTY_NUM_SET
          : initial.chordPick;
  const rawChord = initial?.chord ?? chordHover ?? chordPick ?? EMPTY_NUM_SET;
  const seed: LabLiveState = {
    hover: initial?.hover ?? null,
    pin: initial?.pin ?? null,
    chordHover,
    chordPick,
    chord: rawChord.size === 0 ? EMPTY_NUM_SET : rawChord,
    chordHoverPitches: initial?.chordHoverPitches ?? null,
    preview: initial?.preview ?? null,
    sounding: normNumSet(initial?.sounding),
    soundingMarks: normNumSet(initial?.soundingMarks),
    soundingGhosts: initial?.soundingGhosts?.length ? initial.soundingGhosts : EMPTY_NUM_ARRAY,
    soundingPitches: initial?.soundingPitches?.length ? initial.soundingPitches : EMPTY_PITCH_ARRAY,
    soundingChords: normStrSet(initial?.soundingChords),
  };

  const base = createStore<LabLiveState>(isAllCleared(seed) ? EMPTY_LIVE_STATE : seed);

  return {
    get: base.get,
    subscribe: base.subscribe,
    subscribeReact: base.subscribeReact,
    setHover(i) {
      base.set((prev) => (prev.hover === i ? prev : { ...prev, hover: i }));
    },
    setPin(i) {
      base.set((prev) => (prev.pin === i ? prev : { ...prev, pin: i }));
    },
    togglePin(i) {
      base.set((prev) => ({ ...prev, pin: prev.pin === i ? null : i }));
    },
    setChordHover(set, pitches) {
      const nextPitches = pitches ?? null;
      base.set((prev) => {
        if (
          sameNullableSet(prev.chordHover, set) &&
          sameNullableNumArray(prev.chordHoverPitches, nextPitches)
        ) {
          return prev;
        }
        const nextHover =
          set === null
            ? null
            : sameNullableSet(prev.chordHover, set)
              ? prev.chordHover
              : set.size === 0
                ? EMPTY_NUM_SET
                : set;
        const rawChord = nextHover ?? prev.chordPick ?? EMPTY_NUM_SET;
        const nextChord = sameSet(prev.chord, rawChord)
          ? prev.chord
          : rawChord.size === 0
            ? EMPTY_NUM_SET
            : rawChord;
        return {
          ...prev,
          chordHover: nextHover,
          chordHoverPitches: sameNullableNumArray(prev.chordHoverPitches, nextPitches)
            ? prev.chordHoverPitches
            : nextPitches,
          chord: nextChord,
        };
      });
    },
    setChordPick(set) {
      base.set((prev) => {
        if (sameNullableSet(prev.chordPick, set)) {
          return prev;
        }
        const nextPick = set === null ? null : set.size === 0 ? EMPTY_NUM_SET : set;
        const rawChord = prev.chordHover ?? nextPick ?? EMPTY_NUM_SET;
        const nextChord = sameSet(prev.chord, rawChord)
          ? prev.chord
          : rawChord.size === 0
            ? EMPTY_NUM_SET
            : rawChord;
        return {
          ...prev,
          chordPick: nextPick,
          chord: nextChord,
        };
      });
    },
    setPreview(idx) {
      base.set((prev) =>
        sameNullableNumArray(prev.preview, idx) ? prev : { ...prev, preview: idx }
      );
    },
    setSounding(a) {
      const nextSounding = a.idx.length === 0 ? EMPTY_NUM_SET : new Set(a.idx);
      const nextMarks = !a.marks || a.marks.length === 0 ? EMPTY_NUM_SET : new Set(a.marks);
      const nextGhosts = !a.ghosts || a.ghosts.length === 0 ? EMPTY_NUM_ARRAY : a.ghosts;
      const nextPitches = !a.pitches || a.pitches.length === 0 ? EMPTY_PITCH_ARRAY : a.pitches;
      const nextChords = !a.chords || a.chords.length === 0 ? EMPTY_STR_SET : new Set(a.chords);

      base.set((prev) => {
        const sameS = sameSet(nextSounding, prev.sounding);
        const sameM = sameSet(nextMarks, prev.soundingMarks);
        const sameG = sameNumArray(nextGhosts, prev.soundingGhosts);
        const sameP = samePitchArray(nextPitches, prev.soundingPitches);
        const sameC = sameSet(nextChords, prev.soundingChords);
        if (sameS && sameM && sameG && sameP && sameC) {
          return prev;
        }
        return {
          ...prev,
          sounding: sameS ? prev.sounding : nextSounding,
          soundingMarks: sameM ? prev.soundingMarks : nextMarks,
          soundingGhosts: sameG ? prev.soundingGhosts : nextGhosts,
          soundingPitches: sameP ? prev.soundingPitches : nextPitches,
          soundingChords: sameC ? prev.soundingChords : nextChords,
        };
      });
    },
    clearPointers() {
      base.set((prev) => (isAllCleared(prev) ? prev : EMPTY_LIVE_STATE));
    },
  };
}

/** True when `a` updates only transient live pointer/sounding state. */
export function isLiveAction(a: Action): boolean {
  switch (a.type) {
    case 'hover':
    case 'pin':
    case 'pin/toggle':
    case 'chord/hover':
    case 'chord/pick':
    case 'preview':
    case 'sounding':
      return true;
    default:
      return false;
  }
}

/** Apply a live action directly to `store` without dispatching to the slow reducer. */
export function applyLiveAction(store: LabLiveStore, a: Action): void {
  switch (a.type) {
    case 'hover':
      store.setHover(a.i);
      return;
    case 'pin':
      store.setPin(a.i);
      return;
    case 'pin/toggle':
      store.togglePin(a.i);
      return;
    case 'chord/hover':
      store.setChordHover(a.set, a.pitches);
      return;
    case 'chord/pick':
      store.setChordPick(a.set);
      return;
    case 'preview':
      store.setPreview(a.idx);
      return;
    case 'sounding':
      store.setSounding(a);
  }
}
