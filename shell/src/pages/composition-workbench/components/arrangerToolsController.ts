import { marqueeSelection } from '../../../components/PianoRoll/selection';
import type { Rational } from '../musicalTime';
import { clampArrangerZoom, quartersToPx } from '../scene/arrangerGeometry';

export type ArrangerToolId = 'pointer' | 'time' | 'knife';

export interface ArrangerRange {
  start: number;
  end: number;
  trackIds: readonly string[];
}

export interface TrackBox {
  id: string;
  top: number;
  bottom: number;
  subLanes: number;
}

export interface ClipRect {
  id: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Ruler row height in rem (matches `.header` in `ArrangerPanel.module.css`). */
export const RULER_HEIGHT_REM = 1.75;

/** Minimum pointer travel in pixels to begin a marquee or drag. */
export const TOOL_DRAG_THRESHOLD_PX = 4;

/** Returns ordered track IDs whose vertical `[top, bottom]` span intersects `[minY, maxY]`. */
export function tracksIntersectingY(
  tracks: readonly TrackBox[],
  minY: number,
  maxY: number
): string[] {
  const pointOnly = Math.abs(maxY - minY) < 1e-6;
  const out: string[] = [];
  for (const track of tracks) {
    const hits = pointOnly
      ? track.top <= minY && minY < track.bottom
      : track.top < maxY && track.bottom > minY;
    if (hits) {
      out.push(track.id);
    }
  }
  return out;
}

/** Finds the track ID containing vertical position `y`, or `null`. */
export function trackIdAtY(tracks: readonly TrackBox[], y: number): string | null {
  for (const track of tracks) {
    if (y >= track.top && y < track.bottom) {
      return track.id;
    }
  }
  return null;
}

/** Toggles `trackId` in or out of `range.trackIds`, returning `null` if none remain. */
export function toggleTrackInRange(
  range: ArrangerRange,
  trackId: string,
  orderedTrackIds: readonly string[]
): ArrangerRange | null {
  const current = new Set(range.trackIds);
  if (current.has(trackId)) {
    current.delete(trackId);
  } else {
    current.add(trackId);
  }
  if (current.size === 0) {
    return null;
  }
  const orderIndex = new Map(orderedTrackIds.map((id, index) => [id, index]));
  const nextIds = [...current].sort(
    (a, b) =>
      (orderIndex.get(a) ?? Number.MAX_SAFE_INTEGER) -
      (orderIndex.get(b) ?? Number.MAX_SAFE_INTEGER)
  );
  return { ...range, trackIds: nextIds };
}

/** Clamps a group track offset so every track in `trackIds` stays inside `orderedTrackIds`. */
export function clampBandTrackOffset(
  trackIds: readonly string[],
  rawOffset: number,
  orderedTrackIds: readonly string[]
): number {
  const truncated = Math.trunc(rawOffset);
  if (truncated === 0 || orderedTrackIds.length === 0) {
    return 0;
  }
  const indexById = new Map(orderedTrackIds.map((id, index) => [id, index]));
  let minIdx = Infinity;
  let maxIdx = -Infinity;
  for (const id of trackIds) {
    const idx = indexById.get(id);
    if (idx !== undefined) {
      minIdx = Math.min(minIdx, idx);
      maxIdx = Math.max(maxIdx, idx);
    }
  }
  if (minIdx === Infinity) {
    return 0;
  }
  if (truncated < 0) {
    return Math.max(truncated, -minIdx);
  }
  return Math.min(truncated, orderedTrackIds.length - 1 - maxIdx);
}

/** Shifts `trackIds` by a clamped `offset` within `orderedTrackIds`. */
export function shiftTrackIds(
  trackIds: readonly string[],
  offset: number,
  orderedTrackIds: readonly string[]
): string[] {
  if (offset === 0) {
    return [...trackIds];
  }
  const indexById = new Map(orderedTrackIds.map((id, index) => [id, index]));
  return trackIds.map((id) => {
    const idx = indexById.get(id);
    if (idx === undefined) {
      return id;
    }
    return orderedTrackIds[idx + offset] ?? id;
  });
}

/** True when `(rawQ, trackId)` lies inside an active Time Selection band. */
export function isInsideTimeBand(
  range: ArrangerRange | null,
  rawQ: number,
  trackId: string | null
): boolean {
  return (
    range !== null &&
    range.end > range.start &&
    trackId !== null &&
    rawQ >= range.start &&
    rawQ <= range.end &&
    range.trackIds.includes(trackId)
  );
}

/** Snaps and clamps a Time Selection band's horizontal delta in quarters (`start >= 0`), inverting with Shift. */
export function computeBandMoveDelta(
  originStart: number,
  rawDeltaQ: number,
  stepQ: number | null,
  shiftKey: boolean,
  beatStepQ = 1
): number {
  const fallbackBeat = beatStepQ > 0 ? beatStepQ : 1;
  const snapped =
    stepQ === null || stepQ <= 0
      ? shiftKey
        ? Math.round(rawDeltaQ / fallbackBeat) * fallbackBeat
        : rawDeltaQ
      : shiftKey
        ? rawDeltaQ
        : Math.round(rawDeltaQ / stepQ) * stepQ;
  return Math.max(-originStart, snapped);
}

/** Returns IDs of all clips whose horizontal/vertical bounds intersect the marquee box. */
export function clipsInMarquee(
  clips: readonly ClipRect[],
  minWorldX: number,
  maxWorldX: number,
  minClientY: number,
  maxClientY: number
): string[] {
  const xPoint = Math.abs(maxWorldX - minWorldX) < 1e-6;
  const yPoint = Math.abs(maxClientY - minClientY) < 1e-6;
  const out: string[] = [];
  for (const clip of clips) {
    const hitX = xPoint
      ? clip.left <= minWorldX && minWorldX < clip.right
      : clip.left < maxWorldX && clip.right > minWorldX;
    if (!hitX) {
      continue;
    }
    const hitY = yPoint
      ? clip.top <= minClientY && minClientY < clip.bottom
      : clip.top < maxClientY && clip.bottom > minClientY;
    if (hitY) {
      out.push(clip.id);
    }
  }
  return out;
}

/** Applies marquee hits against a pre-drag selection, supporting Shift-additive mode. */
export function applyMarqueeSelection(
  preDragIds: readonly string[],
  hitIds: readonly string[],
  additive: boolean
): string[] {
  return marqueeSelection([...preDragIds], [...hitIds], additive);
}

/** Clamps a clip's horizontal free-drag pixel preview shift to beat 0. */
export function clampClipShiftPx(
  worldStart: Rational,
  deltaPx: number,
  pxPerQuarter: number
): number {
  const safeZoom = clampArrangerZoom(pxPerQuarter);
  return Math.max(deltaPx, -quartersToPx(worldStart, safeZoom));
}
