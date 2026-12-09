import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react';
import { listen, subscribeFrame } from '../../../../lib/core';
import { useAudioEngine } from '../../audio/AudioEngineProvider';
import { transportStore } from '../../audio/transportStore';
import type { AudioEngine } from '../../audio/types';
import { useCompositionSettingsStore } from '../../compositionSettings';
import { playheadQuarters } from '../../scene/arrangerGeometry';
import { usePlaybackView } from '../../scene/scenePlaybackStore';
import { quarterToScoreX, scoreXToQuarter, type ScoreTimeMap } from './vexflowRenderer';

const AUTO_SCROLL_LEAD_FRACTION = 0.22;
const AUTO_SCROLL_RIGHT_GUARD_FRACTION = 0.18;
const AUTO_SCROLL_MIN_MARGIN_PX = 28;
const AUTO_SCROLL_MAX_RIGHT_GUARD_PX = 140;

function useOptionalAudioEngine(): AudioEngine | null {
  try {
    return useAudioEngine();
  } catch {
    return null;
  }
}

function positionMarker(element: HTMLElement, x: number | null, maxWidth: number): void {
  if (x === null || !Number.isFinite(x) || maxWidth <= 0) {
    element.style.visibility = 'hidden';
    delete element.dataset.x;
    return;
  }
  const clamped = Math.max(0, Math.min(maxWidth, x));
  element.dataset.x = String(clamped);
  element.style.visibility = 'visible';
  element.style.transform = `translate3d(${clamped}px, 0, 0)`;
}

export interface UseScorePlayheadOptions {
  readonly activeSceneId: string | null;
  readonly timeMap: ScoreTimeMap;
  readonly stageWidth: number;
  readonly scrollRef: RefObject<HTMLDivElement | null>;
  readonly onAutoScroll?: () => void;
}

export interface UseScorePlayheadResult {
  readonly playStartRef: RefObject<HTMLSpanElement | null>;
  readonly playheadRef: RefObject<HTMLSpanElement | null>;
  readonly playing: boolean;
  readonly followOn: boolean;
  readonly followPaused: boolean;
  readonly pauseFollow: () => void;
  readonly toggleOrResumeFollow: () => void;
  readonly seekToQuarter: (quarters: number) => void;
  readonly seekAtStageX: (localX: number) => number;
}

/**
 * Drives the Score panel's parked play-start marker and 60 fps rolling playhead imperatively
 * via `subscribeFrame` (`FOUNDATION-2`) and `transportStore` with zero per-frame React renders.
 * Auto-scrolls horizontally while playing (pausing on manual user scroll until resumed or next
 * Play/seek) and maps score clicks to quarter-note seek positions via `scoreXToQuarter`.
 */
export function useScorePlayhead({
  activeSceneId,
  timeMap,
  stageWidth,
  scrollRef,
  onAutoScroll,
}: UseScorePlayheadOptions): UseScorePlayheadResult {
  const engine = useOptionalAudioEngine();
  const settingsStore = useCompositionSettingsStore();
  const { playing: transportPlaying, seek } = usePlaybackView(activeSceneId);

  const subscribeClock = useCallback(
    (listener: () => void) => (engine ? engine.subscribe(listener) : () => undefined),
    [engine]
  );
  const startedAt = useSyncExternalStore(subscribeClock, () =>
    engine && activeSceneId ? engine.clock?.(activeSceneId)?.startedAtMs : undefined
  );
  const isPlaying = transportPlaying || startedAt !== undefined;

  const playStartRef = useRef<HTMLSpanElement>(null);
  const playheadRef = useRef<HTMLSpanElement>(null);

  const timeMapRef = useRef(timeMap);
  timeMapRef.current = timeMap;
  const stageWidthRef = useRef(stageWidth);
  stageWidthRef.current = stageWidth;
  const onAutoScrollRef = useRef(onAutoScroll);
  onAutoScrollRef.current = onAutoScroll;

  const [followOn, setFollowOn] = useState(true);
  const [followPaused, setFollowPaused] = useState(false);
  const followOnRef = useRef(true);
  followOnRef.current = followOn;
  const followPausedRef = useRef(false);
  followPausedRef.current = followPaused;

  const wasPlayingRef = useRef(false);
  const lastStartRef = useRef<number | undefined>(undefined);
  const lastPlayheadXRef = useRef<number | null>(null);

  const scrollToPlayheadX = useCallback(
    (x: number, force = false) => {
      const scroller = scrollRef.current;
      if (!scroller || scroller.clientWidth <= 0) {
        return;
      }
      const vw = scroller.clientWidth;
      const rightGuard = Math.min(
        AUTO_SCROLL_MAX_RIGHT_GUARD_PX,
        Math.max(AUTO_SCROLL_MIN_MARGIN_PX, vw * AUTO_SCROLL_RIGHT_GUARD_FRACTION)
      );
      const minVisibleX = scroller.scrollLeft + AUTO_SCROLL_MIN_MARGIN_PX;
      const maxVisibleX = scroller.scrollLeft + vw - rightGuard;
      if (force || x < minVisibleX || x > maxVisibleX) {
        const nextScroll = Math.max(0, Math.round(x - vw * AUTO_SCROLL_LEAD_FRACTION));
        if (Math.abs(nextScroll - scroller.scrollLeft) > 1) {
          scroller.scrollLeft = nextScroll;
          onAutoScrollRef.current?.();
        }
      }
    },
    [scrollRef]
  );

  useEffect(() => {
    if (isPlaying && (!wasPlayingRef.current || startedAt !== lastStartRef.current)) {
      if (followPausedRef.current) {
        followPausedRef.current = false;
        setFollowPaused(false);
      }
    }
    if (!isPlaying && wasPlayingRef.current && followPausedRef.current) {
      followPausedRef.current = false;
      setFollowPaused(false);
    }
    wasPlayingRef.current = isPlaying;
    lastStartRef.current = startedAt;
  }, [isPlaying, startedAt]);

  const pauseFollow = useCallback(() => {
    if (wasPlayingRef.current && followOnRef.current && !followPausedRef.current) {
      followPausedRef.current = true;
      setFollowPaused(true);
    }
  }, []);

  // Pause auto-scroll follow if the user scrolls the score manually while playback runs.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) {
      return undefined;
    }
    const onPointerDown = (event: Event) => {
      if (event.target === scroller) {
        pauseFollow();
      }
    };
    const stops = [
      listen(scroller, 'wheel', pauseFollow, { passive: true }),
      listen(scroller, 'pointerdown', onPointerDown),
    ];
    return () => {
      for (const stop of stops) {
        stop.terminate();
      }
    };
  }, [scrollRef, pauseFollow]);

  // Keep the parked play-start marker aligned with `transportStore.playStartQuarters`.
  useEffect(() => {
    const el = playStartRef.current;
    if (!el) {
      return undefined;
    }
    const syncStart = () => {
      const map = timeMapRef.current;
      if (map.segments.length === 0) {
        positionMarker(el, null, 0);
        return;
      }
      const q = transportStore.getSnapshot().playStartQuarters;
      positionMarker(el, quarterToScoreX(map, q), stageWidthRef.current);
    };
    syncStart();
    const unsub = transportStore.subscribePlayhead(syncStart);
    return () => {
      unsub();
    };
  }, [timeMap, stageWidth]);

  // Drive the live 60 fps rolling playhead imperatively without per-frame React state updates.
  useEffect(() => {
    const el = playheadRef.current;
    if (!el) {
      return undefined;
    }

    const applyPosition = (quarters: number | null) => {
      const map = timeMapRef.current;
      if (quarters === null || map.segments.length === 0) {
        lastPlayheadXRef.current = null;
        positionMarker(el, null, 0);
        return;
      }
      const x = quarterToScoreX(map, quarters);
      lastPlayheadXRef.current = x;
      positionMarker(el, x, stageWidthRef.current);

      if (followOnRef.current && !followPausedRef.current) {
        scrollToPlayheadX(x, false);
      }
    };

    if (startedAt !== undefined) {
      const fixedTempo = settingsStore.get().transport.tempo;
      const sub = subscribeFrame((nowMs) => {
        applyPosition(playheadQuarters(nowMs, startedAt, fixedTempo));
      });
      return () => {
        sub.terminate();
        lastPlayheadXRef.current = null;
        positionMarker(el, null, 0);
      };
    }

    if (transportPlaying) {
      const renderNow = () => {
        const q = transportStore.getInterpolatedPlayheadQuarters(engine?.getAudioTime?.());
        applyPosition(q);
      };
      renderNow();
      const sub = subscribeFrame(renderNow);
      return () => {
        sub.terminate();
        lastPlayheadXRef.current = null;
        positionMarker(el, null, 0);
      };
    }

    lastPlayheadXRef.current = null;
    positionMarker(el, null, 0);
    return undefined;
  }, [engine, settingsStore, startedAt, transportPlaying, scrollToPlayheadX, timeMap, stageWidth]);

  const toggleOrResumeFollow = useCallback(() => {
    if (followOnRef.current && followPausedRef.current) {
      followPausedRef.current = false;
      setFollowPaused(false);
      const liveX = lastPlayheadXRef.current;
      if (liveX !== null) {
        scrollToPlayheadX(liveX, true);
      }
      return;
    }
    const nextOn = !followOnRef.current;
    followOnRef.current = nextOn;
    followPausedRef.current = false;
    setFollowOn(nextOn);
    setFollowPaused(false);
    if (nextOn) {
      const map = timeMapRef.current;
      const targetX =
        lastPlayheadXRef.current ??
        (map.segments.length > 0
          ? quarterToScoreX(map, transportStore.getSnapshot().playStartQuarters)
          : null);
      if (targetX !== null) {
        scrollToPlayheadX(targetX, true);
      }
    }
  }, [scrollToPlayheadX]);

  const seekToQuarter = useCallback(
    (quarters: number) => {
      const clamped = Math.max(0, Number.isFinite(quarters) ? quarters : 0);
      if (followPausedRef.current) {
        followPausedRef.current = false;
        setFollowPaused(false);
      }
      seek(clamped);
    },
    [seek]
  );

  const seekAtStageX = useCallback(
    (localX: number) => {
      const map = timeMapRef.current;
      const rawQuarter = scoreXToQuarter(map, localX);
      const snappedQuarter = Math.max(0, Math.round(rawQuarter * 4) / 4);
      if (followPausedRef.current) {
        followPausedRef.current = false;
        setFollowPaused(false);
      }
      seek(snappedQuarter);
      return snappedQuarter;
    },
    [seek]
  );

  return {
    playStartRef,
    playheadRef,
    playing: isPlaying,
    followOn,
    followPaused,
    pauseFollow,
    toggleOrResumeFollow,
    seekToQuarter,
    seekAtStageX,
  };
}
