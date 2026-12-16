import { describe, expect, it } from 'vitest';
import { memoryStorage } from '../../lib/core/storage';
import { analyzeCellSquare, computeHarmonicBridges, trioKey, worldOf } from '../../lib/onfinthes';
import {
  ONFINTHES_STORAGE_KEY,
  createOnfinthesStore,
  orderBridgesForLens,
  selectLensScores,
} from './onfinthesStore';

describe('onfinthesStore', () => {
  it('seeds the One Round 4:5:7 starter cell and forces droneOn false on hydrate', () => {
    const storage = memoryStorage();
    const first = createOnfinthesStore(storage);
    const initial = first.store.get();

    expect(initial.activeCellId).toBe('starter-457');
    expect(initial.inventory).toHaveLength(6);
    expect(initial.chamber.droneOn).toBe(false);
    expect(initial.chamber.droneHz).toBe(220);
    expect(initial.middleSlot).toBe(2);
    expect(initial.walkSteps).toHaveLength(1);
    expect(initial.walkSteps[0].cell.ratioSummary).toBe('4:5:7');

    // Persist droneOn: true and reload in a fresh store instance
    first.updateChamber({ droneOn: true, droneHz: 264, temperature: 0.4 });
    expect(first.store.get().chamber.droneOn).toBe(true);

    const rawPersisted = storage.getItem(ONFINTHES_STORAGE_KEY);
    expect(rawPersisted).not.toBeNull();
    expect(JSON.parse(rawPersisted as string).chamber.droneOn).toBe(true);

    const reloaded = createOnfinthesStore(storage);
    const hydrated = reloaded.store.get();
    expect(hydrated.chamber.droneOn).toBe(false);
    expect(hydrated.chamber.droneHz).toBe(264);
    expect(hydrated.chamber.temperature).toBe(0.4);
  });

  it('walks 4:5:7 -> 12:17:19 -> 15:16:17 and records visitedByWorld and walkSteps', () => {
    const storage = memoryStorage();
    const ctrl = createOnfinthesStore(storage);
    const startState = ctrl.store.get();
    const cell0 = ctrl.getActiveCell();
    const ctx0 = analyzeCellSquare(cell0, startState.chamber, startState.middleSlot, null);
    const bridges0 = computeHarmonicBridges(cell0, startState.chamber, ctx0);

    const bridgeTo121719 = bridges0.find(
      (b) => trioKey(b.targetCell.workingNumbers) === '12:17:19'
    );
    expect(bridgeTo121719).toBeDefined();
    if (!bridgeTo121719) {
      throw new Error('Expected 12:17:19 bridge from 4:5:7');
    }
    ctrl.applyBridge(bridgeTo121719);

    const state1 = ctrl.store.get();
    expect(trioKey(ctrl.getActiveCell().workingNumbers)).toBe('12:17:19');
    expect(state1.prevTrioKey).toBe('12:15:21');
    expect(state1.walkSteps).toHaveLength(2);

    const ctx1 = analyzeCellSquare(
      ctrl.getActiveCell(),
      state1.chamber,
      state1.middleSlot,
      state1.prevTrioKey
    );
    const bridges1 = computeHarmonicBridges(ctrl.getActiveCell(), state1.chamber, ctx1);
    const bridgeTo151617 = bridges1.find(
      (b) => trioKey(b.targetCell.workingNumbers) === '15:16:17'
    );
    expect(bridgeTo151617).toBeDefined();
    if (!bridgeTo151617) {
      throw new Error('Expected 15:16:17 bridge from 12:17:19');
    }
    ctrl.applyBridge(bridgeTo151617);

    const state2 = ctrl.store.get();
    expect(trioKey(ctrl.getActiveCell().workingNumbers)).toBe('15:16:17');
    expect(state2.walkSteps).toHaveLength(3);
    expect(state2.walkSteps.map((s) => trioKey(s.cell.workingNumbers))).toEqual([
      '4:5:7',
      '12:17:19',
      '15:16:17',
    ]);

    const worldId = worldOf([4, 5, 7], 'otonal').id;
    expect(state2.visitedByWorld[worldId]).toEqual(
      expect.arrayContaining(['4:5:7', '12:17:19', '15:16:17'])
    );

    // Jump back and verify active cell + removeWalkStep / clearWalk
    ctrl.jumpToWalkStep(0);
    expect(ctrl.getActiveCell().ratioSummary).toBe('4:5:7');
    ctrl.removeWalkStep(1);
    expect(ctrl.store.get().walkSteps).toHaveLength(2);
    ctrl.clearWalk();
    expect(ctrl.store.get().walkSteps).toHaveLength(0);
  });

  it('reorders bridges for soloed Mothers/Sisters/Daughters without hiding any bridge ID', () => {
    const ctrl = createOnfinthesStore(memoryStorage());
    const state = ctrl.store.get();
    const cell = ctrl.getActiveCell();
    const ctx = analyzeCellSquare(cell, state.chamber, state.middleSlot, state.prevTrioKey);
    const bridges = computeHarmonicBridges(cell, state.chamber, ctx);
    const baseIds = bridges.map((b) => b.id).sort();

    const lensIds = [
      'combined',
      ...ctx.family.voices.map((v) => v.id),
      ...ctx.family.mothers.map((m) => m.id),
      ...ctx.family.sisters.map((s) => s.id),
      ...ctx.family.daughters.map((d) => d.id),
    ];

    const combinedOrder = orderBridgesForLens(bridges, ctx, 'combined').map((b) => b.id);
    let sawReorderedLens = false;

    for (const lensId of lensIds) {
      const selected = selectLensScores(ctx, lensId);
      expect(Object.keys(selected.scores).length).toBeGreaterThan(0);

      const ordered = orderBridgesForLens(bridges, ctx, lensId);
      const orderedIds = ordered.map((b) => b.id);
      expect(ordered).toHaveLength(bridges.length);
      expect(orderedIds.slice().sort()).toEqual(baseIds);
      if (lensId !== 'combined' && orderedIds.some((id, idx) => id !== combinedOrder[idx])) {
        sawReorderedLens = true;
      }
    }

    expect(sawReorderedLens).toBe(true);
  });

  it('sanitizes ancestry on hydration and drops untrusted keys', () => {
    const storage = memoryStorage({
      [ONFINTHES_STORAGE_KEY]: JSON.stringify({
        inventory: [
          {
            id: 'custom-1',
            voices: [
              { num: 1, den: 1 },
              { num: 5, den: 4 },
              { num: 7, den: 4 },
            ],
            ancestry: {
              kind: 'square-move',
              parentId: 'starter-457',
              heldVoices: [0, 'bad', -1],
              sources: ['Timbre', 42],
              untrustedProp: 'should-be-dropped',
            },
          },
        ],
        activeCellId: 'custom-1',
      }),
    });

    const reloaded = createOnfinthesStore(storage);
    const ancestry = reloaded.getActiveCell().ancestry;
    expect(ancestry).toEqual({
      kind: 'square-move',
      parentId: 'starter-457',
      heldVoices: [0],
      sources: ['Timbre'],
    });
    expect(ancestry && 'untrustedProp' in ancestry).toBe(false);
  });

  it('updates voice spectrum & ratio via updateVoice and recalculates partials & roughness', () => {
    const ctrl = createOnfinthesStore(memoryStorage());
    const before = ctrl.getActiveCell();
    const partialsBefore = before.partialCount;

    // Voice 1 starts as harmonic (6 partials); switch to pure (1 partial)
    ctrl.updateVoice(1, { spectrumId: 'pure', held: true });
    const afterSpectrum = ctrl.getActiveCell();
    expect(afterSpectrum.voices[1].spectrumId).toBe('pure');
    expect(afterSpectrum.partialCount).toBe(partialsBefore - 5);
    expect(afterSpectrum.heldIndices).toContain(1);
    expect(afterSpectrum.roughness).not.toBe(before.roughness);

    ctrl.updateVoice(2, { num: 9, den: 4 });
    const afterRatio = ctrl.getActiveCell();
    expect(afterRatio.voices[2].num).toBe(9);
    expect(afterRatio.voices[2].den).toBe(4);
    expect(afterRatio.ratioSummary).not.toBe(before.ratioSummary);
  });
});
