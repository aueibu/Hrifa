import type { NotationId, NotationRoot } from '../pitch-output/notation';
import type { Pitch } from '../pitch-output/pitch';

/**
 * Exact reduced rational number representing beats/offsets in quarter notes.
 * Invariants: `den > 0`, `gcd(|num|, den) === 1`, and `0` is always `{ num: 0, den: 1 }`.
 */
export interface NotationRational {
  readonly num: number;
  readonly den: number;
}

export const RAT_ZERO: NotationRational = { num: 0, den: 1 };
export const RAT_ONE: NotationRational = { num: 1, den: 1 };

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0 ? 1 : x;
}

function gcdBigInt(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

function bigRat(num: bigint, den: bigint): NotationRational {
  if (den === 0n) {
    throw new RangeError('Invalid zero rational denominator');
  }
  if (num === 0n) {
    return RAT_ZERO;
  }
  const sign = den < 0n ? -1n : 1n;
  const sNum = num * sign;
  const sDen = den < 0n ? -den : den;
  const divisor = gcdBigInt(sNum, sDen);
  const rNum = Number(sNum / divisor);
  const rDen = Number(sDen / divisor);
  if (!Number.isSafeInteger(rNum) || !Number.isSafeInteger(rDen)) {
    throw new RangeError(
      `Rational overflow beyond safe integer range: ${String(sNum / divisor)}/${String(sDen / divisor)}`
    );
  }
  return { num: rNum, den: rDen };
}

/** Creates a normalized reduced `NotationRational` with `den > 0`. */
export function rat(num: number, den = 1): NotationRational {
  if (!Number.isSafeInteger(num) || !Number.isSafeInteger(den) || den === 0) {
    throw new RangeError(`Invalid rational components: ${String(num)}/${String(den)}`);
  }
  if (num === 0) {
    return RAT_ZERO;
  }
  const sign = den < 0 ? -1 : 1;
  const sNum = num * sign;
  const sDen = Math.abs(den);
  const divisor = gcd(sNum, sDen);
  return { num: sNum / divisor, den: sDen / divisor };
}

export function ratAdd(a: NotationRational, b: NotationRational): NotationRational {
  return bigRat(
    BigInt(a.num) * BigInt(b.den) + BigInt(b.num) * BigInt(a.den),
    BigInt(a.den) * BigInt(b.den)
  );
}

export function ratSub(a: NotationRational, b: NotationRational): NotationRational {
  return bigRat(
    BigInt(a.num) * BigInt(b.den) - BigInt(b.num) * BigInt(a.den),
    BigInt(a.den) * BigInt(b.den)
  );
}

export function ratMul(a: NotationRational, b: NotationRational): NotationRational {
  return bigRat(BigInt(a.num) * BigInt(b.num), BigInt(a.den) * BigInt(b.den));
}

export function ratDiv(a: NotationRational, b: NotationRational): NotationRational {
  if (b.num === 0) {
    throw new RangeError('Division by zero rational');
  }
  return bigRat(BigInt(a.num) * BigInt(b.den), BigInt(a.den) * BigInt(b.num));
}

export function ratCmp(a: NotationRational, b: NotationRational): -1 | 0 | 1 {
  const diff = BigInt(a.num) * BigInt(b.den) - BigInt(b.num) * BigInt(a.den);
  if (diff < 0n) {
    return -1;
  }
  if (diff > 0n) {
    return 1;
  }
  return 0;
}

export function ratEq(a: NotationRational, b: NotationRational): boolean {
  return a.num === b.num && a.den === b.den;
}

export function ratMin(a: NotationRational, b: NotationRational): NotationRational {
  return ratCmp(a, b) <= 0 ? a : b;
}

export function ratMax(a: NotationRational, b: NotationRational): NotationRational {
  return ratCmp(a, b) >= 0 ? a : b;
}

export function ratToNumber(a: NotationRational): number {
  return a.num / a.den;
}

export const TRACK_CLEF_SETTINGS = [
  'auto',
  'treble',
  'treble-8va',
  'treble-8vb',
  'alto',
  'tenor',
  'bass',
  'bass-8vb',
  'grand',
  'percussion',
] as const;

export type TrackClefSetting = (typeof TRACK_CLEF_SETTINGS)[number];

export const RESOLVED_CLEFS = [
  'treble',
  'treble-8va',
  'treble-8vb',
  'alto',
  'tenor',
  'bass',
  'bass-8vb',
  'grand',
  'percussion',
] as const;

export type ResolvedClef = (typeof RESOLVED_CLEFS)[number];
export type StaffClef = Exclude<ResolvedClef, 'grand'>;

export const KEY_SIGNATURE_FIFTHS = [-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7] as const;

export type KeySignatureFifths = (typeof KEY_SIGNATURE_FIFTHS)[number];
export type KeySignatureSetting = 'auto' | KeySignatureFifths;

export interface TimeSignature {
  readonly numerator: number;
  readonly denominator: number;
}

export interface MeterChange {
  readonly barIndex: number;
  readonly timeSignature: TimeSignature;
}

export interface NotationNoteInput {
  readonly id: string;
  readonly sourceObjectId?: string;
  readonly pitch: Pitch;
  /** Note onset in quarter-note beats from score start. */
  readonly onset: NotationRational;
  /** Note duration in quarter-note beats. */
  readonly duration: NotationRational;
  /** Normalized MIDI-like velocity in `[0, 1]`. */
  readonly velocity: number;
  readonly isDrum?: boolean;
}

export interface EngraveOptions {
  readonly notationId: NotationId;
  readonly notationRoot: NotationRoot;
  readonly keySignature: KeySignatureSetting;
  readonly showDynamics: boolean;
  readonly showArticulations: boolean;
  readonly staccatoShorthand: boolean;
  readonly divisi: boolean;
}

export const DEFAULT_ENGRAVE_OPTIONS: EngraveOptions = {
  notationId: 'sagittal-13lim',
  notationRoot: 'C',
  keySignature: 'auto',
  showDynamics: true,
  showArticulations: true,
  staccatoShorthand: false,
  divisi: false,
};

export type NoteDurationKind =
  | 'whole'
  | 'half'
  | 'quarter'
  | 'eighth'
  | 'sixteenth'
  | 'thirtysecond';

export interface NoteDurationSpec {
  readonly kind: NoteDurationKind;
  readonly dots: 0 | 1 | 2;
}

export type DynamicMark = 'ppp' | 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff' | 'fff';
export type HairpinKind = 'crescendo' | 'diminuendo';
export type ArticulationKind = 'accent' | 'staccato';

export interface ScoreNote {
  readonly id: string;
  readonly sourceNoteId: string;
  readonly sourceObjectId?: string;
  readonly letter: NotationRoot;
  readonly octave: number;
  readonly printedAccidental: string | null;
  readonly activeAccidental?: string;
  readonly deltaCents: number;
  readonly edo12Alteration: -1 | 0 | 1 | null;
  readonly tieStart: boolean;
  readonly tieStop: boolean;
  readonly articulations: readonly ArticulationKind[];
  readonly slurStart: boolean;
  readonly slurStop: boolean;
  readonly dynamic?: DynamicMark;
  readonly hairpinStart?: HairpinKind;
  readonly hairpinStop?: HairpinKind;
  readonly pitch: Pitch;
  readonly onset: NotationRational;
  readonly duration: NotationRational;
}

export interface ScoreTupletSpec {
  readonly id: string;
  readonly actual: number;
  readonly normal: number;
  readonly unitQuarters: NotationRational;
  readonly bracketed?: boolean;
}

export interface ScoreNoteItem {
  readonly kind: 'note';
  readonly id: string;
  readonly onset: NotationRational;
  readonly duration: NotationRational;
  readonly durationSpec: NoteDurationSpec;
  readonly note: ScoreNote;
  readonly tuplet?: ScoreTupletSpec;
}

export interface ScoreChordItem {
  readonly kind: 'chord';
  readonly id: string;
  readonly onset: NotationRational;
  readonly duration: NotationRational;
  readonly durationSpec: NoteDurationSpec;
  readonly notes: readonly ScoreNote[];
  readonly tuplet?: ScoreTupletSpec;
}

export interface ScoreRestItem {
  readonly kind: 'rest';
  readonly id: string;
  readonly onset: NotationRational;
  readonly duration: NotationRational;
  readonly durationSpec: NoteDurationSpec;
  readonly tuplet?: ScoreTupletSpec;
}

export type ScoreItem = ScoreNoteItem | ScoreChordItem | ScoreRestItem;

export interface ScoreVoice {
  readonly voiceIndex: number;
  readonly stemDirection: 'up' | 'down' | 'auto';
  readonly items: readonly ScoreItem[];
}

export interface ScoreMeasure {
  readonly measureIndex: number;
  readonly startQuarter: NotationRational;
  readonly timeSignature: TimeSignature;
  readonly keySignature: KeySignatureFifths;
  readonly voices: readonly ScoreVoice[];
}

export interface ScoreStaff {
  readonly id: string;
  readonly trackId: string;
  readonly label: string;
  readonly clef: StaffClef;
  readonly hand?: 'upper' | 'lower';
  readonly measures: readonly ScoreMeasure[];
}

export interface ScoreBracketGroup {
  readonly id: string;
  readonly label: string;
  readonly kind: 'brace' | 'bracket';
  readonly staffIds: readonly string[];
}

export interface ScoreDocument {
  readonly staves: readonly ScoreStaff[];
  readonly bracketGroups: readonly ScoreBracketGroup[];
  readonly totalQuarters: NotationRational;
  readonly keySignature: KeySignatureFifths;
  readonly notationId: NotationId;
  readonly notationRoot: NotationRoot;
}
