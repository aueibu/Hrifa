import { Fragment, useMemo, useSyncExternalStore } from 'react';
import { Menu } from '@mantine/core';
import { gridLevel } from '../../../components/PianoRoll/gridDensity';
import { createPersistedStore } from '../../../lib/core';
import { Button } from '../../../ui';
import { transportStore } from '../audio/transportStore';
import type { Rational } from '../musicalTime';
import {
  ARRANGER_GRID_OPTIONS,
  arrangerGridStep,
  arrangerGridUnitQuarters,
  arrangerLoopSelectionSpan,
  type ArrangerGridMode,
} from '../scene/arrangerGeometry';
import { isValidMeter, parseMeter } from '../transport';

export const ARRANGER_GRID_MODE_KEY = 'hrifa.arranger-grid-mode.v1';

const VALID_MODES = new Set<string>(ARRANGER_GRID_OPTIONS.map((option) => option.id));

function parseArrangerGridMode(raw: unknown): ArrangerGridMode {
  return typeof raw === 'string' && VALID_MODES.has(raw) ? (raw as ArrangerGridMode) : 'auto';
}

export const arrangerGridModeStore = createPersistedStore<ArrangerGridMode>({
  key: ARRANGER_GRID_MODE_KEY,
  defaultValue: 'auto',
  parse: parseArrangerGridMode,
});

export function setArrangerGridMode(mode: ArrangerGridMode): void {
  arrangerGridModeStore.set(mode);
}

export function useArrangerGridMode(): ArrangerGridMode {
  return useSyncExternalStore(arrangerGridModeStore.subscribeReact, arrangerGridModeStore.get);
}

/** Derives parsed meter, visual `gridUnit`, and exact snap step for the active Arranger grid mode. */
export function useArrangerGridState(meter: string, pxPerQuarter: number) {
  const gridMode = useArrangerGridMode();
  const parsedMeter = useMemo(() => parseMeter(isValidMeter(meter) ? meter : '4/4'), [meter]);
  const gridUnit = arrangerGridUnitQuarters(gridMode, meter);
  const autoGridQ = useMemo(
    () => gridLevel(parsedMeter, undefined, pxPerQuarter).spacing,
    [parsedMeter, pxPerQuarter]
  );
  const activeGridStep = useMemo(
    () => arrangerGridStep(gridMode, meter, autoGridQ),
    [gridMode, meter, autoGridQ]
  );
  return { gridMode, parsedMeter, gridUnit, activeGridStep };
}

/** Applies the `Ctrl+L` loop span from active time selection or selected clips; returns true if applied. */
export function applyArrangerLoopSelection(
  range: { start: number; end: number } | null,
  selectedIds: Iterable<string>,
  placed: ReadonlyMap<string, { world: Rational; duration: Rational }>,
  setLoop: (patch: { enabled?: boolean; startQuarters?: number; endQuarters?: number }) => void
): boolean {
  const span = arrangerLoopSelectionSpan(range, selectedIds, placed);
  if (!span) {
    return false;
  }
  setLoop({ enabled: true, ...span });
  transportStore.saveNow();
  return true;
}

/** Arranger toolbar dropdown selecting the active timeline snap grid (`wcol_menu`). */
export function ArrangerGridControl() {
  const mode = useArrangerGridMode();
  const activeOption =
    ARRANGER_GRID_OPTIONS.find((option) => option.id === mode) ?? ARRANGER_GRID_OPTIONS[0];

  return (
    <Menu position="bottom-end" withinPortal transitionProps={{ duration: 0 }}>
      <Menu.Target>
        <Button
          size="compact-xs"
          variant="default"
          aria-haspopup="menu"
          aria-label={`Grid: ${activeOption.label}`}
          data-testid="arranger-grid-menu"
          data-info="Choose the Arranger grid snapping step (Auto follows zoom; Off disables snapping)"
        >
          Grid: {activeOption.label}
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        {ARRANGER_GRID_OPTIONS.map((option, index) => (
          <Fragment key={option.id}>
            {(index === 1 || option.id === 'off') && <Menu.Divider />}
            <Menu.Item
              leftSection={option.id === mode ? '✓' : undefined}
              onClick={() => setArrangerGridMode(option.id)}
            >
              {option.label}
            </Menu.Item>
          </Fragment>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}
