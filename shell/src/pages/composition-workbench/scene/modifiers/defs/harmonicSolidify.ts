import type { Monzo } from '../../../../../lib/harmonic-field/types';
import { pitchAddMonzo, pitchToMidicents, type Pitch } from '../../../../../lib/pitch-output/pitch';
import type { DataItem } from '../../../model';
import { rationalToNumber } from '../../../musicalTime';
import { MIN_NOTE_QUARTERS, applyStrumSkew, quantizeQuarters } from '../../../notePerformOps';
import { isNoteItem, noteLabel, type NoteItem } from '../../../notesEdits';
import type { ModifierDef, ModifierRunResult } from '../registry';
import { MAX_MIDICENTS, MIN_MIDICENTS, appendProvenance } from './noteHelpers';

export const HARMONIC_SOLIDIFY_ID = 'harmonic-solidify';

type SolidifyMode = 'overtone' | 'utonal';
const SOLIDIFY_MODES: readonly SolidifyMode[] = ['overtone', 'utonal'];

const MIN_VELOCITY = 0.05;
const MAX_VELOCITY = 1;

function factorIntoMonzo(n: number, sign: 1 | -1, target: Monzo): void {
  let rem = n;
  for (let p = 2; p * p <= rem; p += 1) {
    while (rem % p === 0) {
      const next = (target[p] ?? 0) + sign;
      if (next === 0) {
        delete target[p];
      } else {
        target[p] = next;
      }
      rem /= p;
    }
  }
  if (rem > 1) {
    const next = (target[rem] ?? 0) + sign;
    if (next === 0) {
      delete target[rem];
    } else {
      target[rem] = next;
    }
  }
}

/** Exact prime-exponent monzo for the positive rational `numerator / denominator`. */
function ratioMonzo(numerator: number, denominator: number): Monzo {
  const monzo: Monzo = {};
  factorIntoMonzo(numerator, 1, monzo);
  factorIntoMonzo(denominator, -1, monzo);
  return monzo;
}

function validateSolidifyParams(params: Record<string, unknown>): string | null {
  if (!SOLIDIFY_MODES.includes(params.mode as SolidifyMode)) {
    return 'Mode must be overtone or utonal.';
  }
  const { anchor, count, stride, velocityTaper, strumSpan, strumSkew } = params;
  if (!Number.isSafeInteger(anchor) || (anchor as number) < 1 || (anchor as number) > 16) {
    return 'Anchor harmonic must be a whole number from 1 to 16.';
  }
  if (!Number.isSafeInteger(count) || (count as number) < 2 || (count as number) > 8) {
    return 'Voices must be a whole number from 2 to 8.';
  }
  if (!Number.isSafeInteger(stride) || (stride as number) < 1 || (stride as number) > 4) {
    return 'Stride must be a whole number from 1 to 4.';
  }
  if (
    typeof velocityTaper !== 'number' ||
    !Number.isFinite(velocityTaper) ||
    velocityTaper < 0.4 ||
    velocityTaper > 1
  ) {
    return 'Velocity taper must be between 0.4 and 1.';
  }
  if (
    typeof strumSpan !== 'number' ||
    !Number.isFinite(strumSpan) ||
    strumSpan < -2 ||
    strumSpan > 2
  ) {
    return 'Strum span must be between -2 and 2 quarter notes.';
  }
  if (
    typeof strumSkew !== 'number' ||
    !Number.isFinite(strumSkew) ||
    strumSkew < -1 ||
    strumSkew > 1
  ) {
    return 'Strum skew must be between -1 and 1.';
  }
  return null;
}

function uniqueExtrudedId(baseId: string, usedIds: Set<string>): string {
  if (!usedIds.has(baseId)) {
    usedIds.add(baseId);
    return baseId;
  }
  let suffix = 2;
  while (usedIds.has(`${baseId}_${suffix}`)) {
    suffix += 1;
  }
  const unique = `${baseId}_${suffix}`;
  usedIds.add(unique);
  return unique;
}

function extrudeNoteItem(
  item: NoteItem,
  mode: SolidifyMode,
  anchor: number,
  count: number,
  stride: number,
  velocityTaper: number,
  strumSpan: number,
  strumSkew: number,
  usedIds: Set<string>
): NoteItem[] {
  const { pitches, onset, duration, velocity } = item.value;
  if (pitches.length === 0) {
    return [item];
  }
  const origOnsetQ = rationalToNumber(onset.quarterNotes);
  const origDurationQ = rationalToNumber(duration.quarterNotes);
  const origEndQ = origOnsetQ + origDurationQ;
  const multiPitch = pitches.length > 1;
  const out: NoteItem[] = [];

  for (let pitchIdx = 0; pitchIdx < pitches.length; pitchIdx += 1) {
    const basePitch = pitches[pitchIdx];
    const voices: { voiceIdx: number; pitch: Pitch; velocity: number }[] = [];

    for (let i = 0; i < count; i += 1) {
      const harmonic = anchor + i * stride;
      const derivedPitch =
        i === 0
          ? basePitch
          : pitchAddMonzo(
              basePitch,
              mode === 'overtone' ? ratioMonzo(harmonic, anchor) : ratioMonzo(anchor, harmonic)
            );
      const midicents = pitchToMidicents(derivedPitch);
      if (midicents < MIN_MIDICENTS || midicents > MAX_MIDICENTS) {
        continue;
      }
      const voiceVelocity = Math.min(
        MAX_VELOCITY,
        Math.max(MIN_VELOCITY, velocity * velocityTaper ** i)
      );
      voices.push({ voiceIdx: i, pitch: derivedPitch, velocity: voiceVelocity });
    }

    const totalVoices = voices.length;
    for (let idx = 0; idx < totalVoices; idx += 1) {
      const voice = voices[idx];
      let nextOnset = onset;
      let nextDuration = duration;

      if (strumSpan !== 0 && totalVoices > 1) {
        const u = idx / (totalVoices - 1);
        const uSkewed = applyStrumSkew(u, strumSkew);
        const offsetQ = strumSpan >= 0 ? strumSpan * uSkewed : strumSpan * (1 - uSkewed);
        const nextOnsetQ = Math.max(0, origOnsetQ + offsetQ);
        const nextDurationQ = Math.max(MIN_NOTE_QUARTERS, origEndQ - nextOnsetQ);
        nextOnset = { quarterNotes: quantizeQuarters(nextOnsetQ) };
        nextDuration = { quarterNotes: quantizeQuarters(nextDurationQ) };
      }

      const baseId = multiPitch
        ? `${item.id}:p${pitchIdx}:h${voice.voiceIdx}`
        : `${item.id}:h${voice.voiceIdx}`;
      const id = uniqueExtrudedId(baseId, usedIds);

      const voicePitches = [voice.pitch];
      out.push({
        ...item,
        id,
        label: noteLabel(voicePitches, nextOnset),
        value: {
          ...item.value,
          onset: nextOnset,
          duration: nextDuration,
          pitches: voicePitches,
          velocity: voice.velocity,
        },
      });
    }
  }
  return out;
}

export const harmonicSolidifyModifier: ModifierDef = {
  id: HARMONIC_SOLIDIFY_ID,
  label: 'Harmonic Solidify',
  input: 'notes',
  output: 'notes',
  refSlots: [],
  controls: [
    {
      key: 'mode',
      label: 'Mode',
      kind: 'choice',
      options: [
        { value: 'overtone', label: 'Overtone' },
        { value: 'utonal', label: 'Utonal' },
      ],
      help: 'Stack overtone multiples above the note or utonal subharmonics below it.',
    },
    {
      key: 'anchor',
      label: 'Anchor harmonic',
      kind: 'number',
      step: 1,
      min: 1,
      max: 16,
      help: 'Harmonic partial assigned to the source note (for example 4 produces 4:5:6:7).',
    },
    {
      key: 'count',
      label: 'Voices',
      kind: 'number',
      step: 1,
      min: 2,
      max: 8,
      help: 'Number of harmonic voices to extrude from each note, including the source.',
    },
    {
      key: 'stride',
      label: 'Stride',
      kind: 'number',
      step: 1,
      min: 1,
      max: 4,
      help: 'Step between consecutive harmonics (1 for adjacent partials, 2 for odd-like skips).',
    },
    {
      key: 'velocityTaper',
      label: 'Velocity taper',
      kind: 'number',
      step: 0.05,
      min: 0.4,
      max: 1,
      help: 'Per-voice velocity multiplier for upper or lower extruded harmonics.',
    },
    {
      key: 'strumSpan',
      label: 'Strum span',
      kind: 'number',
      step: 0.05,
      min: -2,
      max: 2,
      suffix: ' Q',
      help: 'Optional roll span across the extruded voices; negative values roll before the beat.',
    },
    {
      key: 'strumSkew',
      label: 'Strum skew',
      kind: 'number',
      step: 0.1,
      min: -1,
      max: 1,
      help: 'Timing curve for the post-extrude strum from -1 to 1 (0 is linear).',
    },
  ],
  defaults: () => ({
    mode: 'overtone',
    anchor: 4,
    count: 3,
    stride: 1,
    velocityTaper: 0.8,
    strumSpan: 0,
    strumSkew: 0,
  }),
  validateParams: validateSolidifyParams,
  run: (input, params, _refs, context): ModifierRunResult => {
    if (input.kind !== 'events' || input.domain !== 'note') {
      return { ok: false, problem: 'Expected Notes events.' };
    }
    const invalid = validateSolidifyParams(params);
    if (invalid !== null) {
      return { ok: false, problem: invalid };
    }
    if (!input.items.some(isNoteItem)) {
      return { ok: true, packet: input };
    }

    const mode = params.mode as SolidifyMode;
    const anchor = params.anchor as number;
    const count = params.count as number;
    const stride = params.stride as number;
    const velocityTaper = params.velocityTaper as number;
    const strumSpan = params.strumSpan as number;
    const strumSkew = params.strumSkew as number;

    const items: DataItem[] = [];
    const usedIds = new Set<string>();
    for (const item of input.items) {
      if (!isNoteItem(item)) {
        usedIds.add(item.id);
        items.push(item);
        continue;
      }
      items.push(
        ...extrudeNoteItem(
          item,
          mode,
          anchor,
          count,
          stride,
          velocityTaper,
          strumSpan,
          strumSkew,
          usedIds
        )
      );
    }

    const extruded = { ...input, items };
    return {
      ok: true,
      packet: appendProvenance(input, extruded, context.instanceId, HARMONIC_SOLIDIFY_ID, params),
    };
  },
};
