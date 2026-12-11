import type { CSSProperties, MutableRefObject } from 'react';
import type { StoredDataBlock } from '../../dataBlocks/registry';
import { rationalToNumber } from '../../musicalTime';
import { DEFAULT_TRACK_PALETTE } from '../../scene/arrangerLanes';
import {
  chainPlacement,
  objectChain,
  objectDataOf,
  trackColorCss,
  trackDataOf,
} from '../../scene/sceneTypes';
import type { ScoreScope, ScoreSourceMode } from '../../scene/scoreAdapter';
import {
  quarterToScoreX,
  type RenderedScoreLayout,
  type RenderedScoreStaffBounds,
  type ScoreNoteAnchor,
} from './vexflowRenderer';
import classes from './ScorePanel.module.css';

export type ScoreObjectFocusMode = 'none' | 'hover' | 'locked';

export interface ScoreObjectBandRect {
  readonly objectId: string;
  readonly name: string;
  readonly trackId: string;
  readonly leftPx: number;
  readonly widthPx: number;
  readonly topPx: number;
  readonly heightPx: number;
  readonly railTopPx: number;
  readonly railHeightPx: number;
  readonly subRow: number;
  readonly colorCss: string;
  readonly startQuarter: number;
  readonly endQuarter: number;
  readonly barLabel: string;
}

export interface BuildScoreObjectBandsInput {
  readonly blocks: readonly StoredDataBlock[];
  readonly layout: RenderedScoreLayout;
  readonly scope: ScoreScope;
  readonly sourceMode: ScoreSourceMode;
  readonly focusedObjectId: string | null;
  readonly customTrackIds: readonly string[];
  readonly customObjectIds: readonly string[];
}

const MIN_BAND_WIDTH_PX = 16;
const BRACKET_HEIGHT_PX = 8;
const BRACKET_STAFF_GAP_PX = 2;
const BAND_BOTTOM_PAD_PX = 10;
const BAND_BARLINE_INSET_PX = 2;
const RAIL_ROW_STEP_PX = 6;

function bandStartX(layout: RenderedScoreLayout, startQuarter: number): number {
  for (const m of layout.measures) {
    if (startQuarter >= m.startQuarter - 1e-4 && startQuarter < m.endQuarter - 1e-4) {
      if (Math.abs(startQuarter - m.startQuarter) < 1e-4) {
        return m.measureIndex === 0
          ? Math.max(m.x + BAND_BARLINE_INSET_PX, m.noteStartX - 6)
          : m.x + BAND_BARLINE_INSET_PX;
      }
      return Math.max(
        m.x + BAND_BARLINE_INSET_PX,
        quarterToScoreX(layout.timeMap, startQuarter) - 4
      );
    }
  }
  return Math.max(0, quarterToScoreX(layout.timeMap, startQuarter));
}

function bandEndX(layout: RenderedScoreLayout, endQuarter: number): number {
  for (const m of layout.measures) {
    if (endQuarter > m.startQuarter + 1e-4 && endQuarter <= m.endQuarter + 1e-4) {
      if (Math.abs(endQuarter - m.endQuarter) < 1e-4) {
        return m.x + m.width - BAND_BARLINE_INSET_PX;
      }
      return Math.min(
        m.x + m.width - BAND_BARLINE_INSET_PX,
        quarterToScoreX(layout.timeMap, endQuarter) - 2
      );
    }
  }
  const last = layout.measures[layout.measures.length - 1];
  if (last && endQuarter >= last.endQuarter - 1e-4) {
    return last.x + last.width - BAND_BARLINE_INSET_PX;
  }
  return Math.max(0, quarterToScoreX(layout.timeMap, endQuarter) - 2);
}

function measureNumberAtQuarter(layout: RenderedScoreLayout, quarter: number): number {
  const { measures } = layout;
  if (measures.length === 0) {
    return 1;
  }
  for (let i = 0; i < measures.length; i += 1) {
    if (quarter < measures[i].endQuarter - 1e-6) {
      return measures[i].measureIndex + 1;
    }
  }
  return measures[measures.length - 1].measureIndex + 1;
}

function formatBarRange(layout: RenderedScoreLayout, startQ: number, endQ: number): string {
  const startBar = measureNumberAtQuarter(layout, startQ);
  const endBar = measureNumberAtQuarter(layout, Math.max(startQ, endQ - 1e-4));
  return startBar === endBar ? `Bar ${startBar}` : `Bars ${startBar}–${endBar}`;
}

function resolveBandColorCss(
  trackBlock: StoredDataBlock | undefined,
  trackPaletteIdx: number,
  subRow: number
): string {
  const td = trackDataOf(trackBlock);
  const baseIdx = trackPaletteIdx % DEFAULT_TRACK_PALETTE.length;
  if (subRow === 0) {
    const resolved = td?.color !== undefined ? td.color : DEFAULT_TRACK_PALETTE[baseIdx];
    return trackColorCss(resolved) ?? 'var(--accent-line)';
  }
  // Stacked overlapping objects on the same track get distinct companion palette hues so
  // overlapping voices/parts remain visually distinguishable.
  const shiftedIdx = (baseIdx + subRow * 3) % DEFAULT_TRACK_PALETTE.length;
  const candidate = DEFAULT_TRACK_PALETTE[shiftedIdx];
  if (td?.color !== undefined && candidate === td.color) {
    const alt = DEFAULT_TRACK_PALETTE[(shiftedIdx + 1) % DEFAULT_TRACK_PALETTE.length];
    return trackColorCss(alt) ?? 'var(--accent-line)';
  }
  return trackColorCss(candidate) ?? 'var(--accent-line)';
}

/**
 * Computes pixel-positioned object boundary bands across the rendered staves for the active
 * score scope. Overlapping objects on the same track are packed into non-overlapping label
 * rows so stacked voices remain individually hoverable and clickable.
 */
export function buildScoreObjectBands({
  blocks,
  layout,
  scope,
  focusedObjectId,
  customTrackIds,
  customObjectIds,
}: BuildScoreObjectBandsInput): readonly ScoreObjectBandRect[] {
  if (layout.staves.length === 0 || layout.timeMap.segments.length === 0) {
    return [];
  }

  const byId = new Map<string, StoredDataBlock>();
  const trackOrderIndex = new Map<string, number>();
  let trackSeq = 0;
  for (const block of blocks) {
    byId.set(block.id, block);
    const td = trackDataOf(block);
    if (td && td.isReturn !== true && !trackOrderIndex.has(block.id)) {
      trackOrderIndex.set(block.id, trackSeq);
      trackSeq += 1;
    }
  }

  // Group rendered staves by trackId (Grand Staff spans both RH and LH staves cleanly).
  const stavesByTrack = new Map<string, RenderedScoreStaffBounds[]>();
  for (const staff of layout.staves) {
    const existing = stavesByTrack.get(staff.trackId);
    if (existing) {
      existing.push(staff);
    } else {
      stavesByTrack.set(staff.trackId, [staff]);
    }
  }

  const customTrackSet = scope === 'custom' ? new Set(customTrackIds) : null;
  const customObjectSet = scope === 'custom' ? new Set(customObjectIds) : null;

  interface CandidateObject {
    readonly objectId: string;
    readonly name: string;
    readonly trackId: string;
    readonly startQuarter: number;
    readonly endQuarter: number;
  }

  const candidatesByTrack = new Map<string, CandidateObject[]>();

  for (const block of blocks) {
    const objData = objectDataOf(block);
    if (!objData) {
      continue;
    }
    const hostTrackId = objData.trackRef?.id ?? block.id;
    if (!stavesByTrack.has(hostTrackId)) {
      continue;
    }
    if (scope === 'clip' && block.id !== focusedObjectId) {
      continue;
    }
    if (scope === 'custom') {
      const allowedByTrack = customTrackSet?.has(hostTrackId) ?? false;
      const allowedByObj = customObjectSet?.has(block.id) ?? false;
      if (!allowedByTrack && !allowedByObj) {
        continue;
      }
    }

    const chain = objectChain(byId, block.id);
    if (!chain || chain.length === 0) {
      continue;
    }
    const startQuarter = Math.max(0, rationalToNumber(chainPlacement(chain).start));
    const durationQuarter = Math.max(0, rationalToNumber(objData.timeSpan.duration));
    if (durationQuarter <= 0) {
      continue;
    }
    const endQuarter = startQuarter + durationQuarter;
    const entry: CandidateObject = {
      objectId: block.id,
      name: block.name || 'Object',
      trackId: hostTrackId,
      startQuarter,
      endQuarter,
    };
    const list = candidatesByTrack.get(hostTrackId);
    if (list) {
      list.push(entry);
    } else {
      candidatesByTrack.set(hostTrackId, [entry]);
    }
  }

  const bands: ScoreObjectBandRect[] = [];
  let fallbackTrackIdx = 0;

  for (const [trackId, trackStaves] of stavesByTrack.entries()) {
    const items = candidatesByTrack.get(trackId);
    if (!items || items.length === 0) {
      fallbackTrackIdx += 1;
      continue;
    }
    items.sort((a, b) => a.startQuarter - b.startQuarter || b.endQuarter - a.endQuarter);

    let minTopLineY = Number.POSITIVE_INFINITY;
    let maxBottomLineY = Number.NEGATIVE_INFINITY;
    for (const s of trackStaves) {
      if (s.topLineY < minTopLineY) {
        minTopLineY = s.topLineY;
      }
      if (s.bottomLineY > maxBottomLineY) {
        maxBottomLineY = s.bottomLineY;
      }
    }
    const baseBracketTopPx = Math.max(0, minTopLineY - BRACKET_HEIGHT_PX - BRACKET_STAFF_GAP_PX);
    const paletteIdx = trackOrderIndex.get(trackId) ?? fallbackTrackIdx;
    const trackBlock = byId.get(trackId);

    // Greedy interval packing so overlapping objects on the same track stack cleanly.
    const rowEndQuarters: number[] = [];
    for (const item of items) {
      let subRow = rowEndQuarters.findIndex((endQ) => endQ <= item.startQuarter + 1e-6);
      if (subRow === -1) {
        subRow = rowEndQuarters.length;
        rowEndQuarters.push(item.endQuarter);
      } else {
        rowEndQuarters[subRow] = item.endQuarter;
      }

      const leftPx = bandStartX(layout, item.startQuarter);
      const rightPx = bandEndX(layout, item.endQuarter);
      const widthPx = Math.max(MIN_BAND_WIDTH_PX, rightPx - leftPx);
      const railTopPx = Math.max(2, baseBracketTopPx - subRow * RAIL_ROW_STEP_PX);
      const topPx = railTopPx;
      const heightPx = Math.max(24, maxBottomLineY + BAND_BOTTOM_PAD_PX - topPx);

      bands.push({
        objectId: item.objectId,
        name: item.name,
        trackId,
        leftPx,
        widthPx,
        topPx,
        heightPx,
        railTopPx,
        railHeightPx: BRACKET_HEIGHT_PX,
        subRow,
        colorCss: resolveBandColorCss(trackBlock, paletteIdx, subRow),
        startQuarter: item.startQuarter,
        endQuarter: item.endQuarter,
        barLabel: formatBarRange(layout, item.startQuarter, item.endQuarter),
      });
    }
    fallbackTrackIdx += 1;
  }

  return bands;
}

/**
 * Resolves the clicked score note ID using exact stage-space `(x, y)` hit-testing against all
 * rendered `noteAnchors`, bypassing VexFlow's oversized 30pt Bravura `<text>` boxes so any note
 * in any chord (single-voice, multi-voice, beamed, or displaced seconds) is individually selectable.
 */
export function resolveClickedScoreNoteId(
  target: Element | null,
  stage: HTMLElement,
  clientX: number,
  clientY: number,
  noteAnchors: readonly ScoreNoteAnchor[],
  zoom = 1
): string | null {
  if (target?.closest('[data-rail-object-id]')) {
    return null;
  }

  const stageRect = stage.getBoundingClientRect();
  const hasPointerCoords = (clientX !== 0 || clientY !== 0) && stageRect.height > 0;
  if (hasPointerCoords && noteAnchors.length > 0) {
    const scale = Math.max(0.25, zoom);
    const localX = clientX - stageRect.left;
    const localY = clientY - stageRect.top;
    const maxHeadDx = 14 * scale;
    const maxHeadDy = 11 * scale;
    const maxAccLeftDx = -38 * scale;
    const maxAccDy = 6.5 * scale;

    let bestId: string | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const anchor of noteAnchors) {
      const dx = localX - anchor.x;
      const dy = localY - anchor.y;
      const onHead = Math.abs(dx) <= maxHeadDx && Math.abs(dy) <= maxHeadDy;
      const onAccidental = dx >= maxAccLeftDx && dx <= 0 && Math.abs(dy) <= maxAccDy;
      if (!onHead && !onAccidental) {
        continue;
      }
      // Weight vertical proximity strongly so stacked chord tones (even 5px seconds) separate cleanly.
      const score = dy * dy * 4 + dx * dx;
      if (score < bestScore) {
        bestScore = score;
        bestId = anchor.noteId;
      }
    }
    if (bestId !== null) {
      return bestId;
    }
    const stemOrSingleNoteEl = target?.closest('[data-note-stem-for],[data-note-id]');
    if (stemOrSingleNoteEl) {
      return (
        stemOrSingleNoteEl.getAttribute('data-note-stem-for') ??
        stemOrSingleNoteEl.getAttribute('data-note-id')
      );
    }
    return null;
  }

  const noteEl = target?.closest('[data-note-id],[data-note-stem-for]');
  return noteEl?.getAttribute('data-note-id') ?? noteEl?.getAttribute('data-note-stem-for') ?? null;
}

/**
 * Imperatively tags selected note elements (plus single-note beamed stems) and applies the owning
 * object's color via `--score-selected-color` with zero SVG re-engraving.
 */
export function syncSelectedScoreNoteDom(
  host: HTMLElement | null,
  selectedNoteId: string | null,
  selectedColorCss: string | null,
  prevSelectedElsRef: MutableRefObject<Element[]>
): void {
  for (const prev of prevSelectedElsRef.current) {
    prev.removeAttribute('data-score-selected');
  }
  prevSelectedElsRef.current = [];
  if (!host) {
    return;
  }
  if (!selectedNoteId) {
    host.style.removeProperty('--score-selected-color');
    return;
  }
  if (selectedColorCss) {
    host.style.setProperty('--score-selected-color', selectedColorCss);
  } else {
    host.style.removeProperty('--score-selected-color');
  }
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(selectedNoteId)
      : selectedNoteId.replace(/["\\]/g, '\\$&');
  const matched = [
    ...host.querySelectorAll(`[data-note-id="${escaped}"], [data-note-stem-for="${escaped}"]`),
  ];
  for (const el of matched) {
    el.setAttribute('data-score-selected', 'true');
  }
  prevSelectedElsRef.current = matched;
}

/**
 * Imperatively toggles `data-object-focus` on the score host and `data-object-active="true"` on
 * matching SVG stave notes so hover (slight dim) and click (focused dim) run with zero re-engraving.
 */
export function syncScoreObjectFocusDom(
  host: HTMLElement | null,
  activeObjectId: string | null,
  mode: ScoreObjectFocusMode,
  prevActiveElsRef: MutableRefObject<Element[]>
): void {
  for (const prev of prevActiveElsRef.current) {
    prev.removeAttribute('data-object-active');
  }
  prevActiveElsRef.current = [];
  if (!host) {
    return;
  }
  if (!activeObjectId || mode === 'none') {
    delete host.dataset.objectFocus;
    return;
  }
  host.dataset.objectFocus = mode;
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(activeObjectId)
      : activeObjectId.replace(/["\\]/g, '\\$&');
  const matched = [
    ...host.querySelectorAll(`[data-object-ids~="${escaped}"], [data-object-id="${escaped}"]`),
  ];
  for (const el of matched) {
    el.setAttribute('data-object-active', 'true');
  }
  prevActiveElsRef.current = matched;
}

/**
 * Imperatively tags muted/unsoloed track SVG groups and muted object notes with
 * `data-score-muted="true"` so Mute/Solo dims score lanes in 0ms without VexFlow re-engraving.
 */
export function syncScoreMuteDom(
  host: HTMLElement | null,
  ghostHost: HTMLElement | null,
  mutedTrackIds: readonly string[],
  mutedObjectIds: readonly string[],
  prevMutedElsRef: MutableRefObject<Element[]>
): void {
  for (const prev of prevMutedElsRef.current) {
    prev.removeAttribute('data-score-muted');
  }
  prevMutedElsRef.current = [];
  if ((!host && !ghostHost) || (mutedTrackIds.length === 0 && mutedObjectIds.length === 0)) {
    return;
  }

  const escapeAttr = (value: string) =>
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(value)
      : value.replace(/["\\]/g, '\\$&');

  const tagged = new Set<Element>();
  const markAll = (root: HTMLElement | null, selector: string) => {
    if (!root) {
      return;
    }
    for (const el of root.querySelectorAll(selector)) {
      // Never double-tag an element or any descendant of an already-muted group (prevents
      // compounding opacity like 0.38 * 0.38 on noteheads inside a muted staveNote).
      if (!tagged.has(el) && !el.closest('[data-score-muted="true"]')) {
        el.setAttribute('data-score-muted', 'true');
        tagged.add(el);
      }
    }
  };

  for (const trackId of mutedTrackIds) {
    const sel = `[data-score-track="${escapeAttr(trackId)}"]`;
    markAll(host, sel);
    markAll(ghostHost, sel);
  }
  const mutedObjSet = new Set(mutedObjectIds);
  for (const objId of mutedObjectIds) {
    const esc = escapeAttr(objId);
    // Tag only the outer staveNote group (not nested vf-notehead children) so noteheads, stems,
    // accidentals, and dots all share one uniform muted opacity.
    markAll(host, `g.vf-stavenote[data-object-ids~="${esc}"]`);
  }
  if (host && mutedObjSet.size > 0) {
    for (const el of host.querySelectorAll('[data-score-object-item="true"][data-object-ids]')) {
      const ids = (el.getAttribute('data-object-ids') ?? '').split(/\s+/).filter(Boolean);
      if (
        ids.length > 0 &&
        ids.every((id) => mutedObjSet.has(id)) &&
        !tagged.has(el) &&
        !el.closest('[data-score-muted="true"]')
      ) {
        el.setAttribute('data-score-muted', 'true');
        tagged.add(el);
      }
    }
  }
  prevMutedElsRef.current = [...tagged];
}

function bandVisualState(
  bandObjectId: string,
  lockedObjectId: string | null,
  hoveredObjectId: string | null
): 'normal' | 'hovered' | 'locked' | 'dim-hover' | 'dim-locked' | 'peek-locked' {
  if (lockedObjectId !== null) {
    if (bandObjectId === lockedObjectId) {
      return 'locked';
    }
    if (bandObjectId === hoveredObjectId) {
      return 'peek-locked';
    }
    return 'dim-locked';
  }
  if (hoveredObjectId !== null) {
    return bandObjectId === hoveredObjectId ? 'hovered' : 'dim-hover';
  }
  return 'normal';
}

export function ScoreObjectBandBackdrop({
  bands,
  lockedObjectId,
  hoveredObjectId,
}: {
  readonly bands: readonly ScoreObjectBandRect[];
  readonly lockedObjectId: string | null;
  readonly hoveredObjectId: string | null;
}) {
  if (bands.length === 0) {
    return null;
  }
  return (
    <div className={classes.objectBandLayer} aria-hidden>
      {bands.map((band) => {
        const state = bandVisualState(band.objectId, lockedObjectId, hoveredObjectId);
        return (
          <div
            key={band.objectId}
            className={classes.objectBand}
            data-testid="score-object-band"
            data-band-object-id={band.objectId}
            data-state={state}
            style={
              {
                left: `${band.leftPx}px`,
                top: `${band.topPx}px`,
                width: `${band.widthPx}px`,
                height: `${band.heightPx}px`,
                '--band-color': band.colorCss,
              } as CSSProperties
            }
          />
        );
      })}
    </div>
  );
}

export function ScoreObjectBandPills({
  bands,
  lockedObjectId,
  hoveredObjectId,
  mutedObjectIds,
}: {
  readonly bands: readonly ScoreObjectBandRect[];
  readonly lockedObjectId: string | null;
  readonly hoveredObjectId: string | null;
  readonly mutedObjectIds: ReadonlySet<string>;
}) {
  if (bands.length === 0) {
    return null;
  }
  return (
    <div className={classes.objectPillLayer}>
      {bands.map((band) => {
        const state = bandVisualState(band.objectId, lockedObjectId, hoveredObjectId);
        const isMuted = mutedObjectIds.has(band.objectId);
        return (
          <span
            key={band.objectId}
            className={classes.objectRail}
            data-testid="score-object-rail"
            data-rail-object-id={band.objectId}
            data-state={state}
            data-muted={isMuted ? 'true' : undefined}
            style={
              {
                left: `${band.leftPx}px`,
                top: `${band.railTopPx}px`,
                width: `${band.widthPx}px`,
                height: `${band.railHeightPx}px`,
                '--band-color': band.colorCss,
              } as CSSProperties
            }
          >
            <span className={classes.bracketStart} data-bracket="start" />
            <span className={classes.bracketEnd} data-bracket="end" />
          </span>
        );
      })}
    </div>
  );
}
