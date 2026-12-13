/**
 * Shared data-driven PitchRing SVG component: renders a circular pitch diagram with optional ticks,
 * subset/chord polygons (whole or trimmed), interactive/static dots, pin & hover halos, mode-root
 * chevron, collision-avoiding outside labels with leaders, ghosts, custom overlay, and click-on-ring
 * hit target. No store dependencies.
 */
import {
  useMemo,
  useRef,
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  chevronBox,
  fitView,
  layoutLabels,
  leaderEnds,
  type Box,
  type LabelPlace,
} from './labelLayout';
import {
  RING_OFF_CHAIN_R,
  RING_PAD,
  RING_R,
  RING_SIZE,
  RingCircle,
  RingDot,
  RingLabel,
  RingOutline,
  RingPolygon,
  dotReach,
  haloRadius,
  markScaleFor,
  type RingDotTone,
} from './ringMarks';
import classes from './PitchRing.module.css';

const SVG_FS_LABEL = 11;
const SVG_FS_SMALL = 9;
const RING_GAP = 8;
/** The yellow ring round a pinned note (at the main ring's scale). */
const RING_PIN_R = 12;
const EMPTY_SET: ReadonlySet<number> = new Set();

export interface PitchRingNote {
  /** Position in cents within [0, periodCents) (or any value, folded by periodCents). */
  cents: number;
  /** Primary outside label (e.g. "5/4", "E", "386c"). */
  label: string;
  /** Optional secondary line under the primary label (e.g. Fifths cents offset or "off"). */
  subLabel?: string;
  /** Optional explicit turn in [0, 1) and mark/label positions (used by HFL Fifths view). */
  position?: { x: number; y: number; lx: number; ly: number; turn: number };
  offChain?: boolean;
  /** Optional accessible label override for this dot. */
  ariaLabel?: string;
}

export interface PitchRingGhost {
  key: string | number;
  turn: number;
  tone?: RingDotTone;
  testId?: string;
  ariaLabel?: string;
  title?: string;
}

export interface PitchRingTick {
  key: string | number;
  turn: number;
  label?: string;
}

/** What the `overlay` render prop gets: where things are on this ring. */
export interface RingOverlayArgs {
  /** The point at pitch `c` (cents above 1/1, folded or not) on the circle of radius `r` (default: the ring line). */
  at: (c: number, r?: number) => { x: number; y: number };
  /** The ring's center (x and y). */
  C: number;
  /** The ring line's radius. */
  R: number;
  /** The repeat in cents: one full turn. */
  turn: number;
  /** The marks' scale (`radius / RING_R`): offsets of marks the overlay draws next to a dot should follow it. */
  k: number;
  /** Where the field dots are, by field index. */
  dots: readonly { x: number; y: number }[];
  /** The boxes of the field labels as placed (a label an overlay mark must not cover). */
  labels: readonly Box[];
}

/** Props a host may give a field dot: the circle's own (not its place, size or class) and any `data-*`. */
type CircleExtra = Omit<ComponentPropsWithoutRef<'circle'>, 'cx' | 'cy' | 'r' | 'className'>;
export type RingDotExtra = CircleExtra & {
  [attr: `data-${string}`]: string | number | boolean | undefined;
};

export interface PitchRingProps {
  notes: readonly PitchRingNote[];
  periodCents?: number;
  radius?: number;
  ringLineRadius?: number;
  tickRadius?: number;
  selected?: ReadonlySet<number>;
  solidAll?: boolean;
  trimPolygons?: boolean;
  chord?: ReadonlySet<number>;
  chordCents?: readonly number[];
  sounding?: ReadonlySet<number>;
  hover?: number | null;
  pin?: number | null;
  modeRoot?: number | null;
  ghosts?: readonly PitchRingGhost[];
  afterOverlayGhosts?: readonly PitchRingGhost[];
  ticks?: readonly PitchRingTick[];
  dotProps?: (index: number) => RingDotExtra;
  onRingClick?: (cents: number) => void;
  overlay?: (args: RingOverlayArgs) => ReactNode;
  pxPerUnit?: number;
  className?: string;
  ariaLabel?: string;
  showChordPolygon?: boolean;
  showSubsetPolygon?: boolean;
  /** Minimum extra margin around the ring radius for `fitView` (default 10; raise for outward overlay ticks). */
  minHalfPadding?: number;
}

interface Geo {
  R: number;
  size: number;
  C: number;
  k: number;
}

interface Mark {
  x: number;
  y: number;
  lx: number;
  ly: number;
  turn: number;
  offChain?: boolean;
}

function geoFor(radius: number): Geo {
  const size = RING_SIZE + 2 * (radius - RING_R);
  return { R: radius, size, C: size / 2, k: markScaleFor(radius) };
}

function polarAt(g: Geo, c: number, repC: number, r: number) {
  const a = (c / repC) * 2 * Math.PI - Math.PI / 2;
  return { x: g.C + r * Math.cos(a), y: g.C + r * Math.sin(a) };
}

const foldInto = (c: number, repC: number) => (repC > 0 ? ((c % repC) + repC) % repC : c);

/** Convert client pointer coordinates into SVG user-space coordinates via getScreenCTM with rect fallback. */
function clientToSvgPoint(
  svg: SVGSVGElement,
  clientX: number,
  clientY: number,
  viewBox: string
): { x: number; y: number } | null {
  const ctm = typeof svg.getScreenCTM === 'function' ? svg.getScreenCTM() : null;
  if (ctm) {
    const det = ctm.a * ctm.d - ctm.b * ctm.c;
    if (Math.abs(det) > 1e-9) {
      const dx = clientX - ctm.e;
      const dy = clientY - ctm.f;
      return {
        x: (ctm.d * dx - ctm.c * dy) / det,
        y: (-ctm.b * dx + ctm.a * dy) / det,
      };
    }
  }
  const rect = svg.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  const [vx, vy, vw, vh] = viewBox.split(' ').map(Number);
  if (!Number.isFinite(vw) || !Number.isFinite(vh) || vw <= 0 || vh <= 0) {
    return null;
  }
  const scale = Math.min(rect.width / vw, rect.height / vh);
  const offsetX = rect.left + (rect.width - vw * scale) / 2;
  const offsetY = rect.top + (rect.height - vh * scale) / 2;
  return {
    x: vx + (clientX - offsetX) / scale,
    y: vy + (clientY - offsetY) / scale,
  };
}

export function PitchRing({
  notes,
  periodCents = 1200,
  radius = RING_R,
  ringLineRadius,
  tickRadius,
  selected = EMPTY_SET,
  solidAll = false,
  trimPolygons = false,
  chord = EMPTY_SET,
  chordCents,
  sounding = EMPTY_SET,
  hover = null,
  pin = null,
  modeRoot = null,
  ghosts,
  afterOverlayGhosts,
  ticks,
  dotProps,
  onRingClick,
  overlay,
  pxPerUnit,
  className,
  ariaLabel,
  showChordPolygon = true,
  showSubsetPolygon = true,
  minHalfPadding = 10,
}: PitchRingProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const g = useMemo(() => geoFor(radius), [radius]);
  const { C, k } = g;
  const lineR = ringLineRadius ?? g.R;
  const tR = tickRadius ?? lineR;

  const marks = useMemo<Mark[]>(
    () =>
      notes.map((n) => {
        if (n.position) {
          return { ...n.position, offChain: n.offChain };
        }
        const folded = foldInto(n.cents, periodCents);
        const p = polarAt(g, folded, periodCents, g.R);
        const l = polarAt(g, folded, periodCents, g.R + 30);
        return {
          x: p.x,
          y: p.y,
          lx: l.x,
          ly: l.y,
          turn: periodCents > 0 ? folded / periodCents : 0,
          offChain: n.offChain,
        };
      }),
    [notes, periodCents, g]
  );

  // label places: the root first (it must clear its chevron), then the rest; none overlap another or the chevron
  const places = useMemo(() => {
    const order = notes
      .map((_, i) => i)
      .sort((a, b) => (a === modeRoot ? -1 : b === modeRoot ? 1 : a - b));
    const obstacles: Box[] =
      modeRoot !== null && marks[modeRoot]
        ? [chevronBox(C, C, marks[modeRoot].x, marks[modeRoot].y, RING_GAP * k, k)]
        : [];
    const ringPad = RING_PAD + 44;
    const out = layoutLabels(
      order.map((i) => ({
        x: marks[i].lx,
        y: marks[i].ly,
        text: notes[i].label,
        sub: notes[i].subLabel,
      })),
      {
        cx: C,
        cy: C,
        laneStep: 22,
        lanes: 4,
        advance: 6.6,
        subAdvance: 5.4,
        lineH: 12,
        subH: 10,
        subDy: 10,
        pad: 5.5,
        obstacles,
        bounds: {
          x0: -ringPad,
          y0: -ringPad,
          x1: g.size + ringPad,
          y1: g.size + ringPad,
        },
      }
    );
    const list = Array.from<LabelPlace>({ length: notes.length });
    order.forEach((i, n) => {
      list[i] = out[n];
    });
    const view = fitView(C, C, g.R + minHalfPadding, [...obstacles, ...out.map((p) => p.box)]);
    return { list, view };
  }, [notes, marks, modeRoot, g, C, k, minHalfPadding]);

  const reachOf = (i: number) =>
    dotReach(sounding.has(i) ? 'lit' : solidAll || selected.has(i) ? 'on' : 'off', {
      chord: chord.has(i),
      r: !sounding.has(i) && marks[i].offChain ? RING_OFF_CHAIN_R : undefined,
      scale: k,
    });

  let chordPts: { x: number; y: number }[] = [];
  let chordReach: number[] = [];
  if (showChordPolygon) {
    if (chordCents) {
      const corners = chordCents
        .map((c) => foldInto(c, periodCents))
        .sort((a, b) => a - b)
        .map((c) => {
          const near = [...chord].find((i) => {
            const d = Math.abs(foldInto(notes[i]?.cents ?? NaN, periodCents) - c);
            return Math.min(d, periodCents - d) < 1;
          });
          return {
            pt: polarAt(g, c, periodCents, g.R),
            reach: near !== undefined ? reachOf(near) : 0,
          };
        });
      chordPts = corners.map((c) => c.pt);
      chordReach = corners.map((c) => c.reach);
    } else {
      const idx = [...chord].filter((i) => i < notes.length).sort((a, b) => a - b);
      chordPts = idx.map((i) => marks[i]);
      chordReach = idx.map(reachOf);
    }
  }

  const subsetIdx = showSubsetPolygon
    ? [...selected]
        .filter((i) => i < notes.length)
        .sort((a, b) => marks[a].turn - marks[b].turn || a - b)
    : [];
  const subsetPts = subsetIdx.map((i) => marks[i]);
  const lit = [...sounding].filter((i) => i < notes.length).sort((a, b) => a - b);

  const renderGhost = (gh: PitchRingGhost) => {
    const a = gh.turn * 2 * Math.PI - Math.PI / 2;
    return (
      <RingDot
        key={gh.key}
        kind="ghost"
        tone={gh.tone}
        scale={k}
        data-testid={gh.testId ?? 'ring-ghost'}
        cx={C + g.R * Math.cos(a)}
        cy={C + g.R * Math.sin(a)}
        role="img"
        aria-label={gh.ariaLabel}
      >
        {gh.title !== undefined && <title>{gh.title}</title>}
      </RingDot>
    );
  };

  const ghostMarks = ghosts?.map(renderGhost);
  const afterMarks = afterOverlayGhosts?.map(renderGhost);

  const handleRingClick = (e: MouseEvent<SVGCircleElement>) => {
    if (!onRingClick || !svgRef.current) {
      return;
    }
    const pt = clientToSvgPoint(svgRef.current, e.clientX, e.clientY, places.view);
    if (!pt) {
      return;
    }
    const rawAngle = Math.atan2(pt.y - C, pt.x - C) + Math.PI / 2;
    const normAngle = ((rawAngle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const rawCents = (normAngle / (2 * Math.PI)) * periodCents;
    onRingClick(foldInto(rawCents, periodCents));
  };

  const svgStyle: CSSProperties | undefined =
    pxPerUnit !== undefined ? { width: Number(places.view.split(' ')[2]) * pxPerUnit } : undefined;

  return (
    <svg
      ref={svgRef}
      viewBox={places.view}
      className={className ? `${classes.ringSvg} ${className}` : classes.ringSvg}
      style={svgStyle}
      role="group"
      aria-label={
        ariaLabel ??
        `Pitch circle: ${selected.size} of ${notes.length} notes selected${
          lit.length ? `; ${lit.map((i) => notes[i].label).join(', ')} sounding` : ''
        }`
      }
    >
      <RingCircle cx={C} cy={C} r={lineR} />
      {onRingClick && (
        <circle
          className={classes.ringHit}
          data-testid="ring-hit"
          cx={C}
          cy={C}
          r={lineR}
          strokeWidth={18}
          onClick={handleRingClick}
        />
      )}
      {ticks?.map((t) => {
        const a = t.turn * 2 * Math.PI - Math.PI / 2;
        return (
          <g key={t.key} aria-hidden="true">
            <line
              className={classes.tickLine}
              x1={C + (tR - 3) * Math.cos(a)}
              y1={C + (tR - 3) * Math.sin(a)}
              x2={C + (tR + 3) * Math.cos(a)}
              y2={C + (tR + 3) * Math.sin(a)}
            />
            {t.label !== undefined && (
              <text
                className={classes.chainLabel}
                x={C + (tR - 12) * Math.cos(a)}
                y={C + (tR - 12) * Math.sin(a)}
                textAnchor="middle"
                dominantBaseline="middle"
              >
                {t.label}
              </text>
            )}
          </g>
        );
      })}
      {!overlay && ghostMarks}
      {showSubsetPolygon && (
        <RingPolygon
          kind="subset"
          data-testid="subset-polygon"
          points={subsetPts}
          trim={trimPolygons ? subsetIdx.map(reachOf) : undefined}
        />
      )}
      {showChordPolygon && (
        <RingPolygon kind="chord" points={chordPts} trim={trimPolygons ? chordReach : undefined} />
      )}
      {notes.map((n, i) => {
        const m = marks[i];
        const isLit = sounding.has(i);
        const on = selected.has(i);
        const solid = solidAll || on;
        const inChord = chord.has(i);
        const label = places.list[i];
        const a = Math.atan2(m.y - C, m.x - C);
        const chevronGap = RING_GAP * k;
        const extra = dotProps?.(i);
        return (
          <g key={i} data-root={modeRoot === i ? 'true' : undefined}>
            {pin === i && (
              <circle className={classes.pinRing} cx={m.x} cy={m.y} r={haloRadius(RING_PIN_R, k)} />
            )}
            {hover === i && <RingOutline cx={m.x} cy={m.y} scale={k} />}
            {modeRoot === i && (
              <path
                className={classes.modeChevron}
                data-testid="mode-root"
                d="M-6 -5.5L0 0L-6 5.5"
                strokeWidth={Math.max(1.5, 2.6 * k) / k}
                transform={`translate(${m.x + chevronGap * Math.cos(a)} ${m.y + chevronGap * Math.sin(a)}) rotate(${(a * 180) / Math.PI + 180}) scale(${k})`}
                aria-hidden="true"
              />
            )}
            <RingDot
              kind={isLit ? 'lit' : solid ? 'on' : 'off'}
              data-chord={inChord ? 'true' : undefined}
              data-off={m.offChain ? 'true' : undefined}
              cx={m.x}
              cy={m.y}
              r={!isLit && m.offChain ? RING_OFF_CHAIN_R : undefined}
              tabIndex={0}
              role="button"
              aria-label={
                n.ariaLabel ??
                `${n.label}, ${n.cents.toFixed(1)} cents${on ? ', in subset' : ''}${pin === i ? ', pinned' : ''}${isLit ? ', sounding' : ''}${modeRoot === i ? ', mode root' : ''}`
              }
              aria-pressed={on}
              {...(extra as CircleExtra | undefined)}
              scale={k}
            />
            {label.leader && (
              <line
                className={classes.labelLeader}
                data-testid="label-leader"
                {...leaderEnds(m.x, m.y, label.x, label.y, 7 * k)}
              />
            )}
            <RingLabel
              x={label.x}
              y={label.y}
              style={
                label.scale < 1
                  ? ({ '--ring-label-fs': `${SVG_FS_LABEL * label.scale}px` } as CSSProperties)
                  : undefined
              }
              on={solid}
              textAnchor="middle"
              dominantBaseline="middle"
            >
              {n.label}
              {n.subLabel !== undefined && (
                <tspan
                  className={classes.offLabel}
                  style={
                    label.scale < 1
                      ? ({ '--ring-sub-fs': `${SVG_FS_SMALL * label.scale}px` } as CSSProperties)
                      : undefined
                  }
                  x={label.x}
                  dy={10 * label.scale}
                >
                  {n.subLabel}
                </tspan>
              )}
            </RingLabel>
          </g>
        );
      })}
      {overlay && (
        <g data-pointer="none" data-testid="ring-overlay" style={{ pointerEvents: 'none' }}>
          {overlay({
            at: (c, r = g.R) => polarAt(g, c, periodCents, r),
            C,
            R: g.R,
            turn: periodCents,
            k,
            dots: marks,
            labels: places.list.map((p) => p.box),
          })}
        </g>
      )}
      {overlay && ghostMarks}
      {afterMarks}
    </svg>
  );
}
