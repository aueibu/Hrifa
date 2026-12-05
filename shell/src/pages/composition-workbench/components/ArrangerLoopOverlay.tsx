import type { StoredDataBlock } from '../dataBlocks/registry';
import { rationalToNumber, type Rational } from '../musicalTime';
import type { DragResult, DragState } from '../scene/arrangerGeometry';
import { buildLiveResizePreviewPath, computeLoopGuide } from '../scene/arrangerLoopSeams';
import { BAR_HEIGHT_PX, PREVIEW_HEIGHT, type PreviewPathLayer } from '../scene/arrangerPreview';
import { PREVIEW_PX_PER_QUARTER, type PlacedRowObject } from './arrangerController';
import classes from './ArrangerPanel.module.css';

interface ArrangerBlockContentProps {
  blocks: readonly StoredDataBlock[];
  sceneId: string | null;
  item: PlacedRowObject;
  muted: boolean;
  looping: boolean;
  cycleLengthQ: number | null | undefined;
  offset?: Rational;
  durationQ: number;
  pixelsPerQuarter: number;
  clipOffsetPx: number;
  clipWidthPx: number;
  path: readonly PreviewPathLayer[] | undefined;
  drag: DragState | null;
  live: DragResult | null;
  /** True while dragging the bottom right-edge zone that resizes the primary data block's own loop length. */
  resizingPrimaryLength?: boolean;
}

/**
 * Renders an Arranger block's loop-iteration visual guide (Bitwig-style light->dark gradient +
 * dashed seam lines) and its note-preview SVG, updating live during left/right resize drags (M2).
 */
export function ArrangerBlockContent({
  blocks,
  sceneId,
  item,
  muted,
  looping,
  cycleLengthQ,
  offset,
  durationQ,
  pixelsPerQuarter,
  clipOffsetPx,
  clipWidthPx,
  path,
  drag,
  live,
  resizingPrimaryLength = false,
}: ArrangerBlockContentProps) {
  const resizingThis = Boolean(
    drag !== null && drag.id === item.key && drag.kind !== 'move' && live
  );
  const resizingLeft = Boolean(resizingThis && drag?.kind === 'resize-left');
  const extendingPrimary = Boolean(resizingThis && !resizingLeft && resizingPrimaryLength);
  const shownPath =
    resizingThis && live
      ? (buildLiveResizePreviewPath(
          blocks,
          sceneId,
          item.key,
          live.start,
          live.duration,
          item.world,
          resizingLeft,
          PREVIEW_PX_PER_QUARTER,
          extendingPrimary
        ) ?? path)
      : path;
  const clipStartQ = clipOffsetPx / pixelsPerQuarter;
  const clipDurQ = clipWidthPx / pixelsPerQuarter;
  const viewX = clipStartQ * PREVIEW_PX_PER_QUARTER;
  const extraOffsetQ =
    resizingLeft && live ? rationalToNumber(live.start) - rationalToNumber(item.relative) : 0;

  const effectiveCycleLengthQ = extendingPrimary ? durationQ : cycleLengthQ;
  const guide =
    looping && effectiveCycleLengthQ
      ? computeLoopGuide({
          durationQ,
          cycleLengthQ: effectiveCycleLengthQ,
          offsetQ: (offset ? rationalToNumber(offset) : 0) + extraOffsetQ,
          pixelsPerQuarter,
          clipOffsetPx,
          clipWidthPx,
        })
      : null;

  return (
    <>
      {guide && guide.seamsPx.length > 0 && (
        <div className={classes.loopOverlay} data-testid="arranger-loop-overlay" aria-hidden>
          {guide.bands.map((band) => (
            <span
              key={`band:${band.index}`}
              className={classes.loopBand}
              data-testid="arranger-loop-band-item"
              style={{ left: band.leftPx, width: band.widthPx }}
            />
          ))}
          {guide.seamsPx.map((x, idx) => (
            <span
              key={`seam:${idx}`}
              className={classes.loopSeam}
              data-testid="arranger-loop-seam"
              style={{ left: x }}
            />
          ))}
        </div>
      )}
      {shownPath !== undefined && shownPath.length > 0 && (
        <svg
          className={`${classes.preview} ${muted ? classes.previewMuted : ''}`}
          data-testid="arranger-preview"
          aria-hidden
          width={clipWidthPx}
          height="100%"
          viewBox={`${viewX} 0 ${Math.max(1, clipDurQ * PREVIEW_PX_PER_QUARTER)} ${PREVIEW_HEIGHT}`}
          preserveAspectRatio="none"
        >
          {shownPath.map((layer) => (
            <path
              key={layer.opacity}
              d={layer.d}
              fill="none"
              strokeWidth={BAR_HEIGHT_PX}
              strokeOpacity={layer.opacity}
              strokeLinecap="butt"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      )}
    </>
  );
}
