import { describe, expect, it, vi } from 'vitest';
import { SAFETY_LIMITER_CEILING_DB } from './dsp/safetyLimiterDsp';
import { createSafetyLimiterSync, SAFETY_LIMITER_WORKLET_SPEC } from './safetyLimiter';
import {
  ensureWorkletModule,
  resetWorkletRegistrations,
  type WorkletHostDeps,
  type WorkletNodeLike,
} from './workletHost';

function createMockTone(withWorklet = true) {
  const gains: MockGain[] = [];
  const limiters: MockLimiter[] = [];

  class MockParam {
    value: number;
    rampCalls: Array<{ value: number; time: number }> = [];
    constructor(v: number) {
      this.value = v;
    }
    setValueAtTime(v: number) {
      this.value = v;
    }
    linearRampToValueAtTime(v: number, t: number) {
      this.value = v;
      this.rampCalls.push({ value: v, time: t });
    }
    cancelScheduledValues() {}
  }

  class MockGain {
    gain: MockParam;
    connected: unknown[] = [];
    disposed = false;
    constructor(v = 1) {
      this.gain = new MockParam(v);
      gains.push(this);
    }
    connect(dest: unknown) {
      this.connected.push(dest);
      return dest;
    }
    disconnect() {}
    dispose() {
      this.disposed = true;
    }
  }

  class MockLimiter {
    connected: unknown[] = [];
    disposed = false;
    constructor(public threshold: number) {
      limiters.push(this);
    }
    connect(dest: unknown) {
      this.connected.push(dest);
      return dest;
    }
    dispose() {
      this.disposed = true;
    }
  }

  const rawCtx = {
    currentTime: 0,
    sampleRate: 48000,
    ...(withWorklet
      ? {
          audioWorklet: {
            addModule: vi.fn(async () => {}),
          },
        }
      : {}),
  };

  return {
    rawCtx,
    gains,
    limiters,
    tone: {
      Gain: MockGain,
      Limiter: MockLimiter,
      getContext: () => ({ rawContext: rawCtx }),
      connect: (a: { connect?: (b: unknown) => void }, b: unknown) => {
        a?.connect?.(b);
      },
    } as unknown as typeof import('tone'),
  };
}

function createMockWorkletDeps() {
  const createdNodes: Array<
    WorkletNodeLike & {
      disconnected: boolean;
      connected: unknown[];
      triggerError: () => void;
    }
  > = [];

  const deps: WorkletHostDeps = {
    createNode: () => {
      const node: WorkletNodeLike & {
        disconnected: boolean;
        connected: unknown[];
        triggerError: () => void;
      } = {
        port: {
          postMessage: vi.fn(),
          onmessage: null,
        },
        connect: vi.fn((dest: unknown) => {
          node.connected.push(dest);
        }),
        disconnect: vi.fn(() => {
          node.disconnected = true;
        }),
        onprocessorerror: null,
        disconnected: false,
        connected: [],
        triggerError: () => {
          node.onprocessorerror?.(new Event('processorerror'));
        },
      };
      createdNodes.push(node);
      return node;
    },
  };

  return { deps, createdNodes };
}

describe('safetyLimiter host wrapper', () => {
  it('registers worklet and crossfades from synchronous fallback limiter when AudioWorklet is supported', async () => {
    const { tone, rawCtx, gains, limiters } = createMockTone(true);
    resetWorkletRegistrations(rawCtx as unknown as BaseAudioContext);
    const { deps, createdNodes } = createMockWorkletDeps();

    const limiter = createSafetyLimiterSync(tone, deps);
    // Gains order: input, output, fallbackGain(1), workletGain(0)
    const fallbackGain = gains[2];
    const workletGain = gains[3];

    expect(limiters).toHaveLength(1);
    expect(limiters[0].threshold).toBe(SAFETY_LIMITER_CEILING_DB);
    expect(fallbackGain.gain.value).toBe(1);
    expect(workletGain.gain.value).toBe(0);

    const loaded = await limiter.ready;
    expect(loaded).toBe(true);
    expect(rawCtx.audioWorklet?.addModule).toHaveBeenCalledWith(SAFETY_LIMITER_WORKLET_SPEC.url);
    expect(createdNodes).toHaveLength(1);
    expect(createdNodes[0].connected).toContain(workletGain);
    expect(workletGain.gain.rampCalls).toContainEqual({ value: 1, time: 0.012 });
    expect(fallbackGain.gain.rampCalls).toContainEqual({ value: 0, time: 0.012 });

    limiter.dispose();
    expect(createdNodes[0].disconnected).toBe(true);
    expect(limiters[0].disposed).toBe(true);
    expect(gains.every((g) => g.disposed)).toBe(true);
  });

  it('stays on synchronous fallback branch when AudioWorklet is unsupported', async () => {
    const { tone, gains, limiters } = createMockTone(false);
    const limiter = createSafetyLimiterSync(tone);

    const loaded = await limiter.ready;
    expect(loaded).toBe(false);
    expect(limiters).toHaveLength(1);
    expect(limiters[0].threshold).toBe(SAFETY_LIMITER_CEILING_DB);
    expect(gains[2].gain.value).toBe(1);
    expect(gains[3].gain.value).toBe(0);

    limiter.dispose();
    expect(limiters[0].disposed).toBe(true);
  });

  it('cancels pending worklet mount when disposed before registration resolves', async () => {
    const { tone, rawCtx, gains, limiters } = createMockTone(true);
    resetWorkletRegistrations(rawCtx as unknown as BaseAudioContext);

    let resolveAddModule!: () => void;
    const addModulePromise = new Promise<void>((resolve) => {
      resolveAddModule = resolve;
    });
    const { deps, createdNodes } = createMockWorkletDeps();
    deps.addModule = vi.fn(() => addModulePromise);

    const limiter = createSafetyLimiterSync(tone, deps);
    limiter.dispose();

    resolveAddModule();
    const loaded = await limiter.ready;

    expect(loaded).toBe(false);
    expect(createdNodes).toHaveLength(0);
    expect(limiters[0].disposed).toBe(true);
    expect(gains.every((g) => g.disposed)).toBe(true);
  });

  it('reports worklet load errors and remains safely on fallback branch', async () => {
    const { tone, rawCtx, gains } = createMockTone(true);
    resetWorkletRegistrations(rawCtx as unknown as BaseAudioContext);
    const onError = vi.fn();
    const deps: WorkletHostDeps = {
      addModule: vi.fn(async () => {
        throw new Error('worklet boom');
      }),
      createNode: vi.fn(),
    };

    const limiter = createSafetyLimiterSync(tone, deps, onError);
    const loaded = await limiter.ready;

    expect(loaded).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][1]).toContain('worklet boom');
    expect(gains[2].gain.value).toBe(1);
    expect(gains[3].gain.value).toBe(0);

    limiter.dispose();
  });

  it('engages worklet synchronously with zero fallback crossfade when module is preloaded (offline bounce)', async () => {
    const { tone, rawCtx, gains, limiters } = createMockTone(true);
    resetWorkletRegistrations(rawCtx as unknown as BaseAudioContext);
    const { deps, createdNodes } = createMockWorkletDeps();

    await ensureWorkletModule(
      rawCtx as unknown as BaseAudioContext,
      SAFETY_LIMITER_WORKLET_SPEC.moduleKey,
      SAFETY_LIMITER_WORKLET_SPEC.url,
      deps
    );

    const limiter = createSafetyLimiterSync(tone, deps);
    // Synchronously active: only input & output gains, no fallback Tone.Limiter, worklet wired immediately.
    expect(limiters).toHaveLength(0);
    expect(gains).toHaveLength(2);
    expect(createdNodes).toHaveLength(1);
    expect(gains[0].connected).toContain(createdNodes[0]);
    expect(createdNodes[0].connected).toContain(gains[1]);

    expect(await limiter.ready).toBe(true);
    limiter.dispose();
    expect(createdNodes[0].disconnected).toBe(true);
    expect(gains.every((g) => g.disposed)).toBe(true);
  });
});
