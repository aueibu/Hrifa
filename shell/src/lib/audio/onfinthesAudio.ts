import {
  DRONE_TOLERANCE_CENTS,
  PIVOT_TOLERANCE_CENTS,
  SPECTRA,
  centsDistAbs,
  effectiveDroneHz,
  expandCellPartials,
  pulseToOnsets,
  type Bridge,
  type Cell,
  type ChamberState,
  type ExpandedPartial,
} from '../onfinthes';
import { sharedAudioContextHost } from './contextHost';
import { clampAudioNumber, safeRampParam } from './safeParam';

export interface AudioContextHostLike {
  getContext(): AudioContext | Promise<AudioContext>;
}

export interface OnfinthesAudioOptions {
  host?: AudioContextHostLike;
  getContext?: () => AudioContext | Promise<AudioContext>;
}

export interface WalkPlaybackStep {
  cell: Cell;
  durationSec: number;
  pivotHz?: readonly number[];
}

export interface OnfinthesAudioController {
  setChamberDrone(chamber: ChamberState, on: boolean, gain?: number): Promise<void>;
  auditionCell(cell: Cell, chamber: ChamberState, opts?: { durationSec?: number }): Promise<void>;
  auditionBridge(sourceCell: Cell, bridge: Bridge, chamber: ChamberState): Promise<void>;
  playWalkSequence(
    steps: readonly WalkPlaybackStep[],
    chamber: ChamberState,
    onStep?: (stepIdx: number) => void,
    onEnd?: () => void
  ): Promise<void>;
  stopWalk(): void;
  stopAudition(): void;
  stopAll(): void;
  dispose(): void;
}

interface DronePartialSpec {
  kind: 'over' | 'under';
  mult: number;
  baseAmp: number;
}

const DRONE_PARTIALS: readonly DronePartialSpec[] = [
  { kind: 'over', mult: 1, baseAmp: 0.42 },
  { kind: 'over', mult: 2, baseAmp: 0.24 },
  { kind: 'over', mult: 3, baseAmp: 0.16 },
  { kind: 'over', mult: 4, baseAmp: 0.11 },
  { kind: 'over', mult: 5, baseAmp: 0.075 },
  { kind: 'over', mult: 6, baseAmp: 0.05 },
  { kind: 'under', mult: 0.5, baseAmp: 0.28 },
  { kind: 'under', mult: 1 / 3, baseAmp: 0.14 },
];

interface DroneOscItem {
  osc: OscillatorNode;
  gain: GainNode;
  spec: DronePartialSpec;
  detuneSign: number;
}

interface DroneGraph {
  outGain: GainNode;
  filter: BiquadFilterNode;
  lfo: OscillatorNode;
  lfoDepth: GainNode;
  lfoModGain: GainNode;
  oscBank: DroneOscItem[];
}

interface ActiveVoiceNode {
  osc: OscillatorNode;
  gain: GainNode;
  peak: number;
}

function isNearAnyHz(hz: number, list: readonly number[], tolCents: number): boolean {
  for (let i = 0; i < list.length; i += 1) {
    const ref = list[i];
    if (ref > 0 && centsDistAbs(hz, ref) <= tolCents) {
      return true;
    }
  }
  return false;
}

function droneModeFreqs(droneHz: number): number[] {
  const out: number[] = [];
  for (let m = 1; m <= 8; m += 1) {
    out.push(droneHz * m);
  }
  for (let m = 2; m <= 4; m += 1) {
    out.push(droneHz / m);
  }
  return out;
}

function cancelParam(param: AudioParam, now: number): void {
  try {
    param.cancelScheduledValues(now);
  } catch {
    // Ignore parameter cancellation errors on minimal hosts.
  }
}

function stopAndDisconnectNode(node: {
  stop?: (when?: number) => void;
  disconnect?: () => void;
}): void {
  try {
    node.stop?.();
  } catch {
    // Ignore already-stopped nodes.
  }
  try {
    node.disconnect?.();
  } catch {
    // Ignore already-disconnected nodes.
  }
}

export function createOnfinthesAudio(opts: OnfinthesAudioOptions = {}): OnfinthesAudioController {
  let disposed = false;
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let masterLimiter: DynamicsCompressorNode | null = null;
  let droneGraph: DroneGraph | null = null;
  let droneCleanupTimer: ReturnType<typeof setTimeout> | null = null;
  let walkTimer: ReturnType<typeof setTimeout> | null = null;
  let droneGen = 0;
  let auditionGen = 0;

  const activeVoices = new Set<ActiveVoiceNode>();

  const resolveContextFn = (): (() => AudioContext | Promise<AudioContext>) => {
    if (opts.getContext) {
      return opts.getContext;
    }
    if (opts.host) {
      const host = opts.host;
      return () => host.getContext();
    }
    return () => sharedAudioContextHost.getContext();
  };

  const ensureMasterChain = async (): Promise<{ ac: AudioContext; dest: GainNode } | null> => {
    if (disposed) {
      return null;
    }
    const ac = await resolveContextFn()();
    if (disposed) {
      return null;
    }
    if (ac.state === 'suspended' && typeof ac.resume === 'function') {
      await ac.resume();
      if (disposed) {
        return null;
      }
    }
    if (ctx !== ac || !masterGain || !masterLimiter) {
      ctx = ac;
      masterLimiter = ac.createDynamicsCompressor();
      safeRampParam(masterLimiter.threshold, -8, { rampSeconds: 0 });
      safeRampParam(masterLimiter.knee, 14, { rampSeconds: 0 });
      safeRampParam(masterLimiter.ratio, 6, { rampSeconds: 0 });
      safeRampParam(masterLimiter.attack, 0.005, { rampSeconds: 0 });
      safeRampParam(masterLimiter.release, 0.14, { rampSeconds: 0 });

      masterGain = ac.createGain();
      safeRampParam(masterGain.gain, 0.85, { rampSeconds: 0, min: 0, max: 1 });

      masterGain.connect(masterLimiter);
      masterLimiter.connect(ac.destination);
    }
    return { ac, dest: masterGain };
  };

  const clearDroneCleanupTimer = (): void => {
    if (droneCleanupTimer !== null) {
      clearTimeout(droneCleanupTimer);
      droneCleanupTimer = null;
    }
  };

  const teardownDroneNow = (graph: DroneGraph): void => {
    for (const item of graph.oscBank) {
      stopAndDisconnectNode(item.osc);
      stopAndDisconnectNode(item.gain);
    }
    stopAndDisconnectNode(graph.lfo);
    stopAndDisconnectNode(graph.lfoDepth);
    stopAndDisconnectNode(graph.lfoModGain);
    stopAndDisconnectNode(graph.filter);
    stopAndDisconnectNode(graph.outGain);
  };

  const buildDroneGraph = (ac: AudioContext, dest: GainNode, f0: number): DroneGraph => {
    const outGain = ac.createGain();
    safeRampParam(outGain.gain, 0.0001, { rampSeconds: 0, min: 0, max: 1 });

    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    safeRampParam(filter.frequency, 1600, { rampSeconds: 0, min: 40, max: 18000 });
    safeRampParam(filter.Q, 0.7, { rampSeconds: 0, min: 0.1, max: 20 });

    const lfo = ac.createOscillator();
    lfo.type = 'sine';
    safeRampParam(lfo.frequency, 0.4, { rampSeconds: 0, min: 0.05, max: 12 });

    const lfoDepth = ac.createGain();
    safeRampParam(lfoDepth.gain, 0.08, { rampSeconds: 0, min: 0, max: 0.5 });

    const lfoModGain = ac.createGain();
    safeRampParam(lfoModGain.gain, 0.92, { rampSeconds: 0, min: 0, max: 1.5 });

    lfo.connect(lfoDepth);
    lfoDepth.connect(lfoModGain.gain);

    const oscBank: DroneOscItem[] = DRONE_PARTIALS.map((spec, idx) => {
      const osc = ac.createOscillator();
      osc.type = 'sine';
      const initFreq = clampAudioNumber(f0 * spec.mult, 20, 14000, f0);
      safeRampParam(osc.frequency, initFreq, { rampSeconds: 0, min: 20, max: 14000 });

      const gain = ac.createGain();
      safeRampParam(gain.gain, spec.baseAmp * 0.45, { rampSeconds: 0, min: 0, max: 1 });

      osc.connect(gain);
      gain.connect(filter);
      osc.start();
      return {
        osc,
        gain,
        spec,
        detuneSign: idx % 2 === 0 ? 1 : -1,
      };
    });

    filter.connect(lfoModGain);
    lfoModGain.connect(outGain);
    outGain.connect(dest);
    lfo.start();

    return { outGain, filter, lfo, lfoDepth, lfoModGain, oscBank };
  };

  const rampOffDrone = (): void => {
    clearDroneCleanupTimer();
    const graph = droneGraph;
    if (!graph) {
      return;
    }
    droneGraph = null;
    const now = ctx ? ctx.currentTime : 0;
    cancelParam(graph.outGain.gain, now);
    safeRampParam(graph.outGain.gain, 0, {
      atAudioTime: now + 0.06,
      rampSeconds: 0.06,
      min: 0,
      max: 1,
    });
    droneCleanupTimer = setTimeout(() => {
      droneCleanupTimer = null;
      teardownDroneNow(graph);
    }, 120);
  };

  const stopAuditionVoices = (): void => {
    if (activeVoices.size === 0) {
      return;
    }
    const now = ctx ? ctx.currentTime : 0;
    for (const item of activeVoices) {
      const gainParam = item.gain.gain as AudioParam & {
        cancelAndHoldAtTime?: (cancelTime: number) => AudioParam;
      };
      let anchored = false;
      if (typeof gainParam.cancelAndHoldAtTime === 'function') {
        try {
          gainParam.cancelAndHoldAtTime(now);
          anchored = true;
        } catch {
          anchored = false;
        }
      }
      if (!anchored) {
        cancelParam(item.gain.gain, now);
        const currentVal = clampAudioNumber(item.gain.gain.value, 0.0001, item.peak, item.peak);
        try {
          item.gain.gain.setValueAtTime(currentVal, now);
        } catch {
          // Ignore parameter write errors on minimal hosts.
        }
      }
      try {
        item.gain.gain.linearRampToValueAtTime(0.0001, now + 0.03);
      } catch {
        // Ignore parameter write errors on minimal hosts.
      }
      try {
        item.osc.stop(now + 0.05);
      } catch {
        // Ignore already-stopped oscillators.
      }
    }
    activeVoices.clear();
  };

  const stopWalk = (): void => {
    auditionGen += 1;
    if (walkTimer !== null) {
      clearTimeout(walkTimer);
      walkTimer = null;
    }
    stopAuditionVoices();
  };

  const stopAll = (): void => {
    droneGen += 1;
    stopWalk();
    clearDroneCleanupTimer();
    if (droneGraph) {
      teardownDroneNow(droneGraph);
      droneGraph = null;
    }
  };

  const schedulePartialVoice = (
    ac: AudioContext,
    dest: GainNode,
    partial: ExpandedPartial,
    startTime: number,
    durationSec: number,
    peakAmp: number,
    options?: {
      attackSec?: number;
      holdSec?: number;
    }
  ): void => {
    if (!Number.isFinite(partial.hz) || partial.hz < 14 || partial.hz > 14000) {
      return;
    }
    const osc = ac.createOscillator();
    osc.type = 'sine';
    const safeFreq = clampAudioNumber(partial.hz, 14, 14000, 220);
    osc.frequency.value = safeFreq;
    try {
      osc.frequency.setValueAtTime(safeFreq, startTime);
    } catch {
      // Ignore setValueAtTime errors on minimal hosts.
    }

    const gain = ac.createGain();
    const safePeak = clampAudioNumber(peakAmp, 0.0001, 0.5, 0.05);
    const attackSec = clampAudioNumber(options?.attackSec ?? 0.015, 0.004, 0.5, 0.015);
    const totalDur = Math.max(attackSec + 0.04, durationSec);
    const attackEnd = startTime + attackSec;
    const rawHoldSec = options?.holdSec;
    const holdEnd =
      rawHoldSec !== undefined && Number.isFinite(rawHoldSec)
        ? Math.max(attackEnd, Math.min(startTime + totalDur - 0.02, startTime + rawHoldSec))
        : attackEnd;
    const endTime = Math.max(holdEnd + 0.01, startTime + totalDur);

    gain.gain.value = 0.0001;
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(safePeak, attackEnd);
    gain.gain.setValueAtTime(safePeak, holdEnd);
    gain.gain.linearRampToValueAtTime(0.0001, endTime);

    osc.connect(gain);
    gain.connect(dest);

    const entry: ActiveVoiceNode = { osc, gain, peak: safePeak };
    activeVoices.add(entry);

    if (typeof osc.addEventListener === 'function') {
      osc.addEventListener('ended', () => {
        activeVoices.delete(entry);
        stopAndDisconnectNode(gain);
      });
    }

    osc.start(startTime);
    osc.stop(endTime + 0.04);
  };

  const scheduleCellPartials = (
    ac: AudioContext,
    dest: GainNode,
    cell: Cell,
    chamber: ChamberState,
    startTime: number,
    durationSec: number,
    opts?: {
      resonantHz?: readonly number[];
      gainScale?: number;
      partialsFilter?: (p: ExpandedPartial) => boolean;
      extraHoldForPivotSec?: number;
    }
  ): void => {
    const partials = expandCellPartials(cell);
    if (partials.length === 0) {
      return;
    }
    const droneHz = effectiveDroneHz(chamber, chamber.droneHz || cell.rootHz || 220);
    const droneRefs = chamber.droneOn ? droneModeFreqs(droneHz) : [droneHz];
    const resonantHz = opts?.resonantHz ?? [];
    const baseScale = (opts?.gainScale ?? 0.65) / Math.sqrt(partials.length);

    for (const p of partials) {
      if (opts?.partialsFilter && !opts.partialsFilter(p)) {
        continue;
      }
      const spec = SPECTRA[p.spectrumId] ?? SPECTRA.harmonic;
      const isDroneNear = isNearAnyHz(p.hz, droneRefs, DRONE_TOLERANCE_CENTS);
      const isPivot = isNearAnyHz(p.hz, resonantHz, PIVOT_TOLERANCE_CENTS);
      const sympBoost = isDroneNear || isPivot ? 1.28 : 1.0;

      const decayWindow = clampAudioNumber(
        (durationSec * (0.45 + 0.55 * spec.decayBias)) / (1 + 0.12 * p.partialIdx),
        0.14,
        durationSec * 1.4,
        durationSec
      );
      const dur =
        isPivot && opts?.extraHoldForPivotSec
          ? Math.max(decayWindow, opts.extraHoldForPivotSec)
          : decayWindow;

      const peakAmp = p.amp * baseScale * sympBoost;
      schedulePartialVoice(ac, dest, p, startTime, dur, peakAmp, {
        holdSec: isPivot && opts?.extraHoldForPivotSec ? dur * 0.72 : undefined,
      });
    }
  };

  return {
    async setChamberDrone(chamber: ChamberState, on: boolean, gain?: number): Promise<void> {
      droneGen += 1;
      const myDroneGen = droneGen;
      if (disposed) {
        return;
      }
      if (!on) {
        rampOffDrone();
        return;
      }
      const chain = await ensureMasterChain();
      if (!chain || disposed || myDroneGen !== droneGen) {
        return;
      }
      clearDroneCleanupTimer();
      const { ac, dest } = chain;
      const f0 = clampAudioNumber(effectiveDroneHz(chamber, chamber.droneHz || 220), 24, 1760, 220);
      if (!droneGraph) {
        droneGraph = buildDroneGraph(ac, dest, f0);
      }
      const now = ac.currentTime;
      const temp = clampAudioNumber(chamber.temperature, 0, 1, 0);
      const lum = clampAudioNumber(chamber.luminosity, 0, 1, 0.7);
      const gainLevel = clampAudioNumber(gain ?? 0.24, 0, 0.65, 0.24);
      const pulseHz = clampAudioNumber((chamber.pulsePerBar || 2) / 4, 0.15, 6, 0.5);
      const cutoff = 380 + lum * 4200;

      cancelParam(droneGraph.filter.frequency, now);
      safeRampParam(droneGraph.filter.frequency, cutoff, {
        atAudioTime: now + 0.07,
        rampSeconds: 0.07,
        min: 40,
        max: 18000,
      });
      cancelParam(droneGraph.outGain.gain, now);
      safeRampParam(droneGraph.outGain.gain, Math.max(0.0001, gainLevel), {
        atAudioTime: now + 0.07,
        rampSeconds: 0.07,
        min: 0,
        max: 1,
      });
      cancelParam(droneGraph.lfo.frequency, now);
      safeRampParam(droneGraph.lfo.frequency, pulseHz * 0.5, {
        atAudioTime: now + 0.08,
        rampSeconds: 0.08,
        min: 0.05,
        max: 12,
      });
      cancelParam(droneGraph.lfoDepth.gain, now);
      safeRampParam(droneGraph.lfoDepth.gain, 0.05 + temp * 0.09, {
        atAudioTime: now + 0.08,
        rampSeconds: 0.08,
        min: 0,
        max: 0.5,
      });

      for (const item of droneGraph.oscBank) {
        const targetFreq = clampAudioNumber(f0 * item.spec.mult, 20, 14000, f0);
        cancelParam(item.osc.frequency, now);
        safeRampParam(item.osc.frequency, targetFreq, {
          atAudioTime: now + 0.06,
          rampSeconds: 0.06,
          min: 20,
          max: 14000,
        });
        const weight =
          item.spec.kind === 'over'
            ? item.spec.mult === 1
              ? 0.85
              : 0.25 + 0.95 * lum
            : 0.2 + 1.05 * (1 - lum);
        cancelParam(item.gain.gain, now);
        safeRampParam(item.gain.gain, item.spec.baseAmp * weight * 0.45, {
          atAudioTime: now + 0.07,
          rampSeconds: 0.07,
          min: 0,
          max: 1,
        });
        const detuneCents =
          item.spec.mult === 1 ? 0 : item.detuneSign * temp * (2.5 + item.spec.mult * 1.4);
        cancelParam(item.osc.detune, now);
        safeRampParam(item.osc.detune, detuneCents, {
          atAudioTime: now + 0.08,
          rampSeconds: 0.08,
          min: -100,
          max: 100,
        });
      }
    },

    async auditionCell(
      cell: Cell,
      chamber: ChamberState,
      cellOpts?: { durationSec?: number }
    ): Promise<void> {
      stopWalk();
      const myAuditionGen = auditionGen;
      const chain = await ensureMasterChain();
      if (!chain || disposed || myAuditionGen !== auditionGen) {
        return;
      }
      const durationSec = clampAudioNumber(cellOpts?.durationSec ?? 2.2, 0.2, 12, 2.2);
      scheduleCellPartials(chain.ac, chain.dest, cell, chamber, chain.ac.currentTime, durationSec);
    },

    async auditionBridge(sourceCell: Cell, bridge: Bridge, chamber: ChamberState): Promise<void> {
      stopWalk();
      const myAuditionGen = auditionGen;
      const chain = await ensureMasterChain();
      if (!chain || disposed || myAuditionGen !== auditionGen) {
        return;
      }
      const { ac, dest } = chain;
      const t0 = ac.currentTime;

      if (bridge.table === 'harmonic') {
        scheduleCellPartials(ac, dest, sourceCell, chamber, t0, 1.35, {
          resonantHz: bridge.pivotHz,
          extraHoldForPivotSec: 1.85,
        });
        scheduleCellPartials(ac, dest, bridge.targetCell, chamber, t0 + 1.15, 1.8, {
          resonantHz: bridge.pivotHz,
        });
        return;
      }

      if (bridge.table === 'timbral') {
        const targetPartials = expandCellPartials(bridge.targetCell);
        const hasUpperTargetPartials = targetPartials.some((p) => p.partialIdx > 0);
        if (bridge.kind === 'line-spectrum' || !hasUpperTargetPartials) {
          scheduleCellPartials(ac, dest, sourceCell, chamber, t0, 1.5);
          scheduleCellPartials(ac, dest, bridge.targetCell, chamber, t0 + 0.65, 2.05);
          return;
        }
        // Hold fundamentals steady across the full morph while crossfading upper partials.
        scheduleCellPartials(ac, dest, sourceCell, chamber, t0, 2.7, {
          partialsFilter: (p) => p.partialIdx === 0,
        });
        scheduleCellPartials(ac, dest, sourceCell, chamber, t0, 1.5, {
          partialsFilter: (p) => p.partialIdx > 0,
        });
        scheduleCellPartials(ac, dest, bridge.targetCell, chamber, t0 + 0.65, 2.05, {
          partialsFilter: (p) => p.partialIdx > 0,
        });
        return;
      }

      // Rhythmic table: 2 bars of targetCell.pulse gated attacks with downbeat accent.
      const barSec = clampAudioNumber(
        2.0 / Math.max(0.5, (chamber.pulsePerBar || 2) / 2),
        1.0,
        2.4,
        1.6
      );
      const pulse = bridge.targetCell.pulse.length > 0 ? bridge.targetCell.pulse : [1, 1, 1, 1];
      const onsets = pulseToOnsets(pulse, barSec);
      const targetPartials = expandCellPartials(bridge.targetCell);
      const baseScale = 0.6 / Math.max(1, Math.sqrt(targetPartials.length));

      for (let bar = 0; bar < 2; bar += 1) {
        const barStart = t0 + bar * barSec;
        for (let idx = 0; idx < onsets.length; idx += 1) {
          const onset = barStart + onsets[idx];
          const nextOnset =
            idx + 1 < onsets.length ? barStart + onsets[idx + 1] : barStart + barSec;
          const gateDur = clampAudioNumber((nextOnset - onset) * 0.85, 0.1, 0.9, 0.28);
          const accent = idx === 0 ? 1.28 : 0.88;
          for (const p of targetPartials) {
            schedulePartialVoice(ac, dest, p, onset, gateDur, p.amp * baseScale * accent, {
              attackSec: 0.008,
            });
          }
        }
      }
    },

    async playWalkSequence(
      steps: readonly WalkPlaybackStep[],
      chamber: ChamberState,
      onStep?: (stepIdx: number) => void,
      onEnd?: () => void
    ): Promise<void> {
      stopWalk();
      if (disposed || steps.length === 0) {
        onEnd?.();
        return;
      }
      const myAuditionGen = auditionGen;
      const chain = await ensureMasterChain();
      if (!chain || disposed || myAuditionGen !== auditionGen) {
        return;
      }

      const runStep = (idx: number): void => {
        if (disposed || myAuditionGen !== auditionGen) {
          return;
        }
        if (idx >= steps.length) {
          walkTimer = null;
          onEnd?.();
          return;
        }
        const step = steps[idx];
        const dur = clampAudioNumber(step.durationSec, 0.25, 16, 2.2);
        onStep?.(idx);
        scheduleCellPartials(chain.ac, chain.dest, step.cell, chamber, chain.ac.currentTime, dur, {
          resonantHz: step.pivotHz,
          extraHoldForPivotSec: step.pivotHz && step.pivotHz.length > 0 ? dur * 1.05 : undefined,
        });
        walkTimer = setTimeout(
          () => {
            runStep(idx + 1);
          },
          Math.round(dur * 1000)
        );
      };

      runStep(0);
    },

    stopWalk,

    stopAudition(): void {
      stopWalk();
    },

    stopAll,

    dispose(): void {
      disposed = true;
      stopAll();
      ctx = null;
      masterGain = null;
      masterLimiter = null;
    },
  };
}
