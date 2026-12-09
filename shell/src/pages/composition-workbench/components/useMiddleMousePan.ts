import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { listen, Terminator } from '../../../lib/core';

export interface MiddleMousePanHandlers {
  /** Called once when a middle-mouse drag begins (e.g. to pause playback follow). */
  readonly onPanStart?: () => void;
  /**
   * Called on every pointer move while dragging. `deltaX` and `deltaY` are scroll deltas
   * (positive scrolls right / down, matching grab-and-drag hand panning in `PianoRoll`).
   */
  readonly onPanBy: (deltaX: number, deltaY: number) => void;
}

interface ActivePan {
  readonly pointerId: number;
  lastX: number;
  lastY: number;
}

/**
 * Attaches middle-mouse (`button === 1`) free 2D hand-panning to a scroll container, matching
 * the note editor (`usePianoRollNavigation`). Uses capture-phase listeners so dragging anywhere
 * over clips, notes, or headers pans cleanly, suppresses Windows/Chromium autoscroll on
 * `mousedown`/`auxclick`, and toggles `data-panning="true"` imperatively without React renders.
 */
export function useMiddleMousePan(
  targetRef: RefObject<HTMLElement | null>,
  handlers: MiddleMousePanHandlers
): { readonly cancelPan: () => void } {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const activeRef = useRef<ActivePan | null>(null);

  const cancelPan = useCallback(() => {
    const active = activeRef.current;
    if (!active) {
      return;
    }
    activeRef.current = null;
    const element = targetRef.current;
    if (element) {
      delete element.dataset.panning;
      try {
        if (element.hasPointerCapture?.(active.pointerId)) {
          element.releasePointerCapture?.(active.pointerId);
        }
      } catch {
        // Ignore release errors when capture was already lost or unsupported (e.g. jsdom).
      }
    }
  }, [targetRef]);

  useEffect(() => {
    const element = targetRef.current;
    if (!element) {
      return undefined;
    }

    let lastHandledMove: Event | null = null;
    let lastHandledEnd: Event | null = null;

    const suppressMiddleButton = (raw: Event) => {
      const event = raw as MouseEvent;
      if (event.button === 1) {
        event.preventDefault();
      }
    };

    const onPointerDown = (raw: Event) => {
      const event = raw as PointerEvent;
      if (event.button !== 1) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      activeRef.current = {
        pointerId: event.pointerId,
        lastX: event.clientX,
        lastY: event.clientY,
      };
      element.dataset.panning = 'true';
      try {
        element.setPointerCapture?.(event.pointerId);
      } catch {
        // Ignore when synthetic events lack an active pointer in tests.
      }
      handlersRef.current.onPanStart?.();
    };

    const onPointerMove = (raw: Event) => {
      if (raw === lastHandledMove) {
        return;
      }
      const active = activeRef.current;
      if (!active) {
        return;
      }
      const event = raw as PointerEvent;
      if (event.pointerId !== active.pointerId) {
        return;
      }
      lastHandledMove = raw;
      const dx = event.clientX - active.lastX;
      const dy = event.clientY - active.lastY;
      active.lastX = event.clientX;
      active.lastY = event.clientY;
      if (dx !== 0 || dy !== 0) {
        handlersRef.current.onPanBy(-dx, -dy);
      }
    };

    const onPointerEnd = (raw: Event) => {
      if (raw === lastHandledEnd) {
        return;
      }
      const active = activeRef.current;
      if (!active) {
        return;
      }
      const event = raw as PointerEvent;
      if (event.pointerId !== active.pointerId) {
        return;
      }
      lastHandledEnd = raw;
      cancelPan();
    };

    const life = new Terminator();
    life.ownAll(
      listen(element, 'mousedown', suppressMiddleButton, { capture: true }),
      listen(element, 'auxclick', suppressMiddleButton, { capture: true }),
      listen(element, 'pointerdown', onPointerDown, { capture: true }),
      listen(element, 'pointermove', onPointerMove),
      listen(element, 'pointerup', onPointerEnd),
      listen(element, 'pointercancel', onPointerEnd),
      listen(element, 'lostpointercapture', cancelPan),
      listen(window, 'pointermove', onPointerMove),
      listen(window, 'pointerup', onPointerEnd),
      listen(window, 'pointercancel', onPointerEnd),
      listen(window, 'blur', cancelPan)
    );

    return () => {
      cancelPan();
      life.terminate();
    };
  }, [targetRef, cancelPan]);

  return { cancelPan };
}

/**
 * Attaches a native `{ passive: false }` wheel listener whose handler always reads the latest
 * render closure without detaching/reattaching the listener. Required for `Ctrl+wheel` zoom
 * because React synthetic `onWheel` is passive and ignores `event.preventDefault()`.
 */
export function useNonPassiveWheel(
  targetRef: RefObject<HTMLElement | null>,
  onWheel: (event: globalThis.WheelEvent) => void
): void {
  const handlerRef = useRef(onWheel);
  handlerRef.current = onWheel;

  useEffect(() => {
    const element = targetRef.current;
    if (!element) {
      return undefined;
    }
    const sub = listen(
      element,
      'wheel',
      (event) => handlerRef.current(event as globalThis.WheelEvent),
      { passive: false }
    );
    return () => sub.terminate();
  }, [targetRef]);
}

/** Advances a scroll axis by `delta`, clamping to `[0, scrollSize - clientSize]` when scrollable. */
export function advanceScrollAxis(
  current: number,
  delta: number,
  scrollSize: number,
  clientSize: number
): number {
  const next = Math.max(0, current + delta);
  const max = Math.max(0, scrollSize - clientSize);
  return max > 0 ? Math.min(max, next) : next;
}

/** Advances an element's `scrollLeft` and/or `scrollTop` by the given pixel deltas. */
export function panElementScroll(element: HTMLElement, deltaX: number, deltaY: number): void {
  if (deltaX !== 0) {
    element.scrollLeft = advanceScrollAxis(
      element.scrollLeft,
      deltaX,
      element.scrollWidth,
      element.clientWidth
    );
  }
  if (deltaY !== 0) {
    element.scrollTop = advanceScrollAxis(
      element.scrollTop,
      deltaY,
      element.scrollHeight,
      element.clientHeight
    );
  }
}
