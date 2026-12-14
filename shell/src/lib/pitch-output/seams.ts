/**
 * Shared pure-TypeScript harmonic host seams: `PitchContext`, `PreviewConnector`, and `EmitConnector`.
 * Decouples harmonic field panels, shelf browsers, and chord pickers from page-specific audio and state stores.
 */
import type { Note } from '../harmonic-field/types';
import { monzoToCents } from './monzo';
import { centsPitch, isPlainMonzo, monzoPitch, pitchToCents, type Pitch } from './pitch';

/** Converts an HFL `Note` (`{ m, c }`) into a canonical `Pitch` (`monzo` when rational, else `cents`). */
export function noteToPitch(note: Note): Pitch {
  if (note.m !== null && isPlainMonzo(note.m)) {
    return monzoPitch(note.m);
  }
  return centsPitch(note.c);
}

/** Converts a canonical `Pitch` into an HFL `Note` (`{ m, c }`). Preserves `monzo` exactness and keeps EDO/cents irrational (`m: null`). */
export function pitchToNote(pitch: Pitch): Note {
  if (pitch.kind === 'monzo') {
    const clean: Record<string, number> = {};
    for (const [prime, exp] of Object.entries(pitch.monzo)) {
      if (exp !== 0) {
        clean[prime] = exp;
      }
    }
    return { m: clean, c: monzoToCents(clean) };
  }
  return { m: null, c: pitchToCents(pitch) };
}

/** Read-only snapshot of the active harmonic field, subset, mode root, and tuning reference frequency. */
export interface PitchContext {
  readonly field: readonly Note[];
  readonly rep: Note;
  readonly subsetIndices: readonly number[];
  readonly mode: number;
  readonly rootCents: number;
  readonly refHz: number;
  readonly label?: string;
}

/** Audition target describing exact canonical pitches and optional metadata for preview/highlighting. */
export interface PreviewTargetSpec {
  readonly pitches: readonly Pitch[];
  readonly id?: string;
  readonly refHz?: number;
  readonly velocity?: number;
  /** Optional field-absolute pitches to highlight when `pitches` are shifted (e.g. parallel chord playback). */
  readonly lightPitches?: readonly Pitch[];
  /** Optional source chord ids associated with this preview (e.g. shelf slot highlighting). */
  readonly chordIds?: readonly string[];
}

/**
 * Host-provided audition connector for one-shot playback, hover target arming, and held previews.
 * Hosts may ignore optional `refHz` or `velocity` overrides when playback follows a global tuning/mixer setting.
 */
export interface PreviewConnector {
  play(target: PreviewTargetSpec): void;
  stop(id?: string): void;
  setHover?(target: PreviewTargetSpec | null): void;
  /** Clears hover only when the active hover target still matches `target` (prevents stale blur/leave races). */
  clearHover?(target: PreviewTargetSpec): void;
  hold?(target: PreviewTargetSpec): () => void;
}

/** Payload emitted when stashing or inserting a chord through a host connector. */
export interface EmitChordPayload {
  readonly name: string;
  readonly pitches: readonly Pitch[];
  readonly frame?: 'parallel' | 'relative';
  readonly refHz?: number;
  readonly template?: string | null;
}

/** Payload emitted when saving or exporting a pitch set through a host connector. */
export interface EmitPitchSetPayload {
  readonly name: string;
  readonly pitches: readonly Pitch[];
  readonly rep?: Note;
}

/** Host-provided sink connector for emitting chords or pitch sets back into the active host. */
export interface EmitConnector {
  emitChord(payload: EmitChordPayload): void;
  emitPitchSet?(payload: EmitPitchSetPayload): void;
}

/** Bundle of the three harmonic seams exposed by a host (Harmonic Field Lab or Composition Workbench). */
export interface HarmonicSeams {
  readonly pitchContext: PitchContext;
  readonly preview: PreviewConnector;
  readonly emit: EmitConnector;
}
