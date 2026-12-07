import { createElement, type ReactNode } from 'react';
import { act, renderHook, waitFor } from '@test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import { CompositionSettingsProvider } from '../compositionSettings';
import type { StoredDataBlock } from '../dataBlocks/registry';
import { DeskProvider, useDesk } from '../desk';
import { seedDesk } from '../deskTestUtils';
import { resetHistory } from '../history';
import type { DataPacket } from '../model';
import { rational } from '../musicalTime';
import { packetRollNotes } from '../notesEdits';
import {
  HARMONIC_SOLIDIFY_ID,
  STRUM_ID,
  TRANSPOSE_ID,
  traceModifierStack,
} from '../scene/modifiers';
import { writeSceneSession } from '../scene/sceneSession';
import { modifierOf, notesBlock, objectBlock } from '../scene/sceneTestHelpers';
import type { ModifierInstance } from '../scene/sceneTypes';
import { buildModifierOverlay, useModifierRollOverlay } from './useModifierRollOverlay';

const PULSE_UNIT = { quarterNotes: rational(1, 4) };
const toRollNotes = (packet: DataPacket) => packetRollNotes(packet);

function traceFor(block: StoredDataBlock, modifiers: readonly ModifierInstance[]) {
  return traceModifierStack(block, modifiers, new Map([[block.id, block]]), {
    pulseUnit: PULSE_UNIT,
  });
}

describe('buildModifierOverlay', () => {
  it('passes through inactive state when trace is null or has no active stages', () => {
    const block = notesBlock('n1', [{ at: 0, pitches: [6000] }]);
    const sourcePacket = block.payload.kind === 'packet' ? block.payload.packet : null!;

    expect(
      buildModifierOverlay({
        sourcePacket,
        trace: null,
        openModifierId: null,
        showOutput: false,
        showGhosts: true,
        showTrails: true,
        toRollNotes,
      })
    ).toEqual({
      active: false,
      displayNotes: null,
      ghostNotes: undefined,
      trails: undefined,
      trailSweeps: undefined,
      readOnlyOutput: false,
      stageLabel: null,
      outputPacket: null,
    });

    const mutedTrace = traceFor(block, [modifierOf('m1', TRANSPOSE_ID, {}, { steps: 7 }, true)]);
    expect(
      buildModifierOverlay({
        sourcePacket,
        trace: mutedTrace,
        openModifierId: null,
        showOutput: true,
        showGhosts: true,
        showTrails: true,
        toRollNotes,
      }).active
    ).toBe(false);
  });

  it('produces pinned ghosts and displacement trails for Transpose in Edit Source mode', () => {
    const block = notesBlock('n1', [
      { at: 0, pitches: [6000] },
      { at: 1, pitches: [6400] },
    ]);
    const sourcePacket = block.payload.kind === 'packet' ? block.payload.packet : null!;
    const trace = traceFor(block, [modifierOf('tr1', TRANSPOSE_ID, {}, { steps: 7 })]);

    const res = buildModifierOverlay({
      sourcePacket,
      trace,
      openModifierId: null,
      showOutput: false,
      showGhosts: true,
      showTrails: true,
      toRollNotes,
    });

    expect(res.active).toBe(true);
    expect(res.displayNotes).toBeNull();
    expect(res.readOnlyOutput).toBe(false);
    expect(res.ghostNotes?.map((g) => [g.start, g.pitchMidicents, g.variant])).toEqual([
      [0, 6700, 'pinned'],
      [1, 7100, 'pinned'],
    ]);
    expect(res.trails).toHaveLength(2);
    expect(res.trails?.[0]).toMatchObject({
      fromStart: 0,
      fromMidicents: 6000,
      toStart: 0,
      toMidicents: 6700,
    });
  });

  it('fans out Harmonic Solidify trails from 1 anchor to extruded voices only', () => {
    const block = notesBlock('n1', [{ at: 0, pitches: [6000] }]);
    const sourcePacket = block.payload.kind === 'packet' ? block.payload.packet : null!;
    const trace = traceFor(block, [
      modifierOf('hs1', HARMONIC_SOLIDIFY_ID, {}, { anchor: 1, count: 3, stride: 1 }),
    ]);

    const res = buildModifierOverlay({
      sourcePacket,
      trace,
      openModifierId: null,
      showOutput: false,
      showGhosts: true,
      showTrails: true,
      toRollNotes,
    });

    // Anchor unison (6000) matches source note so only harmonics 2 (+1200c) and 3 (~+1902c) ghost/trail.
    expect(res.ghostNotes).toHaveLength(2);
    expect(res.trails).toHaveLength(2);
    for (const trail of res.trails ?? []) {
      expect(trail.fromStart).toBe(0);
      expect(trail.fromMidicents).toBe(6000);
      expect(trail.toMidicents).toBeGreaterThan(6000);
    }
  });

  it('emits Strum trails for chord notes while leaving untouched single notes clean', () => {
    const block = notesBlock('n1', [
      { at: 0, pitches: [6000, 6400, 6700] },
      { at: 2, pitches: [7200] },
    ]);
    const sourcePacket = block.payload.kind === 'packet' ? block.payload.packet : null!;
    const trace = traceFor(block, [
      modifierOf('st1', STRUM_ID, {}, { direction: 'up', span: 0.5, skew: 0, preserveEnd: true }),
    ]);

    const res = buildModifierOverlay({
      sourcePacket,
      trace,
      openModifierId: null,
      showOutput: false,
      showGhosts: true,
      showTrails: true,
      toRollNotes,
    });

    // Voice 0 at t=0 didn't move; voices 1 & 2 shifted in onset; single note at t=2 is untouched.
    // Redundant horizontal arrows are de-duplicated in favor of the sleek chord sweep curve.
    expect(res.ghostNotes).toHaveLength(2);
    expect(res.trails).toBeUndefined();
    expect(res.ghostNotes?.some((g) => g.start === 2)).toBe(false);
    // Chord sweep connects all 3 voices (including the unmoved anchor at t=0) low-to-high.
    expect(res.trailSweeps).toHaveLength(1);
    expect(res.trailSweeps?.[0].points.map((p) => p.midicents)).toEqual([6000, 6400, 6700]);
    expect(res.trailSweeps?.[0].points[0].start).toBe(0);
    expect(res.trailSweeps?.[0].points[2].start).toBeCloseTo(0.5, 4);
  });

  it('shows trails only for selected notes or an open modifier popover in Focus mode', () => {
    const block = notesBlock('n1', [
      { at: 0, pitches: [6000] },
      { at: 2, pitches: [6400] },
    ]);
    const sourcePacket = block.payload.kind === 'packet' ? block.payload.packet : null!;
    const firstId = sourcePacket.items[0].id;
    const trace = traceFor(block, [modifierOf('tr1', TRANSPOSE_ID, {}, { steps: 7 })]);

    // No selection + no open popover -> calm roll (no trails).
    const idle = buildModifierOverlay({
      sourcePacket,
      trace,
      openModifierId: null,
      showOutput: false,
      showGhosts: true,
      trailMode: 'focus',
      selectedIds: [],
      toRollNotes,
    });
    expect(idle.trails).toBeUndefined();

    // Selecting only the first note -> trail only for that note.
    const focused = buildModifierOverlay({
      sourcePacket,
      trace,
      openModifierId: null,
      showOutput: false,
      showGhosts: true,
      trailMode: 'focus',
      selectedIds: [firstId],
      toRollNotes,
    });
    expect(focused.trails).toHaveLength(1);
    expect(focused.trails?.[0].fromStart).toBe(0);

    // Opening a modifier popover with no selection -> shows all clip trails while tweaking.
    const popoverOpen = buildModifierOverlay({
      sourcePacket,
      trace,
      openModifierId: 'tr1',
      showOutput: false,
      showGhosts: true,
      trailMode: 'focus',
      selectedIds: [],
      toRollNotes,
    });
    expect(popoverOpen.trails).toHaveLength(2);
  });

  it('keeps Focus selection working on downstream Show Output stages and pairs exploded multi-pitch notes to matching pitches', () => {
    const block = notesBlock('n1', [
      { at: 0, pitches: [6000] },
      { at: 2, pitches: [6400] },
    ]);
    const sourcePacket = block.payload.kind === 'packet' ? block.payload.packet : null!;
    const firstId = sourcePacket.items[0].id;
    const trace = traceFor(block, [
      modifierOf('hs1', HARMONIC_SOLIDIFY_ID, {}, { anchor: 1, count: 3, stride: 1 }),
      modifierOf('st1', STRUM_ID, {}, { direction: 'up', span: 0.5, skew: 0, preserveEnd: true }),
    ]);

    // Selecting only source note 0 in Show Output while inspecting downstream stage 'st1' still focuses note 0's sweep only.
    const focusedStage = buildModifierOverlay({
      sourcePacket,
      trace,
      openModifierId: 'st1',
      showOutput: true,
      showGhosts: true,
      trailMode: 'focus',
      selectedIds: [firstId],
      toRollNotes,
    });
    expect(focusedStage.trailSweeps).toHaveLength(1);
    expect(focusedStage.trailSweeps?.[0].points[0].midicents).toBe(6000);
  });

  it('switches solid/ghost roles with readOnlyOutput in Show Output and inspects open stages', () => {
    const block = notesBlock('n1', [{ at: 0, pitches: [6000] }]);
    const sourcePacket = block.payload.kind === 'packet' ? block.payload.packet : null!;
    const trace = traceFor(block, [
      modifierOf('hs1', HARMONIC_SOLIDIFY_ID, {}, { anchor: 1, count: 3, stride: 1 }),
      modifierOf('st1', STRUM_ID, {}, { direction: 'up', span: 0.5, skew: 0, preserveEnd: true }),
    ]);

    const fullShowOutput = buildModifierOverlay({
      sourcePacket,
      trace,
      openModifierId: null,
      showOutput: true,
      showGhosts: true,
      showTrails: true,
      toRollNotes,
    });
    expect(fullShowOutput.readOnlyOutput).toBe(true);
    expect(fullShowOutput.displayNotes).toHaveLength(3);
    // Voice 0 stays at (t=0, 6000) so no redundant source ghost double-paints over it, while 2 trails fan out.
    expect(fullShowOutput.ghostNotes).toBeUndefined();
    expect(fullShowOutput.trails).toHaveLength(2);

    // Inspecting stage 1 (Strum) in Show Output mode compares stage 0 output -> stage 1 output.
    const stageInspectShowOutput = buildModifierOverlay({
      sourcePacket,
      trace,
      openModifierId: 'st1',
      showOutput: true,
      showGhosts: true,
      showTrails: true,
      toRollNotes,
    });
    expect(stageInspectShowOutput.stageLabel).toBe('Strum');
    expect(stageInspectShowOutput.readOnlyOutput).toBe(true);
    // Stage 0 had 3 voices all at t=0; Strum moved voices 1 and 2 horizontally -> 2 'hover' ghosts + 1 sleek chord sweep (no redundant horizontal arrows).
    expect(stageInspectShowOutput.ghostNotes).toHaveLength(2);
    expect(stageInspectShowOutput.ghostNotes?.every((g) => g.variant === 'hover')).toBe(true);
    expect(stageInspectShowOutput.trails).toBeUndefined();
    expect(stageInspectShowOutput.trailSweeps).toHaveLength(1);
    expect(stageInspectShowOutput.trailSweeps?.[0].points).toHaveLength(3);

    // Inspecting stage 0 (Harmonic Solidify) in Edit Source mode stops before Strum.
    const stageInspectEditSource = buildModifierOverlay({
      sourcePacket,
      trace,
      openModifierId: 'hs1',
      showOutput: false,
      showGhosts: true,
      showTrails: true,
      toRollNotes,
    });
    expect(stageInspectEditSource.readOnlyOutput).toBe(false);
    expect(stageInspectEditSource.trails?.every((t) => t.toStart === 0)).toBe(true);
  });
});

function Providers({ children }: { children: ReactNode }) {
  return createElement(
    CompositionSettingsProvider,
    null,
    createElement(DeskProvider, null, children)
  );
}

describe('useModifierRollOverlay hook', () => {
  beforeEach(() => {
    localStorage.clear();
    resetHistory();
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'obj-1' });
  });

  it('toggles ghosts/trails/output and resets showOutput when modifiers are cleared', async () => {
    const notes = notesBlock('notes-1', [{ at: 0, pitches: [6000] }], 'Lead');
    const obj = objectBlock('obj-1', {
      primaryDataRef: { id: 'notes-1' },
      modifiers: [modifierOf('tr1', TRANSPOSE_ID, {}, { steps: 5 })],
    });
    await seedDesk([notes, obj]);

    const { result } = renderHook(
      () => {
        const desk = useDesk();
        const liveBlock = desk.allDataBlocks.find((b) => b.id === notes.id) ?? notes;
        return {
          desk,
          overlay: useModifierRollOverlay({ dataBlock: liveBlock, toRollNotes }),
        };
      },
      { wrapper: Providers }
    );

    await waitFor(() => expect(result.current.desk.loading).toBe(false));

    expect(result.current.overlay).toMatchObject({
      hasActiveModifiers: true,
      showOutput: false,
      readOnlyOutput: false,
      displayNotes: null,
    });
    expect(result.current.overlay.ghostNotes).toHaveLength(1);
    // Default trailMode is 'focus': idle roll stays calm until a popover opens or notes are selected.
    expect(result.current.overlay.trails).toBeUndefined();

    act(() => result.current.overlay.setOpenModifierId('tr1'));
    expect(result.current.overlay.trails).toHaveLength(1);

    act(() => result.current.overlay.modifierView.onToggleGhosts());
    expect(result.current.overlay.ghostNotes).toBeUndefined();

    act(() => result.current.overlay.modifierView.onToggleTrails());
    expect(result.current.overlay.trails).toBeUndefined();

    act(() => result.current.overlay.modifierView.onToggleOutput());
    expect(result.current.overlay).toMatchObject({
      showOutput: true,
      readOnlyOutput: true,
    });
    expect(result.current.overlay.readOnlyHandlers).toMatchObject({
      onAddNote: undefined,
      onVelocityChange: undefined,
      onMoveTimeRange: undefined,
      actions: undefined,
    });
    expect(result.current.overlay.displayNotes).toHaveLength(1);
    expect(result.current.overlay.notice).toContain('read-only');

    // Removing the open modifier clears openModifierId (and dimming) even when another modifier remains.
    act(() => {
      result.current.desk.applyDataBlockList([
        notes,
        objectBlock('obj-1', {
          primaryDataRef: { id: 'notes-1' },
          modifiers: [modifierOf('tr2', TRANSPOSE_ID, {}, { steps: 3 })],
        }),
      ]);
    });
    await waitFor(() => expect(result.current.overlay.openModifierId).toBeNull());
    expect(
      (result.current.overlay.rollStyle as Record<string, string>)['--roll-source-opacity']
    ).toBeUndefined();

    // Removing modifiers clears showOutput so the roll never gets stuck read-only.
    act(() => {
      result.current.desk.applyDataBlockList([
        notes,
        objectBlock('obj-1', { primaryDataRef: { id: 'notes-1' }, modifiers: [] }),
      ]);
    });

    await waitFor(() =>
      expect(result.current.overlay).toMatchObject({
        hasActiveModifiers: false,
        showOutput: false,
        readOnlyOutput: false,
        displayNotes: null,
      })
    );
  });
});
