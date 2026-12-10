import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { subscribeFrame } from '../../../lib/core/frameLoop';
import { pitchToCents } from '../../../lib/pitch-output/pitch';
import { useAudioEngine } from '../audio/AudioEngineProvider';
import { transportStore } from '../audio/transportStore';
import type { AudioEngine, MusicalPerformancePlan, PerformancePlan } from '../audio/types';
import { rationalToNumber } from '../musicalTime';
import { useOptionalSceneEvaluationSelector } from './SceneEvaluationContext';
import { applyScorePlaybackFilter, scorePlaybackFilterStore } from './scorePlaybackFilter';

export const DEFAULT_SOUNDING_PERIOD_CENTS = 1200;
/** Minimum visual gate in quarter notes so brief staccato events still flash visibly. */
export const MIN_SOUNDING_VISUAL_GATE_QUARTERS = 0.05;

const EMPTY_CENTS: readonly number[] = [];
const UNPITCHED_INSTRUMENT_IDS = new Set([
  'preview.click',
  'preview.click-accent',
  'sound.click',
  'sound.drum',
  'sound.woodblock',
]);

function isMusicalPlan(plan: PerformancePlan | null | undefined): plan is MusicalPerformancePlan {
  return Boolean(plan && plan.timebase.kind === 'musical');
}

function foldAndQuantizeCents(cents: number, periodCents: number): number {
  const wrapped = ((cents % periodCents) + periodCents) % periodCents;
  const normalized = wrapped >= periodCents - 1e-9 || Math.abs(wrapped) < 1e-9 ? 0 : wrapped;
  const quantized = Math.round(normalized * 10) / 10;
  return quantized >= periodCents || Math.abs(quantized) < 1e-9 ? 0 : quantized;
}

function sameCentsList(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function useOptionalEngine(): AudioEngine | null {
  try {
    // useContext is the only hook inside, so a throw here leaves the hook order unchanged.
    return useAudioEngine();
  } catch {
    return null;
  }
}

/**
 * Extracts unique, ascending sounding pitch classes in `[0, periodCents)` from a `PerformancePlan`
 * at `playheadQ`, enforcing a minimum visual gate so very short staccato notes still flash.
 */
export function soundingCentsAtQuarter(
  plan: PerformancePlan | null | undefined,
  playheadQ: number,
  periodCents = DEFAULT_SOUNDING_PERIOD_CENTS
): number[] {
  if (
    !isMusicalPlan(plan) ||
    !Number.isFinite(playheadQ) ||
    !Number.isFinite(periodCents) ||
    periodCents <= 0
  ) {
    return [];
  }

  const seen = new Set<number>();
  for (const event of plan.events) {
    if (event.instrumentId && UNPITCHED_INSTRUMENT_IDS.has(event.instrumentId)) {
      continue;
    }
    const atQ = rationalToNumber(event.at.quarterNotes);
    const durQ = rationalToNumber(event.duration.quarterNotes);
    if (!Number.isFinite(atQ) || !Number.isFinite(durQ)) {
      continue;
    }
    const gateQ = Math.max(durQ, MIN_SOUNDING_VISUAL_GATE_QUARTERS);
    if (atQ > playheadQ || playheadQ >= atQ + gateQ) {
      continue;
    }
    const detune = event.expression?.detuneCents;
    const rawCents =
      pitchToCents(event.pitch) + (detune !== undefined && Number.isFinite(detune) ? detune : 0);
    if (!Number.isFinite(rawCents)) {
      continue;
    }
    seen.add(foldAndQuantizeCents(rawCents, periodCents));
  }

  return Array.from(seen).sort((a, b) => a - b);
}

/**
 * Subscribes to live sounding pitch classes during transport playback via `subscribeFrame`,
 * updating React state only when the sounding pitch set changes and never while stopped.
 */
export function useLiveSoundingCents(
  periodCents = DEFAULT_SOUNDING_PERIOD_CENTS,
  enabled = true
): readonly number[] {
  const engine = useOptionalEngine();
  const rawPlaying = useSyncExternalStore(
    transportStore.subscribeCoarse,
    () => transportStore.getCoarseSnapshot().playing
  );
  const playing = enabled && rawPlaying;
  const plan = useOptionalSceneEvaluationSelector((value) =>
    playing ? (value?.evaluation?.plan ?? null) : null
  );

  const [soundingCents, setSoundingCents] = useState<readonly number[]>(EMPTY_CENTS);
  const prevRef = useRef<readonly number[]>(EMPTY_CENTS);

  useEffect(() => {
    if (!playing || !plan) {
      if (prevRef.current.length > 0) {
        prevRef.current = EMPTY_CENTS;
        setSoundingCents(EMPTY_CENTS);
      }
      return;
    }

    const update = () => {
      const snap = transportStore.getSnapshot();
      const audioNow = engine?.getAudioTime?.();
      if (snap.playing && transportStore.isCountingIn(audioNow)) {
        if (prevRef.current.length > 0) {
          prevRef.current = EMPTY_CENTS;
          setSoundingCents(EMPTY_CENTS);
        }
        return;
      }
      const playheadQ = snap.playing
        ? transportStore.getInterpolatedPlayheadQuarters(audioNow)
        : snap.playheadQuarters;
      const filteredPlan = applyScorePlaybackFilter(plan, scorePlaybackFilterStore.get());
      const next = soundingCentsAtQuarter(filteredPlan, playheadQ, periodCents);
      if (!sameCentsList(prevRef.current, next)) {
        prevRef.current = next;
        setSoundingCents(next);
      }
    };

    update();
    const sub = subscribeFrame(update);
    return () => {
      sub.terminate();
    };
  }, [playing, plan, engine, periodCents]);

  return playing && plan ? soundingCents : EMPTY_CENTS;
}
