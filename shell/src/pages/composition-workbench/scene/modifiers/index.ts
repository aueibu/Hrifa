import { registerBuiltinModifiers } from './builtins';

/** Registers the built-in modifiers once, when this module is first imported. */
const unregisterBuiltins = registerBuiltinModifiers();
if (import.meta.hot) {
  import.meta.hot.dispose(unregisterBuiltins);
}

export {
  FINGER_JITTER_ID,
  HARMONIC_SOLIDIFY_ID,
  HARMONIZE_ID,
  INVERT_ID,
  MELODICIZE_ID,
  REVERSE_ID,
  ROTATE_ID,
  SCALE_TIME_ID,
  SNAP_TO_PITCH_SET_ID,
  STRUM_ID,
  TRANSPOSE_ID,
} from './builtins';
export {
  getModifierDef,
  modifierDefs,
  registerModifier,
  rollSeedInRange,
  withFreshSeeds,
} from './registry';
export type {
  ModifierControl,
  ModifierControlBase,
  ModifierDef,
  ModifierInputKind,
  ModifierRefSlot,
  ModifierRunContext,
  ModifierRunResult,
  ModifierShowWhen,
} from './registry';
export {
  resolveModifierRefs,
  runModifierStack,
  traceModifierStack,
  type ModifierTraceStage,
  type StackProblem,
  type StackResult,
  type StackTraceResult,
} from './stack';
