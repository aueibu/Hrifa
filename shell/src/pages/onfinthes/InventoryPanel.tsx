import { UnstyledButton } from '@mantine/core';
import type { Cell, ChamberState } from '../../lib/onfinthes';
import { Button } from '../../ui';
import { CellPitchRing } from './CellPitchRing';
import classes from './OnfinthesPage.module.css';

interface InventoryPanelProps {
  inventory: readonly Cell[];
  activeCellId: string;
  chamber: ChamberState;
  onSelectCell: (id: string) => void;
  onAuditionActive: () => void;
  onResetSession: () => void;
}

export function InventoryPanel({
  inventory,
  activeCellId,
  chamber,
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
                <CellPitchRing cell={cell} chamber={chamber} active={isActive} compact />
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
        <Button variant="default" onClick={onAuditionActive}>
          Play
        </Button>
        <Button variant="default" onClick={onResetSession}>
          Reset
        </Button>
      </div>
    </section>
  );
}
