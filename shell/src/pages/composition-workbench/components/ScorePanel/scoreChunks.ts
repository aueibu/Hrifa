import { BarlineType, Renderer, Stave } from 'vexflow/core';
import { ratToNumber, type ScoreDocument, type ScoreMeasure } from '../../../../lib/notation';
import { BRAVURA_ENGRAVING_DEFAULTS, configureVexFlowFonts } from './bravuraMetrics';
import { DEFAULT_SCORE_HOUSE_STYLE } from './houseStyle';
import { ensureHouseStyleLoaded } from './houseStyleFonts';
import {
  KEY_SPEC_BY_FIFTHS,
  drawVexElement,
  toVexClefSpec,
  withTrackGroup,
} from './vexflowModifiers';
import {
  BOTTOM_MARGIN_PX,
  DEFAULT_MEASURE_MIN_WIDTH_PX,
  DEFAULT_STAFF_SPACE_PX,
  DEFAULT_STAFF_SPACING_PX,
  LEFT_MARGIN_PX,
  RIGHT_MARGIN_PX,
  TOP_MARGIN_PX,
  type RenderScoreOptions,
  type RenderedScoreLayout,
  type RenderedScoreStaffBounds,
  type ScoreMeasureBounds,
  type ScoreNoteAnchor,
  type ScoreTimeMapSegment,
} from './vexflowRenderer';

export const SCORE_CHUNK_MEASURES = 4;
export const SCORE_CHUNK_OVERSCAN_PX = 420;
export const SCORE_MAX_CACHED_CHUNKS = 16;
export const DEFAULT_VIEWPORT_WIDTH_PX = 1440;

export interface ScoreChunkDescriptor {
  readonly chunkIndex: number;
  readonly startMeasure: number;
  readonly endMeasure: number;
  readonly logicalLeft: number;
  readonly logicalWidth: number;
}

export interface RenderedScoreChunk {
  readonly chunkIndex: number;
  readonly startMeasure: number;
  readonly endMeasure: number;
  readonly logicalWidth: number;
  readonly logicalHeight: number;
  readonly wrapper: HTMLDivElement;
  readonly svg: SVGSVGElement | null;
  readonly staves: readonly RenderedScoreStaffBounds[];
  readonly measures: readonly ScoreMeasureBounds[];
  readonly noteAnchors: readonly ScoreNoteAnchor[];
}

export function getDocumentMeasureCount(doc: ScoreDocument): number {
  let maxLen = 0;
  for (const staff of doc.staves) {
    if (staff.measures.length > maxLen) {
      maxLen = staff.measures.length;
    }
  }
  return maxLen;
}

export function computeLogicalHeight(
  staffCount: number,
  staffSpacingPx = DEFAULT_STAFF_SPACING_PX
): number {
  if (staffCount <= 0) {
    return 0;
  }
  return TOP_MARGIN_PX + (staffCount - 1) * staffSpacingPx + BOTTOM_MARGIN_PX;
}

/** Fast O(items) estimate of one measure's logical horizontal width in pixels at zoom 1. */
export function estimateMeasureWidth(
  doc: ScoreDocument,
  measureIndex: number,
  measureMinWidthPx = DEFAULT_MEASURE_MIN_WIDTH_PX
): number {
  let maxBegModPx = 0;
  let maxContentPx = 0;

  for (const staff of doc.staves) {
    const measure = staff.measures[measureIndex];
    const prevMeasure = measureIndex > 0 ? staff.measures[measureIndex - 1] : undefined;
    let begModPx = 0;
    if (measureIndex === 0) {
      begModPx += 36;
    }
    if (measure && staff.clef !== 'percussion') {
      const keyChanged =
        (measureIndex === 0 && measure.keySignature !== 0) ||
        (prevMeasure !== undefined && prevMeasure.keySignature !== measure.keySignature);
      if (keyChanged) {
        begModPx += Math.abs(measure.keySignature) * 11 + 10;
      }
    }
    if (measure) {
      const prevTs = prevMeasure?.timeSignature;
      const tsChanged =
        !prevTs ||
        prevTs.numerator !== measure.timeSignature.numerator ||
        prevTs.denominator !== measure.timeSignature.denominator;
      if (measureIndex === 0 || tsChanged) {
        begModPx += 28;
      }
      for (const voice of measure.voices) {
        let voicePx = 24;
        for (const item of voice.items) {
          voicePx += 22;
          if (item.kind === 'note' && item.note.printedAccidental) {
            voicePx += 12;
          } else if (item.kind === 'chord') {
            let accCount = 0;
            for (const n of item.notes) {
              if (n.printedAccidental) {
                accCount += 1;
              }
            }
            voicePx += Math.min(3, accCount) * 11;
          }
        }
        if (voicePx > maxContentPx) {
          maxContentPx = voicePx;
        }
      }
    }
    if (begModPx > maxBegModPx) {
      maxBegModPx = begModPx;
    }
  }

  return begModPxOrZero(maxBegModPx) + Math.max(measureMinWidthPx, maxContentPx);
}

function begModPxOrZero(value: number): number {
  return value > 0 ? value + 10 : 0;
}

/** Builds initial chunk descriptors with estimated logical widths before lazy VexFlow engraving. */
export function buildInitialChunkDescriptors(
  doc: ScoreDocument,
  chunkMeasures = SCORE_CHUNK_MEASURES,
  measureMinWidthPx = DEFAULT_MEASURE_MIN_WIDTH_PX
): readonly ScoreChunkDescriptor[] {
  const measureCount = getDocumentMeasureCount(doc);
  if (doc.staves.length === 0 || measureCount === 0) {
    return [];
  }
  const step = Math.max(1, chunkMeasures);
  const chunks: ScoreChunkDescriptor[] = [];
  let cursor = 0;

  for (let start = 0, idx = 0; start < measureCount; start += step, idx += 1) {
    const end = Math.min(measureCount, start + step);
    let width = start === 0 ? LEFT_MARGIN_PX : 0;
    for (let m = start; m < end; m += 1) {
      width += estimateMeasureWidth(doc, m, measureMinWidthPx);
    }
    if (end === measureCount) {
      width += RIGHT_MARGIN_PX;
    }
    chunks.push({
      chunkIndex: idx,
      startMeasure: start,
      endMeasure: end,
      logicalLeft: cursor,
      logicalWidth: width,
    });
    cursor += width;
  }

  return chunks;
}

/** Recomputes cumulative `logicalLeft` offsets after one or more chunks report exact VexFlow widths. */
export function recomputeChunkPositions(
  chunks: readonly ScoreChunkDescriptor[],
  exactWidths: ReadonlyMap<number, number>
): readonly ScoreChunkDescriptor[] {
  let cursor = 0;
  return chunks.map((chunk) => {
    const logicalWidth = exactWidths.get(chunk.chunkIndex) ?? chunk.logicalWidth;
    const updated: ScoreChunkDescriptor = {
      ...chunk,
      logicalLeft: cursor,
      logicalWidth,
    };
    cursor += logicalWidth;
    return updated;
  });
}

/** Returns the inclusive `[firstChunk, lastChunk]` range overlapping the scrolled viewport + overscan. */
export function computeVisibleChunkRange(
  chunks: readonly ScoreChunkDescriptor[],
  scrollLeftPx: number,
  viewportWidthPx: number,
  zoom: number,
  overscanPx = SCORE_CHUNK_OVERSCAN_PX
): { readonly first: number; readonly last: number } | null {
  if (chunks.length === 0) {
    return null;
  }
  const safeZoom = Math.max(0.25, zoom);
  const effectiveViewport = viewportWidthPx > 0 ? viewportWidthPx : DEFAULT_VIEWPORT_WIDTH_PX;
  const minLogicalX = Math.max(0, (scrollLeftPx - overscanPx) / safeZoom);
  const maxLogicalX = (scrollLeftPx + effectiveViewport + overscanPx) / safeZoom;

  let first = chunks.length - 1;
  let last = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    const c = chunks[i];
    const cEnd = c.logicalLeft + c.logicalWidth;
    if (cEnd >= minLogicalX && c.logicalLeft <= maxLogicalX) {
      if (i < first) {
        first = i;
      }
      if (i > last) {
        last = i;
      }
    }
  }

  if (first > last) {
    return { first: 0, last: Math.min(chunks.length - 1, 1) };
  }
  return { first, last };
}

/** Rescales an engraved chunk `<svg>` in place via `viewBox` + inline CSS size without re-engraving. */
export function applyScoreSvgZoom(
  svg: SVGSVGElement | null,
  logicalWidth: number,
  logicalHeight: number,
  zoom: number,
  explicitWidthPx?: number,
  explicitHeightPx?: number
): void {
  if (!svg || logicalWidth <= 0 || logicalHeight <= 0) {
    return;
  }
  const safeZoom = Math.max(0.25, zoom);
  const scaledW = explicitWidthPx ?? Math.max(1, Math.round(logicalWidth * safeZoom));
  const scaledH = explicitHeightPx ?? Math.max(1, Math.round(logicalHeight * safeZoom));
  svg.setAttribute('viewBox', `0 0 ${logicalWidth} ${logicalHeight}`);
  svg.setAttribute('preserveAspectRatio', 'xMinYMin meet');
  svg.setAttribute('width', String(scaledW));
  svg.setAttribute('height', String(scaledH));
  // Override VexFlow's inline `style.width`/`style.height` (set by `SVGContext.resize`) so the
  // vector canvas scales uniformly with `zoom` instead of staying pinned at 100%.
  svg.style.width = `${scaledW}px`;
  svg.style.height = `${scaledH}px`;
}

function refMeasureAt(doc: ScoreDocument, measureIndex: number): ScoreMeasure | undefined {
  for (const staff of doc.staves) {
    const m = staff.measures[measureIndex];
    if (m) {
      return m;
    }
  }
  return undefined;
}

/**
 * Assembles a unified `RenderedScoreLayout` across the full score from rendered chunk geometry
 * plus estimated geometry for unrendered offscreen chunks.
 */
export function assembleVirtualScoreLayout(
  doc: ScoreDocument,
  chunks: readonly ScoreChunkDescriptor[],
  renderedChunks: ReadonlyMap<number, RenderedScoreChunk>,
  zoom: number,
  staffSpacingPx = DEFAULT_STAFF_SPACING_PX
): RenderedScoreLayout {
  const safeZoom = Math.max(0.25, zoom);
  const measureCount = getDocumentMeasureCount(doc);
  if (doc.staves.length === 0 || measureCount === 0 || chunks.length === 0) {
    return {
      svg: null,
      width: 0,
      height: 0,
      staves: [],
      measures: [],
      noteAnchors: [],
      timeMap: { totalQuarters: 0, minX: 0, maxX: 0, segments: [] },
    };
  }

  const lastChunk = chunks[chunks.length - 1];
  const totalLogicalWidth = lastChunk.logicalLeft + lastChunk.logicalWidth;
  const logicalHeight = computeLogicalHeight(doc.staves.length, staffSpacingPx);

  const sampleRendered = renderedChunks.values().next().value as RenderedScoreChunk | undefined;
  const staves: RenderedScoreStaffBounds[] = doc.staves.map((staff, idx) => {
    const fromChunk = sampleRendered?.staves[idx];
    if (fromChunk) {
      return {
        ...fromChunk,
        y: fromChunk.y * safeZoom,
        topLineY: fromChunk.topLineY * safeZoom,
        bottomLineY: fromChunk.bottomLineY * safeZoom,
      };
    }
    const y = TOP_MARGIN_PX + idx * staffSpacingPx;
    return {
      staffId: staff.id,
      trackId: staff.trackId,
      label: staff.label,
      y: y * safeZoom,
      topLineY: y * safeZoom,
      bottomLineY: (y + DEFAULT_STAFF_SPACE_PX * 4) * safeZoom,
    };
  });

  const measures: ScoreMeasureBounds[] = [];
  const noteAnchors: ScoreNoteAnchor[] = [];

  for (const chunk of chunks) {
    const rendered = renderedChunks.get(chunk.chunkIndex);
    if (rendered) {
      for (const mb of rendered.measures) {
        measures.push({
          measureIndex: mb.measureIndex,
          startQuarter: mb.startQuarter,
          endQuarter: mb.endQuarter,
          x: (chunk.logicalLeft + mb.x) * safeZoom,
          width: mb.width * safeZoom,
          noteStartX: (chunk.logicalLeft + mb.noteStartX) * safeZoom,
          noteEndX: (chunk.logicalLeft + mb.noteEndX) * safeZoom,
        });
      }
      for (const anchor of rendered.noteAnchors) {
        noteAnchors.push({
          ...anchor,
          x: (chunk.logicalLeft + anchor.x) * safeZoom,
          y: anchor.y * safeZoom,
        });
      }
    } else {
      const count = Math.max(1, chunk.endMeasure - chunk.startMeasure);
      const avgWidth = chunk.logicalWidth / count;
      for (let m = chunk.startMeasure; m < chunk.endMeasure; m += 1) {
        const ref = refMeasureAt(doc, m);
        const startQuarter = ref ? ratToNumber(ref.startQuarter) : m * 4;
        const spanQ = ref ? (ref.timeSignature.numerator * 4) / ref.timeSignature.denominator : 4;
        const localX = (m - chunk.startMeasure) * avgWidth;
        const absX = (chunk.logicalLeft + localX) * safeZoom;
        const w = avgWidth * safeZoom;
        measures.push({
          measureIndex: m,
          startQuarter,
          endQuarter: startQuarter + spanQ,
          x: absX,
          width: w,
          noteStartX: absX,
          noteEndX: absX + w,
        });
      }
    }
  }

  const segments: ScoreTimeMapSegment[] = measures.map((mb) => ({
    measureIndex: mb.measureIndex,
    startQuarter: mb.startQuarter,
    endQuarter: mb.endQuarter,
    startX: mb.noteStartX,
    endX: mb.noteEndX,
  }));
  const totalQuarters =
    segments.length > 0 ? segments[segments.length - 1].endQuarter : ratToNumber(doc.totalQuarters);

  return {
    svg: sampleRendered?.svg ?? null,
    width: totalLogicalWidth * safeZoom,
    height: logicalHeight * safeZoom,
    staves,
    measures,
    noteAnchors,
    timeMap: {
      totalQuarters,
      minX: segments.length > 0 ? segments[0].startX : 0,
      maxX: segments.length > 0 ? segments[segments.length - 1].endX : 0,
      segments,
    },
  };
}

export interface RenderedScoreGhostHeader {
  readonly svg: SVGSVGElement | null;
  readonly logicalWidth: number;
  readonly logicalHeight: number;
}

/**
 * Renders a lightweight Bravura ghost header (opening clef + active key signature + time signature
 * per staff, no barlines or notes) aligned to the exact vertical staff geometry of `renderScoreToSvg`.
 * Shown over the left viewport edge once Bar 1 scrolls out of frame (MuseScore Continuous View).
 */
export function renderScoreGhostHeaderSvg(
  container: HTMLElement,
  doc: ScoreDocument,
  options?: Pick<
    RenderScoreOptions,
    'zoom' | 'staffSpacingPx' | 'inkColor' | 'staffLineColor' | 'scoreStyle'
  > & { readonly measureIndex?: number }
): RenderedScoreGhostHeader {
  const scoreStyle = options?.scoreStyle ?? DEFAULT_SCORE_HOUSE_STYLE;
  configureVexFlowFonts(scoreStyle);
  void ensureHouseStyleLoaded(scoreStyle);

  const zoom = Math.max(0.25, options?.zoom ?? 1);
  const staffSpacingPx = options?.staffSpacingPx ?? DEFAULT_STAFF_SPACING_PX;
  const inkColor = options?.inkColor ?? 'var(--score-ink, currentColor)';
  const staffLineColor = options?.staffLineColor ?? 'var(--score-staff-line, currentColor)';
  const staffSpacePx = DEFAULT_STAFF_SPACE_PX;

  if (doc.staves.length === 0) {
    container.replaceChildren();
    return { svg: null, logicalWidth: 0, logicalHeight: 0 };
  }

  const offscreenHost = document.createElement('div');
  const renderer = new Renderer(offscreenHost, Renderer.Backends.SVG);
  const ctx = renderer.getContext();
  ctx.setFillStyle(inkColor);
  ctx.setStrokeStyle(inkColor);

  const staffYPositions = doc.staves.map((_staff, idx) => TOP_MARGIN_PX + idx * staffSpacingPx);
  const logicalHeight =
    (staffYPositions[staffYPositions.length - 1] ?? TOP_MARGIN_PX) + BOTTOM_MARGIN_PX;

  const activeMeasure = refMeasureAt(doc, options?.measureIndex ?? 0) ?? refMeasureAt(doc, 0);
  const activeKey = activeMeasure ? activeMeasure.keySignature : doc.keySignature;
  const activeTs = activeMeasure?.timeSignature;
  const keyAbs = Math.abs(activeKey);
  const tsWidth = activeTs ? 28 : 0;
  const baseWidth = 54 + (keyAbs > 0 ? keyAbs * 11 + 14 : 0) + tsWidth;
  const headerStaves: Stave[] = [];

  for (let s = 0; s < doc.staves.length; s += 1) {
    const staff = doc.staves[s];
    const clefSpec = toVexClefSpec(staff.clef);
    const vfStave = new Stave(6, staffYPositions[s], baseWidth, {
      spacingBetweenLinesPx: staffSpacePx,
      clef: clefSpec.staveClef,
    });
    vfStave.setBegBarType(BarlineType.NONE);
    vfStave.setEndBarType(BarlineType.NONE);
    vfStave.setStyle({
      strokeStyle: staffLineColor,
      fillStyle: staffLineColor,
      lineWidth: BRAVURA_ENGRAVING_DEFAULTS.staffLineThickness * staffSpacePx,
    });
    vfStave.addClef(clefSpec.staveClef, undefined, clefSpec.annotation);
    if (staff.clef !== 'percussion' && activeKey !== 0) {
      vfStave.addKeySignature(KEY_SPEC_BY_FIFTHS[activeKey]);
    }
    if (activeTs) {
      vfStave.addTimeSignature(`${activeTs.numerator}/${activeTs.denominator}`);
    }
    for (const mod of vfStave.getModifiers()) {
      mod.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
    }
    headerStaves.push(vfStave);
  }

  Stave.formatBegModifiers(headerStaves);
  const alignedEndX = headerStaves.reduce(
    (maxX, stave) => Math.max(maxX, stave.getNoteStartX()),
    baseWidth
  );
  const logicalWidth = Math.ceil(alignedEndX + 12);

  for (const vfStave of headerStaves) {
    vfStave.setWidth(Math.max(36, logicalWidth - 10));
  }
  Stave.formatBegModifiers(headerStaves);

  for (let s = 0; s < headerStaves.length; s += 1) {
    const vfStave = headerStaves[s];
    withTrackGroup(ctx, doc.staves[s].trackId, () => drawVexElement(vfStave, ctx));
  }

  renderer.resize(logicalWidth, logicalHeight);
  const svg = offscreenHost.querySelector('svg');
  if (svg) {
    const scaledW = Math.ceil(logicalWidth * zoom);
    const scaledH = Math.ceil(logicalHeight * zoom);
    svg.setAttribute('viewBox', `0 0 ${logicalWidth} ${logicalHeight}`);
    svg.setAttribute('preserveAspectRatio', 'xMinYMin meet');
    svg.setAttribute('width', String(scaledW));
    svg.setAttribute('height', String(scaledH));
    svg.style.width = `${scaledW}px`;
    svg.style.height = `${scaledH}px`;
    svg.style.display = 'block';
    container.replaceChildren(svg);
  } else {
    container.replaceChildren();
  }

  return { svg, logicalWidth, logicalHeight };
}
