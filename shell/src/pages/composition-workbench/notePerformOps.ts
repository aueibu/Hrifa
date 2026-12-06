import { pitchToMidicents } from '../../lib/pitch-output/pitch';
import type { NoteEventValue } from './melodicization';
import type { DataItem, DataPacket } from './model';
import { rationalFromNumber, rationalToNumber, type Rational } from './musicalTime';
import { isNoteItem, noteLabel, type NoteItem } from './notesEdits';
import type { ModifierControl } from './scene/modifiers/registry';

/** Minimum note duration enforced when preserving note ends (1/32 of a quarter note). */
export const MIN_NOTE_QUARTERS = 1 / 32;

/** Chord onset clustering tolerance in quarter notes for `'chords'` strum scope. */
const CHORD_ONSET_TOLERANCE_Q = 1 / 128;

/** Maximum rational denominator for quantized offsets so chained edits stay compact. */
const MAX_OFFSET_DENOMINATOR = 1920;

const DEFAULT_BPM = 120;
const MIN_VELOCITY = 0.05;
const MAX_VELOCITY = 1;

export type StrumDirection = 'up' | 'down' | 'alternate';
export type StrumScope = 'chords' | 'group';
export type JitterUnit = 'beats' | 'ms';
export type JitterTiming = 'centered' | 'early' | 'late';

/** Canonical user-facing labels shared by the modifier registry and the Selection Quick-Bar. */
export const STRUM_LABEL = 'Strum';
export const HUMANIZE_LABEL = 'Humanize';

export const STRUM_DIRECTION_OPTIONS: ReadonlyArray<{ value: StrumDirection; label: string }> = [
  { value: 'up', label: 'Up' },
  { value: 'down', label: 'Down' },
  { value: 'alternate', label: 'Alternate' },
];

export const STRUM_SCOPE_OPTIONS: ReadonlyArray<{ value: StrumScope; label: string }> = [
  { value: 'chords', label: 'Each chord' },
  { value: 'group', label: 'Whole selection' },
];

export const JITTER_UNIT_OPTIONS: ReadonlyArray<{ value: JitterUnit; label: string }> = [
  { value: 'beats', label: 'Beats' },
  { value: 'ms', label: 'Milliseconds' },
];

export const JITTER_TIMING_OPTIONS: ReadonlyArray<{ value: JitterTiming; label: string }> = [
  { value: 'centered', label: 'Centered' },
  { value: 'early', label: 'Early' },
  { value: 'late', label: 'Late' },
];

/** Canonical Strum parameter controls shared by the Strum modifier and Selection Quick-Bar. */
export const STRUM_CONTROLS: readonly ModifierControl[] = [
  {
    key: 'direction',
    label: 'Direction',
    kind: 'choice',
    options: STRUM_DIRECTION_OPTIONS,
    help: 'Order voices from low to high, high to low, or alternate across consecutive chords.',
  },
  {
    key: 'span',
    label: 'Span',
    kind: 'number',
    step: 0.05,
    min: -2,
    max: 2,
    suffix: ' Q',
    help: 'Roll span across each chord in quarter notes; negative values roll before the beat.',
  },
  {
    key: 'skew',
    label: 'Skew',
    kind: 'number',
    step: 0.1,
    min: -1,
    max: 1,
    help: 'Curve the strum timing from -1 to 1 (0 spreads voices linearly).',
  },
  {
    key: 'preserveEnd',
    label: 'Preserve end',
    kind: 'toggle',
    help: 'Keep each voice ending at its original release time instead of shifting the end.',
  },
];

/** Selection-only scope control inserted into the Strum Quick-Bar schema. */
export const STRUM_SCOPE_CONTROL: ModifierControl = {
  key: 'scope',
  label: 'Scope',
  kind: 'choice',
  options: STRUM_SCOPE_OPTIONS,
  help: 'Strum each chord separately or sweep across the entire selection as one gesture.',
};

export const STRUM_QUICK_CONTROLS: readonly ModifierControl[] = [
  STRUM_CONTROLS[0],
  STRUM_SCOPE_CONTROL,
  ...STRUM_CONTROLS.slice(1),
];

/** Canonical Humanize parameter controls shared by the Humanize modifier and Selection Quick-Bar. */
export const HUMANIZE_CONTROLS: readonly ModifierControl[] = [
  {
    key: 'unit',
    label: 'Unit',
    kind: 'choice',
    options: JITTER_UNIT_OPTIONS,
    help: 'Measure timing jitter in quarter-note beats or milliseconds.',
  },
  {
    key: 'spreadBeats',
    label: 'Spread (Q)',
    kind: 'number',
    step: 0.01,
    min: 0,
    max: 0.5,
    suffix: ' Q',
    showWhen: { key: 'unit', equals: 'beats' },
    help: 'Maximum onset offset in quarter notes.',
  },
  {
    key: 'spreadMs',
    label: 'Spread (ms)',
    kind: 'number',
    step: 1,
    min: 0,
    max: 150,
    suffix: ' ms',
    showWhen: { key: 'unit', equals: 'ms' },
    help: 'Maximum onset offset in milliseconds.',
  },
  {
    key: 'timing',
    label: 'Timing',
    kind: 'choice',
    options: JITTER_TIMING_OPTIONS,
    help: 'Offset notes symmetrically around the beat, strictly early, or strictly late.',
  },
  {
    key: 'velocityPct',
    label: 'Velocity',
    kind: 'number',
    step: 1,
    min: 0,
    max: 50,
    suffix: '%',
    help: 'Symmetric percentage jitter applied around each note velocity.',
  },
  {
    key: 'seed',
    label: 'Seed',
    kind: 'number',
    step: 1,
    min: 1,
    max: 999,
    reroll: true,
    help: 'Deterministic seed so the same pattern produces identical humanization.',
  },
];

export const STRUM_MODIFIER_DEFAULTS = {
  direction: 'up' as StrumDirection,
  span: 0,
  skew: 0,
  preserveEnd: true,
};

export const HUMANIZE_MODIFIER_DEFAULTS = {
  unit: 'beats' as JitterUnit,
  spreadBeats: 0,
  spreadMs: 0,
  timing: 'centered' as JitterTiming,
  velocityPct: 0,
  seed: 1,
};

export const STRUM_QUICK_DEFAULTS = {
  ...STRUM_MODIFIER_DEFAULTS,
  scope: 'chords' as StrumScope,
  span: 0.125,
};

export const HUMANIZE_QUICK_DEFAULTS = {
  ...HUMANIZE_MODIFIER_DEFAULTS,
  spreadBeats: 0.03,
  spreadMs: 12,
  velocityPct: 12,
};

export interface StrumOptions {
  direction: StrumDirection;
  span: number;
  skew: number;
  preserveEnd?: boolean;
  scope: StrumScope;
  selectedIds?: ReadonlySet<string>;
}

export interface FingerJitterOptions {
  unit: JitterUnit;
  spreadBeats: number;
  spreadMs: number;
  bpm?: number;
  timing?: JitterTiming;
  velocityPct: number;
  seed: number;
  selectedIds?: ReadonlySet<string>;
}

export type NotePerformResult = { ok: true; packet: DataPacket } | { ok: false; error: string };

interface ExplodedVoice {
  item: NoteItem;
  origIndex: number;
  onsetQ: number;
  durationQ: number;
  pitchMidicents: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function quantizeQuarters(quarters: number): Rational {
  return rationalFromNumber(quarters, MAX_OFFSET_DENOMINATOR);
}

/** Smooth power skew curve mapping `u` in `[0, 1]` to `[0, 1]`. */
export function applyStrumSkew(u: number, skew: number): number {
  if (skew === 0 || u <= 0) {
    return u <= 0 ? 0 : u;
  }
  if (u >= 1) {
    return 1;
  }
  return u ** (2 ** -skew);
}

/** Deterministic Mulberry32 PRNG returning floats in `[0, 1)`. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function allocateUniqueId(base: string, usedIds: Set<string>): string {
  if (!usedIds.has(base)) {
    usedIds.add(base);
    return base;
  }
  let suffix = 1;
  while (usedIds.has(`${base}~${suffix}`)) {
    suffix += 1;
  }
  const candidate = `${base}~${suffix}`;
  usedIds.add(candidate);
  return candidate;
}

function explodeTargetedItem(item: NoteItem, usedIds: Set<string>, idPrefix?: string): NoteItem[] {
  const { pitches } = item.value;
  if (pitches.length <= 1) {
    return [item];
  }
  return pitches.map((pitch, idx) => {
    const baseId = idPrefix ? `${item.id}:${idPrefix}:v${idx}` : `${item.id}:v${idx}`;
    const singlePitch = [pitch];
    return {
      ...item,
      id: allocateUniqueId(baseId, usedIds),
      label: noteLabel(singlePitch, item.value.onset),
      value: {
        ...item.value,
        pitches: singlePitch,
      },
    };
  });
}

function isTargetedNote(item: DataItem, selectedIds?: ReadonlySet<string>): item is NoteItem {
  if (!isNoteItem(item) || item.value.pitches.length === 0) {
    return false;
  }
  return selectedIds === undefined || selectedIds.has(item.id);
}

function validateStrumOptions(options: StrumOptions): string | null {
  if (
    options.direction !== 'up' &&
    options.direction !== 'down' &&
    options.direction !== 'alternate'
  ) {
    return 'Direction must be up, down, or alternate.';
  }
  if (!Number.isFinite(options.span) || options.span < -2 || options.span > 2) {
    return 'Span must be between -2 and 2 quarter notes.';
  }
  if (!Number.isFinite(options.skew) || options.skew < -1 || options.skew > 1) {
    return 'Skew must be between -1 and 1.';
  }
  if (options.scope !== 'chords' && options.scope !== 'group') {
    return 'Scope must be chords or group.';
  }
  return null;
}

function validateJitterOptions(options: FingerJitterOptions): string | null {
  if (options.unit !== 'beats' && options.unit !== 'ms') {
    return 'Unit must be beats or ms.';
  }
  if (
    !Number.isFinite(options.spreadBeats) ||
    options.spreadBeats < 0 ||
    options.spreadBeats > 0.5
  ) {
    return 'Spread in beats must be between 0 and 0.5 quarter notes.';
  }
  if (!Number.isFinite(options.spreadMs) || options.spreadMs < 0 || options.spreadMs > 150) {
    return 'Spread in ms must be between 0 and 150 ms.';
  }
  const bpm = options.bpm ?? DEFAULT_BPM;
  if (!Number.isFinite(bpm) || bpm <= 0) {
    return 'BPM must be a positive number.';
  }
  const timing = options.timing ?? 'centered';
  if (timing !== 'centered' && timing !== 'early' && timing !== 'late') {
    return 'Timing must be centered, early, or late.';
  }
  if (
    !Number.isFinite(options.velocityPct) ||
    options.velocityPct < 0 ||
    options.velocityPct > 50
  ) {
    return 'Velocity jitter must be between 0 and 50%.';
  }
  if (!Number.isSafeInteger(options.seed) || options.seed < 1 || options.seed > 999) {
    return 'Seed must be a whole number from 1 to 999.';
  }
  return null;
}

function buildVoiceRecord(item: NoteItem, origIndex: number): ExplodedVoice {
  const firstPitch = item.value.pitches[0];
  return {
    item,
    origIndex,
    onsetQ: rationalToNumber(item.value.onset.quarterNotes),
    durationQ: rationalToNumber(item.value.duration.quarterNotes),
    pitchMidicents: firstPitch ? pitchToMidicents(firstPitch) : 0,
  };
}

function clusterChords(voices: readonly ExplodedVoice[]): ExplodedVoice[][] {
  if (voices.length === 0) {
    return [];
  }
  const sorted = [...voices].sort((a, b) => a.onsetQ - b.onsetQ || a.origIndex - b.origIndex);
  const groups: ExplodedVoice[][] = [];
  let current: ExplodedVoice[] = [sorted[0]];
  let anchorOnset = sorted[0].onsetQ;
  for (let i = 1; i < sorted.length; i += 1) {
    const voice = sorted[i];
    if (voice.onsetQ - anchorOnset <= CHORD_ONSET_TOLERANCE_Q) {
      current.push(voice);
    } else {
      groups.push(current);
      current = [voice];
      anchorOnset = voice.onsetQ;
    }
  }
  groups.push(current);
  return groups;
}

function applyStrumToGroup(
  group: readonly ExplodedVoice[],
  direction: 'up' | 'down',
  span: number,
  skew: number,
  preserveEnd: boolean
): Map<number, NoteItem> {
  const updates = new Map<number, NoteItem>();
  const n = group.length;
  if (n < 2) {
    return updates;
  }
  const ordered = [...group].sort((a, b) => {
    const diff =
      direction === 'up'
        ? a.pitchMidicents - b.pitchMidicents
        : b.pitchMidicents - a.pitchMidicents;
    return diff !== 0 ? diff : a.origIndex - b.origIndex;
  });

  const anchorOnsetQ = group.reduce((min, v) => Math.min(min, v.onsetQ), group[0].onsetQ);

  for (let i = 0; i < n; i += 1) {
    const voice = ordered[i];
    const u = i / (n - 1);
    const uSkewed = applyStrumSkew(u, skew);
    const offsetQ = span >= 0 ? span * uSkewed : span * (1 - uSkewed);
    const newOnsetQ = Math.max(0, anchorOnsetQ + offsetQ);
    const newDurationQ = preserveEnd
      ? Math.max(MIN_NOTE_QUARTERS, voice.onsetQ + voice.durationQ - newOnsetQ)
      : voice.durationQ;

    const nextValue: NoteEventValue = {
      ...voice.item.value,
      onset: { quarterNotes: quantizeQuarters(newOnsetQ) },
      duration: preserveEnd
        ? { quarterNotes: quantizeQuarters(newDurationQ) }
        : voice.item.value.duration,
    };
    updates.set(voice.origIndex, {
      ...voice.item,
      label: noteLabel(nextValue.pitches, nextValue.onset),
      value: nextValue,
    });
  }
  return updates;
}

/**
 * Strums chords or a selected group of notes across a beat span (`-2..2` Q) with optional skew
 * (`-1..1`), direction (`up` / `down` / `alternate`), and end-time preservation. Multi-pitch
 * `NoteItem`s are exploded into 1-pitch items so each voice moves independently.
 */
export function strumNotes(
  packet: DataPacket,
  options: StrumOptions,
  idPrefix?: string
): NotePerformResult {
  if (packet.kind !== 'events' || packet.domain !== 'note') {
    return { ok: false, error: 'Expected Notes events.' };
  }
  const invalid = validateStrumOptions(options);
  if (invalid !== null) {
    return { ok: false, error: invalid };
  }
  if (options.span === 0) {
    return { ok: true, packet };
  }

  const preserveEnd = options.preserveEnd ?? true;
  const { selectedIds, scope, direction, span, skew } = options;
  const usedIds = new Set(packet.items.map((item) => item.id));

  // Build flat item slots, exploding targeted multi-pitch items in place.
  const explodedItems: DataItem[] = [];
  const targetedVoices: ExplodedVoice[] = [];
  for (const item of packet.items) {
    if (!isTargetedNote(item, selectedIds)) {
      explodedItems.push(item);
      continue;
    }
    const parts = explodeTargetedItem(item, usedIds, idPrefix);
    for (const part of parts) {
      const slotIndex = explodedItems.length;
      explodedItems.push(part);
      targetedVoices.push(buildVoiceRecord(part, slotIndex));
    }
  }

  if (targetedVoices.length < 2) {
    return { ok: true, packet };
  }

  const groups = scope === 'group' ? [targetedVoices] : clusterChords(targetedVoices);
  const allUpdates = new Map<number, NoteItem>();
  let chordIndex = 0;
  for (const group of groups) {
    if (group.length < 2) {
      continue;
    }
    const effectiveDirection: 'up' | 'down' =
      direction === 'alternate' ? (chordIndex % 2 === 0 ? 'up' : 'down') : direction;
    chordIndex += 1;
    const groupUpdates = applyStrumToGroup(group, effectiveDirection, span, skew, preserveEnd);
    for (const [idx, updated] of groupUpdates) {
      allUpdates.set(idx, updated);
    }
  }

  if (allUpdates.size === 0) {
    return { ok: true, packet };
  }

  const nextItems = explodedItems.map((item, idx) => allUpdates.get(idx) ?? item);
  return { ok: true, packet: { ...packet, items: nextItems } };
}

/**
 * Applies deterministic seeded micro-timing and velocity humanization to targeted notes.
 * Multi-pitch `NoteItem`s are exploded into 1-pitch items so each finger jitters independently.
 */
export function fingerJitterNotes(
  packet: DataPacket,
  options: FingerJitterOptions,
  idPrefix?: string
): NotePerformResult {
  if (packet.kind !== 'events' || packet.domain !== 'note') {
    return { ok: false, error: 'Expected Notes events.' };
  }
  const invalid = validateJitterOptions(options);
  if (invalid !== null) {
    return { ok: false, error: invalid };
  }

  const bpm = options.bpm ?? DEFAULT_BPM;
  const timing = options.timing ?? 'centered';
  const spreadQ = options.unit === 'beats' ? options.spreadBeats : (options.spreadMs * bpm) / 60000;

  if (spreadQ === 0 && options.velocityPct === 0) {
    return { ok: true, packet };
  }

  const usedIds = new Set(packet.items.map((item) => item.id));
  const rng = mulberry32(options.seed);
  const nextItems: DataItem[] = [];
  let changed = false;

  for (const item of packet.items) {
    if (!isTargetedNote(item, options.selectedIds)) {
      nextItems.push(item);
      continue;
    }
    const parts = explodeTargetedItem(item, usedIds, idPrefix);
    for (const part of parts) {
      changed = true;
      const rTime = rng();
      const rVel = rng();

      let nextOnset = part.value.onset;
      if (spreadQ > 0) {
        const origOnsetQ = rationalToNumber(part.value.onset.quarterNotes);
        let deltaQ = 0;
        if (timing === 'centered') {
          deltaQ = (rTime * 2 - 1) * spreadQ;
        } else if (timing === 'early') {
          deltaQ = -rTime * spreadQ;
        } else {
          deltaQ = rTime * spreadQ;
        }
        nextOnset = { quarterNotes: quantizeQuarters(Math.max(0, origOnsetQ + deltaQ)) };
      }

      let nextVelocity = part.value.velocity;
      if (options.velocityPct > 0) {
        const factor = 1 + (rVel * 2 - 1) * (options.velocityPct / 100);
        nextVelocity = clamp(part.value.velocity * factor, MIN_VELOCITY, MAX_VELOCITY);
      }

      nextItems.push({
        ...part,
        label: noteLabel(part.value.pitches, nextOnset),
        value: {
          ...part.value,
          onset: nextOnset,
          velocity: nextVelocity,
        },
      });
    }
  }

  return changed ? { ok: true, packet: { ...packet, items: nextItems } } : { ok: true, packet };
}
