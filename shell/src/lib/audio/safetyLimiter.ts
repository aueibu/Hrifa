import { SAFETY_LIMITER_CEILING_DB, SAFETY_LIMITER_PROCESSOR } from './dsp/safetyLimiterDsp';
import { safeRampParam } from './safeParam';
import {
  connectWorkletToDestination,
  createWorkletNode,
  ensureWorkletModule,
  isWorkletModuleLoaded,
  resolveRawAudioContext,
  supportsAudioWorklet,
  type WorkletHostDeps,
  type WorkletNodeLike,
} from './workletHost';
import safetyLimiterUrl from './worklets/safetyLimiter.worklet.ts?worker&url';

type ToneModule = typeof import('tone');

const WORKLET_CROSSFADE_SECONDS = 0.012;

export const SAFETY_LIMITER_WORKLET_SPEC = {
  moduleKey: 'safety-limiter',
  processorName: SAFETY_LIMITER_PROCESSOR,
  url: safetyLimiterUrl,
} as const;

export interface SafetyLimiterInstance {
  readonly input: unknown;
  readonly output: unknown;
  readonly ready: Promise<boolean>;
  dispose(): void;
}

function connectNodes(tone: ToneModule, from: unknown, to: unknown): void {
  const toneConnect = (tone as unknown as { connect?: (a: unknown, b: unknown) => void }).connect;
  if (typeof toneConnect === 'function') {
    toneConnect(from, to);
    return;
  }
  const src = from as { connect?: (dest: unknown) => void } | undefined;
  src?.connect?.(to);
}

/**
 * Creates a synchronous master safety limiter (`-0.3 dBFS`, 0 ms attack, NaN/Inf sanitizer).
 * Routes immediately through a synchronous `Tone.Limiter(-0.3)` fallback branch so audio is
 * limited from sample 0, then crossfades over 12 ms to the AudioWorklet once registered.
 */
export function createSafetyLimiterSync(
  tone: ToneModule,
  hostDeps?: WorkletHostDeps,
  onWorkletError?: (message: string, detail?: string) => void
): SafetyLimiterInstance {
  const input = new tone.Gain(1);
  const output = new tone.Gain(1);
  const rawCtx = resolveRawAudioContext(tone);
  const hasHostDeps = Boolean(hostDeps?.addModule || hostDeps?.createNode);
  const canUseWorklet = Boolean(rawCtx && (hasHostDeps || supportsAudioWorklet(rawCtx)));

  let disposed = false;
  let workletNode: WorkletNodeLike | null = null;

  // Fast path: module already registered on this context (e.g., offline bounce preloaded worklets).
  // Engage the AudioWorklet synchronously at t = 0 with zero fallback crossfade.
  if (
    canUseWorklet &&
    rawCtx &&
    isWorkletModuleLoaded(rawCtx, SAFETY_LIMITER_WORKLET_SPEC.moduleKey)
  ) {
    try {
      const node = createWorkletNode(
        rawCtx,
        SAFETY_LIMITER_WORKLET_SPEC.processorName,
        {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [2],
        },
        onWorkletError,
        hostDeps
      );
      workletNode = node;
      connectNodes(tone, input, node);
      connectWorkletToDestination(node, output, tone);
      return {
        input,
        output,
        ready: Promise.resolve(true),
        dispose() {
          if (disposed) {
            return;
          }
          disposed = true;
          if (workletNode) {
            try {
              workletNode.disconnect();
            } catch {
              // Ignore disconnect errors on already-detached nodes.
            }
            workletNode = null;
          }
          input.dispose();
          output.dispose();
        },
      };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      onWorkletError?.('Failed to instantiate master safety limiter worklet', detail);
    }
  }

  const fallbackGain = new tone.Gain(1);
  const workletGain = new tone.Gain(0);

  const limiterCtor = (
    tone as unknown as {
      Limiter?: new (threshold: number) => { dispose?: () => void };
    }
  ).Limiter;
  const fallbackLimiter =
    typeof limiterCtor === 'function' ? new limiterCtor(SAFETY_LIMITER_CEILING_DB) : null;

  if (fallbackLimiter) {
    connectNodes(tone, input, fallbackLimiter);
    connectNodes(tone, fallbackLimiter, fallbackGain);
  } else {
    connectNodes(tone, input, fallbackGain);
  }
  connectNodes(tone, fallbackGain, output);
  connectNodes(tone, workletGain, output);

  const isOfflineCtx =
    typeof OfflineAudioContext === 'function' && rawCtx instanceof OfflineAudioContext;
  const crossfadeSeconds = isOfflineCtx ? 0 : WORKLET_CROSSFADE_SECONDS;

  let ready: Promise<boolean>;
  if (canUseWorklet && rawCtx) {
    ready = ensureWorkletModule(
      rawCtx,
      SAFETY_LIMITER_WORKLET_SPEC.moduleKey,
      SAFETY_LIMITER_WORKLET_SPEC.url,
      hostDeps
    )
      .then(() => {
        if (disposed) {
          return false;
        }
        const node = createWorkletNode(
          rawCtx,
          SAFETY_LIMITER_WORKLET_SPEC.processorName,
          {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [2],
          },
          onWorkletError,
          hostDeps
        );
        if (disposed) {
          try {
            node.disconnect();
          } catch {
            // Ignore disconnect errors on already-detached nodes.
          }
          return false;
        }
        workletNode = node;
        connectNodes(tone, input, node);
        connectWorkletToDestination(node, workletGain, tone);
        safeRampParam(workletGain.gain, 1, {
          rampSeconds: crossfadeSeconds,
          min: 0,
          max: 1,
          fallback: 1,
        });
        safeRampParam(fallbackGain.gain, 0, {
          rampSeconds: crossfadeSeconds,
          min: 0,
          max: 1,
          fallback: 0,
        });
        return true;
      })
      .catch((error) => {
        if (!disposed) {
          const detail = error instanceof Error ? error.message : String(error);
          onWorkletError?.('Failed to load master safety limiter worklet', detail);
        }
        return false;
      });
  } else {
    ready = Promise.resolve(false);
  }

  return {
    input,
    output,
    ready,
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      if (workletNode) {
        try {
          workletNode.disconnect();
        } catch {
          // Ignore disconnect errors on already-detached nodes.
        }
        workletNode = null;
      }
      try {
        fallbackLimiter?.dispose?.();
      } catch {
        // Ignore dispose errors on fallback limiter.
      }
      input.dispose();
      output.dispose();
      fallbackGain.dispose();
      workletGain.dispose();
    },
  };
}
