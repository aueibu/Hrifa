import type { PitchRingNote } from '../../../components/PitchRing';
import { parseInterval } from '../../../lib/harmonic-field';
import { pitchToMidicents } from '../../../lib/pitch-output/pitch';
import { packet, type DataItem, type DataPacket } from '../model';
import { isNoteItem } from '../notesEdits';
import { pitchGroupToArray, type PitchItemValue } from '../pitch';

export const MIDICENTS_C4 = 6000;
export const DEFAULT_PERIOD_CENTS = 1200;

export interface PitchSetEntry {
  cents: number;
  label: string;
}

export type PitchRingRefMode = 'ji5' | '12' | 'edo' | 'free';

export interface PitchSetPreset {
  id: string;
  label: string;
  text: string;
  entries: readonly PitchSetEntry[];
}

const NOTE_CLASS_BY_LETTER: Readonly<Record<string, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const EDO12_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

const COMMON_JI_RATIOS: readonly { num: number; den: number; label: string }[] = [
  { num: 1, den: 1, label: '1/1' },
  { num: 16, den: 15, label: '16/15' },
  { num: 9, den: 8, label: '9/8' },
  { num: 7, den: 6, label: '7/6' },
  { num: 6, den: 5, label: '6/5' },
  { num: 5, den: 4, label: '5/4' },
  { num: 4, den: 3, label: '4/3' },
  { num: 11, den: 8, label: '11/8' },
  { num: 7, den: 5, label: '7/5' },
  { num: 45, den: 32, label: '45/32' },
  { num: 10, den: 7, label: '10/7' },
  { num: 3, den: 2, label: '3/2' },
  { num: 8, den: 5, label: '8/5' },
  { num: 13, den: 8, label: '13/8' },
  { num: 5, den: 3, label: '5/3' },
  { num: 7, den: 4, label: '7/4' },
  { num: 16, den: 9, label: '16/9' },
  { num: 15, den: 8, label: '15/8' },
];

const COMMON_JI_ENTRIES: readonly PitchSetEntry[] = COMMON_JI_RATIOS.map((r) => ({
  cents: 1200 * Math.log2(r.num / r.den),
  label: r.label,
}));

const JI5_REF_LABELS = new Set([
  '1/1',
  '16/15',
  '9/8',
  '6/5',
  '5/4',
  '4/3',
  '45/32',
  '3/2',
  '8/5',
  '5/3',
  '16/9',
  '15/8',
]);

export const JI5_REFERENCE_ENTRIES: readonly PitchSetEntry[] = COMMON_JI_ENTRIES.filter((entry) =>
  JI5_REF_LABELS.has(entry.label)
);

export const EDO12_REFERENCE_ENTRIES: readonly PitchSetEntry[] = EDO12_NAMES.map((label, i) => ({
  cents: i * 100,
  label,
}));

/** Wraps `cents` into `[0, period)`. */
export function foldCents(cents: number, period = DEFAULT_PERIOD_CENTS): number {
  if (!Number.isFinite(cents)) {
    return 0;
  }
  if (period <= 0) {
    return cents;
  }
  const wrapped = ((cents % period) + period) % period;
  return wrapped >= period - 1e-9 || Math.abs(wrapped) < 1e-9 ? 0 : wrapped;
}

/** Shortest circular distance in cents on a ring of size `period`. */
export function circularDistanceCents(a: number, b: number, period = DEFAULT_PERIOD_CENTS): number {
  const fa = foldCents(a, period);
  const fb = foldCents(b, period);
  const diff = Math.abs(fa - fb);
  return period > 0 ? Math.min(diff, period - diff) : diff;
}

export function formatCentsLabel(cents: number): string {
  const rounded = Math.round(cents);
  return Math.abs(cents - rounded) < 0.05 ? `${rounded}c` : `${cents.toFixed(1)}c`;
}

export function derivePitchLabel(cents: number, period = DEFAULT_PERIOD_CENTS): string {
  const folded = foldCents(cents, period);
  for (const ratio of COMMON_JI_ENTRIES) {
    if (circularDistanceCents(folded, ratio.cents, period) <= 0.2) {
      return ratio.label;
    }
  }
  for (const edoEntry of EDO12_REFERENCE_ENTRIES) {
    if (circularDistanceCents(folded, edoEntry.cents, period) <= 0.2) {
      return edoEntry.label;
    }
  }
  return formatCentsLabel(folded);
}

function dedupeAndSortEntries(
  entries: readonly PitchSetEntry[],
  period = DEFAULT_PERIOD_CENTS,
  tolerance = 0.1
): PitchSetEntry[] {
  const out: PitchSetEntry[] = [];
  for (const entry of entries) {
    const folded = foldCents(entry.cents, period);
    if (out.some((existing) => circularDistanceCents(existing.cents, folded, period) < tolerance)) {
      continue;
    }
    out.push({ cents: folded, label: entry.label });
  }
  return out.sort((a, b) => a.cents - b.cents);
}

/** Reads `list | pitch` packet items as unique, ascending folded pitch-set entries in `[0, period)`. */
export function readPitchSetEntries(
  sourcePacket: DataPacket | null | undefined,
  period = DEFAULT_PERIOD_CENTS
): PitchSetEntry[] {
  if (!sourcePacket || sourcePacket.kind !== 'list' || sourcePacket.domain !== 'pitch') {
    return [];
  }
  const raw: PitchSetEntry[] = [];
  for (const item of sourcePacket.items) {
    const values = pitchGroupToArray(item.value as PitchItemValue).filter((v) =>
      Number.isFinite(v)
    );
    const hasExplicitLabel =
      values.length === 1 && typeof item.label === 'string' && item.label.trim() !== '';
    for (const mc of values) {
      const folded = foldCents(mc - MIDICENTS_C4, period);
      const label = hasExplicitLabel
        ? (item.label as string).trim()
        : derivePitchLabel(folded, period);
      raw.push({ cents: folded, label });
    }
  }
  return dedupeAndSortEntries(raw, period, 0.1);
}

export function formatPitchSetText(entries: readonly PitchSetEntry[]): string {
  return entries.map((entry) => entry.label).join(', ');
}

function parseNoteNameToken(token: string, period: number): PitchSetEntry | null {
  const match = /^([A-Ga-g])([#b♯♭]?)(-?\d+)?$/.exec(token);
  if (!match) {
    return null;
  }
  const letter = match[1].toUpperCase();
  const baseClass = NOTE_CLASS_BY_LETTER[letter];
  if (baseClass === undefined) {
    return null;
  }
  const rawAcc = match[2] ?? '';
  const acc = rawAcc === '♯' ? '#' : rawAcc === '♭' ? 'b' : rawAcc;
  const accOffset = acc === '#' ? 1 : acc === 'b' ? -1 : 0;
  const pc = (((baseClass + accOffset) % 12) + 12) % 12;
  const octaveStr = match[3] ?? '';
  const cents =
    octaveStr !== ''
      ? foldCents((Number(octaveStr) + 1) * 1200 + pc * 100 - MIDICENTS_C4, period)
      : foldCents(pc * 100, period);
  return {
    cents,
    label: `${letter}${acc}${octaveStr}`,
  };
}

/**
 * Parses comma/whitespace/semicolon-separated JI ratios, note names, explicit cents (`386.3c`),
 * plain cents (`< 1200`), or absolute midicents (`>= 1200`).
 */
export function parsePitchSetText(
  text: string,
  period = DEFAULT_PERIOD_CENTS
): { ok: true; entries: PitchSetEntry[] } | { ok: false; error: string } {
  const tokens = text
    .split(/[\s,;]+/)
    .map((token) => token.trim())
    .filter(Boolean);
  if (tokens.length === 0) {
    return { ok: false, error: 'Enter at least one pitch (e.g. 1/1, 5/4, 3/2 or C, E, G).' };
  }

  const parsed: PitchSetEntry[] = [];
  for (const token of tokens) {
    const noteEntry = parseNoteNameToken(token, period);
    if (noteEntry) {
      parsed.push(noteEntry);
      continue;
    }

    const explicitCents = /^(-?\d+(?:\.\d+)?)c$/i.exec(token);
    if (explicitCents) {
      const value = Number(explicitCents[1]);
      if (!Number.isFinite(value)) {
        return { ok: false, error: `Invalid cents value "${token}".` };
      }
      const cents = foldCents(value, period);
      parsed.push({ cents, label: formatCentsLabel(cents) });
      continue;
    }

    if (/^-?\d+(?:\.\d+)?$/.test(token)) {
      const num = Number(token);
      if (!Number.isFinite(num)) {
        return { ok: false, error: `Invalid pitch number "${token}".` };
      }
      if (Math.abs(num) >= DEFAULT_PERIOD_CENTS) {
        const cents = foldCents(num - MIDICENTS_C4, period);
        parsed.push({ cents, label: derivePitchLabel(cents, period) });
      } else {
        const cents = foldCents(num, period);
        parsed.push({ cents, label: formatCentsLabel(cents) });
      }
      continue;
    }

    const intervalNote = parseInterval(token);
    if (intervalNote && Number.isFinite(intervalNote.c)) {
      const cents = foldCents(intervalNote.c, period);
      const label = token.includes(':') ? token.replace(':', '/') : token;
      parsed.push({ cents, label });
      continue;
    }

    return {
      ok: false,
      error: `Unrecognized pitch "${token}". Use ratios (3/2), notes (Eb), cents (386.3c), or midicents (6386.31).`,
    };
  }

  return { ok: true, entries: dedupeAndSortEntries(parsed, period, 0.1) };
}

function makePreset(id: string, label: string, text: string): PitchSetPreset {
  const parsed = parsePitchSetText(text);
  return {
    id,
    label,
    text,
    entries: parsed.ok ? parsed.entries : [],
  };
}

export const PITCH_SET_PRESETS: readonly PitchSetPreset[] = [
  makePreset('ji5', '5-Limit JI Major', '1/1, 9/8, 5/4, 4/3, 3/2, 5/3, 15/8'),
  makePreset('maj12', '12-EDO Major', 'C, D, E, F, G, A, B'),
  makePreset('min12', '12-EDO Minor', 'C, D, Eb, F, G, Ab, Bb'),
  makePreset('sep7', '7-Limit Septimal', '1/1, 7/6, 5/4, 4/3, 3/2, 7/4'),
  makePreset('harm', 'Harmonic 8–16', '1/1, 9/8, 5/4, 11/8, 3/2, 13/8, 7/4, 15/8'),
  makePreset('pent', 'JI Pentatonic', '1/1, 9/8, 5/4, 3/2, 5/3'),
];

/**
 * Builds a valid `list | pitch` `DataPacket` anchored at C4 (6000). When `basePacket` is supplied
 * (updating an existing Pitch Set block), preserves its `encoding`, `role`, `frame`, and metadata
 * so `commitDataBlockEdit` accepts edits on any valid `list | pitch` block.
 */
export function buildPitchSetPacket(
  entries: readonly PitchSetEntry[],
  basePacket?: DataPacket
): DataPacket {
  const sorted = [...entries].sort((a, b) => a.cents - b.cents);
  const items: DataItem[] = sorted.map((entry, index) => ({
    id: `ps-${index + 1}`,
    value: Math.round((MIDICENTS_C4 + entry.cents) * 10000) / 10000,
    label: entry.label,
    provenance: [],
  }));
  if (basePacket) {
    return { ...basePacket, items };
  }
  return packet('list', 'pitch', items, [], undefined, { encoding: 'midicent' });
}

/**
 * Toggles a pitch on the ring: removes an existing entry within `snapToleranceCents`, otherwise
 * adds the new entry (rounding to 2 decimals when clicked freehand on the perimeter) and sorts ascending.
 */
export function togglePitchAtCents(
  entries: readonly PitchSetEntry[],
  cents: number,
  snapToleranceCents = 12,
  label?: string,
  period = DEFAULT_PERIOD_CENTS
): PitchSetEntry[] {
  const targetCents = foldCents(cents, period);
  let bestIdx = -1;
  let bestDist = Number.POSITIVE_INFINITY;
  entries.forEach((entry, index) => {
    const dist = circularDistanceCents(entry.cents, targetCents, period);
    if (dist < snapToleranceCents && dist < bestDist) {
      bestDist = dist;
      bestIdx = index;
    }
  });
  if (bestIdx >= 0) {
    return entries.filter((_, index) => index !== bestIdx);
  }
  const addedCents = label !== undefined ? targetCents : Math.round(targetCents * 100) / 100;
  const addedLabel = label ?? `${Math.round(addedCents)}c`;
  return [...entries, { cents: addedCents, label: addedLabel }].sort((a, b) => a.cents - b.cents);
}

function referenceEntriesForMode(
  refMode: PitchRingRefMode,
  projectEdo: number,
  period: number
): readonly PitchSetEntry[] {
  if (refMode === 'ji5') {
    return JI5_REFERENCE_ENTRIES;
  }
  if (refMode === '12') {
    return EDO12_REFERENCE_ENTRIES;
  }
  if (refMode === 'edo' && projectEdo > 1 && projectEdo <= 24) {
    return Array.from({ length: projectEdo }, (_, i) => ({
      cents: (i * period) / projectEdo,
      label: String(i),
    }));
  }
  return [];
}

/**
 * Combines active pitch-set entries (selected) with hollow reference grid dots for `<PitchRing>`.
 */
export function buildRingDisplayNotes(
  entries: readonly PitchSetEntry[],
  refMode: PitchRingRefMode,
  projectEdo = 12,
  period = DEFAULT_PERIOD_CENTS
): { notes: PitchRingNote[]; selected: ReadonlySet<number> } {
  const refEntries = referenceEntriesForMode(refMode, projectEdo, period);
  const combined: { cents: number; label: string; active: boolean }[] = entries.map((entry) => ({
    cents: foldCents(entry.cents, period),
    label: entry.label,
    active: true,
  }));

  for (const ref of refEntries) {
    const covered = entries.some(
      (entry) => circularDistanceCents(entry.cents, ref.cents, period) < 10
    );
    if (!covered) {
      combined.push({ cents: foldCents(ref.cents, period), label: ref.label, active: false });
    }
  }

  combined.sort((a, b) => a.cents - b.cents || (a.active ? -1 : 1));
  const selected = new Set<number>();
  const notes: PitchRingNote[] = combined.map((item, index) => {
    if (item.active) {
      selected.add(index);
    }
    return {
      cents: item.cents,
      label: item.label,
    };
  });
  return { notes, selected };
}

/**
 * Extracts unique folded cents (within 0.5c) from a Notes `DataPacket`. When `selectedIds` matches
 * at least one note (by item id or provenance sourceItemIds), extracts from those notes only.
 */
export function extractNotePacketCents(
  sourcePacket: DataPacket | null | undefined,
  period = DEFAULT_PERIOD_CENTS,
  selectedIds?: readonly string[]
): number[] {
  if (!sourcePacket || sourcePacket.items.length === 0) {
    return [];
  }
  const noteItems = sourcePacket.items.filter(isNoteItem);
  if (noteItems.length === 0) {
    return [];
  }
  let targetItems = noteItems;
  if (selectedIds && selectedIds.length > 0) {
    const selectedSet = new Set(selectedIds);
    const matched = noteItems.filter(
      (item) =>
        selectedSet.has(item.id) ||
        item.provenance.some((prov) => prov.sourceItemIds.some((srcId) => selectedSet.has(srcId)))
    );
    if (matched.length > 0) {
      targetItems = matched;
    }
  }

  const out: number[] = [];
  for (const item of targetItems) {
    for (const pitch of item.value.pitches) {
      const mc = pitchToMidicents(pitch);
      if (!Number.isFinite(mc)) {
        continue;
      }
      const folded = foldCents(mc - MIDICENTS_C4, period);
      if (!out.some((existing) => circularDistanceCents(existing, folded, period) < 0.5)) {
        out.push(folded);
      }
    }
  }
  return out.sort((a, b) => a - b);
}

export function nearestPitchEntry(
  entries: readonly PitchSetEntry[],
  cents: number,
  period = DEFAULT_PERIOD_CENTS
): PitchSetEntry | null {
  if (entries.length === 0) {
    return null;
  }
  let best = entries[0];
  let bestDist = circularDistanceCents(entries[0].cents, cents, period);
  for (let i = 1; i < entries.length; i += 1) {
    const dist = circularDistanceCents(entries[i].cents, cents, period);
    if (dist < bestDist) {
      bestDist = dist;
      best = entries[i];
    }
  }
  return best;
}

export function matchingPresetIdForEntries(
  entries: readonly PitchSetEntry[],
  period = DEFAULT_PERIOD_CENTS
): string | null {
  if (entries.length === 0) {
    return null;
  }
  for (const preset of PITCH_SET_PRESETS) {
    if (preset.entries.length !== entries.length) {
      continue;
    }
    const same = preset.entries.every((presetEntry, index) => {
      const entry = entries[index];
      return (
        entry !== undefined &&
        circularDistanceCents(presetEntry.cents, entry.cents, period) < 0.25 &&
        presetEntry.label === entry.label
      );
    });
    if (same) {
      return preset.id;
    }
  }
  return null;
}

const EMPTY_RING_SET: ReadonlySet<number> = new Set();

/**
 * Matches sounding pitch-class cents to displayed `<PitchRing>` note indices within `toleranceCents`.
 * Sounding pitches without a matching ring dot are returned as folded `ghosts` cents.
 */
export function matchSoundingRingIndices(
  notes: readonly { cents: number }[],
  soundingCents: readonly number[],
  periodCents = DEFAULT_PERIOD_CENTS,
  toleranceCents = 6
): { sounding: ReadonlySet<number>; ghosts: number[] } {
  if (soundingCents.length === 0 || !Number.isFinite(periodCents) || periodCents <= 0) {
    return { sounding: EMPTY_RING_SET, ghosts: [] };
  }
  const sounding = new Set<number>();
  const ghosts: number[] = [];

  for (const sc of soundingCents) {
    if (!Number.isFinite(sc)) {
      continue;
    }
    const folded = foldCents(sc, periodCents);
    let bestIdx = -1;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < notes.length; i += 1) {
      const dist = circularDistanceCents(notes[i].cents, folded, periodCents);
      if (dist <= toleranceCents && dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      sounding.add(bestIdx);
    } else if (!ghosts.some((g) => circularDistanceCents(g, folded, periodCents) < 0.1)) {
      ghosts.push(folded);
    }
  }

  return { sounding, ghosts };
}
