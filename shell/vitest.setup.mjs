import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { afterAll, afterEach, beforeEach, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// A fresh in-memory IndexedDB per test, so a desk saved by one test never loads in the next.
// Under isolate: false, @testing-library/react only auto-registers cleanup/act-env for the first file
// per worker, so we register them explicitly here.
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.indexedDB = new IDBFactory();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

afterAll(() => {
  window.localStorage.clear();
  window.sessionStorage?.clear();
  window.innerWidth = 1024;
  vi.restoreAllMocks();
});

const GET_COMPUTED_STYLE_WRAPPED = Symbol.for('hrifa.vitest.getComputedStyleWrapped');
if (!window.getComputedStyle[GET_COMPUTED_STYLE_WRAPPED]) {
  const { getComputedStyle } = window;
  const wrapped = (elt) => getComputedStyle(elt);
  wrapped[GET_COMPUTED_STYLE_WRAPPED] = true;
  window.getComputedStyle = wrapped;
}
window.HTMLElement.prototype.scrollIntoView = () => {};

Object.defineProperty(window, 'matchMedia', {
  configurable: true,
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

window.ResizeObserver = ResizeObserver;

// React Flow reads node transforms through DOMMatrixReadOnly, which jsdom does not provide.
class DOMMatrixReadOnly {
  m22;
  constructor(transform) {
    const scale = transform?.match(/scale\(([\d.]+)\)/)?.[1];
    this.m22 = scale ? Number(scale) : 1;
  }
}

window.DOMMatrixReadOnly = DOMMatrixReadOnly;

// Real browsers always set `event.view` on mouse events; user-event leaves it null, which breaks
// d3-drag (used by React Flow) the moment a draggable card is pressed.
// Stub the drag behaviour itself: tests never drag cards, and user-event's mousedown has no
// `view`, which d3-drag dereferences. Every chained call returns the same inert object.
vi.mock('d3-drag', () => {
  const noop = () => {};
  const inert = new Proxy(noop, { get: () => inert, apply: () => inert });
  return { drag: () => inert, dragDisable: noop, dragEnable: noop };
});
