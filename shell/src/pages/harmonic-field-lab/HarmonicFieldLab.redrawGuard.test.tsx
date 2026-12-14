/** Redraw-guard verification (M4b): live hover, sounding, pin, and chord changes must not re-render slow panels/tables. */
import { Profiler, type ProfilerOnRenderCallback } from 'react';
import { act, render, screen, within } from '@test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChordsPanel } from './components/ChordsPanel';
import { FieldCompact } from './components/FieldPanel';
import { GeneratorColumn } from './components/GeneratorColumn';
import { KeyboardDock } from './components/KeyboardDock';
import { KeysPanel } from './components/KeysPanel';
import { ModesPanel } from './components/ModesPanel';
import { PairsPanel } from './components/PairsPanel';
import { Rail } from './components/Rail';
import { Stats } from './components/RingStats';
import { ShelfPanel } from './components/ShelfPanel';
import { TopBar } from './components/TopBar';
import { TunerStrip } from './components/TunerStrip';
import { useLabSlow } from './components/ui';
import type { ShelfChord } from './state/chordShelf';
import type { LabSlow } from './state/context';
import { LabProvider } from './state/LabProvider';
import { initialState } from './state/labState';
import type { PanelId } from './state/layout';
import { setRenderProbe } from './state/renderProbe';

vi.setConfig({ testTimeout: 15_000 });

const noop = () => {};
const EMPTY_SET = new Set<PanelId>();

function makeShelfChord(id: string, name: string, cents: number[]): ShelfChord {
  return {
    id,
    name,
    pitches: cents.map((c) => ({ m: null, c })),
    template: '4:5:6',
    rootDeg: 0,
    pattern: null,
    tail: null,
    tol: 15,
    date: '2026-12-13T00:00:00.000Z',
    refHz: 261.6256,
    frame: 'parallel',
    parent: null,
    source: null,
  };
}

describe('HarmonicFieldLab redraw guard', () => {
  const probeCounts = new Map<string, number>();

  beforeEach(() => {
    probeCounts.clear();
    setRenderProbe((id) => {
      probeCounts.set(id, (probeCounts.get(id) ?? 0) + 1);
    });
  });

  afterEach(() => {
    setRenderProbe(null);
  });

  it('does not re-render slow panels or unrelated rows/cells/slots on hover, sounding, pin, or chord hover', () => {
    let lab!: LabSlow;
    function Probe() {
      lab = useLabSlow();
      return null;
    }

    const base = initialState();
    const seeded = {
      ...base,
      shelf: {
        ...base.shelf,
        chords: [
          makeShelfChord('c1', 'Chord 1', [0, 386.3, 702.0]),
          makeShelfChord('c2', 'Chord 2', [203.9, 588.3, 905.9]),
        ],
        next: 3,
      },
    };

    const profilerCounts: Record<string, number> = {};
    const onRender: ProfilerOnRenderCallback = (id) => {
      profilerCounts[id] = (profilerCounts[id] ?? 0) + 1;
    };

    const resetCounts = () => {
      probeCounts.clear();
      for (const k of Object.keys(profilerCounts)) {
        profilerCounts[k] = 0;
      }
    };
    const p = (id: string) => probeCounts.get(id) ?? 0;

    render(
      <LabProvider initial={seeded} frozen>
        <Probe />
        <Profiler id="TopBar" onRender={onRender}>
          <TopBar onGlossary={noop} />
        </Profiler>
        <Profiler id="Rail" onRender={onRender}>
          <Rail
            panel="chords"
            onPick={noop}
            pinned={EMPTY_SET}
            shown={EMPTY_SET}
            onTogglePin={noop}
            onPin={noop}
          />
        </Profiler>
        <Profiler id="GeneratorColumn" onRender={onRender}>
          <GeneratorColumn />
        </Profiler>
        <Profiler id="Stats" onRender={onRender}>
          <Stats />
        </Profiler>
        <Profiler id="FieldCompact" onRender={onRender}>
          <FieldCompact />
        </Profiler>
        <Profiler id="TunerStrip" onRender={onRender}>
          <TunerStrip />
        </Profiler>
        <Profiler id="ModesPanel" onRender={onRender}>
          <ModesPanel />
        </Profiler>
        <Profiler id="PairsPanel" onRender={onRender}>
          <PairsPanel />
        </Profiler>
        <Profiler id="KeysPanel" onRender={onRender}>
          <KeysPanel />
        </Profiler>
        <Profiler id="ChordsPanel" onRender={onRender}>
          <ChordsPanel />
        </Profiler>
        <Profiler id="ShelfPanel" onRender={onRender}>
          <ShelfPanel />
        </Profiler>
        <Profiler id="KeyboardDock" onRender={onRender}>
          <KeyboardDock open onToggle={noop} />
        </Profiler>
      </LabProvider>
    );

    const fieldTable = screen.getByRole('table', { name: 'Field notes' });
    const fieldRows = () => within(fieldTable).getAllByRole('row').slice(1);
    const nRows = fieldRows().length;
    expect(nRows).toBeGreaterThan(4);

    const shelfList = screen.getByRole('list', { name: 'Chord shelf' });
    const shelfSlots = () => within(shelfList).getAllByRole('listitem');
    expect(shelfSlots()).toHaveLength(2);

    // 1. Hover: 0 re-renders of slow panels, FieldCompact/rows, PairsBody/unrelated cells, Shelf/slots, KeysPanel, Stats
    resetCounts();
    act(() => {
      lab.setHover(0);
    });
    act(() => {
      lab.setHover(2);
    });
    act(() => {
      lab.setHover(null);
    });
    expect(p('FieldCompact')).toBe(0);
    for (let i = 0; i < nRows; i++) {
      expect(p(`FieldCompactRow:${i}`)).toBe(0);
    }
    expect(p('PairsBody')).toBe(0);
    expect(p('PairsHead:0')).toBeGreaterThan(0);
    expect(p('PairsHead:2')).toBeGreaterThan(0);
    expect(p('PairsHead:1')).toBe(0);
    expect(p('PairsHead:3')).toBe(0);
    expect(p('PairsCell:0:1')).toBeGreaterThan(0);
    expect(p('PairsCell:1:3')).toBe(0);
    expect(profilerCounts.ModesPanel).toBe(0);
    expect(profilerCounts.ChordsPanel).toBe(0);
    expect(profilerCounts.ShelfPanel).toBe(0);
    expect(p('ShelfPanel')).toBe(0);
    expect(p('ShelfSlot:c1')).toBe(0);
    expect(p('ShelfSlot:c2')).toBe(0);
    expect(profilerCounts.TopBar).toBe(0);
    expect(profilerCounts.Rail).toBe(0);
    expect(p('Rail')).toBe(0);
    expect(profilerCounts.GeneratorColumn).toBe(0);
    expect(p('KeysPanel')).toBe(0);
    expect(p('Stats')).toBe(0);
    expect(p('Inspector')).toBeGreaterThan(0);
    expect(p('BigKeyRing')).toBeGreaterThan(0);

    // 2. Sounding note 2 + shelf chord c1 -> clear: only affected row/slot/heads/summary update
    expect(fieldRows()[2]).toHaveAttribute('data-lit', 'false');
    expect(shelfSlots()[0]).toHaveAttribute('data-playing', 'false');
    expect(shelfSlots()[1]).toHaveAttribute('data-playing', 'false');

    resetCounts();
    act(() => {
      lab.dispatch({ type: 'sounding', idx: [2], chords: ['c1'] });
    });
    expect(fieldRows()[2]).toHaveAttribute('data-lit', 'true');
    expect(shelfSlots()[0]).toHaveAttribute('data-playing', 'true');
    expect(shelfSlots()[1]).toHaveAttribute('data-playing', 'false');

    act(() => {
      lab.dispatch({ type: 'sounding', idx: [], chords: [] });
    });
    expect(fieldRows()[2]).toHaveAttribute('data-lit', 'false');
    expect(shelfSlots()[0]).toHaveAttribute('data-playing', 'false');

    expect(p('FieldCompact')).toBe(0);
    for (let i = 0; i < nRows; i++) {
      expect(p(`FieldCompactRow:${i}`)).toBe(i === 2 ? 2 : 0);
    }
    expect(p('PairsBody')).toBe(0);
    expect(p('PairsHead:2')).toBeGreaterThan(0);
    expect(p('PairsHead:0')).toBe(0);
    expect(p('PairsHead:1')).toBe(0);
    expect(p('PairsCell:0:1')).toBe(0);
    expect(p('PairsCell:1:3')).toBe(0);
    expect(p('ShelfPanel')).toBe(0);
    expect(p('ShelfSlot:c1')).toBe(2);
    expect(p('ShelfSlot:c2')).toBe(0);
    expect(p('Rail')).toBe(0);
    expect(p('RoughnessSummary')).toBeGreaterThan(0);
    expect(profilerCounts.ModesPanel).toBe(0);
    expect(profilerCounts.ChordsPanel).toBe(0);
    expect(profilerCounts.TopBar).toBe(0);
    expect(profilerCounts.GeneratorColumn).toBe(0);
    expect(p('KeysPanel')).toBe(0);
    expect(p('Stats')).toBe(0);

    // 3. Pin note 3 -> unpin note 3: only row 3, Inspector, BigKeyRing, Pairs note-3 leaves update
    expect(fieldRows()[3]).toHaveAttribute('data-pin', 'false');
    resetCounts();
    act(() => {
      lab.pinNote(3);
    });
    expect(fieldRows()[3]).toHaveAttribute('data-pin', 'true');
    act(() => {
      lab.pinNote(3);
    });
    expect(fieldRows()[3]).toHaveAttribute('data-pin', 'false');

    expect(p('FieldCompact')).toBe(0);
    expect(p('FieldCompactRow:3')).toBe(2);
    expect(p('FieldCompactRow:0')).toBe(0);
    expect(p('FieldCompactRow:2')).toBe(0);
    expect(p('Inspector')).toBeGreaterThan(0);
    expect(p('BigKeyRing')).toBeGreaterThan(0);
    expect(profilerCounts.ShelfPanel).toBe(0);
    expect(profilerCounts.ModesPanel).toBe(0);
    expect(profilerCounts.ChordsPanel).toBe(0);
    expect(profilerCounts.TopBar).toBe(0);
    expect(profilerCounts.Rail).toBe(0);
    expect(profilerCounts.GeneratorColumn).toBe(0);
    expect(p('KeysPanel')).toBe(0);
    expect(p('Stats')).toBe(0);

    // 4. Chord hover: 0 re-renders of slow panels, FieldCompact/rows, PairsBody, Shelf/slots, KeysPanel, Stats
    resetCounts();
    act(() => {
      lab.setChord(new Set([0, 2]));
    });
    act(() => {
      lab.setChord(null);
    });
    expect(p('FieldCompact')).toBe(0);
    for (let i = 0; i < nRows; i++) {
      expect(p(`FieldCompactRow:${i}`)).toBe(0);
    }
    expect(p('PairsBody')).toBe(0);
    expect(p('PairsCell:0:2')).toBeGreaterThan(0);
    expect(p('PairsCell:1:3')).toBe(0);
    expect(profilerCounts.ModesPanel).toBe(0);
    expect(profilerCounts.ShelfPanel).toBe(0);
    expect(p('ShelfSlot:c1')).toBe(0);
    expect(p('ShelfSlot:c2')).toBe(0);
    expect(profilerCounts.TopBar).toBe(0);
    expect(profilerCounts.Rail).toBe(0);
    expect(profilerCounts.GeneratorColumn).toBe(0);
    expect(p('KeysPanel')).toBe(0);
    expect(p('Stats')).toBe(0);
  });
});
