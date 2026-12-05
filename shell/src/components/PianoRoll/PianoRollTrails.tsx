import { memo, useMemo } from 'react';
import type {
  PianoRollTrail,
  PianoRollTrailOptions,
  PianoRollTrailSweep,
  PianoRollViewState,
} from './model';
import type { RollRows } from './rollRows';
import { noteRect } from './selection';
import type { TimelineLayout } from './timelineLayout';
import classes from './PianoRoll.module.css';

export interface PianoRollTrailsProps {
  trails?: readonly PianoRollTrail[];
  sweeps?: readonly PianoRollTrailSweep[];
  view: Pick<PianoRollViewState, 'pixelsPerQuarter' | 'pixelsPerSemitone'>;
  axis: RollRows;
  layout: TimelineLayout;
  options?: PianoRollTrailOptions;
}

const DUMMY_DURATION = 0.125;
const MIN_TRAIL_PX = 2;
const DEFAULT_CURVATURE = 0.45;
const MAX_BOW_AT_FULL = 48;

function roundCoord(value: number): number {
  return Math.round(value * 10) / 10;
}

interface TrailSegment {
  d: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface SweepPointPx {
  x: number;
  y: number;
  halfTick: number;
}

interface SweepPath {
  d: string;
  points: SweepPointPx[];
}

/** Smooth Catmull-Rom-to-cubic-Bezier path passing exactly through every chord voice's onset. */
function buildSweepPath(points: readonly SweepPointPx[]): string {
  const first = points[0];
  if (points.length === 2) {
    const second = points[1];
    return `M ${roundCoord(first.x)} ${roundCoord(first.y)} L ${roundCoord(second.x)} ${roundCoord(second.y)}`;
  }
  const parts: string[] = [`M ${roundCoord(first.x)} ${roundCoord(first.y)}`];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    parts.push(
      `C ${roundCoord(c1x)} ${roundCoord(c1y)} ${roundCoord(c2x)} ${roundCoord(c2y)} ${roundCoord(p2.x)} ${roundCoord(p2.y)}`
    );
  }
  return parts.join(' ');
}

export const PianoRollTrails = memo(function PianoRollTrails({
  trails,
  sweeps,
  view,
  axis,
  layout,
  options,
}: PianoRollTrailsProps) {
  const height = axis.rowCount * view.pixelsPerSemitone;
  const style = options?.style === 'dashed' ? 'dashed' : 'solid';
  const curvature = Math.max(0, Math.min(1, options?.curvature ?? DEFAULT_CURVATURE));

  const segments = useMemo(() => {
    const out: TrailSegment[] = [];
    for (const trail of trails ?? []) {
      const fromRect = noteRect(
        {
          id: '',
          label: '',
          start: trail.fromStart,
          duration: DUMMY_DURATION,
          pitchMidicents: trail.fromMidicents,
          ...(trail.fromPitch ? { pitch: trail.fromPitch } : {}),
          ...(trail.fromRowId !== undefined ? { rowId: trail.fromRowId } : {}),
        },
        view,
        axis
      );
      const toRect = noteRect(
        {
          id: '',
          label: '',
          start: trail.toStart,
          duration: DUMMY_DURATION,
          pitchMidicents: trail.toMidicents,
          ...(trail.toPitch ? { pitch: trail.toPitch } : {}),
          ...(trail.toRowId !== undefined ? { rowId: trail.toRowId } : {}),
        },
        view,
        axis
      );

      const x1 = fromRect.left - layout.origin;
      const y1 = fromRect.top + fromRect.height / 2;
      const x2 = toRect.left - layout.origin;
      const y2 = toRect.top + toRect.height / 2;

      if (Math.max(x1, x2) < 0 || Math.min(x1, x2) > layout.width) {
        continue;
      }

      const dx = x2 - x1;
      const dy = y2 - y1;
      const dist = Math.hypot(dx, dy);
      if (dist < MIN_TRAIL_PX) {
        continue;
      }

      let px = -dy / dist;
      let py = dx / dist;
      // Bow upward when horizontal/diagonal, or rightward into the note body when purely vertical.
      if (py > 0 || (py === 0 && px < 0)) {
        px = -px;
        py = -py;
      }
      const bow =
        curvature <= 0 ? 0 : Math.min(MAX_BOW_AT_FULL * curvature, dist * 0.48 * curvature);
      const rx1 = roundCoord(x1);
      const ry1 = roundCoord(y1);
      const rx2 = roundCoord(x2);
      const ry2 = roundCoord(y2);
      const d =
        bow <= 0.1
          ? `M ${rx1} ${ry1} L ${rx2} ${ry2}`
          : `M ${rx1} ${ry1} Q ${roundCoord((x1 + x2) / 2 + px * bow)} ${roundCoord((y1 + y2) / 2 + py * bow)} ${rx2} ${ry2}`;
      out.push({
        d,
        x1: rx1,
        y1: ry1,
        x2: rx2,
        y2: ry2,
      });
    }
    return out;
  }, [trails, view, axis, layout.origin, layout.width, curvature]);

  const sweepPaths = useMemo(() => {
    const out: SweepPath[] = [];
    for (const sweep of sweeps ?? []) {
      if (sweep.points.length < 2) {
        continue;
      }
      const pts: SweepPointPx[] = [];
      let minX = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      for (const pt of sweep.points) {
        const rect = noteRect(
          {
            id: '',
            label: '',
            start: pt.start,
            duration: DUMMY_DURATION,
            pitchMidicents: pt.midicents,
            ...(pt.pitch ? { pitch: pt.pitch } : {}),
            ...(pt.rowId !== undefined ? { rowId: pt.rowId } : {}),
          },
          view,
          axis
        );
        const x = rect.left - layout.origin;
        const y = rect.top + rect.height / 2;
        if (x < minX) {
          minX = x;
        }
        if (x > maxX) {
          maxX = x;
        }
        pts.push({
          x: roundCoord(x),
          y: roundCoord(y),
          halfTick: roundCoord(Math.max(2, Math.min(3.5, rect.height * 0.25))),
        });
      }
      if (maxX < 0 || minX > layout.width) {
        continue;
      }
      out.push({ d: buildSweepPath(pts), points: pts });
    }
    return out;
  }, [sweeps, view, axis, layout.origin, layout.width]);

  return (
    <svg
      className={classes.trailsOverlay}
      width={layout.width}
      height={height}
      aria-hidden="true"
      data-testid="piano-roll-trails"
    >
      {segments.map((seg, index) => (
        // oxlint-disable-next-line react/no-array-index-key
        <g key={`t-${index}`}>
          <path className={classes.trailPath} data-trail-style={style} d={seg.d} />
          <circle className={classes.trailOrigin} cx={seg.x1} cy={seg.y1} r={2.2} />
          <circle className={classes.trailDest} cx={seg.x2} cy={seg.y2} r={2.8} />
        </g>
      ))}
      {sweepPaths.map((sweep, index) => (
        // oxlint-disable-next-line react/no-array-index-key
        <g key={`s-${index}`} data-trail-sweep="true">
          <path className={classes.trailSweepHalo} d={sweep.d} />
          <path className={classes.trailSweep} data-trail-style={style} d={sweep.d} />
          {sweep.points.map((pt, ptIndex) => (
            <line
              // oxlint-disable-next-line react/no-array-index-key
              key={ptIndex}
              className={classes.trailSweepTick}
              x1={pt.x}
              y1={roundCoord(pt.y - pt.halfTick)}
              x2={pt.x}
              y2={roundCoord(pt.y + pt.halfTick)}
            />
          ))}
        </g>
      ))}
    </svg>
  );
});
