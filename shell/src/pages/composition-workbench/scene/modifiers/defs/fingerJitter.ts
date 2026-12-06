import {
  HUMANIZE_CONTROLS,
  HUMANIZE_LABEL,
  HUMANIZE_MODIFIER_DEFAULTS,
  fingerJitterNotes,
  type JitterTiming,
  type JitterUnit,
} from '../../../notePerformOps';
import { isNoteItem } from '../../../notesEdits';
import type { ModifierDef, ModifierRunResult } from '../registry';
import { appendProvenance } from './noteHelpers';

export const FINGER_JITTER_ID = 'finger-jitter';

const JITTER_UNITS: readonly JitterUnit[] = ['beats', 'ms'];
const JITTER_TIMINGS: readonly JitterTiming[] = ['centered', 'early', 'late'];

function validateFingerJitterParams(params: Record<string, unknown>): string | null {
  if (!JITTER_UNITS.includes(params.unit as JitterUnit)) {
    return 'Unit must be beats or ms.';
  }
  const { spreadBeats, spreadMs, timing, velocityPct, seed } = params;
  if (
    typeof spreadBeats !== 'number' ||
    !Number.isFinite(spreadBeats) ||
    spreadBeats < 0 ||
    spreadBeats > 0.5
  ) {
    return 'Spread (beats) must be between 0 and 0.5 quarter notes.';
  }
  if (
    typeof spreadMs !== 'number' ||
    !Number.isFinite(spreadMs) ||
    spreadMs < 0 ||
    spreadMs > 150
  ) {
    return 'Spread (ms) must be between 0 and 150 ms.';
  }
  if (!JITTER_TIMINGS.includes(timing as JitterTiming)) {
    return 'Timing must be centered, early, or late.';
  }
  if (
    typeof velocityPct !== 'number' ||
    !Number.isFinite(velocityPct) ||
    velocityPct < 0 ||
    velocityPct > 50
  ) {
    return 'Velocity jitter must be between 0 and 50%.';
  }
  if (!Number.isSafeInteger(seed) || (seed as number) < 1 || (seed as number) > 999) {
    return 'Seed must be a whole number from 1 to 999.';
  }
  return null;
}

export const fingerJitterModifier: ModifierDef = {
  id: FINGER_JITTER_ID,
  label: HUMANIZE_LABEL,
  input: 'notes',
  output: 'notes',
  refSlots: [],
  controls: HUMANIZE_CONTROLS,
  defaults: () => ({ ...HUMANIZE_MODIFIER_DEFAULTS }),
  validateParams: validateFingerJitterParams,
  run: (input, params, _refs, context): ModifierRunResult => {
    if (input.kind !== 'events' || input.domain !== 'note') {
      return { ok: false, problem: 'Expected Notes events.' };
    }
    const invalid = validateFingerJitterParams(params);
    if (invalid !== null) {
      return { ok: false, problem: invalid };
    }
    if (!input.items.some(isNoteItem)) {
      return { ok: true, packet: input };
    }

    const result = fingerJitterNotes(
      input,
      {
        unit: params.unit as JitterUnit,
        spreadBeats: params.spreadBeats as number,
        spreadMs: params.spreadMs as number,
        timing: params.timing as JitterTiming,
        velocityPct: params.velocityPct as number,
        seed: params.seed as number,
      },
      context.instanceId
    );
    if (!result.ok) {
      return { ok: false, problem: result.error };
    }
    return {
      ok: true,
      packet: appendProvenance(input, result.packet, context.instanceId, FINGER_JITTER_ID, params),
    };
  },
};
