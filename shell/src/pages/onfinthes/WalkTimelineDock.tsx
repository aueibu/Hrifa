import { useState } from 'react';
import { UnstyledButton } from '@mantine/core';
import {
  C4_HZ,
  effectiveDroneHz,
  expandCellPartials,
  voiceHz,
  type Cell,
  type ChamberState,
} from '../../lib/onfinthes';
import { Button } from '../../ui';
import { computeSpectralCentroidHz } from './onfinthesHelpers';
import type { WalkStep } from './onfinthesStore';
import classes from './OnfinthesPage.module.css';

interface WalkTimelineDockProps {
  walkSteps: readonly WalkStep[];
  activeCell: Cell;
  chamber: ChamberState;
  timelineOpen: boolean;
  playingStepIdx: number | null;
  onToggleOpen: () => void;
  onPlayWalk: () => void;
  onStopWalk: () => void;
  onClearWalk: () => void;
  onSelectStep: (stepIdx: number) => void;
}

interface TimelineLayers {
  voices: boolean;
  partials: boolean;
  pivots: boolean;
  f0: boolean;
  centroid: boolean;
  drone: boolean;
}

const LAYER_DEFS: readonly { key: keyof TimelineLayers; label: string; colorVar: string }[] = [
  { key: 'voices', label: 'Voices', colorVar: 'var(--mark-cyan)' },
  { key: 'partials', label: 'Partials', colorVar: 'var(--mark-green)' },
  { key: 'pivots', label: 'Pivots', colorVar: 'var(--mark-orange)' },
  { key: 'f0', label: 'f0', colorVar: 'var(--mark-violet)' },
  { key: 'centroid', label: 'Centroid', colorVar: 'var(--mark-blue)' },
  { key: 'drone', label: 'Drone', colorVar: 'var(--mark-rose)' },
];

const OCTAVE_LABELS = [1, 2, 3, 4, 5, 6, 7] as const;

export function WalkTimelineDock({
  walkSteps,
  activeCell,
  chamber,
  timelineOpen,
  playingStepIdx,
  onToggleOpen,
  onPlayWalk,
  onStopWalk,
  onClearWalk,
  onSelectStep,
}: WalkTimelineDockProps) {
  const [layers, setLayers] = useState<TimelineLayers>({
    voices: true,
    partials: true,
    pivots: true,
    f0: true,
    centroid: true,
    drone: true,
  });

  const toggleLayer = (key: keyof TimelineLayers) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const W = 980;
  const H = 200;
  const padL = 36;
  const padR = 14;
  const padT = 22;
  const padB = 18;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const minHz = C4_HZ / 8; // C1 (~32.7 Hz)
  const maxHz = C4_HZ * 8; // C7 (~2093 Hz)
  const logMin = Math.log2(minHz);
  const logSpan = Math.log2(maxHz) - logMin;

  const hzToY = (hz: number): number => {
    const clamped = Math.max(minHz, Math.min(maxHz, hz));
    const norm = (Math.log2(clamped) - logMin) / logSpan;
    return Number((padT + (1 - norm) * plotH).toFixed(1));
  };

  const stepCount = Math.max(1, walkSteps.length);
  const colW = plotW / stepCount;
  const droneHz = effectiveDroneHz(chamber, activeCell.rootHz);
  const droneY = hzToY(droneHz);

  const f0Points = walkSteps
    .map(
      (st, idx) =>
        `${(padL + (idx + 0.5) * colW).toFixed(1)},${hzToY(st.cell.virtualFundamentalHz)}`
    )
    .join(' ');

  const centroidCoords = walkSteps.map((st, idx) => ({
    x: Number((padL + (idx + 0.5) * colW).toFixed(1)),
    y: hzToY(computeSpectralCentroidHz(st.cell)),
  }));
  const centroidPoints = centroidCoords.map((pt) => `${pt.x},${pt.y}`).join(' ');

  return (
    <section
      className={timelineOpen ? classes.timelineDock : classes.timelineDockCollapsed}
      aria-label="Spectral Timeline"
      data-testid="spectral-timeline-dock"
    >
      <div className={classes.panelHeader}>
        <h2 className={classes.panelTitle}>Spectral Timeline</h2>

        <div className={classes.timelineChips}>
          {LAYER_DEFS.map((layer) => {
            const active = layers[layer.key];
            return (
              <UnstyledButton
                key={layer.key}
                type="button"
                className={classes.layerChip}
                data-active={active ? 'true' : 'false'}
                aria-pressed={active}
                onClick={() => toggleLayer(layer.key)}
              >
                <span
                  className={classes.layerSwatch}
                  style={{ background: layer.colorVar, opacity: active ? 1 : 0.35 }}
                />
                <span>{layer.label}</span>
              </UnstyledButton>
            );
          })}
        </div>

        <div className={classes.chamberGroup}>
          {playingStepIdx !== null ? (
            <Button size="xs" variant="filled" onClick={onStopWalk}>
              Stop
            </Button>
          ) : (
            <Button
              size="xs"
              variant="default"
              disabled={walkSteps.length === 0}
              onClick={onPlayWalk}
            >
              Play
            </Button>
          )}
          <Button
            size="xs"
            variant="default"
            disabled={walkSteps.length === 0}
            onClick={onClearWalk}
          >
            Clear
          </Button>
          <Button size="xs" variant="default" onClick={onToggleOpen}>
            {timelineOpen ? 'Hide' : 'Show'}
          </Button>
        </div>
      </div>

      {timelineOpen && (
        <>
          <div className={classes.timelineWell}>
            <svg
              className={classes.timelineSvg}
              viewBox={`0 0 ${W} ${H}`}
              preserveAspectRatio="xMidYMid meet"
              role="img"
              aria-label="Walk Sequence and Spectral Partials Timeline"
            >
              {OCTAVE_LABELS.map((oct) => {
                const hz = C4_HZ * 2 ** (oct - 4);
                const y = hzToY(hz);
                return (
                  <g key={oct}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={padL + plotW}
                      y2={y}
                      stroke="var(--grid)"
                      strokeOpacity={0.35}
                      strokeWidth={1}
                    />
                    <text
                      x={padL - 6}
                      y={y + 3.5}
                      fill="var(--text-muted)"
                      fontSize={10}
                      textAnchor="end"
                    >
                      {`C${oct}`}
                    </text>
                  </g>
                );
              })}

              {walkSteps.map((st, idx) => {
                const x0 = padL + idx * colW;
                const x1 = x0 + colW;
                const isPlaying = playingStepIdx === idx;
                const isSelected = st.cell.id === activeCell.id;
                return (
                  <g key={st.id} style={{ cursor: 'pointer' }} onClick={() => onSelectStep(idx)}>
                    <rect
                      x={x0}
                      y={padT}
                      width={colW}
                      height={plotH}
                      fill={
                        isPlaying
                          ? 'var(--accent-tint)'
                          : isSelected
                            ? 'var(--panel)'
                            : 'transparent'
                      }
                      fillOpacity={isPlaying ? 0.32 : isSelected ? 0.28 : 0}
                    />
                    <line
                      x1={x0}
                      y1={padT}
                      x2={x0}
                      y2={padT + plotH}
                      stroke="var(--grid)"
                      strokeOpacity={0.4}
                      strokeWidth={1}
                    />
                    <text
                      x={x0 + 6}
                      y={14}
                      fill={isSelected ? 'var(--text)' : 'var(--text-muted)'}
                      fontSize={11}
                    >
                      {`${idx + 1}. ${st.cell.ratioSummary}`}
                    </text>

                    {layers.partials &&
                      expandCellPartials(st.cell).map((part, pIdx) => (
                        <line
                          key={`p-${idx}-${pIdx}`}
                          x1={x0 + 4}
                          y1={hzToY(part.hz)}
                          x2={x1 - 4}
                          y2={hzToY(part.hz)}
                          stroke="var(--mark-green)"
                          strokeOpacity={Math.max(0.18, Math.min(0.65, part.amp * 0.7))}
                          strokeWidth={1.4}
                        />
                      ))}

                    {layers.voices &&
                      st.cell.voices.map((v, vIdx) => (
                        <line
                          key={`v-${idx}-${vIdx}`}
                          x1={x0 + 4}
                          y1={hzToY(voiceHz(st.cell, v))}
                          x2={x1 - 4}
                          y2={hzToY(voiceHz(st.cell, v))}
                          stroke="var(--mark-cyan)"
                          strokeWidth={2.6}
                        />
                      ))}

                    {layers.pivots &&
                      idx > 0 &&
                      st.pivotHz.slice(0, 6).map((pHz, pIdx) => {
                        const py = hzToY(pHz);
                        return (
                          <line
                            key={`piv-${idx}-${pIdx}`}
                            x1={Math.max(padL, x0 - 12)}
                            y1={py}
                            x2={Math.min(padL + plotW, x0 + 12)}
                            y2={py}
                            stroke="var(--mark-orange)"
                            strokeWidth={2.2}
                          />
                        );
                      })}
                  </g>
                );
              })}

              {layers.drone && (
                <line
                  x1={padL}
                  y1={droneY}
                  x2={padL + plotW}
                  y2={droneY}
                  stroke="var(--mark-rose)"
                  strokeOpacity={chamber.droneOn ? 0.9 : 0.45}
                  strokeDasharray="4 4"
                  strokeWidth={1.4}
                />
              )}

              {layers.f0 && walkSteps.length >= 2 && (
                <polyline
                  points={f0Points}
                  fill="none"
                  stroke="var(--mark-violet)"
                  strokeDasharray="5 3"
                  strokeWidth={1.6}
                />
              )}

              {layers.centroid && walkSteps.length >= 1 && (
                <g>
                  {walkSteps.length >= 2 && (
                    <polyline
                      points={centroidPoints}
                      fill="none"
                      stroke="var(--mark-blue)"
                      strokeWidth={1.6}
                    />
                  )}
                  {centroidCoords.map((pt, idx) => (
                    <polygon
                      key={`cent-${idx}`}
                      points={`${pt.x},${pt.y - 4} ${pt.x + 4},${pt.y} ${pt.x},${pt.y + 4} ${pt.x - 4},${pt.y}`}
                      fill="var(--mark-blue)"
                    />
                  ))}
                </g>
              )}

              <rect
                x={padL}
                y={padT}
                width={plotW}
                height={plotH}
                fill="none"
                stroke="var(--grid)"
                strokeWidth={1}
              />
            </svg>
          </div>

          <div className={classes.timelineStatus}>
            <span>
              {`Click step to jump & audition · ${walkSteps.length} step${walkSteps.length === 1 ? '' : 's'} · Active: ${activeCell.ratioSummary}`}
            </span>
            <span className={classes.panelMeta}>
              {walkSteps.map((st, idx) => `${idx + 1}:${st.cell.ratioSummary}`).join(' → ') ||
                'Walk empty'}
            </span>
          </div>
        </>
      )}
    </section>
  );
}
