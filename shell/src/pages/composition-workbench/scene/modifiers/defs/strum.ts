import {
  STRUM_CONTROLS,
  STRUM_LABEL,
  STRUM_MODIFIER_DEFAULTS,
  strumNotes,
  type StrumDirection,
} from '../../../notePerformOps';
import { isNoteItem } from '../../../notesEdits';
import type { ModifierDef, ModifierRunResult } from '../registry';
import { appendProvenance } from './noteHelpers';

export const STRUM_ID = 'strum';

const STRUM_DIRECTIONS: readonly StrumDirection[] = ['up', 'down', 'alternate'];

function validateStrumParams(params: Record<string, unknown>): string | null {
  if (!STRUM_DIRECTIONS.includes(params.direction as StrumDirection)) {
    return 'Direction must be up, down, or alternate.';
  }
  const { span, skew, preserveEnd } = params;
  if (typeof span !== 'number' || !Number.isFinite(span) || span < -2 || span > 2) {
    return 'Span must be between -2 and 2 quarter notes.';
  }
  if (typeof skew !== 'number' || !Number.isFinite(skew) || skew < -1 || skew > 1) {
    return 'Skew must be between -1 and 1.';
  }
  if (typeof preserveEnd !== 'boolean') {
    return 'Preserve end must be true or false.';
  }
  return null;
}

export const strumModifier: ModifierDef = {
  id: STRUM_ID,
  label: STRUM_LABEL,
  input: 'notes',
  output: 'notes',
  refSlots: [],
  controls: STRUM_CONTROLS,
  defaults: () => ({ ...STRUM_MODIFIER_DEFAULTS }),
  validateParams: validateStrumParams,
  run: (input, params, _refs, context): ModifierRunResult => {
    if (input.kind !== 'events' || input.domain !== 'note') {
      return { ok: false, problem: 'Expected Notes events.' };
    }
    const invalid = validateStrumParams(params);
    if (invalid !== null) {
      return { ok: false, problem: invalid };
    }
    if (!input.items.some(isNoteItem)) {
      return { ok: true, packet: input };
    }

    const result = strumNotes(
      input,
      {
        direction: params.direction as StrumDirection,
        span: params.span as number,
        skew: params.skew as number,
        preserveEnd: params.preserveEnd as boolean,
        scope: 'chords',
      },
      context.instanceId
    );
    if (!result.ok) {
      return { ok: false, problem: result.error };
    }
    return {
      ok: true,
      packet: appendProvenance(input, result.packet, context.instanceId, STRUM_ID, params),
    };
  },
};
