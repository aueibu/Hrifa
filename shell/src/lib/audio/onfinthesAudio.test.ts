import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  analyzeCellSquare,
  computeHarmonicBridges,
  computeRhythmicBridges,
  computeTimbralBridges,
  createStarterInventory,
  expandCellPartials,
  type ChamberState,
} from '../onfinthes';
import { createOnfinthesAudio } from './onfinthesAudio';

interface FakeAudioParam {
  value: number;
  minValue: number;
  maxValue: number;
  events: Array<{ kind: string; value: number; time: number }>;
  setValueAtTime(value: number, time: number): void;
  linearRampToValueAtTime(value: number, time: number): void;
  exponentialRampToValueAtTime(value: number, time: number): void;
  setTargetAtTime(value: number, startTime: number, timeConstant: number): void;
  cancelScheduledValues(startTime: number): void;
}

interface FakeOscillator {
  type: OscillatorType;
  frequency: FakeAudioParam;
  detune: FakeAudioParam;
  started: boolean;
  stopped: boolean;
  stopTimes: number[];
  connectedTo: unknown[];
  connect(dest: unknown): void;
  disconnect(): void;
  start(when?: number): void;
  stop(when?: number): void;
  addEventListener(type: string, cb: () => void): void;
}

interface FakeGainNode {
  gain: FakeAudioParam;
  connectedTo: unknown[];
  connect(dest: unknown): void;
  disconnect(): void;
}

function makeFakeParam(initial: number, min = -Infinity, max = Infinity): FakeAudioParam {
  const param: FakeAudioParam = {
    value: initial,
    minValue: min,
    maxValue: max,
    events: [],
    setValueAtTime(value: number, time: number): void {
      param.events.push({ kind: 'set', value, time });
    },
    linearRampToValueAtTime(value: number, time: number): void {
      param.events.push({ kind: 'linearRamp', value, time });
    },
    exponentialRampToValueAtTime(value: number, time: number): void {
      param.events.push({ kind: 'expRamp', value, time });
    },
    setTargetAtTime(value: number, startTime: number): void {
      param.events.push({ kind: 'target', value, time: startTime });
    },
    cancelScheduledValues(startTime: number): void {
      param.events.push({ kind: 'cancel', value: param.value, time: startTime });
    },
  };
  return param;
}

function createFakeAudioContext(opts?: { resumePromise?: Promise<void> }) {
  const oscillators: FakeOscillator[] = [];
  const gains: FakeGainNode[] = [];
  let now = 0;

  const ctx = {
    state: (opts?.resumePromise ? 'suspended' : 'running') as AudioContextState,
    destination: { kind: 'destination' },
    get currentTime(): number {
      return now;
    },
    set currentTime(v: number) {
      now = v;
    },
    async resume(): Promise<void> {
      if (opts?.resumePromise) {
        await opts.resumePromise;
      }
      ctx.state = 'running';
    },
    createOscillator(): FakeOscillator {
      const osc: FakeOscillator = {
        type: 'sine',
        frequency: makeFakeParam(440, 0, 22050),
        detune: makeFakeParam(0, -1200, 1200),
        started: false,
        stopped: false,
        stopTimes: [],
        connectedTo: [],
        connect(dest: unknown): void {
          osc.connectedTo.push(dest);
        },
        disconnect(): void {},
        start(): void {
          osc.started = true;
        },
        stop(when?: number): void {
          osc.stopped = true;
          osc.stopTimes.push(when ?? now);
        },
        addEventListener(): void {},
      };
      oscillators.push(osc);
      return osc;
    },
    createGain(): FakeGainNode {
      const g: FakeGainNode = {
        gain: makeFakeParam(1, 0, 2),
        connectedTo: [],
        connect(dest: unknown): void {
          g.connectedTo.push(dest);
        },
        disconnect(): void {},
      };
      gains.push(g);
      return g;
    },
    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: makeFakeParam(350, 10, 22050),
        Q: makeFakeParam(1, 0.0001, 1000),
        connect(): void {},
        disconnect(): void {},
      };
    },
    createDynamicsCompressor() {
      return {
        threshold: makeFakeParam(-24, -100, 0),
        knee: makeFakeParam(30, 0, 40),
        ratio: makeFakeParam(12, 1, 20),
        attack: makeFakeParam(0.003, 0, 1),
        release: makeFakeParam(0.25, 0, 1),
        connect(): void {},
        disconnect(): void {},
      };
    },
  };

  return {
    ctx: ctx as unknown as AudioContext,
    oscillators,
    gains,
  };
}

const DEFAULT_CHAMBER: ChamberState = {
  droneHz: 220,
  droneRatio: { num: 1, den: 1 },
  droneOn: false,
  temperature: 0.25,
  luminosity: 0.7,
  pulsePerBar: 4,
};

afterEach(() => {
  vi.useRealTimers();
});

describe('onfinthesAudio', () => {
  it('never requests AudioContext on creation or when turning off an idle drone', async () => {
    const getContext = vi.fn(() => createFakeAudioContext().ctx);
    const audio = createOnfinthesAudio({ getContext });
    expect(getContext).not.toHaveBeenCalled();

    await audio.setChamberDrone(DEFAULT_CHAMBER, false);
    audio.stopAudition();
    audio.stopAll();
    expect(getContext).not.toHaveBeenCalled();
    audio.dispose();
  });

  it('starts chamber drone at exact effectiveDroneHz (droneHz * droneRatio) and ramps off cleanly', async () => {
    vi.useFakeTimers();
    const fake = createFakeAudioContext();
    const audio = createOnfinthesAudio({ getContext: () => fake.ctx });

    const chamber: ChamberState = {
      ...DEFAULT_CHAMBER,
      droneHz: 220,
      droneRatio: { num: 5, den: 4 }, // effectiveDroneHz = 275 Hz
      droneOn: true,
    };

    await audio.setChamberDrone(chamber, true, 0.3);
    // 1 LFO + 8 additive partial oscillators = 9 oscillators
    expect(fake.oscillators).toHaveLength(9);
    const fundamentalOsc = fake.oscillators.find((o) => Math.abs(o.frequency.value - 275) < 0.01);
    expect(fundamentalOsc).toBeDefined();
    expect(fake.oscillators.some((o) => Math.abs(o.frequency.value - 550) < 0.01)).toBe(true);
    expect(fake.oscillators.some((o) => Math.abs(o.frequency.value - 137.5) < 0.01)).toBe(true);

    await audio.setChamberDrone(chamber, false);
    const rampedToZero = fake.gains.some((g) =>
      g.gain.events.some((ev) => ev.kind === 'linearRamp' && ev.value === 0)
    );
    expect(rampedToZero).toBe(true);

    vi.advanceTimersByTime(150);
    expect(fake.oscillators.every((o) => o.stopped)).toBe(true);
    audio.dispose();
  });

  it('schedules one oscillator per expanded partial without a 1.0 gain spike', async () => {
    const fake = createFakeAudioContext();
    const audio = createOnfinthesAudio({ getContext: () => fake.ctx });
    const starter = createStarterInventory()[0];
    const partials = expandCellPartials(starter);

    await audio.auditionCell(starter, DEFAULT_CHAMBER, { durationSec: 1.5 });
    expect(fake.oscillators).toHaveLength(partials.length);
    for (const p of partials) {
      expect(fake.oscillators.some((o) => Math.abs(o.frequency.value - p.hz) < 0.01)).toBe(true);
    }

    // Index 0 gain is masterGain; remaining gains belong to scheduled partial voices.
    const voiceGains = fake.gains.slice(1);
    expect(voiceGains).toHaveLength(partials.length);
    for (const g of voiceGains) {
      expect(g.gain.value).toBeCloseTo(0.0001, 5);
      expect(g.gain.events.length).toBeGreaterThanOrEqual(4);
      expect(g.gain.events[0].value).toBeCloseTo(0.0001, 5);
      expect(g.gain.events.some((ev) => ev.value >= 0.99)).toBe(false);
    }

    // Panic stop anchors below peak without spiking to 1.0.
    audio.stopAudition();
    for (const g of voiceGains) {
      expect(g.gain.events.some((ev) => ev.value >= 0.99)).toBe(false);
    }
    audio.dispose();
  });

  it('handles harmonic, timbral (including pure/line-spectrum), and rhythmic bridges', async () => {
    const fake = createFakeAudioContext();
    const audio = createOnfinthesAudio({ getContext: () => fake.ctx });
    const starter = createStarterInventory()[0];
    const analysis = analyzeCellSquare(starter, DEFAULT_CHAMBER, 2, null);

    const hBridge = computeHarmonicBridges(starter, DEFAULT_CHAMBER, analysis)[0];
    await audio.auditionBridge(starter, hBridge, DEFAULT_CHAMBER);
    const countAfterHarmonic = fake.oscillators.length;
    expect(countAfterHarmonic).toBeGreaterThan(0);

    const tBridges = computeTimbralBridges(starter, DEFAULT_CHAMBER, analysis);
    const lineSpecBridge = tBridges.find((b) => b.kind === 'line-spectrum') ?? tBridges[0];
    await audio.auditionBridge(starter, lineSpecBridge, DEFAULT_CHAMBER);
    expect(fake.oscillators.length).toBeGreaterThan(countAfterHarmonic);
    const countAfterTimbral = fake.oscillators.length;

    const rBridge = computeRhythmicBridges(starter, DEFAULT_CHAMBER, analysis)[0];
    await audio.auditionBridge(starter, rBridge, DEFAULT_CHAMBER);
    const twoBarAttacks = rBridge.targetCell.pulse.length * 2;
    const expectedRhythmicOscs = twoBarAttacks * expandCellPartials(rBridge.targetCell).length;
    expect(fake.oscillators.length - countAfterTimbral).toBe(expectedRhythmicOscs);
    audio.dispose();
  });

  it('advances walk sequence through all steps and fires onStep and onEnd', async () => {
    vi.useFakeTimers();
    const fake = createFakeAudioContext();
    const audio = createOnfinthesAudio({ getContext: () => fake.ctx });
    const inv = createStarterInventory();

    const visitedSteps: number[] = [];
    const onEnd = vi.fn();

    await audio.playWalkSequence(
      [
        { cell: inv[0], durationSec: 1.0 },
        { cell: inv[1], durationSec: 1.0 },
      ],
      DEFAULT_CHAMBER,
      (idx) => visitedSteps.push(idx),
      onEnd
    );

    expect(visitedSteps).toEqual([0]);
    expect(onEnd).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    expect(visitedSteps).toEqual([0, 1]);
    expect(onEnd).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    expect(onEnd).toHaveBeenCalledTimes(1);
    audio.dispose();
  });

  it('cancels pending playback and prevents oscillators when stopAll() runs during ac.resume()', async () => {
    let resolveResume: () => void = () => {};
    const resumePromise = new Promise<void>((resolve) => {
      resolveResume = resolve;
    });
    const fake = createFakeAudioContext({ resumePromise });
    const audio = createOnfinthesAudio({ getContext: () => fake.ctx });
    const starter = createStarterInventory()[0];

    const pendingCell = audio.auditionCell(starter, DEFAULT_CHAMBER);
    const pendingDrone = audio.setChamberDrone({ ...DEFAULT_CHAMBER, droneOn: true }, true);

    audio.stopAll();
    resolveResume();
    await pendingCell;
    await pendingDrone;

    expect(fake.oscillators).toHaveLength(0);
    audio.dispose();
  });

  it('cancels timers and stops all oscillators on stopAll()', async () => {
    vi.useFakeTimers();
    const fake = createFakeAudioContext();
    const audio = createOnfinthesAudio({ getContext: () => fake.ctx });
    const inv = createStarterInventory();

    await audio.setChamberDrone({ ...DEFAULT_CHAMBER, droneOn: true }, true);
    const visitedSteps: number[] = [];
    const onEnd = vi.fn();

    await audio.playWalkSequence(
      [
        { cell: inv[0], durationSec: 1.0 },
        { cell: inv[1], durationSec: 1.0 },
      ],
      DEFAULT_CHAMBER,
      (idx) => visitedSteps.push(idx),
      onEnd
    );

    expect(visitedSteps).toEqual([0]);
    audio.stopAll();
    expect(fake.oscillators.every((o) => o.stopped)).toBe(true);

    vi.advanceTimersByTime(3000);
    expect(visitedSteps).toEqual([0]);
    expect(onEnd).not.toHaveBeenCalled();
    audio.dispose();
  });
});
