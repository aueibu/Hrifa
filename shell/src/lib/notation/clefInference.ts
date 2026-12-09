import { pitchToMidicents } from '../pitch-output/pitch';
import {
  ratAdd,
  ratCmp,
  ratEq,
  ratToNumber,
  type NotationNoteInput,
  type NotationRational,
  type ResolvedClef,
  type TrackClefSetting,
} from './types';

export interface ClefInferenceOptions {
  readonly clef?: TrackClefSetting;
  readonly isDrumTrack?: boolean;
}

const MIDDLE_C_MIDI = 60;
const HYSTERESIS_BAND_SEMITONES = 3.5; // [56.5, 63.5] around C4
const VOICE_LEADING_MAX_LEAP = 7;
const HYSTERESIS_MAX_GAP_QUARTERS = 4;
const PITCH_LANE_MAX_MATCH_SEMITONES = 9;
const TUPLET_COHERENCE_MAX_SPAN_SEMITONES = 14;

function median(sortedValues: readonly number[]): number {
  const len = sortedValues.length;
  const mid = Math.floor(len / 2);
  if (len % 2 === 1) {
    return sortedValues[mid];
  }
  return (sortedValues[mid - 1] + sortedValues[mid]) / 2;
}

function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

function isNonBinaryTupletNote(note: NotationNoteInput): boolean {
  return !isPowerOfTwo(note.onset.den) || !isPowerOfTwo(note.duration.den);
}

function gapQuarters(prev: NotationNoteInput, next: NotationNoteInput): number {
  const prevEnd: NotationRational = ratAdd(prev.onset, prev.duration);
  return Math.max(0, ratToNumber(next.onset) - ratToNumber(prevEnd));
}

/**
 * Infers a track's clef from note pitch ranges (S4), honoring explicit overrides and drum flags.
 */
export function inferTrackClef(
  notes: readonly NotationNoteInput[],
  opts?: ClefInferenceOptions
): ResolvedClef {
  if (opts?.clef && opts.clef !== 'auto') {
    return opts.clef;
  }
  if (opts?.isDrumTrack || (notes.length > 0 && notes.every((note) => note.isDrum === true))) {
    return 'percussion';
  }
  if (notes.length === 0) {
    return 'treble';
  }

  const midis = notes.map((note) => pitchToMidicents(note.pitch) / 100).sort((a, b) => a - b);

  const minMidi = midis[0];
  const maxMidi = midis[midis.length - 1];
  const span = maxMidi - minMidi;
  const medMidi = median(midis);

  // Grand staff when range crosses C4 with > 18 semitone span extending well beyond single C-clef.
  if (
    span > 18 &&
    minMidi < MIDDLE_C_MIDI &&
    maxMidi > MIDDLE_C_MIDI &&
    (maxMidi > 69 || minMidi < 45)
  ) {
    return 'grand';
  }

  if (minMidi >= 59 || medMidi >= 63) {
    return 'treble';
  }
  if (maxMidi <= 58 || medMidi <= 53) {
    return 'bass';
  }
  return 'alto';
}

export interface GrandStaffHands {
  readonly upper: readonly NotationNoteInput[];
  readonly lower: readonly NotationNoteInput[];
  readonly handByNoteId: ReadonlyMap<string, 'upper' | 'lower'>;
}

function assignHandsForVoiceLane(
  laneNotes: readonly NotationNoteInput[]
): readonly ('upper' | 'lower')[] {
  const count = laneNotes.length;
  const midis = laneNotes.map((note) => pitchToMidicents(note.pitch) / 100);
  const hands: ('upper' | 'lower' | null)[] = midis.map((midi) => {
    if (midi >= MIDDLE_C_MIDI + HYSTERESIS_BAND_SEMITONES) {
      return 'upper';
    }
    if (midi <= MIDDLE_C_MIDI - HYSTERESIS_BAND_SEMITONES) {
      return 'lower';
    }
    return null;
  });

  // Resolve contiguous runs inside the middle-C hysteresis band using bidirectional voice-leading
  // anchors and run-median tie-breaking so phrases never ping-pong across clefs.
  let i = 0;
  while (i < count) {
    if (hands[i] !== null) {
      i += 1;
      continue;
    }
    const runStart = i;
    while (i < count && hands[i] === null) {
      i += 1;
    }
    const runEnd = i - 1;

    const leftAnchor =
      runStart > 0 &&
      hands[runStart - 1] !== null &&
      Math.abs(midis[runStart] - midis[runStart - 1]) <= VOICE_LEADING_MAX_LEAP &&
      gapQuarters(laneNotes[runStart - 1], laneNotes[runStart]) <= HYSTERESIS_MAX_GAP_QUARTERS
        ? hands[runStart - 1]
        : null;

    const rightAnchor =
      runEnd + 1 < count &&
      hands[runEnd + 1] !== null &&
      Math.abs(midis[runEnd + 1] - midis[runEnd]) <= VOICE_LEADING_MAX_LEAP &&
      gapQuarters(laneNotes[runEnd], laneNotes[runEnd + 1]) <= HYSTERESIS_MAX_GAP_QUARTERS
        ? hands[runEnd + 1]
        : null;

    if (leftAnchor !== null && (rightAnchor === null || leftAnchor === rightAnchor)) {
      for (let k = runStart; k <= runEnd; k += 1) {
        hands[k] = leftAnchor;
      }
    } else if (rightAnchor !== null && leftAnchor === null) {
      for (let k = runStart; k <= runEnd; k += 1) {
        hands[k] = rightAnchor;
      }
    } else if (leftAnchor !== null && rightAnchor !== null) {
      // Genuine register crossing between opposing anchors: follow middle C per note.
      for (let k = runStart; k <= runEnd; k += 1) {
        hands[k] = midis[k] >= MIDDLE_C_MIDI ? 'upper' : 'lower';
      }
    } else {
      // Unanchored middle-register phrase (e.g. A3-D4-D4-D4-D4): keep the whole phrase together
      // on the side of its median pitch.
      const runSorted = midis.slice(runStart, runEnd + 1).sort((a, b) => a - b);
      const hand: 'upper' | 'lower' = median(runSorted) >= MIDDLE_C_MIDI ? 'upper' : 'lower';
      for (let k = runStart; k <= runEnd; k += 1) {
        hands[k] = hand;
      }
    }
  }

  const resolved = hands.map((h, idx) => h ?? (midis[idx] >= MIDDLE_C_MIDI ? 'upper' : 'lower'));

  // Keep single-hand non-binary tuplet figures coherent on one staff (unless wide cross-hand span).
  let t = 0;
  while (t < count) {
    if (!isNonBinaryTupletNote(laneNotes[t])) {
      t += 1;
      continue;
    }
    const tStart = t;
    while (
      t + 1 < count &&
      isNonBinaryTupletNote(laneNotes[t + 1]) &&
      gapQuarters(laneNotes[t], laneNotes[t + 1]) <= 1
    ) {
      t += 1;
    }
    const tEnd = t;
    if (tEnd > tStart) {
      const sliceMidis = midis.slice(tStart, tEnd + 1).sort((a, b) => a - b);
      const span = sliceMidis[sliceMidis.length - 1] - sliceMidis[0];
      if (span <= TUPLET_COHERENCE_MAX_SPAN_SEMITONES) {
        const unifiedHand: 'upper' | 'lower' =
          median(sliceMidis) >= MIDDLE_C_MIDI ? 'upper' : 'lower';
        for (let k = tStart; k <= tEnd; k += 1) {
          resolved[k] = unifiedHand;
        }
      }
    }
    t += 1;
  }

  return resolved;
}

/**
 * Partitions an object's sorted notes into 1-note-per-onset pitch-continuous voice lanes for
 * grand-staff hand assignment. Unlike rhythmic lane packing (which merges equal-duration chords
 * like `F3 + D4` or `G#3 + E4` into one flat lane), matching each simultaneous note 1-to-1 by
 * nearest pitch keeps upper and lower contrapuntal lines strictly separate so bass notes never
 * hijack an upper line's voice-leading anchor.
 */
function partitionIntoPitchLanes(
  exactSorted: readonly NotationNoteInput[]
): readonly (readonly NotationNoteInput[])[] {
  const onsetGroups: { readonly onset: NotationRational; readonly notes: NotationNoteInput[] }[] =
    [];
  for (const note of exactSorted) {
    const last = onsetGroups[onsetGroups.length - 1];
    if (last && ratEq(last.onset, note.onset)) {
      last.notes.push(note);
    } else {
      onsetGroups.push({ onset: note.onset, notes: [note] });
    }
  }

  const lanes: {
    lastOnset: NotationRational;
    end: NotationRational;
    lastMidi: number;
    notes: NotationNoteInput[];
  }[] = [];

  for (const group of onsetGroups) {
    const onsetNum = ratToNumber(group.onset);
    const pairs: {
      readonly noteIdx: number;
      readonly laneIdx: number;
      readonly isOverhang: boolean;
      readonly pitchDist: number;
    }[] = [];

    for (let nIdx = 0; nIdx < group.notes.length; nIdx += 1) {
      const note = group.notes[nIdx];
      const noteMidi = pitchToMidicents(note.pitch) / 100;
      const noteEndNum = ratToNumber(ratAdd(note.onset, note.duration));

      for (let lIdx = 0; lIdx < lanes.length; lIdx += 1) {
        const lane = lanes[lIdx];
        const pitchDist = Math.abs(noteMidi - lane.lastMidi);
        if (pitchDist > PITCH_LANE_MAX_MATCH_SEMITONES) {
          continue;
        }
        const strictlyFree = ratCmp(lane.end, group.onset) <= 0;
        if (strictlyFree) {
          pairs.push({ noteIdx: nIdx, laneIdx: lIdx, isOverhang: false, pitchDist });
          continue;
        }
        const laneOnsetNum = ratToNumber(lane.lastOnset);
        const laneEndNum = ratToNumber(lane.end);
        const interOnset = onsetNum - laneOnsetNum;
        if (
          interOnset > 1e-9 &&
          laneEndNum < noteEndNum - 1e-9 &&
          laneEndNum - onsetNum <= interOnset * 0.25 + 1e-9
        ) {
          pairs.push({ noteIdx: nIdx, laneIdx: lIdx, isOverhang: true, pitchDist });
        }
      }
    }

    pairs.sort(
      (a, b) =>
        Number(a.isOverhang) - Number(b.isOverhang) ||
        a.pitchDist - b.pitchDist ||
        a.laneIdx - b.laneIdx ||
        a.noteIdx - b.noteIdx
    );

    const usedNotes = new Set<number>();
    const usedLanes = new Set<number>();
    for (const pair of pairs) {
      if (usedNotes.has(pair.noteIdx) || usedLanes.has(pair.laneIdx)) {
        continue;
      }
      usedNotes.add(pair.noteIdx);
      usedLanes.add(pair.laneIdx);
      const note = group.notes[pair.noteIdx];
      const lane = lanes[pair.laneIdx];
      const noteEnd = ratAdd(note.onset, note.duration);
      lane.notes.push(note);
      lane.lastOnset = note.onset;
      if (ratCmp(noteEnd, lane.end) > 0) {
        lane.end = noteEnd;
      }
      lane.lastMidi = pitchToMidicents(note.pitch) / 100;
    }

    for (let nIdx = 0; nIdx < group.notes.length; nIdx += 1) {
      if (usedNotes.has(nIdx)) {
        continue;
      }
      const note = group.notes[nIdx];
      lanes.push({
        lastOnset: note.onset,
        end: ratAdd(note.onset, note.duration),
        lastMidi: pitchToMidicents(note.pitch) / 100,
        notes: [note],
      });
    }
  }

  return lanes.map((lane) => lane.notes);
}

/**
 * Splits notes across grand-staff upper (treble) and lower (bass) hands around middle C (60),
 * partitioning each object into pitch-continuous voice lanes first so simultaneous bass/treble
 * chords or polyphonic voices inside one object never hijack each other's voice-leading anchors.
 */
export function assignGrandStaffHands(notes: readonly NotationNoteInput[]): GrandStaffHands {
  const byStream = new Map<string, NotationNoteInput[]>();
  for (const note of notes) {
    const key = note.sourceObjectId ?? '__track__';
    const existing = byStream.get(key);
    if (existing) {
      existing.push(note);
    } else {
      byStream.set(key, [note]);
    }
  }

  const handByNoteId = new Map<string, 'upper' | 'lower'>();

  for (const streamNotes of byStream.values()) {
    const exactSorted = [...streamNotes].sort((a, b) => {
      const onsetDiff = ratCmp(a.onset, b.onset);
      if (onsetDiff !== 0) {
        return onsetDiff;
      }
      return pitchToMidicents(a.pitch) - pitchToMidicents(b.pitch);
    });
    const lanes = partitionIntoPitchLanes(exactSorted);
    for (const lane of lanes) {
      const laneHands = assignHandsForVoiceLane(lane);
      for (let i = 0; i < lane.length; i += 1) {
        handByNoteId.set(lane[i].id, laneHands[i]);
      }
    }
  }

  const sortedAll = [...notes].sort((a, b) => {
    const onsetDiff = ratCmp(a.onset, b.onset);
    if (onsetDiff !== 0) {
      return onsetDiff;
    }
    return pitchToMidicents(a.pitch) - pitchToMidicents(b.pitch);
  });

  const upper: NotationNoteInput[] = [];
  const lower: NotationNoteInput[] = [];
  for (const note of sortedAll) {
    const hand = handByNoteId.get(note.id) ?? 'upper';
    if (hand === 'upper') {
      upper.push(note);
    } else {
      lower.push(note);
    }
  }

  return { upper, lower, handByNoteId };
}
