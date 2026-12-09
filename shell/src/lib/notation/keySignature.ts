import {
  NOTATION_ROOTS,
  spellNotationPitch,
  type NotationId,
  type NotationRoot,
} from '../pitch-output/notation';
import { pitchToCents, type Pitch } from '../pitch-output/pitch';
import { KEY_SIGNATURE_FIFTHS, type KeySignatureFifths, type KeySignatureSetting } from './types';

export const NATURAL_GLYPH = '\uE261';
export const STANDARD_SHARP_GLYPH = '\uE262';
export const STANDARD_FLAT_GLYPH = '\uE260';
export const SAGITTAL_SHARP_GLYPH = '\uE318';
export const SAGITTAL_FLAT_GLYPH = '\uE319';

const SHARP_ORDER: readonly NotationRoot[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER: readonly NotationRoot[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

const NATURAL_SEMITONE: Record<NotationRoot, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const MAJOR_SCALE_INTERVALS = [0, 2, 4, 5, 7, 9, 11] as const;

const EDO12_DEFAULT_SPELLINGS: readonly {
  readonly letter: NotationRoot;
  readonly alteration: -1 | 0 | 1;
}[] = [
  { letter: 'C', alteration: 0 },
  { letter: 'C', alteration: 1 },
  { letter: 'D', alteration: 0 },
  { letter: 'E', alteration: -1 },
  { letter: 'E', alteration: 0 },
  { letter: 'F', alteration: 0 },
  { letter: 'F', alteration: 1 },
  { letter: 'G', alteration: 0 },
  { letter: 'A', alteration: -1 },
  { letter: 'A', alteration: 0 },
  { letter: 'B', alteration: -1 },
  { letter: 'B', alteration: 0 },
];

const FIFTHS_SEARCH_ORDER: readonly KeySignatureFifths[] = [
  0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7,
];

function diatonicPcSet(fifths: KeySignatureFifths): Set<number> {
  const tonic = (((fifths * 7) % 12) + 12) % 12;
  return new Set(MAJOR_SCALE_INTERVALS.map((interval) => (tonic + interval) % 12));
}

const DIATONIC_SETS: readonly {
  readonly fifths: KeySignatureFifths;
  readonly pcs: Set<number>;
}[] = FIFTHS_SEARCH_ORDER.map((fifths) => ({ fifths, pcs: diatonicPcSet(fifths) }));

export type BarAccidentalMemory = Map<string, string>;

export function createBarAccidentalMemory(): BarAccidentalMemory {
  return new Map<string, string>();
}

export function isKeySignatureFifths(value: unknown): value is KeySignatureFifths {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    (KEY_SIGNATURE_FIFTHS as readonly number[]).includes(value)
  );
}

export function isKeySignatureSetting(value: unknown): value is KeySignatureSetting {
  return value === 'auto' || isKeySignatureFifths(value);
}

/**
 * Resolves a `KeySignatureSetting` to concrete fifths `-7..7`.
 * In `'auto'` mode, matches standard 7-note diatonic 12-EDO pitch-class sets and falls back to `0`.
 */
export function resolveKeySignature(
  setting: KeySignatureSetting,
  pitchSet12EdoPcs?: readonly number[] | ReadonlySet<number>
): KeySignatureFifths {
  if (setting !== 'auto') {
    return setting;
  }
  if (!pitchSet12EdoPcs) {
    return 0;
  }
  const normalized = new Set<number>();
  for (const raw of pitchSet12EdoPcs) {
    if (!Number.isInteger(raw)) {
      return 0;
    }
    normalized.add(((raw % 12) + 12) % 12);
  }
  if (normalized.size !== 7) {
    return 0;
  }
  for (const candidate of DIATONIC_SETS) {
    let allMatch = true;
    for (const pc of normalized) {
      if (!candidate.pcs.has(pc)) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      return candidate.fifths;
    }
  }
  return 0;
}

/** Returns the diatonic alteration (`-1 | 0 | 1`) per note letter for `fifths`. */
export function keySignatureAlterations(
  fifths: KeySignatureFifths
): Record<NotationRoot, -1 | 0 | 1> {
  const out: Record<NotationRoot, -1 | 0 | 1> = {
    C: 0,
    D: 0,
    E: 0,
    F: 0,
    G: 0,
    A: 0,
    B: 0,
  };
  if (fifths > 0) {
    for (let i = 0; i < fifths; i += 1) {
      out[SHARP_ORDER[i]] = 1;
    }
  } else if (fifths < 0) {
    for (let i = 0; i < -fifths; i += 1) {
      out[FLAT_ORDER[i]] = -1;
    }
  }
  return out;
}

function glyphForAlteration(alteration: -1 | 0 | 1, notationId: NotationId): string {
  if (alteration === 0) {
    return '';
  }
  if (notationId === 'default') {
    return alteration > 0 ? STANDARD_SHARP_GLYPH : STANDARD_FLAT_GLYPH;
  }
  return alteration > 0 ? SAGITTAL_SHARP_GLYPH : SAGITTAL_FLAT_GLYPH;
}

interface RawSpelling {
  readonly letter: NotationRoot;
  readonly octave: number;
  readonly glyph: string;
  readonly deltaCents: number;
  readonly edo12Alteration: -1 | 0 | 1 | null;
}

function spell12EdoWithKey(
  step: number,
  root: NotationRoot,
  keyAlt: Record<NotationRoot, -1 | 0 | 1>,
  notationId: NotationId
): RawSpelling {
  const shifted = step + NATURAL_SEMITONE[root];
  const octBase = Math.floor(shifted / 12);
  const pc = ((shifted % 12) + 12) % 12;

  // Prefer a letter altered by the active key signature when it matches the pitch class.
  for (const letter of NOTATION_ROOTS) {
    const alt = keyAlt[letter];
    if (alt === 0) {
      continue;
    }
    const rawPc = NATURAL_SEMITONE[letter] + alt;
    if (((rawPc % 12) + 12) % 12 === pc) {
      return {
        letter,
        octave: 4 + octBase - Math.floor(rawPc / 12),
        glyph: glyphForAlteration(alt, notationId),
        deltaCents: alt * 100,
        edo12Alteration: alt,
      };
    }
  }

  const fallback = EDO12_DEFAULT_SPELLINGS[pc];
  return {
    letter: fallback.letter,
    octave: 4 + octBase,
    glyph: glyphForAlteration(fallback.alteration, notationId),
    deltaCents: fallback.alteration * 100,
    edo12Alteration: fallback.alteration,
  };
}

function spellPitchRaw(
  pitch: Pitch,
  notationId: NotationId,
  root: NotationRoot,
  keyAlt: Record<NotationRoot, -1 | 0 | 1>
): RawSpelling {
  if (pitch.kind === 'edo' && pitch.edo === 12 && Number.isInteger(pitch.step)) {
    return spell12EdoWithKey(pitch.step, root, keyAlt, notationId);
  }

  if (notationId !== 'default') {
    const sagittal = spellNotationPitch(pitch, notationId, root);
    if (sagittal !== null) {
      return {
        letter: sagittal.letter,
        octave: sagittal.octave,
        glyph: sagittal.glyph,
        deltaCents: sagittal.deltaCents,
        edo12Alteration: sagittal.edo12Alteration,
      };
    }
  }

  const totalCents = pitchToCents(pitch);
  const nearestStep = Math.round(totalCents / 100);
  const spelled = spell12EdoWithKey(nearestStep, root, keyAlt, 'default');
  return {
    letter: spelled.letter,
    octave: spelled.octave,
    glyph: spelled.glyph,
    deltaCents: totalCents - nearestStep * 100 + spelled.deltaCents,
    edo12Alteration: spelled.edo12Alteration,
  };
}

export interface KeySpelledNote {
  readonly letter: NotationRoot;
  readonly octave: number;
  readonly printedAccidental: string | null;
  readonly activeAccidental: string;
  readonly deltaCents: number;
  readonly edo12Alteration: -1 | 0 | 1 | null;
}

/**
 * Spells a pitch inside a single measure with key-signature inheritance, barline-scoped
 * accidental memory (`barMemory`), and tied-continuation accidental suppression.
 */
export function spellNoteInMeasure(
  pitch: Pitch,
  notationId: NotationId,
  root: NotationRoot,
  keyFifths: KeySignatureFifths,
  barMemory: BarAccidentalMemory,
  isTiedContinuation = false
): KeySpelledNote {
  const keyAlt = keySignatureAlterations(keyFifths);
  const raw = spellPitchRaw(pitch, notationId, root, keyAlt);
  const memKey = `${raw.letter}${raw.octave}`;
  const baselineGlyph = glyphForAlteration(keyAlt[raw.letter], notationId);
  const activeGlyph = barMemory.get(memKey) ?? baselineGlyph;

  if (isTiedContinuation) {
    barMemory.set(memKey, raw.glyph);
    return {
      letter: raw.letter,
      octave: raw.octave,
      printedAccidental: null,
      activeAccidental: raw.glyph,
      deltaCents: raw.deltaCents,
      edo12Alteration: raw.edo12Alteration,
    };
  }

  let printedAccidental: string | null = null;
  if (raw.glyph !== activeGlyph) {
    printedAccidental = raw.glyph === '' ? NATURAL_GLYPH : raw.glyph;
    barMemory.set(memKey, raw.glyph);
  }

  return {
    letter: raw.letter,
    octave: raw.octave,
    printedAccidental,
    activeAccidental: raw.glyph,
    deltaCents: raw.deltaCents,
    edo12Alteration: raw.edo12Alteration,
  };
}
