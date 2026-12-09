import { createStore } from '../../../lib/core/store';
import type { PerformanceEvent, PerformancePlan } from '../audio/types';
import type { Provenance } from '../model';

/**
 * Score-local playback subset filter (S9): constrains what `RollingScheduler` plays when the Score
 * panel's "Play shown only" toggle is active, without mutating Mixer `solo` or `mute` flags.
 */
export interface ScorePlaybackFilter {
  readonly active: boolean;
  readonly allowedTrackIds: readonly string[] | null;
  readonly allowedObjectIds: readonly string[] | null;
}

export const DEFAULT_SCORE_PLAYBACK_FILTER: ScorePlaybackFilter = {
  active: false,
  allowedTrackIds: null,
  allowedObjectIds: null,
};

export const scorePlaybackFilterStore = createStore<ScorePlaybackFilter>(
  DEFAULT_SCORE_PLAYBACK_FILTER
);

export function setScorePlaybackFilter(
  next: ScorePlaybackFilter | ((prev: ScorePlaybackFilter) => ScorePlaybackFilter)
): void {
  scorePlaybackFilterStore.set(next);
}

export function clearScorePlaybackFilter(): void {
  scorePlaybackFilterStore.reset();
}

function eventObjectId(provenance: readonly Provenance[]): string | null {
  for (let i = provenance.length - 1; i >= 0; i -= 1) {
    if (provenance[i].transformation === 'scene-object') {
      return provenance[i].sourceNodeInstance;
    }
  }
  return provenance.length > 0 ? provenance[provenance.length - 1].sourceNodeInstance : null;
}

function eventMatchesFilter(
  event: PerformanceEvent,
  trackSet: ReadonlySet<string> | null,
  objectSet: ReadonlySet<string> | null
): boolean {
  if (trackSet !== null && trackSet.has(event.busId)) {
    return true;
  }
  if (objectSet !== null) {
    const objectId = eventObjectId(event.provenance);
    if (objectId !== null && objectSet.has(objectId)) {
      return true;
    }
  }
  return false;
}

function sameIdList(a: readonly string[] | null, b: readonly string[] | null): boolean {
  if (a === b) {
    return true;
  }
  if (a === null || b === null || a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

interface CachedFilteredPlan {
  readonly filter: ScorePlaybackFilter;
  readonly result: PerformancePlan;
}

const filteredPlanCache = new WeakMap<PerformancePlan, CachedFilteredPlan>();

/**
 * Purely filters `plan.events` according to `filter`. Returns `plan` untouched by reference when
 * `!filter.active` (or when both ID lists are `null`). Referentially stable per `(plan, filter)` so
 * `RollingScheduler`'s `planIndexCache` hits across 25 ms ticks.
 */
export function applyScorePlaybackFilter<T extends PerformancePlan>(
  plan: T,
  filter: ScorePlaybackFilter
): T {
  if (!filter.active || (filter.allowedTrackIds === null && filter.allowedObjectIds === null)) {
    return plan;
  }

  const cached = filteredPlanCache.get(plan);
  if (
    cached &&
    cached.filter.active === filter.active &&
    sameIdList(cached.filter.allowedTrackIds, filter.allowedTrackIds) &&
    sameIdList(cached.filter.allowedObjectIds, filter.allowedObjectIds)
  ) {
    return cached.result as T;
  }

  const trackSet = filter.allowedTrackIds === null ? null : new Set(filter.allowedTrackIds);
  const objectSet = filter.allowedObjectIds === null ? null : new Set(filter.allowedObjectIds);

  const result =
    plan.timebase.kind === 'musical'
      ? {
          ...plan,
          events: plan.events.filter((event) => eventMatchesFilter(event, trackSet, objectSet)),
        }
      : {
          ...plan,
          events: plan.events.filter((event) => eventMatchesFilter(event, trackSet, objectSet)),
        };

  filteredPlanCache.set(plan, {
    filter: {
      active: filter.active,
      allowedTrackIds: filter.allowedTrackIds === null ? null : [...filter.allowedTrackIds],
      allowedObjectIds: filter.allowedObjectIds === null ? null : [...filter.allowedObjectIds],
    },
    result,
  });

  return result as T;
}
