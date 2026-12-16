import {
  PIVOT_TOLERANCE_CENTS,
  centsDistAbs,
  expandCellPartials,
  type Bridge,
  type Cell,
} from '../../lib/onfinthes';
import { densityFontPx } from '../../theme/density';
import { SegmentedControl } from '../../ui';
import { formatSignedCents, type VoiceTransitionRow } from './onfinthesHelpers';
import type { XyMode } from './onfinthesStore';
import classes from './OnfinthesPage.module.css';

interface XyTransitionPlotProps {
  sourceCell: Cell;
  bridge: Bridge | null;
  transitions: readonly VoiceTransitionRow[];
  xyMode: XyMode;
  onChangeXyMode: (mode: XyMode) => void;
}

interface PlotPoint {
  px: number;
  py: number;
  diagY: number | null;
  held: boolean;
  color: string;
  shape: 'circle' | 'diamond';
  radius: number;
  label: string;
}

interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function rectsOverlap(a: RectBox, b: RectBox, pad = 4): boolean {
  return !(
    a.x + a.w + pad < b.x ||
    b.x + b.w + pad < a.x ||
    a.y + a.h + pad < b.y ||
    b.y + b.h + pad < a.y
  );
}

export function XyTransitionPlot({
  sourceCell,
  bridge,
  transitions,
  xyMode,
  onChangeXyMode,
}: XyTransitionPlotProps) {
  const W = 410;
  const H = 352;
  const padL = 56;
  const padR = 14;
  const padT = 16;
  const padB = 42;
  const size = Math.min(W - padL - padR, H - padT - padB);
  const ox = padL + Math.round((W - padL - padR - size) / 2);
  const oy = padT;

  const allHz = transitions.flatMap((t) => [t.fromHz, t.toHz]).filter((h) => h > 0);
  const rawMinHz = allHz.length > 0 ? Math.min(...allHz) : 160;
  const rawMaxHz = allHz.length > 0 ? Math.max(...allHz) : 880;
  const minHz = Math.max(40, Math.floor(rawMinHz * 0.78));
  const maxHz = Math.max(minHz * 2, Math.ceil(rawMaxHz * 1.25));

  const spanCents = xyMode === 'cents' ? 1200 : 1200 * Math.log2(maxHz / minHz);

  const mapCents = (c: number): number => Math.max(0, Math.min(1, c / 1200));
  const mapHz = (hz: number): number => {
    const safe = Math.max(minHz, Math.min(maxHz, hz));
    return (Math.log2(safe) - Math.log2(minHz)) / (Math.log2(maxHz) - Math.log2(minHz));
  };

  const toX = (u: number): number => Number((ox + u * size).toFixed(1));
  const toY = (u: number): number => Number((oy + (1 - u) * size).toFixed(1));

  const ticks =
    xyMode === 'cents'
      ? [
          { u: 0, t: '0¢' },
          { u: 0.25, t: '300' },
          { u: 0.5, t: '600' },
          { u: 0.75, t: '900' },
          { u: 1, t: '1200' },
        ]
      : [0, 0.25, 0.5, 0.75, 1].map((u) => ({
          u,
          t: String(Math.round(minHz * (maxHz / minHz) ** u)),
        }));

  const points: PlotPoint[] = transitions.map((tr) => {
    const ux = xyMode === 'cents' ? mapCents(tr.fromCentsOct) : mapHz(tr.fromHz);
    const uy = xyMode === 'cents' ? mapCents(tr.toCentsOct) : mapHz(tr.toHz);
    const color = tr.held
      ? 'var(--text)'
      : tr.centsDelta >= 0
        ? 'var(--mark-orange)'
        : 'var(--mark-cyan)';
    return {
      px: toX(ux),
      py: toY(uy),
      diagY: toY(ux),
      held: tr.held,
      color,
      shape: 'circle',
      radius: tr.held ? 5.5 : 5,
      label: tr.held
        ? `${tr.fromLabel} held`
        : `${tr.fromLabel}→${tr.toLabel} (${formatSignedCents(tr.centsDelta)})`,
    };
  });

  if (xyMode === 'hz' && bridge) {
    const srcPartials = expandCellPartials(sourceCell).filter((p) => p.partialIdx > 0);
    const pivotPool = bridge.pivotHz;
    for (const part of srcPartials) {
      const matchesPivot = pivotPool.some(
        (phz) => centsDistAbs(part.hz, phz) <= PIVOT_TOLERANCE_CENTS
      );
      if (!matchesPivot && pivotPool.length > 0) {
        continue;
      }
      const destTr = transitions.find(
        (tr) => centsDistAbs(part.hz, tr.toHz) <= PIVOT_TOLERANCE_CENTS
      );
      if (destTr) {
        points.push({
          px: toX(mapHz(part.hz)),
          py: toY(mapHz(destTr.toHz)),
          diagY: null,
          held: false,
          color: 'var(--mark-violet)',
          shape: 'diamond',
          radius: 5.5,
          label: `${part.mult}× partial`,
        });
        break;
      }
    }
  }

  const occupied: RectBox[] = points.map((p) => ({
    x: p.px - p.radius - 4,
    y: p.py - p.radius - 4,
    w: (p.radius + 4) * 2,
    h: (p.radius + 4) * 2,
  }));

  const labelBoxes = points.map((p) => {
    const boxW = Math.ceil(p.label.length * 7.4) + 12;
    const boxH = 21;
    const offsets = [
      { dx: 10, dy: -boxH - 4 },
      { dx: 10, dy: 6 },
      { dx: -boxW - 10, dy: -boxH - 4 },
      { dx: -boxW - 10, dy: 6 },
      { dx: -boxW / 2, dy: -boxH - 12 },
      { dx: -boxW / 2, dy: 12 },
      { dx: 14, dy: -boxH - 26 },
      { dx: -boxW - 14, dy: -boxH - 26 },
      { dx: 14, dy: 26 },
      { dx: -boxW - 14, dy: 26 },
    ];
    let chosen: RectBox | null = null;
    for (const off of offsets) {
      const cx = Math.max(ox + 3, Math.min(ox + size - boxW - 3, Math.round(p.px + off.dx)));
      const cy = Math.max(oy + 3, Math.min(oy + size - boxH - 3, Math.round(p.py + off.dy)));
      const cand: RectBox = { x: cx, y: cy, w: boxW, h: boxH };
      if (!occupied.some((r) => rectsOverlap(cand, r, 4))) {
        chosen = cand;
        break;
      }
    }
    const finalBox = chosen ?? { x: ox + 4, y: oy + 4, w: boxW, h: boxH };
    occupied.push(finalBox);
    const lx = Math.max(finalBox.x, Math.min(finalBox.x + finalBox.w, p.px));
    const ly = Math.max(finalBox.y, Math.min(finalBox.y + finalBox.h, p.py));
    return { p, box: finalBox, lx, ly };
  });

  const heading = bridge
    ? `${bridge.title} → ${bridge.targetCell.ratioSummary}`
    : `Active ${sourceCell.ratioSummary}`;

  return (
    <section
      className={`${classes.panel} ${classes.rightBottomPanel}`}
      aria-label="X by Y Transition Plot"
    >
      <div className={classes.panelHeader}>
        <h2 className={classes.panelTitle}>X × Y Transition</h2>
        <SegmentedControl
          aria-label="X/Y Coordinate Space"
          value={xyMode}
          onChange={(val) => onChangeXyMode(val === 'hz' ? 'hz' : 'cents')}
          data={[
            { value: 'cents', label: '0–1200¢' },
            { value: 'hz', label: 'Hz + Partials' },
          ]}
        />
      </div>

      <div className={classes.panelBodyScroll}>
        <div className={classes.tileRow}>
          <span className={classes.tileTitle} title={heading}>
            {heading}
          </span>
          {bridge && (
            <span
              className={
                bridge.world === 'stays' ? `${classes.badge} ${classes.badgeAccent}` : classes.badge
              }
            >
              {bridge.world}
            </span>
          )}
        </div>

        <div className={classes.xyWell} data-testid="xy-transition-plot">
          <svg
            className={classes.xySvg}
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label="X Current vs Y Destination Transition Plot"
          >
            {ticks.map((tk) => {
              const x = toX(tk.u);
              const y = toY(tk.u);
              return (
                <g key={tk.t}>
                  <line
                    x1={x}
                    y1={oy}
                    x2={x}
                    y2={oy + size}
                    stroke="var(--grid)"
                    strokeOpacity={0.32}
                    strokeWidth={1}
                  />
                  <line
                    x1={ox}
                    y1={y}
                    x2={ox + size}
                    y2={y}
                    stroke="var(--grid)"
                    strokeOpacity={0.32}
                    strokeWidth={1}
                  />
                  <text
                    x={x}
                    y={oy + size + 15}
                    fill="var(--text-muted)"
                    fontSize={densityFontPx('daw', 'caption')}
                    textAnchor="middle"
                  >
                    {tk.t}
                  </text>
                  <text
                    x={ox - 7}
                    y={y + 4}
                    fill="var(--text-muted)"
                    fontSize={densityFontPx('daw', 'caption')}
                    textAnchor="end"
                  >
                    {tk.t}
                  </text>
                </g>
              );
            })}

            {[100, 200, 400].map((dc, idx) => {
              const du = dc / spanCents;
              if (du >= 0.92) {
                return null;
              }
              const op = idx === 1 ? 0.45 : 0.24;
              const dash = idx === 1 ? '3 4' : '2 6';
              return (
                <g key={dc}>
                  <line
                    x1={toX(0)}
                    y1={toY(du)}
                    x2={toX(1 - du)}
                    y2={toY(1)}
                    stroke="var(--mark-orange)"
                    strokeOpacity={op}
                    strokeDasharray={dash}
                    strokeWidth={1}
                  />
                  <line
                    x1={toX(du)}
                    y1={toY(0)}
                    x2={toX(1)}
                    y2={toY(1 - du)}
                    stroke="var(--mark-cyan)"
                    strokeOpacity={op}
                    strokeDasharray={dash}
                    strokeWidth={1}
                  />
                  {idx === 1 && (
                    <>
                      <text
                        x={toX(0.03)}
                        y={toY(du + 0.03)}
                        fill="var(--mark-orange)"
                        fillOpacity={0.85}
                        fontSize={densityFontPx('daw', 'caption')}
                        textAnchor="start"
                      >
                        +200¢
                      </text>
                      <text
                        x={toX(0.97)}
                        y={toY(1 - du - 0.03)}
                        fill="var(--mark-cyan)"
                        fillOpacity={0.85}
                        fontSize={densityFontPx('daw', 'caption')}
                        textAnchor="end"
                      >
                        −200¢
                      </text>
                    </>
                  )}
                </g>
              );
            })}

            <rect
              x={ox}
              y={oy}
              width={size}
              height={size}
              fill="none"
              stroke="var(--grid)"
              strokeWidth={1}
            />
            <line
              x1={toX(0)}
              y1={toY(0)}
              x2={toX(1)}
              y2={toY(1)}
              stroke="var(--text-muted)"
              strokeOpacity={0.7}
              strokeDasharray="5 4"
              strokeWidth={1.2}
            />

            <text
              x={ox + size / 2}
              y={oy + size + 34}
              fill="var(--text-muted)"
              fontSize={densityFontPx('daw', 'caption')}
              textAnchor="middle"
            >
              {xyMode === 'cents' ? 'Current Chord (X · Cents)' : 'Current Chord (X · Hz)'}
            </text>
            <text
              x={14}
              y={oy + size / 2}
              fill="var(--text-muted)"
              fontSize={densityFontPx('daw', 'caption')}
              textAnchor="middle"
              transform={`rotate(-90 14 ${oy + size / 2})`}
            >
              {xyMode === 'cents' ? 'Destination (Y · Cents)' : 'Destination (Y · Hz)'}
            </text>

            {points.map((p, idx) => (
              <g key={`pt-${idx}-${p.label}`}>
                <polyline
                  points={`${p.px},${oy + size} ${p.px},${p.py} ${ox},${p.py}`}
                  fill="none"
                  stroke="var(--grid)"
                  strokeOpacity={0.55}
                  strokeDasharray="2 4"
                  strokeWidth={1}
                />
                <rect
                  x={p.px - 2}
                  y={oy + size - 2}
                  width={4}
                  height={4}
                  fill="var(--text-muted)"
                />
                <rect x={ox - 2} y={p.py - 2} width={4} height={4} fill={p.color} />
                {p.diagY !== null && !p.held && Math.abs(p.py - p.diagY) > 2 && (
                  <>
                    <line
                      x1={p.px}
                      y1={p.diagY}
                      x2={p.px}
                      y2={p.py}
                      stroke={p.color}
                      strokeWidth={2.2}
                    />
                    <circle
                      cx={p.px}
                      cy={p.diagY}
                      r={3.5}
                      fill="var(--panel-well)"
                      stroke={p.color}
                      strokeWidth={1.5}
                    />
                  </>
                )}
                {p.shape === 'diamond' ? (
                  <polygon
                    points={`${p.px},${p.py - p.radius} ${p.px + p.radius},${p.py} ${p.px},${p.py + p.radius} ${p.px - p.radius},${p.py}`}
                    fill={p.color}
                    stroke="var(--panel-well)"
                    strokeWidth={1.5}
                  />
                ) : (
                  <circle
                    cx={p.px}
                    cy={p.py}
                    r={p.radius}
                    fill={p.color}
                    stroke="var(--panel-well)"
                    strokeWidth={1.5}
                  />
                )}
              </g>
            ))}

            {labelBoxes.map(({ p, box, lx, ly }, idx) => (
              <g key={`lbl-${idx}-${p.label}`}>
                <line
                  x1={p.px}
                  y1={p.py}
                  x2={lx}
                  y2={ly}
                  stroke={p.color}
                  strokeOpacity={0.65}
                  strokeWidth={1}
                />
                <rect
                  x={box.x}
                  y={box.y}
                  width={box.w}
                  height={box.h}
                  rx={2}
                  fill="var(--panel)"
                  stroke={p.color}
                  strokeOpacity={0.85}
                  strokeWidth={1}
                />
                <text
                  x={box.x + 6}
                  y={box.y + 15}
                  fill="var(--text)"
                  fontSize={densityFontPx('daw', 'caption')}
                >
                  {p.label}
                </text>
              </g>
            ))}
          </svg>
        </div>

        <div className={classes.legendStrip}>
          <span className={classes.legItem}>
            <span className={`${classes.dot} ${classes.dotOrange}`} />
            <span>Up (+¢)</span>
          </span>
          <span className={classes.legItem}>
            <span className={`${classes.dot} ${classes.dotCyan}`} />
            <span>Down (−¢)</span>
          </span>
          <span className={classes.legItem}>
            <span className={`${classes.dot} ${classes.dotNeutral}`} />
            <span>Held</span>
          </span>
          <span className={classes.legItem}>
            <span className={`${classes.dot} ${classes.dotMetal}`} />
            <span>Partial pivot (Hz)</span>
          </span>
        </div>
      </div>
    </section>
  );
}
