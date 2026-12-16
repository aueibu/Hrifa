import { UnstyledButton } from '@mantine/core';
import { buildPitchCompassModel, type Cell } from '../../lib/onfinthes';
import { Button } from '../../ui';
import classes from './OnfinthesPage.module.css';

interface InventoryPanelProps {
  inventory: readonly Cell[];
  activeCellId: string;
  onSelectCell: (id: string) => void;
  onAuditionActive: () => void;
  onResetSession: () => void;
}

function PitchCompassSvg({ cell }: { cell: Cell }) {
  const model = buildPitchCompassModel(cell, 40);
  const { size, cx, cy, radius, refTicks, vertices, polygonPoints } = model;

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      height={size}
      aria-hidden="true"
      style={{ display: 'block', flex: 'none' }}
    >
      <circle
        cx={cx}
        cy={cy}
        r={Number(radius.toFixed(1))}
        fill="none"
        stroke="var(--border)"
        strokeWidth="1"
        strokeOpacity="0.75"
      />
      {refTicks.map((t) => (
        <line
          key={t.cents}
          x1={Number(t.x1.toFixed(1))}
          y1={Number(t.y1.toFixed(1))}
          x2={Number(t.x2.toFixed(1))}
          y2={Number(t.y2.toFixed(1))}
          stroke="var(--border)"
          strokeWidth="1"
        />
      ))}
      {polygonPoints && (
        <polygon
          points={polygonPoints}
          fill="var(--accent)"
          fillOpacity="0.14"
          stroke="var(--accent)"
          strokeOpacity="0.72"
          strokeWidth="1.2"
        />
      )}
      {vertices.map((p) => {
        const px = Number(p.x.toFixed(1));
        const py = Number(p.y.toFixed(1));
        return (
          <g key={p.voiceIdx}>
            {p.held && (
              <circle
                cx={px}
                cy={py}
                r={5}
                fill="none"
                stroke="var(--text)"
                strokeOpacity="0.55"
                strokeWidth="1"
              />
            )}
            {p.spectrumId === 'wood' ? (
              <rect
                x={Number((p.x - 2.4).toFixed(1))}
                y={Number((p.y - 2.4).toFixed(1))}
                width={4.8}
                height={4.8}
                fill={p.colorVar}
              />
            ) : p.spectrumId === 'metallic' ? (
              <polygon
                points={`${px},${Number((p.y - 3.2).toFixed(1))} ${Number((p.x + 3.2).toFixed(1))},${py} ${px},${Number((p.y + 3.2).toFixed(1))} ${Number((p.x - 3.2).toFixed(1))},${py}`}
                fill={p.colorVar}
              />
            ) : p.spectrumId === 'pure' ? (
              <circle
                cx={px}
                cy={py}
                r={2.6}
                fill="var(--panel)"
                stroke={p.colorVar}
                strokeWidth="1.5"
              />
            ) : (
              <circle cx={px} cy={py} r={2.7} fill={p.colorVar} />
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function InventoryPanel({
  inventory,
  activeCellId,
  onSelectCell,
  onAuditionActive,
  onResetSession,
}: InventoryPanelProps) {
  return (
    <section className={classes.panel} aria-label="Cell Inventory">
      <div className={classes.panelHeader}>
        <h2 className={classes.panelTitle}>Cells</h2>
        <span className={classes.panelMeta}>{inventory.length}</span>
      </div>

      <div className={classes.panelBodyScroll}>
        <div className={classes.inventoryList} data-testid="cell-inventory">
          {inventory.map((cell) => {
            const isActive = cell.id === activeCellId;
            return (
              <UnstyledButton
                key={cell.id}
                type="button"
                className={classes.inventoryCard}
                data-active={isActive ? 'true' : 'false'}
                aria-pressed={isActive}
                onClick={() => onSelectCell(cell.id)}
              >
                <PitchCompassSvg cell={cell} />
                <span className={classes.inventoryMeta}>
                  <span className={classes.inventoryName}>{cell.name || cell.ratioSummary}</span>
                  <span className={classes.inventorySub}>
                    {`${cell.ratioSummary} · ${Math.round(cell.rootHz)} Hz`}
                  </span>
                </span>
              </UnstyledButton>
            );
          })}
        </div>
      </div>

      <div className={classes.panelFooter}>
        <Button size="xs" variant="default" onClick={onAuditionActive}>
          Play
        </Button>
        <Button size="xs" variant="default" onClick={onResetSession}>
          Reset
        </Button>
      </div>
    </section>
  );
}
