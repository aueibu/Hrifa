import { pitchToMidicents } from '../pitch-output/pitch';
import { ratCmp, type NotationNoteInput, type ResolvedClef, type TrackClefSetting } from './types';

export interface ClefInferenceOptions {
  readonly clef?: TrackClefSetting;
  readonly isDrumTrack?: boolean;
}

const MIDDLE_C_MIDI = 60;
const HYSTERESIS_BAND_SEMITONES = 3.5; // [56.5, 63.5] around C4
const VOICE_LEADING_MAX_LEAP = 7;

function median(sortedValues: readonly number[]): number {
  const len = sortedValues.length;
  const mid = Math.floor(len / 2);
  if (len % 2 === 1) {
    return sortedValues[mid];
  }
  return (sortedValues[mid - 1] + sortedValues[mid]) / 2;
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

/**
 * Splits notes across grand-staff upper (treble) and lower (bass) hands around middle C (60),
 * applying voice-leading hysteresis inside `[A♭3, E♭4]` so scalar lines avoid hand crossings.
 */
export function assignGrandStaffHands(notes: readonly NotationNoteInput[]): GrandStaffHands {
  const sorted = [...notes].sort((a, b) => {
    const onsetDiff = ratCmp(a.onset, b.onset);
    if (onsetDiff !== 0) {
      return onsetDiff;
    }
    return pitchToMidicents(a.pitch) - pitchToMidicents(b.pitch);
  });

  const upper: NotationNoteInput[] = [];
  const lower: NotationNoteInput[] = [];
  const handByNoteId = new Map<string, 'upper' | 'lower'>();
  const prevByStream = new Map<
    string,
    { readonly hand: 'upper' | 'lower'; readonly midi: number }
  >();

  for (const note of sorted) {
    const midi = pitchToMidicents(note.pitch) / 100;
    const streamKey = note.sourceObjectId ?? '__track__';
    const prev = prevByStream.get(streamKey);

    let hand: 'upper' | 'lower';
    if (midi >= MIDDLE_C_MIDI + HYSTERESIS_BAND_SEMITONES) {
      hand = 'upper';
    } else if (midi <= MIDDLE_C_MIDI - HYSTERESIS_BAND_SEMITONES) {
      hand = 'lower';
    } else if (prev && Math.abs(midi - prev.midi) <= VOICE_LEADING_MAX_LEAP) {
      hand = prev.hand;
    } else {
      hand = midi >= MIDDLE_C_MIDI ? 'upper' : 'lower';
    }

    handByNoteId.set(note.id, hand);
    prevByStream.set(streamKey, { hand, midi });
    if (hand === 'upper') {
      upper.push(note);
    } else {
      lower.push(note);
    }
  }

  return { upper, lower, handByNoteId };
}
