import { pitchToMidicents } from '../../../lib/pitch-output/pitch';
import type { MusicalPerformanceEvent } from '../audio/types';
import { rationalToNumber } from '../musicalTime';

/**
 * The note preview inside an Arranger block (workbench O2c), pure: the evaluated events of one object
 * become fixed-height strokes (Bitwig's clip preview, rendered with SVG `non-scaling-stroke` so bars
 * stay a crisp fixed pixel height regardless of lane/clip height, grouped into 5 velocity-opacity
 * layers). Time is plain quarter-note numbers and the output is in the block's own coordinates;
 * nothing here is stored.
 */

/** The preview's vertical pitch space in viewBox units (`0` = top, `PREVIEW_HEIGHT` = bottom). */
export const PREVIEW_HEIGHT = 32;
/** Fixed screen-pixel thickness of each MIDI preview bar (never stretches with lane/clip height). */
export const BAR_HEIGHT_PX = 2;
/** Vertical margin above the highest note and below the lowest note in viewBox units. */
export const PADDING = 2.5;
/** The narrowest pitch range the vertical scale spreads over (midicents), so a two-note melody is not stretched. */
export const MIN_RANGE_MIDICENTS = 600;
/** Narrowest horizontal bar length, in preview x units. */
const MIN_WIDTH = 1;

/**
 * 5 Bitwig-style stroke opacities corresponding to 0%, 25%, 50%, 75%, 100% velocity.
 * Soft notes recede naturally while staying legible; full-velocity notes hold >= 3:1 dark contrast.
 */
export const PREVIEW_VELOCITY_OPACITIES = [0.22, 0.38, 0.54, 0.7, 0.86] as const;

/** Instruments that sound without a pitch (clicks, wood blocks, drums): drawn as ticks, not bars. */
const UNPITCHED = new Set<string>([
  'preview.click',
  'preview.click-accent',
  'sound.click',
  'sound.woodblock',
  'sound.drum',
]);

export interface PreviewNote {
  /** Start and end in quarter notes from the block's start. */
  start: number;
  end: number;
  midicents: number;
  unpitched: boolean;
  /** Velocity in `[0, 1]`; defaults to `1` when omitted. */
  velocity?: number;
}

export interface PreviewSegment {
  /** Horizontal start in preview coordinates. */
  x: number;
  /** Centerline y in preview coordinates (`0` for full-height unpitched vertical ticks). */
  y: number;
  /** Horizontal span in preview coordinates (`0` for unpitched vertical ticks). */
  width: number;
  /** Vertical span in preview coordinates (`0` for pitched horizontal bars; `PREVIEW_HEIGHT` for unpitched ticks). */
  height: number;
  unpitched: boolean;
  /** Index into `PREVIEW_VELOCITY_OPACITIES` (`0..4`). */
  velocityBucket: number;
}

export interface PreviewPathLayer {
  d: string;
  opacity: number;
}

/** Quantize a `[0, 1]` velocity into one of the 5 opacity buckets (`0..4`). */
export function velocityOpacityBucket(velocity: number | undefined): number {
  const v = typeof velocity === 'number' && Number.isFinite(velocity) ? velocity : 1;
  const clamped = Math.min(1, Math.max(0, v));
  return Math.min(
    PREVIEW_VELOCITY_OPACITIES.length - 1,
    Math.max(0, Math.round(clamped * (PREVIEW_VELOCITY_OPACITIES.length - 1)))
  );
}

/** The scene's events grouped by the object that made them (the last provenance step names it). */
export function groupEventsByObject(
  events: readonly MusicalPerformanceEvent[]
): Map<string, MusicalPerformanceEvent[]> {
  const groups = new Map<string, MusicalPerformanceEvent[]>();
  for (const event of events) {
    const id = event.provenance[event.provenance.length - 1]?.sourceNodeInstance;
    if (id === undefined) {
      continue;
    }
    const list = groups.get(id);
    if (list) {
      list.push(event);
    } else {
      groups.set(id, [event]);
    }
  }
  return groups;
}

/** Events as notes relative to the block's world start (`originQuarters`). */
export function toPreviewNotes(
  events: readonly MusicalPerformanceEvent[],
  originQuarters: number
): PreviewNote[] {
  return events.map((event) => {
    const start = rationalToNumber(event.at.quarterNotes) - originQuarters;
    return {
      start,
      end: start + rationalToNumber(event.duration.quarterNotes),
      midicents: pitchToMidicents(event.pitch),
      unpitched: UNPITCHED.has(event.instrumentId),
      velocity: event.velocity,
    };
  });
}

/**
 * The stroke segments for a block `visibleQuarters` long. A pitched note is a horizontal line at a y
 * scaled to the pitch range of the block's own pitched notes (at least `MIN_RANGE_MIDICENTS`, centered;
 * a single pitch sits in the middle; the highest pitch is at `PADDING`), rendered with SVG
 * `non-scaling-stroke` at `BAR_HEIGHT_PX` so note thickness never stretches with lane height. An
 * unpitched note is a full-height vertical tick. Notes are clipped to the block; one outside it is dropped.
 */
export function previewSegments(
  notes: readonly PreviewNote[],
  visibleQuarters: number,
  pxPerQuarter: number
): PreviewSegment[] {
  const pitched = notes.filter((note) => !note.unpitched);
  let low = Infinity;
  let high = -Infinity;
  for (const note of pitched) {
    low = Math.min(low, note.midicents);
    high = Math.max(high, note.midicents);
  }
  const middle = (low + high) / 2;
  const range = Math.max(high - low, MIN_RANGE_MIDICENTS);
  const top = PADDING;
  const travel = PREVIEW_HEIGHT - 2 * PADDING;
  const segments: PreviewSegment[] = [];
  for (const note of notes) {
    if (note.end <= 0 || note.start >= visibleQuarters) {
      continue;
    }
    const left = Math.max(note.start, 0) * pxPerQuarter;
    const right = Math.min(note.end, visibleQuarters) * pxPerQuarter;
    const velocityBucket = velocityOpacityBucket(note.velocity);
    if (note.unpitched) {
      segments.push({
        x: left,
        y: 0,
        width: 0,
        height: PREVIEW_HEIGHT,
        unpitched: true,
        velocityBucket,
      });
      continue;
    }
    const fraction = (note.midicents - (middle - range / 2)) / range;
    segments.push({
      x: left,
      y: top + (1 - fraction) * travel,
      width: Math.max(right - left, MIN_WIDTH),
      height: 0,
      unpitched: false,
      velocityBucket,
    });
  }
  return segments;
}

const round = (value: number) => Math.round(value * 100) / 100;

/** All segments as one SVG stroked path (one DOM node however many notes; stroked with `non-scaling-stroke`). */
export function segmentsToPath(segments: readonly PreviewSegment[]): string {
  return segments
    .map((s) =>
      s.unpitched
        ? `M${round(s.x)} ${round(s.y)}v${round(s.height)}`
        : `M${round(s.x)} ${round(s.y)}h${round(s.width)}`
    )
    .join('');
}

/**
 * Group segments into at most 5 velocity-opacity SVG path layers, ordered faintest-to-strongest
 * so louder notes draw cleanly over softer ones (uniform velocity produces 1 path).
 */
export function segmentsToLayers(segments: readonly PreviewSegment[]): PreviewPathLayer[] {
  if (segments.length === 0) {
    return [];
  }
  const buckets: PreviewSegment[][] = PREVIEW_VELOCITY_OPACITIES.map(() => []);
  for (const seg of segments) {
    const idx = Math.min(PREVIEW_VELOCITY_OPACITIES.length - 1, Math.max(0, seg.velocityBucket));
    buckets[idx].push(seg);
  }
  const layers: PreviewPathLayer[] = [];
  for (let idx = 0; idx < buckets.length; idx += 1) {
    if (buckets[idx].length > 0) {
      layers.push({
        d: segmentsToPath(buckets[idx]),
        opacity: PREVIEW_VELOCITY_OPACITIES[idx],
      });
    }
  }
  return layers;
}
