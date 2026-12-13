import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react';
import { normalizeWheelDelta } from '../../../../lib/core';
import { useStore } from '../../../../lib/core/react';
import { Button, SegmentedControl, Select } from '../../../../ui';
import { useLiveAudition } from '../../audio/liveAudition';
import { PREVIEW_BUS_ID } from '../../audio/types';
import {
  useCompositionSettingsActions,
  useCompositionSettingsSelector,
} from '../../compositionSettings';
import { useDeskSelector } from '../../desk';
import { useGatedStore } from '../../PanelParkGate';
import { DEFAULT_TRACK_PALETTE } from '../../scene/arrangerLanes';
import { findScoreNoteAudition } from '../../scene/auditionBus';
import { useOptionalSceneEvaluationSelector } from '../../scene/SceneEvaluationContext';
import { useSceneSessionSelector } from '../../scene/sceneSession';
import { trackColorCss, trackDataOf } from '../../scene/sceneTypes';
import {
  buildScoreDocument,
  type ScoreScope,
  type ScoreSourceMode,
} from '../../scene/scoreAdapter';
import { clearScorePlaybackFilter, setScorePlaybackFilter } from '../../scene/scorePlaybackFilter';
import {
  MAX_SCORE_ZOOM,
  MIN_SCORE_ZOOM,
  SCORE_ZOOM_STEP,
  clampScoreZoom,
  scoreSessionStore,
  updateScoreSession,
} from '../../scene/scoreSession';
import { parseMeter } from '../../transport';
import { panElementScroll, useMiddleMousePan, useNonPassiveWheel } from '../useMiddleMousePan';
import type { ScoreHouseStyle } from './houseStyle';
import { ensureHouseStyleLoaded, isHouseStyleLoaded } from './houseStyleFonts';
import {
  SCORE_CHUNK_MEASURES,
  SCORE_CHUNK_OVERSCAN_PX,
  SCORE_MAX_CACHED_CHUNKS,
  applyScoreSvgZoom,
  assembleVirtualScoreLayout,
  buildInitialChunkDescriptors,
  computeVisibleChunkRange,
  getDocumentMeasureCount,
  recomputeChunkPositions,
  renderScoreGhostHeaderSvg,
  type RenderedScoreChunk,
  type RenderedScoreGhostHeader,
  type ScoreChunkDescriptor,
} from './scoreChunks';
import {
  KEY_SIGNATURE_OPTIONS,
  ScoreDisplayPopover,
  ScoreSubsetPopover,
  parseKeySignatureOption,
} from './ScoreHeaderPopovers';
import {
  ScoreObjectBandBackdrop,
  ScoreObjectBandPills,
  buildScoreObjectBands,
  resolveClickedScoreNoteId,
  syncScoreMuteDom,
  syncScoreObjectFocusDom,
  syncSelectedScoreNoteDom,
  type ScoreObjectFocusMode,
} from './ScoreObjectBands';
import {
  CLEF_LABELS,
  EMPTY_IDS,
  EMPTY_LAYOUT,
  emptyMessageForScope,
  formatAnchorPitchMeta,
  formatBeatInMeasure,
  formatDurationBeats,
  sameScoreBlocks,
  sameScoreEvaluation,
  sameScoreMuteState,
  scopeLabel,
  selectScoreBlocks,
  selectScoreMuteState,
} from './scorePanelSelectors';
import { useScorePlayhead } from './useScorePlayhead';
import {
  renderScoreToSvg,
  type RenderedScoreLayout,
  type ScoreNoteAnchor,
} from './vexflowRenderer';
import classes from './ScorePanel.module.css';

const SCORE_WHEEL_ZOOM_SENSITIVITY = 0.0015;

function evictDistantChunks(
  cache: Map<number, RenderedScoreChunk>,
  firstVisible: number,
  lastVisible: number
): void {
  if (cache.size <= SCORE_MAX_CACHED_CHUNKS) {
    return;
  }
  const center = (firstVisible + lastVisible) / 2;
  const removable = [...cache.keys()]
    .filter((idx) => idx < firstVisible || idx > lastVisible)
    .sort((a, b) => Math.abs(b - center) - Math.abs(a - center));
  for (const idx of removable) {
    if (cache.size <= SCORE_MAX_CACHED_CHUNKS) {
      break;
    }
    const chunk = cache.get(idx);
    chunk?.wrapper.remove();
    cache.delete(idx);
  }
}

export function ScorePanel() {
  const session = useStore(useGatedStore(scoreSessionStore));
  const activeSceneId = useSceneSessionSelector((s) => s.activeSceneId);
  const selectedId = useSceneSessionSelector((s) =>
    session.scope === 'clip' ? s.selectedId : null
  );
  const blocks = useDeskSelector(
    (snapshot) => selectScoreBlocks(snapshot.allDataBlocks, activeSceneId, selectedId),
    sameScoreBlocks
  );
  const muteState = useDeskSelector(
    (snapshot) => selectScoreMuteState(snapshot.allDataBlocks, activeSceneId),
    sameScoreMuteState
  );
  // Use `previewEvaluation` (`includeMuted: true`) so muting/soloing dims lanes instead of erasing notes.
  const evaluation = useOptionalSceneEvaluationSelector(
    (value) => value?.previewEvaluation ?? value?.evaluation ?? null,
    sameScoreEvaluation
  );

  const meter = useCompositionSettingsSelector((s) => s.transport.meter);
  const pitchSet = useCompositionSettingsSelector((s) => s.pitchSet);
  const notation = useCompositionSettingsSelector((s) => s.notation);
  const notationRoot = useCompositionSettingsSelector((s) => s.notationRoot);
  const keySignature = useCompositionSettingsSelector((s) => s.keySignature);
  const { setKeySignature } = useCompositionSettingsActions();
  const liveAudition = useLiveAudition(PREVIEW_BUS_ID);

  const [loadedStyle, setLoadedStyle] = useState<ScoreHouseStyle | null>(() =>
    isHouseStyleLoaded(session.scoreStyle) ? session.scoreStyle : null
  );
  const fontReady = isHouseStyleLoaded(session.scoreStyle) || loadedStyle === session.scoreStyle;
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [hoveredObject, setHoveredObject] = useState<{
    readonly objectId: string;
    readonly source: 'bracket' | 'note';
  } | null>(null);
  const [lockedObjectId, setLockedObjectId] = useState<string | null>(null);
  const [layout, setLayout] = useState<RenderedScoreLayout>(EMPTY_LAYOUT);

  const svgHostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const gutterInnerRef = useRef<HTMLDivElement>(null);
  const ghostOverlayRef = useRef<HTMLDivElement>(null);
  const ghostInnerRef = useRef<HTMLDivElement>(null);
  const ghostHeaderRef = useRef<RenderedScoreGhostHeader>({
    svg: null,
    logicalWidth: 0,
    logicalHeight: 0,
  });
  const scrollRef = useRef<HTMLDivElement>(null);
  const selectedElsRef = useRef<Element[]>([]);
  const activeObjectElsRef = useRef<Element[]>([]);
  const mutedElsRef = useRef<Element[]>([]);
  const hoveredObjectRef = useRef<{
    readonly objectId: string;
    readonly source: 'bracket' | 'note';
  } | null>(null);

  const chunkDescriptorsRef = useRef<readonly ScoreChunkDescriptor[]>([]);
  const chunkExactWidthsRef = useRef<Map<number, number>>(new Map());
  const renderedChunksRef = useRef<Map<number, RenderedScoreChunk>>(new Map());
  const mountedRangeRef = useRef<{ readonly first: number; readonly last: number } | null>(null);
  const zoomPctRef = useRef<number>(session.zoom);
  zoomPctRef.current = session.zoom;
  const zoomRef = useRef<number>(session.zoom / 100);
  zoomRef.current = session.zoom / 100;
  const pendingZoomAnchorRef = useRef<{
    readonly scrollLeft: number;
    readonly scrollTop: number;
  } | null>(null);

  useEffect(() => {
    if (fontReady) {
      return undefined;
    }
    let mounted = true;
    const targetStyle = session.scoreStyle;
    void ensureHouseStyleLoaded(targetStyle).then(() => {
      if (mounted) {
        setLoadedStyle(targetStyle);
      }
    });
    return () => {
      mounted = false;
    };
  }, [fontReady, session.scoreStyle]);

  useEffect(() => {
    if (session.scope === 'custom' && session.playShownOnly) {
      setScorePlaybackFilter({
        active: true,
        allowedTrackIds: session.customTrackIds,
        allowedObjectIds: session.customObjectIds,
      });
    } else {
      clearScorePlaybackFilter();
    }
  }, [session.scope, session.playShownOnly, session.customTrackIds, session.customObjectIds]);

  useEffect(() => () => clearScorePlaybackFilter(), []);

  const activeCustomTrackIds = session.scope === 'custom' ? session.customTrackIds : EMPTY_IDS;
  const activeCustomObjectIds = session.scope === 'custom' ? session.customObjectIds : EMPTY_IDS;

  const scoreDoc = useMemo(
    () =>
      buildScoreDocument({
        blocks,
        sceneId: activeSceneId,
        evaluation,
        scope: session.scope,
        sourceMode: session.sourceMode,
        focusedObjectId: selectedId,
        customTrackIds: activeCustomTrackIds,
        customObjectIds: activeCustomObjectIds,
        timeSignature: parseMeter(meter),
        pitchSet,
        options: {
          notationId: notation,
          notationRoot,
          keySignature,
          showDynamics: session.showDynamics,
          showArticulations: session.staccatoShorthand,
          staccatoShorthand: session.staccatoShorthand,
          divisi: session.divisi,
        },
      }),
    [
      blocks,
      activeSceneId,
      evaluation,
      session.scope,
      session.sourceMode,
      selectedId,
      activeCustomTrackIds,
      activeCustomObjectIds,
      meter,
      pitchSet,
      notation,
      notationRoot,
      keySignature,
      session.showDynamics,
      session.staccatoShorthand,
      session.divisi,
    ]
  );

  // Defer rapid scene/modifier edits so pointer drags in Arranger or Piano Roll stay fluid.
  const deferredScoreDoc = useDeferredValue(scoreDoc);
  const activeDocRef = useRef(deferredScoreDoc);
  activeDocRef.current = deferredScoreDoc;
  const displayOptsRef = useRef({
    showDynamics: session.showDynamics,
    showSlurs: session.showSlurs,
    showArticulations: session.staccatoShorthand,
    scoreStyle: session.scoreStyle,
  });
  displayOptsRef.current = {
    showDynamics: session.showDynamics,
    showSlurs: session.showSlurs,
    showArticulations: session.staccatoShorthand,
    scoreStyle: session.scoreStyle,
  };

  const syncVisibleChunks = useCallback((forceRemount: boolean) => {
    const host = svgHostRef.current;
    const doc = activeDocRef.current;
    const chunks = chunkDescriptorsRef.current;
    if (!host) {
      return;
    }

    if (doc.staves.length === 0 || chunks.length === 0) {
      host.replaceChildren();
      renderedChunksRef.current.clear();
      mountedRangeRef.current = null;
      setLayout(EMPTY_LAYOUT);
      return;
    }

    const scroller = scrollRef.current;
    const scrollLeft = scroller?.scrollLeft ?? 0;
    const viewportWidth = scroller?.clientWidth ?? 0;
    const zoom = zoomRef.current;
    const range = computeVisibleChunkRange(
      chunks,
      scrollLeft,
      viewportWidth,
      zoom,
      SCORE_CHUNK_OVERSCAN_PX
    );
    if (!range) {
      return;
    }

    const prevRange = mountedRangeRef.current;
    if (
      !forceRemount &&
      prevRange &&
      prevRange.first === range.first &&
      prevRange.last === range.last
    ) {
      return;
    }

    const cache = renderedChunksRef.current;
    const exactWidths = chunkExactWidthsRef.current;
    const opts = displayOptsRef.current;
    let widthsChanged = false;

    for (let idx = range.first; idx <= range.last; idx += 1) {
      if (cache.has(idx)) {
        continue;
      }
      const desc = chunks[idx];
      const wrapper = document.createElement('div');
      wrapper.className = classes.scoreChunk;
      wrapper.dataset.scoreChunk = String(idx);
      const rendered = renderScoreToSvg(wrapper, doc, {
        zoom: 1,
        showDynamics: opts.showDynamics,
        showSlurs: opts.showSlurs,
        showArticulations: opts.showArticulations,
        scoreStyle: opts.scoreStyle,
        measureRange: { start: desc.startMeasure, end: desc.endMeasure },
      });
      cache.set(idx, {
        chunkIndex: idx,
        startMeasure: desc.startMeasure,
        endMeasure: desc.endMeasure,
        logicalWidth: rendered.width,
        logicalHeight: rendered.height,
        wrapper,
        svg: rendered.svg,
        staves: rendered.staves,
        measures: rendered.measures,
        noteAnchors: rendered.noteAnchors,
      });
      if (Math.abs(rendered.width - desc.logicalWidth) > 0.5) {
        exactWidths.set(idx, rendered.width);
        widthsChanged = true;
      }
    }

    const updatedChunks = widthsChanged ? recomputeChunkPositions(chunks, exactWidths) : chunks;
    if (widthsChanged) {
      chunkDescriptorsRef.current = updatedChunks;
    }

    // Mount only the visible chunk wrappers so live SVG DOM node count stays bounded.
    const fragment = document.createDocumentFragment();
    for (let idx = range.first; idx <= range.last; idx += 1) {
      const chunk = cache.get(idx);
      const desc = updatedChunks[idx];
      if (!chunk || !desc) {
        continue;
      }
      const leftPx = Math.round(desc.logicalLeft * zoom);
      const rightPx = Math.round((desc.logicalLeft + chunk.logicalWidth) * zoom);
      const chunkW = Math.max(1, rightPx - leftPx);
      const chunkH = Math.max(1, Math.round(chunk.logicalHeight * zoom));
      applyScoreSvgZoom(chunk.svg, chunk.logicalWidth, chunk.logicalHeight, zoom, chunkW, chunkH);
      chunk.wrapper.style.left = `${leftPx}px`;
      chunk.wrapper.style.width = `${chunkW}px`;
      chunk.wrapper.style.height = `${chunkH}px`;
      fragment.appendChild(chunk.wrapper);
    }
    host.replaceChildren(fragment);
    mountedRangeRef.current = range;
    evictDistantChunks(cache, range.first, range.last);

    setLayout(assembleVirtualScoreLayout(doc, updatedChunks, cache, zoom));
  }, []);

  // Rebuild chunk descriptors & render only the visible window when score content or display options change.
  useEffect(() => {
    if (!fontReady) {
      return;
    }
    const measureCount = getDocumentMeasureCount(deferredScoreDoc);
    if (deferredScoreDoc.staves.length === 0 || measureCount === 0) {
      chunkDescriptorsRef.current = [];
      chunkExactWidthsRef.current = new Map();
      renderedChunksRef.current.clear();
      mountedRangeRef.current = null;
      svgHostRef.current?.replaceChildren();
      setLayout(EMPTY_LAYOUT);
      return;
    }
    chunkDescriptorsRef.current = buildInitialChunkDescriptors(
      deferredScoreDoc,
      SCORE_CHUNK_MEASURES
    );
    chunkExactWidthsRef.current = new Map();
    renderedChunksRef.current.clear();
    mountedRangeRef.current = null;
    syncVisibleChunks(true);
  }, [
    deferredScoreDoc,
    session.showDynamics,
    session.showSlurs,
    session.staccatoShorthand,
    session.scoreStyle,
    fontReady,
    syncVisibleChunks,
  ]);

  const syncGhostOverlayVisibility = useCallback(() => {
    const overlay = ghostOverlayRef.current;
    const scroller = scrollRef.current;
    if (!overlay || !scroller) {
      return;
    }
    const ghostW = ghostHeaderRef.current.logicalWidth;
    const thresholdPx = Math.max(48, ghostW * zoomRef.current * 0.85);
    const visible = ghostW > 0 && scroller.scrollLeft > thresholdPx;
    overlay.dataset.visible = visible ? 'true' : 'false';
  }, []);

  // Build the lightweight MuseScore-style ghost clef + key signature header when staves/key change.
  useEffect(() => {
    const host = ghostInnerRef.current;
    const overlay = ghostOverlayRef.current;
    if (!host || !fontReady) {
      return;
    }
    if (deferredScoreDoc.staves.length === 0) {
      host.replaceChildren();
      ghostHeaderRef.current = { svg: null, logicalWidth: 0, logicalHeight: 0 };
      if (overlay) {
        overlay.dataset.visible = 'false';
        overlay.style.width = '0px';
      }
      return;
    }
    const rendered = renderScoreGhostHeaderSvg(host, deferredScoreDoc, {
      zoom: 1,
      scoreStyle: session.scoreStyle,
    });
    ghostHeaderRef.current = rendered;
    const zoom = zoomRef.current;
    applyScoreSvgZoom(rendered.svg, rendered.logicalWidth, rendered.logicalHeight, zoom);
    if (overlay) {
      overlay.style.width = `${Math.ceil((rendered.logicalWidth + 14) * zoom)}px`;
    }
    syncGhostOverlayVisibility();
  }, [deferredScoreDoc, fontReady, session.scoreStyle, syncGhostOverlayVisibility]);

  // Apply zoom purely via SVG viewBox scaling + chunk repositioning (zero VexFlow re-engraving).
  useLayoutEffect(() => {
    const chunks = chunkDescriptorsRef.current;
    const cache = renderedChunksRef.current;
    const zoom = session.zoom / 100;
    const ghost = ghostHeaderRef.current;
    if (ghost.svg && ghost.logicalWidth > 0) {
      applyScoreSvgZoom(ghost.svg, ghost.logicalWidth, ghost.logicalHeight, zoom);
      if (ghostOverlayRef.current) {
        ghostOverlayRef.current.style.width = `${Math.ceil((ghost.logicalWidth + 14) * zoom)}px`;
      }
    }
    if (chunks.length === 0 || cache.size === 0) {
      pendingZoomAnchorRef.current = null;
      syncGhostOverlayVisibility();
      return;
    }
    const range = mountedRangeRef.current;
    if (range) {
      for (let idx = range.first; idx <= range.last; idx += 1) {
        const chunk = cache.get(idx);
        const desc = chunks[idx];
        if (!chunk || !desc) {
          continue;
        }
        const leftPx = Math.round(desc.logicalLeft * zoom);
        const rightPx = Math.round((desc.logicalLeft + chunk.logicalWidth) * zoom);
        const chunkW = Math.max(1, rightPx - leftPx);
        const chunkH = Math.max(1, Math.round(chunk.logicalHeight * zoom));
        applyScoreSvgZoom(chunk.svg, chunk.logicalWidth, chunk.logicalHeight, zoom, chunkW, chunkH);
        chunk.wrapper.style.left = `${leftPx}px`;
        chunk.wrapper.style.width = `${chunkW}px`;
        chunk.wrapper.style.height = `${chunkH}px`;
      }
    }
    const scaledLayout = assembleVirtualScoreLayout(activeDocRef.current, chunks, cache, zoom);
    if (stageRef.current && scaledLayout.width > 0 && scaledLayout.height > 0) {
      stageRef.current.style.width = `${scaledLayout.width}px`;
      stageRef.current.style.height = `${scaledLayout.height}px`;
    }
    if (gutterInnerRef.current && scaledLayout.height > 0) {
      gutterInnerRef.current.style.height = `${scaledLayout.height}px`;
    }
    const anchor = pendingZoomAnchorRef.current;
    pendingZoomAnchorRef.current = null;
    const scroller = scrollRef.current;
    if (anchor && scroller) {
      const maxLeft =
        scroller.clientWidth > 0
          ? Math.max(0, scaledLayout.width - scroller.clientWidth)
          : anchor.scrollLeft;
      const maxTop =
        scroller.clientHeight > 0
          ? Math.max(0, scaledLayout.height - scroller.clientHeight)
          : anchor.scrollTop;
      scroller.scrollLeft = Math.min(maxLeft, Math.max(0, anchor.scrollLeft));
      scroller.scrollTop = Math.min(maxTop, Math.max(0, anchor.scrollTop));
      const translateY = `translateY(${-scroller.scrollTop}px)`;
      if (gutterInnerRef.current) {
        gutterInnerRef.current.style.transform = translateY;
      }
      if (ghostInnerRef.current) {
        ghostInnerRef.current.style.transform = translateY;
      }
    }
    syncVisibleChunks(false);
    syncGhostOverlayVisibility();
    setLayout(
      assembleVirtualScoreLayout(activeDocRef.current, chunkDescriptorsRef.current, cache, zoom)
    );
  }, [session.zoom, syncVisibleChunks, syncGhostOverlayVisibility]);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver(() => {
      syncVisibleChunks(false);
    });
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [syncVisibleChunks]);

  const selectedAnchor: ScoreNoteAnchor | null = useMemo(() => {
    if (!selectedNoteId) {
      return null;
    }
    return layout.noteAnchors.find((anchor) => anchor.noteId === selectedNoteId) ?? null;
  }, [layout.noteAnchors, selectedNoteId]);

  const staffMetaById = useMemo(() => {
    const byId = new Map(blocks.map((block) => [block.id, block]));
    const trackOrderIndex = new Map<string, number>();
    let trackSeq = 0;
    for (const block of blocks) {
      const td = trackDataOf(block);
      if (td && td.isReturn !== true && !trackOrderIndex.has(block.id)) {
        trackOrderIndex.set(block.id, trackSeq);
        trackSeq += 1;
      }
    }
    const map = new Map<
      string,
      { readonly clefLabel: string; readonly label: string; readonly colorCss?: string }
    >();
    let fallbackIdx = 0;
    for (const staff of deferredScoreDoc.staves) {
      const handSuffix = staff.hand === 'upper' ? ' (RH)' : staff.hand === 'lower' ? ' (LH)' : '';
      const trackData = trackDataOf(byId.get(staff.trackId));
      const paletteIdx = trackOrderIndex.get(staff.trackId) ?? fallbackIdx;
      const resolvedColor =
        trackData?.color !== undefined
          ? trackData.color
          : DEFAULT_TRACK_PALETTE[paletteIdx % DEFAULT_TRACK_PALETTE.length];
      map.set(staff.id, {
        label: `${staff.label}${handSuffix}`,
        clefLabel: CLEF_LABELS[staff.clef],
        colorCss: trackColorCss(resolvedColor),
      });
      fallbackIdx += 1;
    }
    return map;
  }, [blocks, deferredScoreDoc.staves]);

  const allObjectBands = useMemo(
    () =>
      buildScoreObjectBands({
        blocks,
        layout,
        scope: session.scope,
        sourceMode: session.sourceMode,
        focusedObjectId: selectedId,
        customTrackIds: activeCustomTrackIds,
        customObjectIds: activeCustomObjectIds,
      }),
    [
      blocks,
      layout,
      session.scope,
      session.sourceMode,
      selectedId,
      activeCustomTrackIds,
      activeCustomObjectIds,
    ]
  );

  const objectBands = session.showObjectBoundaries ? allObjectBands : [];

  const bandByObjectId = useMemo(
    () => new Map(allObjectBands.map((band) => [band.objectId, band])),
    [allObjectBands]
  );

  const selectedNoteObjectColor = selectedAnchor?.sourceObjectId
    ? (bandByObjectId.get(selectedAnchor.sourceObjectId)?.colorCss ?? null)
    : null;

  useEffect(() => {
    syncSelectedScoreNoteDom(
      svgHostRef.current,
      selectedNoteId,
      selectedNoteObjectColor,
      selectedElsRef
    );
  }, [selectedNoteId, selectedNoteObjectColor, layout]);

  const effectiveLockedObjectId =
    session.showObjectBoundaries && lockedObjectId !== null && bandByObjectId.has(lockedObjectId)
      ? lockedObjectId
      : null;
  const effectiveHoveredObjectId =
    session.showObjectBoundaries &&
    hoveredObject !== null &&
    bandByObjectId.has(hoveredObject.objectId)
      ? hoveredObject.objectId
      : null;
  const effectiveHoveredBracketId =
    hoveredObject?.source === 'bracket' ? effectiveHoveredObjectId : null;
  const selectedNoteObjectId =
    session.showObjectBoundaries &&
    selectedAnchor?.sourceObjectId &&
    bandByObjectId.has(selectedAnchor.sourceObjectId)
      ? selectedAnchor.sourceObjectId
      : null;
  const effectivePlainFocusObjectId = effectiveHoveredObjectId ?? selectedNoteObjectId;
  const objectFocusMode: ScoreObjectFocusMode =
    effectiveLockedObjectId !== null
      ? 'locked'
      : effectivePlainFocusObjectId !== null
        ? 'hover'
        : 'none';
  const activeFocusObjectId = effectiveLockedObjectId ?? effectivePlainFocusObjectId;

  const mutedTrackSet = useMemo(() => new Set(muteState.mutedTrackIds), [muteState.mutedTrackIds]);
  const mutedObjectSet = useMemo(
    () => new Set(muteState.mutedObjectIds),
    [muteState.mutedObjectIds]
  );

  useEffect(() => {
    syncScoreObjectFocusDom(
      svgHostRef.current,
      activeFocusObjectId,
      objectFocusMode,
      activeObjectElsRef
    );
  }, [activeFocusObjectId, objectFocusMode, layout]);

  useEffect(() => {
    syncScoreMuteDom(
      svgHostRef.current,
      ghostInnerRef.current,
      muteState.mutedTrackIds,
      muteState.mutedObjectIds,
      mutedElsRef
    );
  }, [muteState, layout, fontReady]);

  const setHoveredObjectIfChanged = useCallback(
    (objectId: string | null, source: 'bracket' | 'note' = 'note') => {
      const prev = hoveredObjectRef.current;
      if (objectId === null) {
        if (prev !== null) {
          hoveredObjectRef.current = null;
          setHoveredObject(null);
        }
        return;
      }
      if (prev?.objectId !== objectId || prev.source !== source) {
        const next = { objectId, source } as const;
        hoveredObjectRef.current = next;
        setHoveredObject(next);
      }
    },
    []
  );

  const handleToggleLockObject = useCallback((objectId: string) => {
    setSelectedNoteId(null);
    setLockedObjectId((prev) => (prev === objectId ? null : objectId));
  }, []);

  const selectedTrackName = useMemo(() => {
    if (!selectedAnchor) {
      return '';
    }
    const staff = layout.staves.find((entry) => entry.staffId === selectedAnchor.staffId);
    return staff?.label ?? selectedAnchor.trackId;
  }, [layout.staves, selectedAnchor]);

  const handleAutoScroll = useCallback(() => {
    syncVisibleChunks(false);
    syncGhostOverlayVisibility();
  }, [syncVisibleChunks, syncGhostOverlayVisibility]);

  const {
    playStartRef,
    playheadRef,
    followOn,
    followPaused,
    pauseFollow,
    toggleOrResumeFollow,
    seekToQuarter,
    seekAtStageX,
  } = useScorePlayhead({
    activeSceneId,
    timeMap: layout.timeMap,
    stageWidth: layout.width,
    scrollRef,
    onAutoScroll: handleAutoScroll,
  });

  const syncScoreScrollPositions = useCallback(() => {
    const scroller = scrollRef.current;
    if (scroller) {
      const translateY = `translateY(${-scroller.scrollTop}px)`;
      if (gutterInnerRef.current) {
        gutterInnerRef.current.style.transform = translateY;
      }
      if (ghostInnerRef.current) {
        ghostInnerRef.current.style.transform = translateY;
      }
    }
    syncVisibleChunks(false);
    syncGhostOverlayVisibility();
  }, [syncVisibleChunks, syncGhostOverlayVisibility]);

  useMiddleMousePan(scrollRef, {
    onPanStart: pauseFollow,
    onPanBy: (deltaX, deltaY) => {
      const scroller = scrollRef.current;
      if (!scroller) {
        return;
      }
      panElementScroll(scroller, deltaX, deltaY);
      syncScoreScrollPositions();
    },
  });

  // Native non-passive wheel handler: Ctrl/Meta+wheel zooms the whole score canvas anchored at the
  // pointer (MuseScore style); Shift+wheel scrolls horizontally.
  useNonPassiveWheel(scrollRef, (event) => {
    const scroller = scrollRef.current;
    if (!scroller) {
      return;
    }
    const { dx, dy } = normalizeWheelDelta(event);
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      if (dy === 0) {
        return;
      }
      const currentZoomPct = zoomPctRef.current;
      let nextZoomPct = clampScoreZoom(
        currentZoomPct * Math.exp(-dy * SCORE_WHEEL_ZOOM_SENSITIVITY)
      );
      if (nextZoomPct === currentZoomPct) {
        nextZoomPct = clampScoreZoom(currentZoomPct + (dy < 0 ? 1 : -1));
      }
      if (nextZoomPct === currentZoomPct) {
        return;
      }
      const rect = scroller.getBoundingClientRect();
      const vw = scroller.clientWidth || rect.width;
      const vh = scroller.clientHeight || rect.height;
      const anchorX = Math.max(0, Math.min(vw, event.clientX - rect.left));
      const anchorY = Math.max(0, Math.min(vh, event.clientY - rect.top));
      const oldScale = currentZoomPct / 100;
      const newScale = nextZoomPct / 100;
      const logicalX = (scroller.scrollLeft + anchorX) / oldScale;
      const logicalY = (scroller.scrollTop + anchorY) / oldScale;
      pendingZoomAnchorRef.current = {
        scrollLeft: Math.max(0, Math.round(logicalX * newScale - anchorX)),
        scrollTop: Math.max(0, Math.round(logicalY * newScale - anchorY)),
      };
      zoomPctRef.current = nextZoomPct;
      zoomRef.current = newScale;
      updateScoreSession({ zoom: nextZoomPct });
      return;
    }
    if (event.shiftKey) {
      const delta = dy !== 0 ? dy : dx;
      if (delta !== 0) {
        event.preventDefault();
        panElementScroll(scroller, delta, 0);
        syncScoreScrollPositions();
      }
    }
  });

  const handleStageMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    if (!session.showObjectBoundaries) {
      setHoveredObjectIfChanged(null);
      return;
    }
    const target = event.target as Element | null;
    const bracketEl = target?.closest('[data-rail-object-id]');
    const bracketObjectId = bracketEl?.getAttribute('data-rail-object-id') ?? null;
    if (bracketObjectId) {
      setHoveredObjectIfChanged(bracketObjectId, 'bracket');
      return;
    }
    const hit = target?.closest('[data-object-id],[data-band-object-id]');
    const objectId =
      hit?.getAttribute('data-object-id') ?? hit?.getAttribute('data-band-object-id') ?? null;
    setHoveredObjectIfChanged(objectId, 'note');
  };

  const handleStageMouseLeave = () => {
    setHoveredObjectIfChanged(null);
  };

  const handleStageClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }
    const target = event.target as Element | null;
    const noteId = resolveClickedScoreNoteId(
      target,
      event.currentTarget,
      event.clientX,
      event.clientY,
      layout.noteAnchors,
      session.zoom / 100
    );

    if (!noteId && session.showObjectBoundaries) {
      const railId = target?.closest('[data-rail-object-id]')?.getAttribute('data-rail-object-id');
      if (railId) {
        handleToggleLockObject(railId);
        return;
      }
    }

    setSelectedNoteId(noteId);

    if (noteId) {
      if (lockedObjectId !== null) {
        setLockedObjectId(null);
      }
      const anchor = layout.noteAnchors.find((entry) => entry.noteId === noteId);
      if (anchor) {
        const audition = findScoreNoteAudition(activeDocRef.current, noteId);
        if (audition) {
          const hasTrack = blocks.some(
            (block) => block.id === anchor.trackId && trackDataOf(block) !== null
          );
          liveAudition.auditionOnBus(
            hasTrack ? anchor.trackId : PREVIEW_BUS_ID,
            'score-click',
            [audition.pitch],
            { velocity: audition.velocity }
          );
        }
        seekToQuarter(anchor.onsetQuarter);
        return;
      }
    } else if (lockedObjectId !== null) {
      setLockedObjectId(null);
    }

    if (layout.timeMap.segments.length > 0) {
      const rect = event.currentTarget.getBoundingClientRect();
      const localX = event.clientX - rect.left;
      seekAtStageX(localX);
    }
  };

  const lockedBand = effectiveLockedObjectId ? bandByObjectId.get(effectiveLockedObjectId) : null;
  const selectedObjectName = selectedAnchor?.sourceObjectId
    ? bandByObjectId.get(selectedAnchor.sourceObjectId)?.name
    : null;

  const hasScoreContent = layout.staves.length > 0 && layout.measures.length > 0;
  const barCount = layout.measures.length;
  const staffCount = layout.staves.length;
  const summaryText = selectedAnchor
    ? [
        selectedTrackName,
        ...(selectedObjectName ? [selectedObjectName] : []),
        `Bar ${selectedAnchor.measureIndex + 1}, ${formatBeatInMeasure(selectedAnchor.beatInMeasure)}`,
        formatAnchorPitchMeta(selectedAnchor, session.showSagittalCommas),
        formatDurationBeats(selectedAnchor.durationQuarter),
        ...(selectedAnchor.dynamic ? [selectedAnchor.dynamic] : []),
      ].join(' · ')
    : lockedBand
      ? `${lockedBand.name} · ${lockedBand.barLabel} · Focused`
      : hasScoreContent
        ? `${staffCount} ${staffCount === 1 ? 'staff' : 'staves'} · ${barCount} ${barCount === 1 ? 'bar' : 'bars'}`
        : 'Ready';

  return (
    <section className={classes.panel} aria-label="Score">
      <div className={classes.header}>
        <div className={classes.headerLeft}>
          <SegmentedControl
            size="xs"
            aria-label="Score scope"
            value={session.scope}
            onChange={(value) => updateScoreSession({ scope: value as ScoreScope })}
            data={[
              { value: 'clip', label: 'Clip' },
              { value: 'custom', label: 'Custom' },
              { value: 'full', label: 'Full' },
            ]}
          />
        </div>

        <div className={classes.headerCenter}>
          {session.scope === 'custom' && (
            <ScoreSubsetPopover blocks={blocks} sceneId={activeSceneId} session={session} />
          )}
          <SegmentedControl
            size="xs"
            aria-label="Score source mode"
            value={session.sourceMode}
            onChange={(value) => updateScoreSession({ sourceMode: value as ScoreSourceMode })}
            data={[
              { value: 'realized', label: 'Realized' },
              { value: 'raw', label: 'Raw' },
            ]}
          />
          <Select
            size="xs"
            className={classes.keySelect}
            aria-label="Key signature"
            allowDeselect={false}
            data={KEY_SIGNATURE_OPTIONS}
            value={String(keySignature)}
            onChange={(value) => {
              const parsed = parseKeySignatureOption(value);
              if (parsed !== null) {
                setKeySignature(parsed);
              }
            }}
          />
        </div>

        <div className={classes.headerRight}>
          <Button
            variant={followOn && !followPaused ? 'light' : 'default'}
            size="xs"
            data-testid="score-follow"
            aria-label="Follow playback"
            aria-pressed={followOn && !followPaused}
            onClick={toggleOrResumeFollow}
          >
            {followOn && followPaused ? 'Resume follow' : 'Follow'}
          </Button>
          <Button
            variant={session.lightPaper ? 'light' : 'default'}
            size="xs"
            data-testid="score-light-paper"
            aria-label="Light paper"
            aria-pressed={session.lightPaper}
            onClick={() => updateScoreSession({ lightPaper: !session.lightPaper })}
          >
            Light paper
          </Button>
          <ScoreDisplayPopover session={session} />
          <div className={classes.zoomGroup} role="group" aria-label="Score zoom">
            <Button
              variant="default"
              size="xs"
              aria-label="Zoom out score"
              disabled={session.zoom <= MIN_SCORE_ZOOM}
              onClick={() =>
                updateScoreSession({ zoom: clampScoreZoom(session.zoom - SCORE_ZOOM_STEP) })
              }
            >
              -
            </Button>
            <Button
              variant="default"
              size="xs"
              className={classes.zoomReadout}
              aria-label="Reset score zoom"
              onClick={() => updateScoreSession({ zoom: 100 })}
            >
              {session.zoom}%
            </Button>
            <Button
              variant="default"
              size="xs"
              aria-label="Zoom in score"
              disabled={session.zoom >= MAX_SCORE_ZOOM}
              onClick={() =>
                updateScoreSession({ zoom: clampScoreZoom(session.zoom + SCORE_ZOOM_STEP) })
              }
            >
              +
            </Button>
          </div>
        </div>
      </div>

      <div
        className={classes.viewport}
        data-testid="score-viewport"
        data-light-paper={session.lightPaper ? 'true' : undefined}
      >
        <div
          className={classes.gutter}
          aria-label="Score tracks"
          data-score-style={session.scoreStyle}
        >
          <div
            ref={gutterInnerRef}
            className={classes.gutterInner}
            style={{ height: layout.height > 0 ? `${layout.height}px` : '100%' }}
          >
            {layout.staves.map((staff) => {
              const meta = staffMetaById.get(staff.staffId);
              const boxHeight = Math.max(28, staff.bottomLineY - staff.topLineY + 16);
              const topPx = Math.max(0, staff.topLineY - 8);
              return (
                <div
                  key={staff.staffId}
                  className={classes.gutterStaff}
                  data-testid="score-gutter-staff"
                  data-track-id={staff.trackId}
                  data-muted={mutedTrackSet.has(staff.trackId) ? 'true' : undefined}
                  style={
                    {
                      top: `${topPx}px`,
                      height: `${boxHeight}px`,
                      ...(meta?.colorCss ? { '--score-track-color': meta.colorCss } : {}),
                    } as CSSProperties
                  }
                >
                  {meta?.colorCss && (
                    <span
                      className={classes.gutterColorBar}
                      data-testid="score-track-color"
                      aria-hidden
                    />
                  )}
                  <span className={classes.gutterLabel} title={meta?.label ?? staff.label}>
                    {meta?.label ?? staff.label}
                  </span>
                  <span className={classes.gutterClef}>{meta?.clefLabel ?? 'Treble'}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div
          ref={ghostOverlayRef}
          className={classes.ghostOverlay}
          data-testid="score-ghost-header"
          data-visible="false"
          aria-hidden
        >
          <div ref={ghostInnerRef} className={classes.ghostInner} />
        </div>

        <div ref={scrollRef} className={classes.scoreScroll} onScroll={syncScoreScrollPositions}>
          <div
            ref={stageRef}
            className={classes.scoreStage}
            role="presentation"
            onClick={handleStageClick}
            onMouseMove={handleStageMouseMove}
            onMouseLeave={handleStageMouseLeave}
            style={{
              width: layout.width > 0 ? `${layout.width}px` : '100%',
              height: layout.height > 0 ? `${layout.height}px` : '100%',
            }}
          >
            {session.showObjectBoundaries && (
              <ScoreObjectBandBackdrop
                bands={objectBands}
                lockedObjectId={effectiveLockedObjectId}
                hoveredObjectId={effectiveHoveredBracketId}
              />
            )}
            <div ref={svgHostRef} className={classes.scoreHost} />
            {session.showObjectBoundaries && (
              <ScoreObjectBandPills
                bands={objectBands}
                lockedObjectId={effectiveLockedObjectId}
                hoveredObjectId={effectivePlainFocusObjectId}
                mutedObjectIds={mutedObjectSet}
              />
            )}
            <span
              ref={playStartRef}
              data-testid="score-play-start"
              className={classes.playStart}
              aria-hidden
            >
              <span className={classes.playStartCap} />
            </span>
            <span
              ref={playheadRef}
              data-testid="score-playhead"
              className={classes.playhead}
              aria-hidden
            />
            {!hasScoreContent && (
              <div className={classes.emptyState}>
                {emptyMessageForScope(session.scope, activeSceneId !== null)}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className={classes.footer} aria-label="Score status">
        {lockedBand ? (
          <div className={classes.footerFocusRow}>
            <Button
              variant="subtle"
              size="compact-xs"
              className={classes.focusedObjectChip}
              data-testid="score-object-pill"
              data-band-object-id={lockedBand.objectId}
              data-state="locked"
              aria-pressed
              title={`${lockedBand.name} (${lockedBand.barLabel}) — click to clear focus`}
              style={{ '--band-color': lockedBand.colorCss } as CSSProperties}
              onClick={() => handleToggleLockObject(lockedBand.objectId)}
            >
              <span className={classes.focusedObjectSwatch} aria-hidden />
              <span className={classes.objectPillText}>{lockedBand.name}</span>
              <span className={classes.focusedObjectClear} aria-hidden>
                ×
              </span>
            </Button>
            <span className={classes.footerPrimary}>{lockedBand.barLabel} · Focused</span>
          </div>
        ) : (
          <span className={classes.footerPrimary}>{summaryText}</span>
        )}
        <span className={classes.footerMeta}>
          {scopeLabel(session.scope)} · {session.sourceMode === 'realized' ? 'Realized' : 'Raw'} ·{' '}
          Key{' '}
          {keySignature === 'auto'
            ? `Auto (${deferredScoreDoc.keySignature})`
            : deferredScoreDoc.keySignature}
        </span>
      </div>
    </section>
  );
}
