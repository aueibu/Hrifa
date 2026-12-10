import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  browserStorage,
  listen,
  readStorageItem,
  removeStorageItem,
  writeStorageItem,
} from '../../../lib/core';
import { Button, CloseIconButton, DragGrip, Select } from '../../../ui';
import { useCompositionSettingsSelector } from '../compositionSettings';
import type { PacketBlock } from '../dataBlock';
import { DATA_BLOCK_SCHEMA_VERSION } from '../dataBlocks/registry';
import { PITCH_SET_TYPE_ID } from '../dataBlocks/types/pitchSet';
import { nextDataBlockName } from '../dataBlockTypes';
import { newDataBlockId, useDeskActions, useDeskSelector, useDeskStatus } from '../desk';
import { shouldYieldSpaceToControl } from '../inputScope';
import type { DataPacket } from '../model';
import { useNoteEditorPreferences } from '../noteEditorPreferences';
import { useLiveSoundingCents } from '../scene/soundingPitches';
import { PitchSetRingControl } from './PitchSetRingControl';
import {
  PITCH_SET_PRESETS,
  buildPitchSetPacket,
  extractNotePacketCents,
  readPitchSetEntries,
} from './pitchSetRingModel';
import classes from './PitchRingRadar.module.css';

const EDGE_MARGIN_PX = 8;
const DRAG_THRESHOLD_PX = 3;
const MIN_RADAR_WIDTH_PX = 228;
const MAX_RADAR_WIDTH_PX = 480;
const DEFAULT_IDLE_OPACITY = 0.36;
const MIN_IDLE_OPACITY = 0.15;
const MAX_IDLE_OPACITY = 1;
const OPACITY_STEP = 0.05;
const OPACITY_READOUT_MS = 1100;
const NONE_BLOCK_VALUE = '__none__';
const RADAR_BLOCK_STORAGE_KEY = 'hrifa.pitch-ring-radar.v1';

const samePacketBlocks = (a: readonly PacketBlock[], b: readonly PacketBlock[]) =>
  a.length === b.length && a.every((block, index) => block === b[index]);

function readRadarBlockChoice(): string | null {
  return readStorageItem(browserStorage(), RADAR_BLOCK_STORAGE_KEY);
}

function writeRadarBlockChoice(choice: string | null): void {
  const storage = browserStorage();
  if (choice === null) {
    removeStorageItem(storage, RADAR_BLOCK_STORAGE_KEY);
  } else {
    writeStorageItem(storage, RADAR_BLOCK_STORAGE_KEY, choice);
  }
}

function clampOpacity(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Math.min(MAX_IDLE_OPACITY, Math.max(MIN_IDLE_OPACITY, rounded));
}

interface RadarPosition {
  left: number;
  top: number;
}

function getRadarContainer(rootEl: HTMLDivElement | null): HTMLElement | null {
  if (!rootEl) {
    return null;
  }
  return (rootEl.offsetParent as HTMLElement | null) ?? rootEl.parentElement;
}

function clampRadarPosition(
  left: number,
  top: number,
  radarWidth: number,
  radarHeight: number,
  containerWidth: number,
  containerHeight: number
): RadarPosition {
  const maxLeft = Math.max(EDGE_MARGIN_PX, containerWidth - radarWidth - EDGE_MARGIN_PX);
  const maxTop = Math.max(EDGE_MARGIN_PX, containerHeight - radarHeight - EDGE_MARGIN_PX);
  return {
    left: Math.round(Math.min(maxLeft, Math.max(EDGE_MARGIN_PX, left))),
    top: Math.round(Math.min(maxTop, Math.max(EDGE_MARGIN_PX, top))),
  };
}

function hasVisibleMantineDropdown(): boolean {
  return Array.from(
    document.querySelectorAll<HTMLElement>(
      '.mantine-Combobox-dropdown, .mantine-Popover-dropdown, .mantine-Menu-dropdown'
    )
  ).some((el) => el.style.display !== 'none' && el.getAttribute('aria-hidden') !== 'true');
}

export interface PitchRingRadarProps {
  sourcePacket: DataPacket;
  outputPacket: DataPacket | null;
  selectedIds: readonly string[];
  onClose: () => void;
}

/**
 * Floating draggable FabFilter-glass Pitch Ring radar overlay for the Notes Editor piano roll.
 * Plots live clip or modifier output pitches (`Harmonic Solidify`, `Snap`, `Harmonize`, or plain
 * notes) alongside an editable Desk Pitch Set. Lazy-mounted only while open.
 */
export function PitchRingRadar({
  sourcePacket,
  outputPacket,
  selectedIds,
  onClose,
}: PitchRingRadarProps) {
  const edo = useCompositionSettingsSelector((settings) => settings.edo);
  const [preferences] = useNoteEditorPreferences();
  const pitchSetBlocks = useDeskSelector(
    (snapshot) =>
      snapshot.dataBlocks.filter(
        (block): block is PacketBlock =>
          block.typeId === PITCH_SET_TYPE_ID && block.payload.kind === 'packet'
      ),
    samePacketBlocks
  );
  const { addDataBlock, commitDataBlockEditById, latestDataBlockList } = useDeskActions();
  const { loading, locked } = useDeskStatus();
  const disabled = loading || locked;

  const [radarChoice, setRadarChoice] = useState<string | null>(() => readRadarBlockChoice());
  const [commitError, setCommitError] = useState<string | null>(null);
  const [position, setPosition] = useState<RadarPosition | null>(null);
  const [widthPx, setWidthPx] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [idleOpacity, setIdleOpacity] = useState(DEFAULT_IDLE_OPACITY);
  const [opacityPopupVisible, setOpacityPopupVisible] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const headRef = useRef<HTMLDivElement | null>(null);
  const titleWheelArmedRef = useRef(false);
  const opacityTimerRef = useRef<number | null>(null);
  const positionRef = useRef(position);
  positionRef.current = position;
  const widthPxRef = useRef(widthPx);
  widthPxRef.current = widthPx;
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
    width: number;
    height: number;
    containerWidth: number;
    containerHeight: number;
    moved: boolean;
  } | null>(null);
  const resizeRef = useRef<{
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
    origWidth: number;
    origHeight: number;
    containerWidth: number;
    containerHeight: number;
  } | null>(null);

  const activeBlock = useMemo(() => {
    if (radarChoice === NONE_BLOCK_VALUE) {
      return null;
    }
    if (radarChoice !== null) {
      return pitchSetBlocks.find((block) => block.id === radarChoice) ?? pitchSetBlocks[0] ?? null;
    }
    return (
      pitchSetBlocks.find((block) => block.id === preferences.tuningDeskBlockId) ??
      pitchSetBlocks[0] ??
      null
    );
  }, [pitchSetBlocks, radarChoice, preferences.tuningDeskBlockId]);

  const selectRadarBlock = useCallback((choice: string | null) => {
    setRadarChoice(choice);
    writeRadarBlockChoice(choice);
  }, []);

  const activeEntries = useMemo(
    () => (activeBlock ? readPitchSetEntries(activeBlock.payload.packet) : []),
    [activeBlock]
  );

  const clipCents = useMemo(
    () => extractNotePacketCents(outputPacket ?? sourcePacket, 1200, selectedIds),
    [outputPacket, sourcePacket, selectedIds]
  );
  const soundingCents = useLiveSoundingCents();

  const startDrag = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) {
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('button, input, select, textarea, [role="button"]')) {
      return;
    }
    const rootEl = rootRef.current;
    const container = getRadarContainer(rootEl);
    if (!rootEl || !container) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    rootEl.focus({ preventScroll: true });
    titleWheelArmedRef.current = true;
    const containerRect = container.getBoundingClientRect();
    const rootRect = rootEl.getBoundingClientRect();
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      origLeft: rootRect.left - containerRect.left,
      origTop: rootRect.top - containerRect.top,
      width: rootEl.offsetWidth || rootRect.width,
      height: rootEl.offsetHeight || rootRect.height,
      containerWidth: container.clientWidth || containerRect.width,
      containerHeight: container.clientHeight || containerRect.height,
      moved: false,
    };
  }, []);

  const startResize = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) {
      return;
    }
    const rootEl = rootRef.current;
    const container = getRadarContainer(rootEl);
    if (!rootEl || !container) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    rootEl.focus({ preventScroll: true });
    const containerRect = container.getBoundingClientRect();
    const rootRect = rootEl.getBoundingClientRect();
    const origLeft = rootRect.left - containerRect.left;
    const origTop = rootRect.top - containerRect.top;
    const origWidth = rootEl.offsetWidth || rootRect.width || 296;
    const origHeight = rootEl.offsetHeight || rootRect.height || origWidth;
    const containerWidth = container.clientWidth || containerRect.width;
    const containerHeight = container.clientHeight || containerRect.height;
    const safeLeft = Math.max(EDGE_MARGIN_PX, origLeft);
    const safeTop = Math.max(EDGE_MARGIN_PX, origTop);
    if (positionRef.current === null && containerWidth > 0) {
      setPosition({
        left: Math.round(safeLeft),
        top: Math.round(safeTop),
      });
    }
    resizeRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      origLeft: safeLeft,
      origTop: safeTop,
      origWidth,
      origHeight,
      containerWidth,
      containerHeight,
    };
    setResizing(true);
  }, []);

  useEffect(() => {
    const moveSub = listen(window, 'pointermove', (event) => {
      const pointerEvent = event as PointerEvent;
      const resize = resizeRef.current;
      if (resize) {
        const dx = pointerEvent.clientX - resize.startX;
        const dy = pointerEvent.clientY - resize.startY;
        const delta = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
        const chromeHeight = Math.max(0, resize.origHeight - resize.origWidth);
        const maxByWidth =
          resize.containerWidth > 0
            ? Math.max(MIN_RADAR_WIDTH_PX, resize.containerWidth - EDGE_MARGIN_PX * 2)
            : MAX_RADAR_WIDTH_PX;
        const maxByHeight =
          resize.containerHeight > 0
            ? Math.max(
                MIN_RADAR_WIDTH_PX,
                resize.containerHeight - chromeHeight - EDGE_MARGIN_PX * 2
              )
            : MAX_RADAR_WIDTH_PX;
        const maxW = Math.min(MAX_RADAR_WIDTH_PX, maxByWidth, maxByHeight);
        const nextWidth = Math.round(
          Math.min(maxW, Math.max(MIN_RADAR_WIDTH_PX, resize.origWidth + delta))
        );
        setWidthPx(nextWidth);
        if (resize.containerWidth > 0 && resize.containerHeight > 0) {
          const nextHeight = chromeHeight + nextWidth;
          const clamped = clampRadarPosition(
            resize.origLeft,
            resize.origTop,
            nextWidth,
            nextHeight,
            resize.containerWidth,
            resize.containerHeight
          );
          const curPos = positionRef.current;
          if (!curPos || clamped.left !== curPos.left || clamped.top !== curPos.top) {
            setPosition(clamped);
          }
        }
        return;
      }
      const drag = dragRef.current;
      if (!drag) {
        return;
      }
      const dx = pointerEvent.clientX - drag.startX;
      const dy = pointerEvent.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
        drag.moved = true;
        setDragging(true);
      }
      if (drag.moved) {
        setPosition(
          clampRadarPosition(
            drag.origLeft + dx,
            drag.origTop + dy,
            drag.width,
            drag.height,
            drag.containerWidth,
            drag.containerHeight
          )
        );
      }
    });
    const endInteraction = () => {
      titleWheelArmedRef.current = false;
      if (dragRef.current) {
        dragRef.current = null;
        setDragging(false);
      }
      if (resizeRef.current) {
        resizeRef.current = null;
        setResizing(false);
      }
    };
    const upSub = listen(window, 'pointerup', endInteraction);
    const cancelSub = listen(window, 'pointercancel', endInteraction);
    const blurSub = listen(window, 'blur', () => {
      titleWheelArmedRef.current = false;
      endInteraction();
    });
    return () => {
      moveSub.terminate();
      upSub.terminate();
      cancelSub.terminate();
      blurSub.terminate();
    };
  }, []);

  // Click/hold + scroll wheel on the title bar adjusts idle glass opacity with a live pop-up readout.
  useEffect(() => {
    const headEl = headRef.current;
    if (!headEl) {
      return;
    }
    const onWheel = (event: WheelEvent) => {
      const heldOrArmed = (event.buttons & 1) !== 0 || titleWheelArmedRef.current;
      if (!heldOrArmed || event.deltaY === 0) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (dragRef.current) {
        dragRef.current = null;
        setDragging(false);
      }
      const dir = event.deltaY < 0 ? 1 : -1;
      setIdleOpacity((prev) => clampOpacity(prev + dir * OPACITY_STEP));
      setOpacityPopupVisible(true);
      if (opacityTimerRef.current !== null) {
        window.clearTimeout(opacityTimerRef.current);
      }
      opacityTimerRef.current = window.setTimeout(() => {
        opacityTimerRef.current = null;
        setOpacityPopupVisible(false);
      }, OPACITY_READOUT_MS);
    };
    headEl.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      headEl.removeEventListener('wheel', onWheel);
      if (opacityTimerRef.current !== null) {
        window.clearTimeout(opacityTimerRef.current);
        opacityTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const rootEl = rootRef.current;
    const container = getRadarContainer(rootEl);
    if (!rootEl || !container) {
      return;
    }
    const observer = new ResizeObserver(() => {
      const curPos = positionRef.current;
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      if (cw <= 0 || ch <= 0) {
        return;
      }
      const curW = widthPxRef.current;
      if (curW !== null) {
        const chromeHeight = Math.max(0, rootEl.offsetHeight - rootEl.offsetWidth);
        const maxW = Math.max(
          MIN_RADAR_WIDTH_PX,
          Math.min(cw - EDGE_MARGIN_PX * 2, ch - chromeHeight - EDGE_MARGIN_PX * 2)
        );
        if (curW > maxW) {
          setWidthPx(Math.round(maxW));
        }
      }
      if (!curPos) {
        return;
      }
      const clamped = clampRadarPosition(
        curPos.left,
        curPos.top,
        rootEl.offsetWidth,
        rootEl.offsetHeight,
        cw,
        ch
      );
      if (clamped.left !== curPos.left || clamped.top !== curPos.top) {
        setPosition(clamped);
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
  }, []);

  const handleKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        shouldYieldSpaceToControl(event.target) ||
        hasVisibleMantineDropdown() ||
        document.querySelector('[data-maximized="true"]') !== null
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (dragRef.current) {
        const drag = dragRef.current;
        dragRef.current = null;
        titleWheelArmedRef.current = false;
        setDragging(false);
        setPosition({ left: Math.round(drag.origLeft), top: Math.round(drag.origTop) });
        return;
      }
      if (resizeRef.current) {
        const resize = resizeRef.current;
        resizeRef.current = null;
        setResizing(false);
        setWidthPx(Math.round(resize.origWidth));
        return;
      }
      onClose();
    },
    [onClose]
  );

  const selectValue = activeBlock ? activeBlock.id : NONE_BLOCK_VALUE;
  const selectOptions = [
    { value: NONE_BLOCK_VALUE, label: 'None (radar only)' },
    ...pitchSetBlocks.map((block) => ({ value: block.id, label: block.name })),
  ];
  const selectedLabel =
    selectOptions.find((option) => option.value === selectValue)?.label ?? 'None (radar only)';

  const handleCreatePitchSet = () => {
    if (disabled) {
      return;
    }
    const created: PacketBlock = {
      schemaVersion: DATA_BLOCK_SCHEMA_VERSION,
      id: newDataBlockId(),
      typeId: PITCH_SET_TYPE_ID,
      name: nextDataBlockName(latestDataBlockList(), 'Pitch set'),
      createdAt: new Date().toISOString(),
      payload: {
        kind: 'packet',
        packet: buildPitchSetPacket(PITCH_SET_PRESETS[0].entries),
      },
    };
    addDataBlock(created);
    setCommitError(null);
    selectRadarBlock(created.id);
  };

  const title = activeBlock ? `Pitch Ring · ${activeBlock.name}` : 'Pitch Ring';
  const radarStyle: CSSProperties = {
    ...(position ? { left: `${position.left}px`, top: `${position.top}px`, right: 'auto' } : {}),
    ...(widthPx !== null ? { width: `${widthPx}px` } : {}),
    '--radar-idle-opacity': String(idleOpacity),
  } as CSSProperties;

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-label="Pitch Ring radar"
      data-non-modal-overlay="true"
      tabIndex={-1}
      className={classes.radarShell}
      style={radarStyle}
      data-dragging={dragging ? 'true' : undefined}
      data-resizing={resizing ? 'true' : undefined}
      data-opacity-preview={opacityPopupVisible ? 'true' : undefined}
      onKeyDown={handleKeyDown}
      onPointerDown={(event) => {
        event.stopPropagation();
        const target = event.target instanceof Element ? event.target : null;
        if (
          !target?.closest('button, input, select, textarea, [role="button"], [role="combobox"]')
        ) {
          rootRef.current?.focus({ preventScroll: true });
        }
      }}
    >
      {opacityPopupVisible && (
        <div
          className={classes.opacityReadout}
          role="status"
          data-testid="pitch-ring-opacity-readout"
        >
          Opacity {Math.round(idleOpacity * 100)}%
        </div>
      )}
      <div className={classes.radarSurface}>
        <div
          ref={headRef}
          className={classes.head}
          title="Drag to move · Click + scroll wheel for opacity · Double-click to reset"
          onPointerDown={startDrag}
          onPointerLeave={() => {
            titleWheelArmedRef.current = false;
          }}
          onDoubleClick={() => {
            setPosition(null);
            setWidthPx(null);
          }}
        >
          <DragGrip
            axis="horizontal"
            className={classes.dragHandle}
            data-testid="pitch-ring-drag-handle"
            onPointerDown={startDrag}
            onDoubleClick={() => {
              setPosition(null);
              setWidthPx(null);
            }}
          />
          <span className={classes.title} title={title}>
            {title}
          </span>
          <CloseIconButton label="Close pitch ring" onClick={onClose} />
        </div>
        <div className={classes.body}>
          <div className={classes.sourceRow}>
            <Select
              className={classes.grow}
              aria-label="Desk pitch set for radar"
              allowDeselect={false}
              data={selectOptions}
              value={selectValue}
              searchValue={selectedLabel}
              comboboxProps={{ transitionProps: { duration: 0 } }}
              onChange={(value) => {
                if (value === null) {
                  return;
                }
                setCommitError(null);
                selectRadarBlock(value);
              }}
            />
            <Button
              size="compact-xs"
              variant="default"
              aria-label="New Pitch set for radar"
              disabled={disabled}
              onClick={handleCreatePitchSet}
            >
              + New
            </Button>
          </div>

          <PitchSetRingControl
            entries={activeEntries}
            clipCents={clipCents}
            soundingCents={soundingCents}
            showClipPolygon
            clipLegendLabel={outputPacket ? 'Modifier output' : 'Clip notes'}
            showPresetRow
            showTextInput
            fluid
            projectEdo={edo}
            disabled={disabled || !activeBlock}
            onCommitEntries={
              activeBlock
                ? (next) => {
                    const res = commitDataBlockEditById(
                      activeBlock.id,
                      buildPitchSetPacket(next, activeBlock.payload.packet),
                      'pitch-set-ring-edit',
                      { handEdit: true }
                    );
                    setCommitError(res.ok ? null : res.error);
                  }
                : undefined
            }
          />

          {commitError !== null && (
            <div className={classes.errorLine} role="status">
              {commitError}
            </div>
          )}
        </div>
        <div
          className={classes.resizeHandle}
          data-testid="pitch-ring-resize-handle"
          title="Drag corner to resize · Double-click to reset size"
          aria-hidden="true"
          onPointerDown={startResize}
          onDoubleClick={() => setWidthPx(null)}
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
            className={classes.resizeGlyph}
          >
            <path
              d="M10.5 3.5L3.5 10.5M10.5 7.5L7.5 10.5"
              stroke="currentColor"
              strokeWidth="1.25"
            />
          </svg>
        </div>
      </div>
    </div>
  );
}
