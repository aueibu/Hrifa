import { act, fireEvent, render, screen } from '@test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { monzoPitch } from '../../../lib/pitch-output/pitch';
import type { HarmonicSeams, PreviewTargetSpec } from '../../../lib/pitch-output/seams';
import { FakeCtx } from '../audio/fakeContext';
import { ShelfPanel } from '../components/ShelfPanel';
import { useLabSeams, useLabSlow } from './context';
import { LabProvider } from './LabProvider';

let contexts: FakeCtx[] = [];
const oscs = () => contexts.flatMap((c) => c.oscs);
const running = () => oscs().filter((o) => o.stopAt === null);

function SeamsProbe({
  onCapture,
}: {
  onCapture: (seams: HarmonicSeams, shelfLen: number) => void;
}) {
  const seams = useLabSeams();
  const { state } = useLabSlow();
  onCapture(seams, state.shelf.chords.length);
  return null;
}

beforeEach(() => {
  window.localStorage.clear();
  contexts = [];
  class TestCtx extends FakeCtx {
    constructor() {
      super();
      contexts.push(this);
    }
  }
  (window as unknown as { AudioContext: unknown }).AudioContext = TestCtx;
});

afterEach(() => {
  window.localStorage.clear();
  delete (window as unknown as { AudioContext?: unknown }).AudioContext;
  vi.useRealTimers();
});

describe('LabProvider HarmonicSeams integration', () => {
  it('exposes pitchContext, play/hold/stop, emitChord, and target-guarded clearHover', () => {
    vi.useFakeTimers();
    let latestSeams: HarmonicSeams | null = null;
    let shelfLen = 0;

    render(
      <LabProvider>
        <SeamsProbe
          onCapture={(s, len) => {
            latestSeams = s;
            shelfLen = len;
          }}
        />
      </LabProvider>
    );

    expect(latestSeams).not.toBeNull();
    if (!latestSeams) {
      return;
    }
    const seams: HarmonicSeams = latestSeams;
    expect(seams.pitchContext.field.length).toBeGreaterThan(0);
    expect(seams.pitchContext.rep.c).toBeCloseTo(1200, 6);
    expect(seams.pitchContext.refHz).toBeGreaterThan(0);

    // Emit chord -> stashes into Lab shelf state with exact ratios
    act(() => {
      seams.emit.emitChord({
        name: 'Seam triad',
        pitches: [monzoPitch({}), monzoPitch({ '2': -2, '5': 1 }), monzoPitch({ '2': -1, '3': 1 })],
        template: '4:5:6',
      });
    });
    expect(shelfLen).toBe(1);

    // Target-guarded clearHover: Slot A setHover -> Slot B setHover -> Slot A clearHover keeps Slot B active
    const targetA: PreviewTargetSpec = {
      id: 'slot:a',
      pitches: [monzoPitch({}), monzoPitch({ '2': -1, '3': 1 })],
    };
    const targetB: PreviewTargetSpec = {
      id: 'slot:b',
      pitches: [monzoPitch({}), monzoPitch({ '2': -2, '5': 1 }), monzoPitch({ '2': -2, '7': 1 })],
    };
    act(() => {
      seams.preview.setHover?.(targetA);
      seams.preview.setHover?.(targetB);
      seams.preview.clearHover?.(targetA);
    });
    // Hold '1' must still play targetB (3 voices), not empty!
    act(() => {
      fireEvent.keyDown(window, { key: '1' });
      vi.advanceTimersByTime(50);
    });
    expect(running()).toHaveLength(3);
    act(() => {
      fireEvent.keyUp(window, { key: '1' });
      vi.advanceTimersByTime(500);
    });

    // Clearing targetB removes it
    act(() => {
      seams.preview.clearHover?.(targetB);
      fireEvent.keyDown(window, { key: '1' });
      vi.advanceTimersByTime(50);
    });
    expect(running()).toHaveLength(0);
    act(() => {
      fireEvent.keyUp(window, { key: '1' });
    });

    // hold() + stop() lifecycle
    let releaseHold: (() => void) | undefined;
    act(() => {
      releaseHold = seams.preview.hold?.({
        id: 'hold-test',
        pitches: [monzoPitch({}), monzoPitch({ '2': -1, '3': 1 })],
      });
      vi.advanceTimersByTime(50);
    });
    expect(running()).toHaveLength(2);
    act(() => {
      seams.preview.stop('hold-test');
      releaseHold?.();
      vi.advanceTimersByTime(500);
    });
    expect(running()).toHaveLength(0);
  });

  it('ShelfPanel focus on Slot A -> enter Slot B -> blur Slot A preserves Slot B hold-1 preview', () => {
    vi.useFakeTimers();
    let latestSeams: HarmonicSeams | null = null;
    render(
      <LabProvider>
        <SeamsProbe
          onCapture={(s) => {
            latestSeams = s;
          }}
        />
        <ShelfPanel />
      </LabProvider>
    );

    expect(latestSeams).not.toBeNull();
    if (!latestSeams) {
      return;
    }
    const seams: HarmonicSeams = latestSeams;

    act(() => {
      seams.emit.emitChord({
        name: 'Chord A',
        pitches: [monzoPitch({}), monzoPitch({ '2': -1, '3': 1 })],
      });
      seams.emit.emitChord({
        name: 'Chord B',
        pitches: [monzoPitch({}), monzoPitch({ '2': -2, '5': 1 }), monzoPitch({ '2': -1, '3': 1 })],
      });
    });

    const slotA = screen.getByRole('button', { name: /Play Chord A/i }).closest('li');
    const slotB = screen.getByRole('button', { name: /Play Chord B/i }).closest('li');
    expect(slotA).not.toBeNull();
    expect(slotB).not.toBeNull();
    if (!slotA || !slotB) {
      return;
    }

    act(() => {
      fireEvent.focus(slotA);
      fireEvent.mouseEnter(slotB);
      fireEvent.blur(slotA);
    });

    act(() => {
      fireEvent.keyDown(window, { key: '1' });
      vi.advanceTimersByTime(50);
    });
    // Chord B has 3 pitches; Slot A blur must NOT have cleared Slot B's hover target
    expect(running()).toHaveLength(3);
    act(() => {
      fireEvent.keyUp(window, { key: '1' });
      vi.advanceTimersByTime(500);
    });
  });
});
