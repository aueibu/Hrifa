import { DEFAULT_ENTRY_VELOCITY } from '../../components/PianoRoll';
import { chordPitchesFor, parseChordShelfJson, type Frame } from '../../lib/harmonic-field';
import type { Monzo } from '../../lib/harmonic-field/types';
import { type Pitch } from '../../lib/pitch-output/pitch';
import { noteToPitch } from '../../lib/pitch-output/seams';
import type { PacketBlock } from './dataBlock';
import { blankFrame, emptyPacket, packetBlock } from './dataBlocks/types/blank';
import { NOTES_TYPE_ID } from './dataBlocks/types/notes';
import { nextDataBlockName } from './dataBlockTypes';
import type { NoteEventValue } from './melodicization';
import type { DataItem } from './model';
import { musicalDuration, musicalPosition, rational, type Rational } from './musicalTime';
import { noteLabel } from './notesEdits';
import { DEFAULT_TIME_SIGNATURE, withNotesProperties } from './notesProperties';

/** Shared read-only localStorage key written by Harmonic Field Lab's chord shelf. */
export const LAB_CHORD_SHELF_KEY = 'hrifa.harmonic-field-lab.chordshelf.v1';

export type LabChordFrame = Frame;

export interface LabShelfPitch {
  m: Monzo | null;
  c: number;
}

export interface LabShelfChord {
  id: string;
  name: string;
  pitches: LabShelfPitch[];
  frame: LabChordFrame;
  refHz: number;
  date: string;
  template: string | null;
}

/**
 * Parses serialized `hrifa.harmonic-field-lab.chordshelf.v1` JSON defensively without ever throwing.
 * Damaged entries or entries without valid pitches are skipped cleanly via `src/lib/harmonic-field`.
 */
export function parseLabChordShelf(raw: string | null): LabShelfChord[] {
  return parseChordShelfJson(raw).map((chord) => ({
    id: chord.id,
    name: chord.name,
    pitches: chord.pitches,
    frame: chord.frame,
    refHz: chord.refHz,
    date: chord.date,
    template: chord.template,
  }));
}

/**
 * Reads Harmonic Field Lab's chord shelf read-only from browser storage. Never writes to storage
 * and returns an empty list if storage is unavailable or unreadable.
 */
export function readLabChordShelf(storage?: Pick<Storage, 'getItem'> | null): LabShelfChord[] {
  const source = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!source) {
    return [];
  }
  try {
    return parseLabChordShelf(source.getItem(LAB_CHORD_SHELF_KEY));
  } catch {
    return [];
  }
}

/**
 * Converts a Harmonic Field Lab shelf chord to canonical `Pitch[]` relative to `0 = C4 (1/1)`.
 * In `'relative'` mode, field-absolute pitches are kept; in `'parallel'` mode, `pitches[0]` is
 * subtracted so the chord's root sits at `1/1` (`monzo: {}`), keeping exact monzos whenever both
 * pitch and root carry monzos and falling back to cents differences otherwise.
 */
export function labChordToPitches(
  chord: Pick<LabShelfChord, 'pitches'>,
  frame: LabChordFrame
): Pitch[] {
  return chordPitchesFor(chord, frame).map(noteToPitch);
}

export interface LabNotesBlockOptions {
  id?: string;
  createdAt?: string;
  frame?: LabChordFrame;
  timeSignature?: string;
  subdivision?: number | null;
  existingNames?: readonly string[];
  durationQuarters?: Rational;
}

/**
 * Builds a `Notes` (`events | note`) `PacketBlock` containing a single chord event carrying the
 * shelf chord's exact canonical `Pitch[]`.
 */
export function buildNotesBlockFromLabChord(
  chord: LabShelfChord,
  options: LabNotesBlockOptions = {}
): PacketBlock {
  const frame = options.frame ?? chord.frame;
  const timeSignature = options.timeSignature ?? DEFAULT_TIME_SIGNATURE;
  const length =
    options.durationQuarters &&
    Number.isSafeInteger(options.durationQuarters.numerator) &&
    options.durationQuarters.numerator > 0 &&
    Number.isSafeInteger(options.durationQuarters.denominator) &&
    options.durationQuarters.denominator > 0
      ? options.durationQuarters
      : rational(4);
  const pitches = labChordToPitches(chord, frame);
  const baseName = chord.name.trim() || 'Lab chord';
  const name = options.existingNames
    ? nextDataBlockName(
        options.existingNames.map((entry) => ({ name: entry })),
        baseName
      )
    : baseName;
  const id =
    options.id ?? `data-block-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const createdAt = options.createdAt ?? new Date().toISOString();
  const onset = musicalPosition(0);
  const duration = musicalDuration(length.numerator, length.denominator);
  const item: DataItem<NoteEventValue> = {
    id: 'lab-1',
    value: {
      onset,
      interOnset: duration,
      duration,
      pitches,
      velocity: DEFAULT_ENTRY_VELOCITY,
    },
    label: noteLabel(pitches, onset),
    provenance: [],
  };
  const packet = withNotesProperties(
    {
      ...emptyPacket('events', 'note'),
      items: [item],
      frame: blankFrame(length),
    },
    {
      length,
      start: rational(0),
      loopOn: true,
      loopStart: rational(0),
      loopEnd: length,
      timeSignature,
      subdivision: options.subdivision ?? null,
    }
  );
  return packetBlock(
    NOTES_TYPE_ID,
    {
      id,
      createdAt,
      name,
      length,
      timeSignature,
      subdivision: options.subdivision ?? null,
    },
    packet
  );
}
