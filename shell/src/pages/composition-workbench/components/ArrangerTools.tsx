import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { EditorPalette, shortcutMatch, type EditorTool } from '../../../components/EditorPalette';
import {
  layerSpan,
  SAFE_TIMELINE_WIDTH,
  type TimelineLayout,
} from '../../../components/PianoRoll/timelineLayout';
import { toolCursorStyle, useModifierKeys } from '../../../components/PianoRoll/toolCursors';
import { listen } from '../../../lib/core';
import { transportStore } from '../audio/transportStore';
import type { StoredDataBlock } from '../dataBlocks/registry';
import {
  compareRational,
  rationalFromNumber,
  subtractRational,
  type Rational,
} from '../musicalTime';
import {
  deleteObjects,
  deleteTimeRange,
  duplicateObjects,
  moveObjects,
  moveTimeRange,
  splitObjectAt,
  splitObjectsAt,
} from '../scene/arrangerEditOps';
import type { DragState } from '../scene/arrangerGeometry';
import type { ArrangerEntry } from '../scene/arrangerLanes';
import type { LaneBox } from '../scene/arrangerRelations';
import type { OpEnv, SceneOpResult } from '../scene/sceneOps';
import type { SceneSession } from '../scene/sceneSession';
import { selectWithTab } from '../scene/selectWithTab';
import { NAME_REM, type MoveExtra, type PlacedRowObject } from './arrangerController';
import {
  followStep,
  initialFollow,
  type FollowEvent,
  type FollowMode,
  type FollowState,
} from './arrangerFollow';
import {
  applyMarqueeSelection,
  clampBandTrackOffset,
  clampClipShiftPx,
  clipsInMarquee,
  computeBandMoveDelta,
  isInsideTimeBand,
  RULER_HEIGHT_REM,
  shiftTrackIds,
  toggleTrackInRange,
  TOOL_DRAG_THRESHOLD_PX,
  trackIdAtY,
  tracksIntersectingY,
  type ArrangerRange,
  type ArrangerToolId,
  type ClipRect,
  type TrackBox,
} from './arrangerToolsController';
import { baseTools } from './notesEditorController';
import rollClasses from '../../../components/PianoRoll/PianoRoll.module.css';
import classes from './ArrangerPanel.module.css';

export type { ArrangerRange, ArrangerToolId };

/** The Arranger's tools: Pointer (1), Time (2), and Knife (5) from the note editor's palette. */
export const arrangerTools: EditorTool[] = baseTools.filter(
  (tool) => tool.id === 'pointer' || tool.id === 'time' || tool.id === 'knife'
);

/** The lane area's tool marker, optional active band cursor, and the note editor's cursor art. */
export function arrangerToolProps(tool: ArrangerToolId, bandCursor?: 'grab' | 'copy' | 'grabbing') {
  return {
    'data-tool': tool,
    ...(bandCursor ? { 'data-band-cursor': bandCursor } : {}),
    style: toolCursorStyle,
  };
}

const NO_ACTIONS_CONTEXT = { selectedIds: [] };

/** The vertical strip at the panel's right edge (the note editor's own component). */
export function ArrangerToolStrip({
  tool,
  onTool,
}: {
  tool: ArrangerToolId;
  onTool(tool: ArrangerToolId): void;
}) {
  return (
    <EditorPalette
      tools={arrangerTools}
      activeTool={tool}
      onToolChange={(id) => onTool(id === 'time' ? 'time' : id === 'knife' ? 'knife' : 'pointer')}
      context={NO_ACTIONS_CONTEXT}
    />
  );
}

/**
 * The tool a key selects. Like the note editor, this runs from the panel's own key handler, so only
 * the panel that has focus (the one last clicked in) takes the digit; a text field never does.
 */
export function arrangerToolForKey(event: KeyboardEvent<HTMLElement>): ArrangerToolId | undefined {
  const target = event.target;
  if (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  ) {
    return undefined;
  }
  const id = shortcutMatch(arrangerTools, event)?.id;
  if (id === 'time' || id === 'knife' || id === 'pointer') {
    return id;
  }
  return undefined;
}

interface MarqueeBox {
  leftWorldPx: number;
  widthPx: number;
  topPx: number;
  heightPx: number;
}

type ActiveGesture =
  | {
      kind: 'marquee';
      startWorldX: number;
      startClientX: number;
      startContentY: number;
      preDragIds: string[];
      additive: boolean;
      moved: boolean;
    }
  | {
      kind: 'timeDraw';
      anchorQ: number;
      startContentY: number;
      targetLaneId: string | null;
      live: ArrangerRange;
    }
  | {
      kind: 'timeBandMove';
      startClientX: number;
      startClientY: number;
      startRawQ: number;
      startTrackId: string;
      originRange: ArrangerRange;
      moved: boolean;
    };

export interface UseArrangerToolsOptions {
  snappedQuartersAt: (clientX: number, shiftKey: boolean) => number;
  pxPerQuarter: number;
  stepQ: number;
  rem: number;
  scrollerRef: { current: HTMLElement | null };
  laneEls: { current: Map<string, HTMLElement> };
  boxes: ReadonlyMap<string, LaneBox>;
  shownEntries: readonly ArrangerEntry[];
  placed: ReadonlyMap<string, PlacedRowObject>;
  selectedId: string | null;
  writable: boolean;
  commit: (run: (list: readonly StoredDataBlock[]) => SceneOpResult) => SceneOpResult;
  remove: (id: string) => SceneOpResult;
  updateSession: (patch: Partial<SceneSession>) => void;
  geometryOf: (item: PlacedRowObject) => { left: number; width: number };
  newEnv: () => OpEnv;
}

/** Track-scoped Time Selection bands rendered inside `.content` using PianoRoll's `.range` recipe. */
export function ArrangerTimeBand({
  range,
  px,
  layout,
  boxes,
  subLanesByTrack,
  rem,
}: {
  range: ArrangerRange | null;
  px: number;
  layout: { origin: number; width: number };
  boxes: ReadonlyMap<string, LaneBox>;
  subLanesByTrack: ReadonlyMap<string, number>;
  rem: number;
}) {
  if (range === null || range.end <= range.start || range.trackIds.length === 0) {
    return null;
  }
  const from = Math.max(0, range.start * px - layout.origin);
  const to = Math.min(layout.width, range.end * px - layout.origin);
  if (to <= from) {
    return null;
  }
  const headerPx = RULER_HEIGHT_REM * rem;
  return (
    <>
      {range.trackIds.map((trackId) => {
        const box = boxes.get(trackId);
        const subLanes = subLanesByTrack.get(trackId) ?? 1;
        if (!box) {
          return null;
        }
        return (
          <span
            key={trackId}
            className={rollClasses.range}
            data-testid="arranger-time-range"
            data-track-id={trackId}
            aria-hidden="true"
            style={{
              left: `calc(${NAME_REM}rem + ${from}px)`,
              width: to - from,
              top: headerPx + box.top * rem,
              height: box.subHeight * subLanes * rem,
              bottom: 'auto',
              zIndex: 3,
            }}
          />
        );
      })}
    </>
  );
}

function ArrangerMarquee({
  marquee,
  layout,
}: {
  marquee: MarqueeBox | null;
  layout: TimelineLayout;
}) {
  if (!marquee) {
    return null;
  }
  const span = layerSpan(layout, marquee.leftWorldPx, marquee.widthPx);
  if (!span) {
    return null;
  }
  return (
    <div
      className={rollClasses.marquee}
      data-testid="arranger-marquee"
      aria-hidden="true"
      style={{
        left: `calc(${NAME_REM}rem + ${span.left}px)`,
        width: Math.max(1, span.width),
        top: marquee.topPx,
        height: Math.max(1, marquee.heightPx),
      }}
    />
  );
}

function ArrangerKnifeGuide({
  guide,
  px,
  layout,
  boxes,
  subLanesByTrack,
  rem,
}: {
  guide: { trackId: string; q: number } | null;
  px: number;
  layout: TimelineLayout;
  boxes: ReadonlyMap<string, LaneBox>;
  subLanesByTrack: ReadonlyMap<string, number>;
  rem: number;
}) {
  if (!guide) {
    return null;
  }
  const box = boxes.get(guide.trackId);
  if (!box) {
    return null;
  }
  const span = layerSpan(layout, guide.q * px, 0);
  if (!span) {
    return null;
  }
  const subLanes = subLanesByTrack.get(guide.trackId) ?? 1;
  return (
    <span
      className={classes.knifeGuide}
      data-testid="arranger-knife-guide"
      data-track-id={guide.trackId}
      aria-hidden="true"
      style={{
        left: `calc(${NAME_REM}rem + ${span.left}px)`,
        top: RULER_HEIGHT_REM * rem + box.top * rem,
        height: box.subHeight * subLanes * rem,
      }}
    />
  );
}

/**
 * Everything the Arranger panel needs from its tools in one place: active tool (`pointer`, `time`,
 * `knife`), multi-clip selection synced with `session.selectedId`, Pointer marquee, track-scoped Time
 * Selection with Ctrl+click track toggle and band drag/copy, Knife guide + split, and keyboard shortcuts.
 */
export function useArrangerTools(opts: UseArrangerToolsOptions) {
  const {
    snappedQuartersAt,
    pxPerQuarter,
    stepQ,
    rem,
    scrollerRef,
    laneEls,
    boxes,
    shownEntries,
    placed,
    selectedId,
    writable,
    commit,
    remove,
    updateSession,
    geometryOf,
    newEnv,
  } = opts;

  const [tool, setToolState] = useState<ArrangerToolId>('pointer');
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [range, setRange] = useState<ArrangerRange | null>(null);
  const [bandPreview, setBandPreview] = useState<ArrangerRange | null>(null);
  const [marquee, setMarquee] = useState<MarqueeBox | null>(null);
  const [hoverBand, setHoverBand] = useState(false);
  const [draggingBand, setDraggingBand] = useState(false);
  const [knifeGuide, setKnifeGuide] = useState<{ trackId: string; q: number } | null>(null);
  const [activeGesture, setActiveGesture] = useState(false);
  const gestureRef = useRef<ActiveGesture | null>(null);
  const skipSessionSyncRef = useRef(false);
  const prevSelectedIdRef = useRef<string | null>(selectedId);
  const [modifiers, syncModifiers] = useModifierKeys(tool === 'time');

  const orderedTrackIds = useMemo(
    () => shownEntries.flatMap((entry) => (entry.kind === 'track' ? [entry.lane.id] : [])),
    [shownEntries]
  );
  const subLanesByTrack = useMemo(() => {
    const out = new Map<string, number>();
    for (const entry of shownEntries) {
      if (entry.kind === 'track') {
        out.set(entry.lane.id, entry.lane.subLanes);
      }
    }
    return out;
  }, [shownEntries]);

  const setTool = useCallback((next: ArrangerToolId) => {
    setToolState(next);
    gestureRef.current = null;
    setActiveGesture(false);
    setMarquee(null);
    setBandPreview(null);
    setDraggingBand(false);
    setHoverBand(false);
    setKnifeGuide(null);
  }, []);

  const applySelection = useCallback(
    (ids: readonly string[], primary?: string | null) => {
      const next = new Set(ids);
      const nextPrimary = primary !== undefined ? primary : (ids[0] ?? null);
      setSelectedIds(next);
      if (nextPrimary !== selectedId) {
        skipSessionSyncRef.current = true;
        if (nextPrimary !== null) {
          updateSession(selectWithTab(nextPrimary, 'object'));
        } else {
          updateSession({ selectedId: null });
        }
      }
    },
    [selectedId, updateSession]
  );

  const selectSingle = useCallback(
    (id: string) => {
      setSelectedIds(new Set([id]));
      if (id !== selectedId) {
        skipSessionSyncRef.current = true;
      }
      updateSession(selectWithTab(id, 'object'));
    },
    [selectedId, updateSession]
  );

  const toggleSelected = useCallback(
    (id: string) => {
      const next = new Set(selectedIds);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      const nextPrimary = next.has(id) ? id : ([...next][0] ?? null);
      applySelection([...next], nextPrimary);
    },
    [selectedIds, applySelection]
  );

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    if (selectedId !== null) {
      skipSessionSyncRef.current = true;
      updateSession({ selectedId: null });
    }
  }, [selectedId, updateSession]);

  useEffect(() => {
    const changed = selectedId !== prevSelectedIdRef.current;
    prevSelectedIdRef.current = selectedId;
    if (changed) {
      if (skipSessionSyncRef.current) {
        skipSessionSyncRef.current = false;
        return;
      }
      setSelectedIds(
        selectedId !== null && placed.has(selectedId) ? new Set([selectedId]) : new Set()
      );
      return;
    }
    setSelectedIds((current) => {
      if (current.size === 0 && selectedId !== null && placed.has(selectedId)) {
        return new Set([selectedId]);
      }
      let pruned = false;
      const next = new Set<string>();
      for (const id of current) {
        if (placed.has(id)) {
          next.add(id);
        } else {
          pruned = true;
        }
      }
      return pruned ? next : current;
    });
  }, [selectedId, placed]);

  const liveRef = useRef({
    snappedQuartersAt,
    pxPerQuarter,
    stepQ,
    rem,
    boxes,
    shownEntries,
    placed,
    orderedTrackIds,
    geometryOf,
    commit,
    newEnv,
    applySelection,
  });
  liveRef.current = {
    snappedQuartersAt,
    pxPerQuarter,
    stepQ,
    rem,
    boxes,
    shownEntries,
    placed,
    orderedTrackIds,
    geometryOf,
    commit,
    newEnv,
    applySelection,
  };

  const getTrackMetrics = useCallback(() => {
    const { boxes: curBoxes, shownEntries: curEntries, rem: curRem } = liveRef.current;
    const scroller = scrollerRef.current;
    const scrollerRect = scroller?.getBoundingClientRect();
    const scrollTop = scroller?.scrollTop ?? 0;
    const contentEl = scroller?.firstElementChild;
    const contentRect =
      contentEl instanceof HTMLElement ? contentEl.getBoundingClientRect() : undefined;
    const hasContentLayout =
      curBoxes.size > 0 && contentRect !== undefined && contentRect.height > 0;
    const contentTop = hasContentLayout ? contentRect.top : (scrollerRect?.top ?? 0) - scrollTop;
    const headerPx = RULER_HEIGHT_REM * curRem;
    const domRects: TrackBox[] = [];
    const boxRects: TrackBox[] = [];
    for (const entry of curEntries) {
      if (entry.kind !== 'track') {
        continue;
      }
      const id = entry.lane.id;
      const subLanes = entry.lane.subLanes;
      const box = curBoxes.get(id);
      if (box) {
        const top = contentTop + headerPx + box.top * curRem;
        const bottom = top + box.subHeight * subLanes * curRem;
        boxRects.push({ id, top, bottom, subLanes });
      }
      if (!hasContentLayout) {
        const el = laneEls.current.get(id);
        const rect = el?.getBoundingClientRect();
        if (rect && rect.bottom > rect.top) {
          domRects.push({ id, top: rect.top, bottom: rect.bottom, subLanes });
        }
      }
    }
    const useDom = !hasContentLayout && domRects.length > 0;
    return {
      tracks: useDom ? domRects : boxRects,
      domLaidOut: hasContentLayout || useDom,
      contentTop,
    };
  }, [scrollerRef, laneEls]);

  const getClipRects = useCallback((tracks: readonly TrackBox[]): ClipRect[] => {
    const { shownEntries: curEntries, placed: curPlaced, geometryOf: curGeom } = liveRef.current;
    const trackMap = new Map(tracks.map((track) => [track.id, track]));
    const clips: ClipRect[] = [];
    for (const entry of curEntries) {
      if (entry.kind !== 'track') {
        continue;
      }
      const track = trackMap.get(entry.lane.id);
      if (!track) {
        continue;
      }
      const subH = (track.bottom - track.top) / Math.max(1, entry.lane.subLanes);
      for (const obj of entry.lane.objects) {
        const item = curPlaced.get(obj.id);
        if (!item) {
          continue;
        }
        const geom = curGeom(item);
        const top = track.top + obj.subLane * subH;
        clips.push({
          id: obj.id,
          left: geom.left,
          right: geom.left + geom.width,
          top,
          bottom: top + subH,
        });
      }
    }
    return clips;
  }, []);

  const handleGestureMove = useCallback(
    (clientX: number, clientY: number, shiftKey: boolean, altKey: boolean, ctrlMeta: boolean) => {
      const active = gestureRef.current;
      if (!active) {
        return;
      }
      const cur = liveRef.current;
      if (active.kind === 'marquee') {
        const metrics = getTrackMetrics();
        const startClientY = active.startContentY + metrics.contentTop;
        if (!active.moved) {
          const dist = Math.hypot(clientX - active.startClientX, clientY - startClientY);
          if (dist < TOOL_DRAG_THRESHOLD_PX) {
            return;
          }
          active.moved = true;
        }
        const curWorldX = cur.snappedQuartersAt(clientX, true) * cur.pxPerQuarter;
        const minWorldX = Math.min(active.startWorldX, curWorldX);
        const maxWorldX = Math.max(active.startWorldX, curWorldX);
        const minClientY = Math.min(startClientY, clientY);
        const maxClientY = Math.max(startClientY, clientY);
        setMarquee({
          leftWorldPx: minWorldX,
          widthPx: maxWorldX - minWorldX,
          topPx: minClientY - metrics.contentTop,
          heightPx: maxClientY - minClientY,
        });
        const hits = clipsInMarquee(
          getClipRects(metrics.tracks),
          minWorldX,
          maxWorldX,
          minClientY,
          maxClientY
        );
        const nextIds = applyMarqueeSelection(active.preDragIds, hits, active.additive);
        cur.applySelection(nextIds, nextIds[0] ?? null);
        return;
      }
      if (active.kind === 'timeDraw') {
        const hereQ = cur.snappedQuartersAt(clientX, shiftKey);
        const metrics = getTrackMetrics();
        const startClientY = active.startContentY + metrics.contentTop;
        const minY = Math.min(startClientY, clientY);
        const maxY = Math.max(startClientY, clientY);
        const hitTracks = tracksIntersectingY(metrics.tracks, minY, maxY);
        const trackIds =
          hitTracks.length > 0 || metrics.domLaidOut
            ? hitTracks
            : active.targetLaneId
              ? [active.targetLaneId]
              : [];
        active.live = {
          start: Math.min(active.anchorQ, hereQ),
          end: Math.max(active.anchorQ, hereQ),
          trackIds,
        };
        setRange(active.live);
        return;
      }
      if (active.kind === 'timeBandMove') {
        syncModifiers({ altKey, ctrlKey: ctrlMeta, metaKey: ctrlMeta, shiftKey });
        if (!active.moved) {
          const dist = Math.hypot(clientX - active.startClientX, clientY - active.startClientY);
          if (dist < TOOL_DRAG_THRESHOLD_PX) {
            return;
          }
          active.moved = true;
        }
        const rawDeltaQ = cur.snappedQuartersAt(clientX, true) - active.startRawQ;
        const deltaQ = computeBandMoveDelta(
          active.originRange.start,
          rawDeltaQ,
          cur.stepQ,
          shiftKey
        );
        const metrics = getTrackMetrics();
        const overTrackId = trackIdAtY(metrics.tracks, clientY) ?? active.startTrackId;
        const fromIdx = cur.orderedTrackIds.indexOf(active.startTrackId);
        const toIdx = overTrackId ? cur.orderedTrackIds.indexOf(overTrackId) : -1;
        const rawOffset = fromIdx >= 0 && toIdx >= 0 ? toIdx - fromIdx : 0;
        const trackOffset = clampBandTrackOffset(
          active.originRange.trackIds,
          rawOffset,
          cur.orderedTrackIds
        );
        setBandPreview({
          start: active.originRange.start + deltaQ,
          end: active.originRange.end + deltaQ,
          trackIds: shiftTrackIds(active.originRange.trackIds, trackOffset, cur.orderedTrackIds),
        });
      }
    },
    [getClipRects, getTrackMetrics, syncModifiers]
  );

  useEffect(() => {
    if (!activeGesture) {
      return undefined;
    }
    const onWinMove = (rawEvent: Event) => {
      const event = rawEvent as globalThis.PointerEvent;
      handleGestureMove(
        event.clientX,
        event.clientY,
        event.shiftKey,
        event.altKey,
        event.ctrlKey || event.metaKey
      );
    };
    const finish = (cancelled: boolean, event?: globalThis.PointerEvent) => {
      const active = gestureRef.current;
      gestureRef.current = null;
      setActiveGesture(false);
      setMarquee(null);
      setBandPreview(null);
      setDraggingBand(false);
      if (!active || cancelled) {
        return;
      }
      const cur = liveRef.current;
      if (active.kind === 'timeDraw') {
        const done = active.live;
        const drawn = done.end > done.start && done.trackIds.length > 0;
        setRange(drawn ? done : null);
        if (drawn) {
          transportStore.requestPlayStart(done.start);
        } else {
          setHoverBand(false);
        }
        return;
      }
      if (active.kind === 'timeBandMove') {
        if (!active.moved || !event) {
          setRange(null);
          setHoverBand(false);
          return;
        }
        const rawDeltaQ = cur.snappedQuartersAt(event.clientX, true) - active.startRawQ;
        const deltaQ = computeBandMoveDelta(
          active.originRange.start,
          rawDeltaQ,
          cur.stepQ,
          event.shiftKey
        );
        const metrics = getTrackMetrics();
        const overTrackId = trackIdAtY(metrics.tracks, event.clientY) ?? active.startTrackId;
        const fromIdx = cur.orderedTrackIds.indexOf(active.startTrackId);
        const toIdx = overTrackId ? cur.orderedTrackIds.indexOf(overTrackId) : -1;
        const rawOffset = fromIdx >= 0 && toIdx >= 0 ? toIdx - fromIdx : 0;
        const trackOffset = clampBandTrackOffset(
          active.originRange.trackIds,
          rawOffset,
          cur.orderedTrackIds
        );
        if (deltaQ === 0 && trackOffset === 0) {
          return;
        }
        const trackSet = new Set(active.originRange.trackIds);
        const startWorld = rationalFromNumber(active.originRange.start);
        const endWorld = rationalFromNumber(active.originRange.end);
        const hasOverlap = cur.shownEntries.some(
          (entry) =>
            entry.kind === 'track' &&
            trackSet.has(entry.lane.id) &&
            entry.lane.objects.some(
              (obj) =>
                compareRational(obj.end, startWorld) > 0 && compareRational(obj.start, endWorld) < 0
            )
        );
        const shiftRange = () => {
          const nextStart = active.originRange.start + deltaQ;
          setRange({
            start: nextStart,
            end: active.originRange.end + deltaQ,
            trackIds: shiftTrackIds(active.originRange.trackIds, trackOffset, cur.orderedTrackIds),
          });
          transportStore.requestPlayStart(nextStart);
        };
        if (!hasOverlap) {
          shiftRange();
          return;
        }
        const res = cur.commit((list) =>
          moveTimeRange(list, cur.newEnv(), {
            trackIds: trackSet,
            startWorld,
            endWorld,
            deltaQ: rationalFromNumber(deltaQ),
            trackOffset,
            orderedTrackIds: cur.orderedTrackIds,
            copy: event.altKey,
          })
        );
        if (res.ok) {
          shiftRange();
          if (res.created.length > 0) {
            cur.applySelection(res.created, res.created[0]);
          }
        }
      }
    };
    const onWinUp = (rawEvent: Event) => finish(false, rawEvent as globalThis.PointerEvent);
    const onWinCancel = () => finish(true);
    const stopMove = listen(window, 'pointermove', onWinMove);
    const stopUp = listen(window, 'pointerup', onWinUp);
    const stopCancel = listen(window, 'pointercancel', onWinCancel);
    return () => {
      stopMove.terminate();
      stopUp.terminate();
      stopCancel.terminate();
    };
  }, [activeGesture, getTrackMetrics, handleGestureMove]);

  const onContentPointerDown = (event: PointerEvent<HTMLElement>) => {
    const target = event.target;
    if (event.button !== 0 || !(target instanceof Element)) {
      return;
    }
    if (tool === 'pointer') {
      if (
        target.closest('[role="gridcell"]') === null ||
        target.closest('[data-lane]') === null ||
        target.closest(
          '[role="button"], [role="rowheader"], [data-shared-edge], [data-testid="arranger-row-grip"], [data-testid="arranger-ruler"]'
        ) !== null
      ) {
        return;
      }
      const metrics = getTrackMetrics();
      gestureRef.current = {
        kind: 'marquee',
        startWorldX: snappedQuartersAt(event.clientX, true) * pxPerQuarter,
        startClientX: event.clientX,
        startContentY: event.clientY - metrics.contentTop,
        preDragIds: [...selectedIds],
        additive: event.shiftKey,
        moved: false,
      };
      setActiveGesture(true);
      return;
    }
    if (tool === 'time') {
      syncModifiers(event);
      if (
        target.closest('[role="gridcell"]') === null ||
        target.closest('[data-lane], [data-master-row]') === null
      ) {
        return;
      }
      const metrics = getTrackMetrics();
      const targetLaneId = target.closest('[data-lane]')?.getAttribute('data-lane') ?? null;
      const trackUnder =
        trackIdAtY(metrics.tracks, event.clientY) ?? (!metrics.domLaidOut ? targetLaneId : null);
      if ((event.ctrlKey || event.metaKey) && range !== null && range.end > range.start) {
        const toggleId = targetLaneId ?? trackUnder;
        if (toggleId && orderedTrackIds.includes(toggleId)) {
          const nextRange = toggleTrackInRange(range, toggleId, orderedTrackIds);
          setRange(nextRange);
          if (!nextRange) {
            setHoverBand(false);
          }
        }
        return;
      }
      const rawQ = snappedQuartersAt(event.clientX, true);
      if (writable && trackUnder && isInsideTimeBand(range, rawQ, trackUnder) && range) {
        gestureRef.current = {
          kind: 'timeBandMove',
          startClientX: event.clientX,
          startClientY: event.clientY,
          startRawQ: rawQ,
          startTrackId: trackUnder,
          originRange: range,
          moved: false,
        };
        setDraggingBand(true);
        setActiveGesture(true);
        return;
      }
      const anchor = snappedQuartersAt(event.clientX, event.shiftKey);
      const hitTracks = tracksIntersectingY(metrics.tracks, event.clientY, event.clientY);
      const normalTargetId =
        targetLaneId && orderedTrackIds.includes(targetLaneId) ? targetLaneId : null;
      const initialTracks =
        hitTracks.length > 0 || metrics.domLaidOut
          ? hitTracks
          : normalTargetId
            ? [normalTargetId]
            : [];
      const live: ArrangerRange = { start: anchor, end: anchor, trackIds: initialTracks };
      gestureRef.current = {
        kind: 'timeDraw',
        anchorQ: anchor,
        startContentY: event.clientY - metrics.contentTop,
        targetLaneId: normalTargetId,
        live,
      };
      setHoverBand(false);
      setRange(live);
      setActiveGesture(true);
    }
  };

  const onContentPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (gestureRef.current) {
      handleGestureMove(
        event.clientX,
        event.clientY,
        event.shiftKey,
        event.altKey,
        event.ctrlKey || event.metaKey
      );
      return;
    }
    const target = event.target;
    if (tool === 'time') {
      syncModifiers(event);
      if (
        !writable ||
        !(target instanceof Element) ||
        target.closest('[role="gridcell"]') === null ||
        range === null ||
        range.end <= range.start
      ) {
        setHoverBand(false);
        return;
      }
      const metrics = getTrackMetrics();
      const targetLaneId = target.closest('[data-lane]')?.getAttribute('data-lane') ?? null;
      const trackUnder =
        trackIdAtY(metrics.tracks, event.clientY) ?? (!metrics.domLaidOut ? targetLaneId : null);
      setHoverBand(isInsideTimeBand(range, snappedQuartersAt(event.clientX, true), trackUnder));
      return;
    }
    if (tool === 'knife') {
      if (
        !(target instanceof Element) ||
        target.closest('[role="rowheader"], [data-testid="arranger-ruler"]') !== null
      ) {
        setKnifeGuide(null);
        return;
      }
      const metrics = getTrackMetrics();
      const trackUnder =
        trackIdAtY(metrics.tracks, event.clientY) ??
        (!metrics.domLaidOut
          ? (target.closest('[data-lane]')?.getAttribute('data-lane') ?? null)
          : null);
      if (!trackUnder || !boxes.has(trackUnder)) {
        setKnifeGuide(null);
        return;
      }
      setKnifeGuide({ trackId: trackUnder, q: snappedQuartersAt(event.clientX, event.shiftKey) });
    }
  };

  const onContentPointerLeave = () => {
    setHoverBand(false);
    setKnifeGuide(null);
  };

  const knifeClick = useCallback(
    (objectId: string, clientX: number, shiftKey: boolean) => {
      if (!writable) {
        return;
      }
      const cutWorld = rationalFromNumber(snappedQuartersAt(clientX, shiftKey));
      if (selectedIds.size > 1 && selectedIds.has(objectId)) {
        commit((list) => splitObjectsAt(list, newEnv(), [...selectedIds], cutWorld));
      } else {
        commit((list) => splitObjectAt(list, newEnv(), objectId, cutWorld));
      }
    },
    [writable, snappedQuartersAt, selectedIds, commit, newEnv]
  );

  const commitMultiMove = useCallback(
    (
      dragId: string,
      fromTrackId: string,
      toTrackId: string,
      outcomeStart: Rational,
      baseRelativeStart: Rational
    ): boolean => {
      if (selectedIds.size <= 1 || !selectedIds.has(dragId)) {
        return false;
      }
      const deltaQ = subtractRational(outcomeStart, baseRelativeStart);
      const fromIdx = orderedTrackIds.indexOf(fromTrackId);
      const toIdx = orderedTrackIds.indexOf(toTrackId);
      const trackOffset = fromIdx >= 0 && toIdx >= 0 ? toIdx - fromIdx : 0;
      if (trackOffset === 0 && deltaQ.numerator === 0) {
        return true;
      }
      commit((list) => moveObjects(list, [...selectedIds], deltaQ, trackOffset, orderedTrackIds));
      return true;
    },
    [selectedIds, orderedTrackIds, commit]
  );

  const beginBlock = useCallback(
    (event: PointerEvent<HTMLElement>, rowId: string, kind: DragState['kind']): boolean => {
      if (event.button !== 0 || tool === 'time') {
        return true;
      }
      if (tool === 'knife') {
        knifeClick(rowId, event.clientX, event.shiftKey);
        return true;
      }
      if (tool === 'pointer' && kind === 'move' && event.shiftKey) {
        toggleSelected(rowId);
        return true;
      }
      if (
        !(tool === 'pointer' && kind === 'move' && selectedIds.size > 1 && selectedIds.has(rowId))
      ) {
        selectSingle(rowId);
      }
      return false;
    },
    [tool, knifeClick, toggleSelected, selectedIds, selectSingle]
  );

  const finishMove = useCallback(
    (
      dragId: string,
      fromTrackId: string,
      targetTrackId: string | null,
      travelled: boolean,
      shiftKey: boolean,
      outcomeStart: Rational,
      baseRelativeStart: Rational
    ): boolean => {
      if (!travelled) {
        if (selectedIds.size > 1 && selectedIds.has(dragId) && !shiftKey) {
          selectSingle(dragId);
        }
        return true;
      }
      if (targetTrackId === null) {
        return true;
      }
      return commitMultiMove(dragId, fromTrackId, targetTrackId, outcomeStart, baseRelativeStart);
    },
    [selectedIds, selectSingle, commitMultiMove]
  );

  const handleBlockClick = useCallback(
    (
      event: MouseEvent<HTMLElement>,
      objectId: string,
      onPlayStartBlockClick: (event: MouseEvent<HTMLElement>, id: string) => boolean,
      openPrimary: (id: string) => void
    ) => {
      if (tool === 'knife' || (tool === 'pointer' && event.shiftKey)) {
        return;
      }
      if (tool === 'time' && (event.ctrlKey || event.metaKey)) {
        event.stopPropagation();
        return;
      }
      if (tool === 'pointer' || onPlayStartBlockClick(event, objectId)) {
        if (!(tool === 'pointer' && selectedIds.size > 1 && selectedIds.has(objectId))) {
          updateSession(selectWithTab(objectId, 'object'));
          openPrimary(objectId);
        }
      }
    },
    [tool, selectedIds, updateSession]
  );

  const handleBlockDoubleClick = useCallback(
    (event: MouseEvent<HTMLElement>, objectId: string, openPrimary: (id: string) => void) => {
      if (tool === 'knife') {
        event.stopPropagation();
        return;
      }
      event.stopPropagation();
      updateSession(selectWithTab(objectId, 'object'));
      openPrimary(objectId);
    },
    [tool, updateSession]
  );

  const isMultiLifted = useCallback(
    (drag: DragState | null, movedAny: boolean, objectId: string): boolean =>
      drag !== null &&
      drag.kind === 'move' &&
      movedAny &&
      selectedIds.size > 1 &&
      selectedIds.has(drag.id) &&
      selectedIds.has(objectId),
    [selectedIds]
  );

  const blockTransform = useCallback(
    (
      item: PlacedRowObject,
      drag: DragState | null,
      movedAny: boolean,
      moveExtra: MoveExtra | null,
      freeShiftPx: number,
      curPxPerQuarter: number
    ): string | undefined => {
      if (!drag || drag.kind !== 'move' || !movedAny || !moveExtra) {
        return undefined;
      }
      const isAnchorChain = item.chain.some((link) => link.id === drag.id);
      const isMulti = selectedIds.size > 1 && selectedIds.has(drag.id) && selectedIds.has(item.key);
      if (!isAnchorChain && !isMulti) {
        return undefined;
      }
      const dy = moveExtra.y - moveExtra.startY;
      if (isAnchorChain) {
        return `translateY(${dy}px)`;
      }
      const dx = clampClipShiftPx(item.world, freeShiftPx, curPxPerQuarter);
      return `translate(${dx}px, ${dy}px)`;
    },
    [selectedIds]
  );

  const onKey = (event: KeyboardEvent<HTMLElement>): boolean => {
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
    ) {
      return false;
    }
    const nextTool = arrangerToolForKey(event);
    if (nextTool) {
      event.preventDefault();
      setTool(nextTool);
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      gestureRef.current = null;
      setActiveGesture(false);
      setMarquee(null);
      setBandPreview(null);
      setDraggingBand(false);
      setHoverBand(false);
      setRange(null);
      clearSelection();
      return true;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') {
      event.preventDefault();
      if (!writable) {
        return true;
      }
      const ids = [...selectedIds].filter((id) => placed.has(id));
      const targets =
        ids.length > 0 ? ids : selectedId !== null && placed.has(selectedId) ? [selectedId] : [];
      if (targets.length > 0) {
        const res = commit((list) => duplicateObjects(list, newEnv(), targets, true));
        if (res.ok && res.created.length > 0) {
          applySelection(res.created, res.created[0]);
        }
      }
      return true;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (!writable) {
        return false;
      }
      if (range !== null && range.end > range.start && range.trackIds.length > 0) {
        event.preventDefault();
        const activeRange = range;
        commit((list) =>
          deleteTimeRange(
            list,
            newEnv(),
            new Set(activeRange.trackIds),
            rationalFromNumber(activeRange.start),
            rationalFromNumber(activeRange.end)
          )
        );
        setRange(null);
        setHoverBand(false);
        return true;
      }
      if (selectedIds.size > 1) {
        event.preventDefault();
        const ids = [...selectedIds].filter((id) => placed.has(id));
        if (ids.length > 0) {
          commit((list) => deleteObjects(list, ids));
        }
        clearSelection();
        return true;
      }
      const singleId = selectedIds.size === 1 ? [...selectedIds][0] : selectedId;
      if (singleId !== null && singleId !== undefined && placed.has(singleId)) {
        event.preventDefault();
        remove(singleId);
        clearSelection();
        return true;
      }
    }
    return false;
  };

  const bandCursor: 'grab' | 'copy' | 'grabbing' | undefined =
    !writable || tool !== 'time' || range === null || range.end <= range.start
      ? undefined
      : draggingBand
        ? modifiers.alt
          ? 'copy'
          : 'grabbing'
        : hoverBand
          ? modifiers.alt
            ? 'copy'
            : 'grab'
          : undefined;

  const shownRange = bandPreview ?? range;

  return {
    tool,
    selectedIds,
    range,
    selectSingle,
    toggleSelected,
    clearSelection,
    beginBlock,
    finishMove,
    handleBlockClick,
    handleBlockDoubleClick,
    knifeClick,
    commitMultiMove,
    isMultiLifted,
    blockTransform,
    ignoreContentClick: (event: MouseEvent<HTMLElement>) =>
      tool === 'knife' || (tool === 'time' && (event.ctrlKey || event.metaKey)),
    scrollerProps: arrangerToolProps(tool, bandCursor),
    contentProps: {
      onPointerDown: onContentPointerDown,
      onPointerMove: onContentPointerMove,
      onPointerLeave: onContentPointerLeave,
    },
    onKey,
    strip: (
      <ArrangerToolStrip
        tool={tool}
        onTool={(next) => {
          setTool(next);
          scrollerRef.current?.focus({ preventScroll: true });
        }}
      />
    ),
    overlays: (px: number, layout: TimelineLayout) => (
      <>
        <ArrangerTimeBand
          range={shownRange}
          px={px}
          layout={layout}
          boxes={boxes}
          subLanesByTrack={subLanesByTrack}
          rem={rem}
        />
        <ArrangerMarquee marquee={marquee} layout={layout} />
        <ArrangerKnifeGuide
          guide={tool === 'knife' ? knifeGuide : null}
          px={px}
          layout={layout}
          boxes={boxes}
          subLanesByTrack={subLanesByTrack}
          rem={rem}
        />
      </>
    ),
  };
}

/**
 * The Follow playback switch (default on) and its mode (default Page), both local to the panel. While
 * playing, Page flips the view when the playhead leaves the lane; Continuous keeps the playhead at 40%
 * of the lane (state machine: `followStep`). A real user scroll or zoom pauses it for the rest of that
 * play; every Play start, toggle and mode change resumes. Driven by the play position the playhead
 * already reads each frame. A continuous scroll sets the scroller's own `scrollLeft` (the panel's
 * scroll handler keeps its logical position in sync, as for a wheel scroll), so no React state changes
 * per frame; only a windowed timeline (over 4M px) goes through `commit`.
 */
export function useArrangerFollow({
  pxPerQuarter,
  scrollRef,
  visibleWidth,
  maxScroll,
  scrollerRef,
  commit,
}: {
  pxPerQuarter: number;
  scrollRef: { current: number };
  visibleWidth: number;
  maxScroll: number;
  scrollerRef: { current: HTMLElement | null };
  commit: (scrollLeft: number) => void;
}) {
  const [on, setOn] = useState(true);
  const [mode, setModeState] = useState<FollowMode>('page');
  const machine = useRef<FollowState>(initialFollow);
  const live = useRef({ pxPerQuarter, visibleWidth, maxScroll, commit });
  const lastPx = useRef(pxPerQuarter);
  const send = useCallback((event: FollowEvent) => {
    const out = followStep(machine.current, event);
    machine.current = out.state;
    return out.scrollLeft;
  }, []);
  useEffect(() => {
    live.current = { pxPerQuarter, visibleWidth, maxScroll, commit };
    if (lastPx.current !== pxPerQuarter) {
      lastPx.current = pxPerQuarter;
      send({ type: 'userScroll' });
    }
  });
  const onPosition = useCallback(
    (quarters: number | null) => {
      if (quarters === null) {
        return;
      }
      const now = live.current;
      const next = send({
        type: 'frame',
        here: scrollRef.current,
        visibleWidth: now.visibleWidth,
        playheadPx: quarters * now.pxPerQuarter,
        maxScroll: now.maxScroll,
      });
      if (next === null) {
        return;
      }
      const scroller = scrollerRef.current;
      const windowed = now.maxScroll + now.visibleWidth > SAFE_TIMELINE_WIDTH;
      if (machine.current.mode === 'continuous' && scroller && !windowed) {
        scrollRef.current = next;
        scroller.scrollLeft = next;
      } else {
        now.commit(next);
      }
    },
    [scrollRef, scrollerRef, send]
  );
  return {
    on,
    mode,
    onPosition,
    onPlayStart: () => {
      send({ type: 'playStart' });
    },
    onUserScroll: () => {
      send({ type: 'userScroll' });
    },
    toggle: () => {
      send({ type: 'toggle' });
      setOn(machine.current.on);
    },
    setMode: (next: FollowMode) => {
      send({ type: 'mode', mode: next });
      setModeState(next);
    },
  };
}
