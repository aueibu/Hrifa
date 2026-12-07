import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { listen } from '../../../lib/core';
import { Button, CloseIconButton, DragGrip, KitScope } from '../../../ui';
import { shouldYieldSpaceToControl } from '../inputScope';
import { HUMANIZE_LABEL, STRUM_LABEL } from '../notePerformOps';
import { ModifierControlField } from './ModifierControlField';
import { isModifierControlVisible } from './ModifierPopover';
import type { QuickBarPosition, SelectionQuickBarState } from './useSelectionQuickBar';
import classes from './SelectionQuickBar.module.css';

const EDGE_MARGIN_PX = 8;
const DRAG_THRESHOLD_PX = 3;
const FALLBACK_POPOVER_HEIGHT_PX = 220;
const FALLBACK_POPOVER_WIDTH_PX = 280;

function getQuickBarContainer(rootEl: HTMLDivElement | null): HTMLElement | null {
  if (!rootEl) {
    return null;
  }
  return (rootEl.offsetParent as HTMLElement | null) ?? rootEl.parentElement;
}

function clampQuickBarPosition(
  left: number,
  top: number,
  barWidth: number,
  barHeight: number,
  containerWidth: number,
  containerHeight: number
): QuickBarPosition {
  const maxLeft = Math.max(EDGE_MARGIN_PX, containerWidth - barWidth - EDGE_MARGIN_PX);
  const maxTop = Math.max(EDGE_MARGIN_PX, containerHeight - barHeight - EDGE_MARGIN_PX);
  return {
    left: Math.round(Math.min(maxLeft, Math.max(EDGE_MARGIN_PX, left))),
    top: Math.round(Math.min(maxTop, Math.max(EDGE_MARGIN_PX, top))),
  };
}

const DROPDOWN_SELECTOR =
  '[data-combobox-dropdown], .mantine-Combobox-dropdown, .mantine-Popover-dropdown, .mantine-Menu-dropdown';

function hasVisibleMantineDropdown(): boolean {
  return Array.from(
    document.querySelectorAll<HTMLElement>(
      '.mantine-Combobox-dropdown, .mantine-Popover-dropdown, .mantine-Menu-dropdown'
    )
  ).some((el) => el.style.display !== 'none' && el.getAttribute('aria-hidden') !== 'true');
}

export interface SelectionQuickBarProps {
  quickBar: SelectionQuickBarState;
}

/**
 * Floating contextual quick-bar anchored over the bottom of the piano roll when 2+ note voices
 * are selected, providing live-preview one-shot `Strum...` and `Humanize...` operators using
 * the shared modifier control schema (`ModifierControlField`).
 */
export function SelectionQuickBar({ quickBar }: SelectionQuickBarProps) {
  const {
    selectedVoiceCount,
    activeOp,
    activeControls,
    activeParams,
    activeDefaults,
    bottomOffsetPx,
    position,
    jitterParams,
    error,
    onToggleOp,
    onDismiss,
    onCancel,
    onApply,
    onPositionChange,
    onSetParam,
  } = quickBar;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
    barWidth: number;
    barHeight: number;
    containerWidth: number;
    containerHeight: number;
    moved: boolean;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [popoverBelow, setPopoverBelow] = useState(false);
  const [popoverShiftX, setPopoverShiftX] = useState(0);
  const isOpen = activeOp !== null;

  const startDrag = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) {
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('button, input, select, textarea, [role="button"]')) {
      return;
    }
    const rootEl = rootRef.current;
    const container = getQuickBarContainer(rootEl);
    if (!rootEl || !container) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const containerRect = container.getBoundingClientRect();
    const rootRect = rootEl.getBoundingClientRect();
    const barWidth = rootEl.offsetWidth || rootRect.width;
    const barHeight = rootEl.offsetHeight || rootRect.height;
    const containerWidth = container.clientWidth || containerRect.width;
    const containerHeight = container.clientHeight || containerRect.height;
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      origLeft: rootRect.left - containerRect.left,
      origTop: rootRect.top - containerRect.top,
      barWidth,
      barHeight,
      containerWidth,
      containerHeight,
      moved: false,
    };
  }, []);

  useEffect(() => {
    const moveSub = listen(window, 'pointermove', (event) => {
      const drag = dragRef.current;
      if (!drag) {
        return;
      }
      const pointerEvent = event as PointerEvent;
      const dx = pointerEvent.clientX - drag.startX;
      const dy = pointerEvent.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
        drag.moved = true;
        setDragging(true);
      }
      if (drag.moved) {
        onPositionChange(
          clampQuickBarPosition(
            drag.origLeft + dx,
            drag.origTop + dy,
            drag.barWidth,
            drag.barHeight,
            drag.containerWidth,
            drag.containerHeight
          )
        );
      }
    });
    const endDrag = () => {
      if (!dragRef.current) {
        return;
      }
      dragRef.current = null;
      setDragging(false);
    };
    const upSub = listen(window, 'pointerup', endDrag);
    const cancelSub = listen(window, 'pointercancel', endDrag);
    const blurSub = listen(window, 'blur', endDrag);
    return () => {
      moveSub.terminate();
      upSub.terminate();
      cancelSub.terminate();
      blurSub.terminate();
    };
  }, [onPositionChange]);

  const positionRef = useRef(position);
  positionRef.current = position;
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;

  const updatePopoverPlacement = useCallback(() => {
    if (!isOpenRef.current) {
      setPopoverBelow(false);
      setPopoverShiftX(0);
      return;
    }
    const rootEl = rootRef.current;
    const container = getQuickBarContainer(rootEl);
    if (!rootEl || !container) {
      return;
    }
    const containerRect = container.getBoundingClientRect();
    const rootRect = rootEl.getBoundingClientRect();
    const cw = container.clientWidth || containerRect.width;
    const ch = container.clientHeight || containerRect.height;
    if (cw <= 0 || ch <= 0) {
      return;
    }
    const curPos = positionRef.current;
    const barLeft = curPos ? curPos.left : rootRect.left - containerRect.left;
    const barTop = curPos ? curPos.top : rootRect.top - containerRect.top;
    const barWidth = rootEl.offsetWidth || rootRect.width;
    const barHeight = rootEl.offsetHeight || rootRect.height;
    const popEl = popoverRef.current;
    const popWidth = popEl?.offsetWidth || FALLBACK_POPOVER_WIDTH_PX;
    const popHeight = popEl?.offsetHeight || FALLBACK_POPOVER_HEIGHT_PX;

    const spaceAbove = barTop;
    const spaceBelow = ch - (barTop + barHeight);
    setPopoverBelow(spaceAbove < popHeight + 12 && spaceBelow > spaceAbove);

    const idealLeft = barLeft + barWidth / 2 - popWidth / 2;
    const minLeft = EDGE_MARGIN_PX;
    const maxLeft = Math.max(EDGE_MARGIN_PX, cw - popWidth - EDGE_MARGIN_PX);
    const clampedLeft = Math.min(maxLeft, Math.max(minLeft, idealLeft));
    setPopoverShiftX(Math.round(clampedLeft - idealLeft));
  }, []);

  // Keep a user-positioned bar inside its container and re-clamp any open popover on resize.
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const rootEl = rootRef.current;
    const container = getQuickBarContainer(rootEl);
    if (!rootEl || !container) {
      return;
    }
    const observer = new ResizeObserver(() => {
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      if (cw <= 0 || ch <= 0) {
        return;
      }
      const curPos = positionRef.current;
      if (curPos) {
        const clamped = clampQuickBarPosition(
          curPos.left,
          curPos.top,
          rootEl.offsetWidth,
          rootEl.offsetHeight,
          cw,
          ch
        );
        if (clamped.left !== curPos.left || clamped.top !== curPos.top) {
          onPositionChange(clamped);
        }
      }
      updatePopoverPlacement();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [onPositionChange, updatePopoverPlacement]);

  // Auto-flip popover below the bar when dragged near the top edge, and keep it within left/right bounds.
  useLayoutEffect(() => {
    updatePopoverPlacement();
  }, [
    updatePopoverPlacement,
    isOpen,
    activeOp,
    position,
    bottomOffsetPx,
    jitterParams.unit,
    error,
  ]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const keySub = listen(
      window,
      'keydown',
      (event) => {
        const keyEvent = event as KeyboardEvent;
        if (
          keyEvent.key !== 'Escape' ||
          keyEvent.defaultPrevented ||
          shouldYieldSpaceToControl(keyEvent.target)
        ) {
          return;
        }
        if (hasVisibleMantineDropdown() || document.querySelector('[data-maximized="true"]')) {
          return;
        }
        keyEvent.preventDefault();
        keyEvent.stopPropagation();
        onCancel();
      },
      true
    );
    const pointerSub = listen(
      document,
      'pointerdown',
      (event) => {
        const node = event.target instanceof Element ? event.target : null;
        if (!node) {
          return;
        }
        if (rootRef.current?.contains(node) || node.closest(DROPDOWN_SELECTOR)) {
          return;
        }
        onCancel();
      },
      true
    );
    return () => {
      keySub.terminate();
      pointerSub.terminate();
    };
  }, [isOpen, onCancel]);

  const activeLabel = activeOp === 'strum' ? STRUM_LABEL : HUMANIZE_LABEL;

  const wrapperStyle = position
    ? { left: `${position.left}px`, top: `${position.top}px` }
    : { bottom: `${bottomOffsetPx}px` };

  const popoverStyle =
    popoverShiftX !== 0 ? { transform: `translateX(calc(-50% + ${popoverShiftX}px))` } : undefined;

  return (
    <div
      ref={rootRef}
      className={position ? `${classes.wrapper} ${classes.wrapperPositioned}` : classes.wrapper}
      style={wrapperStyle}
      data-dragging={dragging ? 'true' : undefined}
      data-positioned={position ? 'true' : undefined}
      aria-label="Selection quick-bar"
      onPointerDown={(event) => event.stopPropagation()}
    >
      {activeOp !== null && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label={`${activeLabel} selection`}
          data-non-modal-overlay="true"
          className={popoverBelow ? `${classes.popover} ${classes.popoverBelow}` : classes.popover}
          data-placement={popoverBelow ? 'below' : 'above'}
          style={popoverStyle}
        >
          <div
            className={classes.popoverHead}
            title="Drag to move · Double-click to reset position"
            onPointerDown={startDrag}
            onDoubleClick={() => onPositionChange(null)}
          >
            <span className={classes.popoverTitle}>{activeLabel}</span>
            <CloseIconButton label="Close quick operator" onClick={onCancel} />
          </div>
          <KitScope propertySplit className={classes.popoverBody}>
            {activeControls
              .filter((control) =>
                isModifierControlVisible(control, activeControls, activeParams, activeDefaults)
              )
              .map((control) => (
                <ModifierControlField
                  key={control.key}
                  control={control}
                  modifierLabel={activeLabel}
                  params={activeParams}
                  defaults={activeDefaults}
                  deskReason={null}
                  setParam={onSetParam}
                />
              ))}
            {error !== null && (
              <div className={classes.problemLine} role="status" title={error}>
                {error}
              </div>
            )}
          </KitScope>
          <div className={classes.popoverFoot}>
            <Button size="compact-xs" variant="subtle" onClick={onCancel}>
              Cancel
            </Button>
            <Button size="compact-xs" variant="default" onClick={onApply}>
              Apply
            </Button>
          </div>
        </div>
      )}
      <div className={classes.bar}>
        <DragGrip
          axis="horizontal"
          className={classes.dragHandle}
          data-testid="quick-bar-drag-handle"
          title="Drag to move · Double-click to reset position"
          onPointerDown={startDrag}
          onDoubleClick={() => onPositionChange(null)}
        />
        <span
          className={classes.count}
          title="Drag to move · Double-click to reset position"
          onPointerDown={startDrag}
          onDoubleClick={() => onPositionChange(null)}
        >
          {selectedVoiceCount} selected
        </span>
        <Button
          size="compact-xs"
          variant={activeOp === 'strum' ? 'light' : 'subtle'}
          aria-expanded={activeOp === 'strum'}
          onClick={() => onToggleOp('strum')}
        >
          {STRUM_LABEL}...
        </Button>
        <Button
          size="compact-xs"
          variant={activeOp === 'finger-jitter' ? 'light' : 'subtle'}
          aria-expanded={activeOp === 'finger-jitter'}
          onClick={() => onToggleOp('finger-jitter')}
        >
          {HUMANIZE_LABEL}...
        </Button>
        <CloseIconButton label="Dismiss selection quick-bar" onClick={onDismiss} />
      </div>
    </div>
  );
}
