import { describe, expect, it } from 'vitest';
import { monzoPitch } from '../../../../lib/pitch-output/pitch';
import { DATA_BLOCK_SCHEMA_VERSION, type StoredDataBlock } from '../../dataBlocks/registry';
import { NOTES_TYPE_ID } from '../../dataBlocks/types/notes';
import { packet, type DataPacket } from '../../model';
import { musicalDuration, musicalPosition } from '../../musicalTime';
import type { NoteItem } from '../../notesEdits';
import type { ModifierInstance } from '../sceneTypes';
import {
  FINGER_JITTER_ID,
  HARMONIC_SOLIDIFY_ID,
  STRUM_ID,
  TRANSPOSE_ID,
  getModifierDef,
  runModifierStack,
  traceModifierStack,
} from './index';

function makeNote(id: string, onsetNum: number, pitches = [monzoPitch({})]): NoteItem {
  return {
    id,
    provenance: [],
    value: {
      onset: musicalPosition(onsetNum),
      interOnset: musicalDuration(1),
      duration: musicalDuration(1),
      pitches,
      velocity: 0.8,
    },
  };
}

function makeNotesBlock(id: string, items: NoteItem[]): StoredDataBlock {
  const pkt: DataPacket = packet('events', 'note', items);
  return {
    schemaVersion: DATA_BLOCK_SCHEMA_VERSION,
    id,
    typeId: NOTES_TYPE_ID,
    name: 'Test Notes',
    createdAt: '2026-12-04T00:00:00Z',
    payload: { kind: 'packet', packet: pkt },
  };
}

function makeMod(
  id: string,
  type: string,
  params: Record<string, unknown>,
  mute = false
): ModifierInstance {
  return { id, type, mute, refs: {}, params };
}

function unwrapOk<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error('Expected ok result');
  }
  return result as Extract<T, { ok: true }>;
}

function unwrapErr<T extends { ok: boolean }>(result: T): Extract<T, { ok: false }> {
  expect(result.ok).toBe(false);
  if (result.ok) {
    throw new Error('Expected error result');
  }
  return result as Extract<T, { ok: false }>;
}

describe('traceModifierStack', () => {
  const context = { pulseUnit: musicalDuration(1) };

  it('records one stage per unmuted modifier in top-to-bottom order with exact before/after chaining', () => {
    const solidifyDef = getModifierDef(HARMONIC_SOLIDIFY_ID);
    const strumDef = getModifierDef(STRUM_ID);
    const jitterDef = getModifierDef(FINGER_JITTER_ID);
    expect(solidifyDef).toBeDefined();
    expect(strumDef).toBeDefined();
    expect(jitterDef).toBeDefined();

    const primary = makeNotesBlock('n1', [makeNote('note-1', 0)]);
    const modifiers: ModifierInstance[] = [
      makeMod('m1', HARMONIC_SOLIDIFY_ID, {
        ...(solidifyDef?.defaults() ?? {}),
        anchor: 4,
        count: 3,
      }),
      makeMod('m2', STRUM_ID, {
        ...(strumDef?.defaults() ?? {}),
        span: 0.5,
      }),
      makeMod('m3', FINGER_JITTER_ID, {
        ...(jitterDef?.defaults() ?? {}),
        spreadBeats: 0.05,
        seed: 7,
      }),
    ];

    const traced = unwrapOk(traceModifierStack(primary, modifiers, new Map(), context));
    expect(traced.source).toBe(primary.payload.kind === 'packet' ? primary.payload.packet : null);
    expect(traced.stages).toHaveLength(3);
    expect(traced.stages.map((s) => [s.modifierId, s.modifierType])).toEqual([
      ['m1', HARMONIC_SOLIDIFY_ID],
      ['m2', STRUM_ID],
      ['m3', FINGER_JITTER_ID],
    ]);
    expect(traced.stages[0].before).toBe(traced.source);
    expect(traced.stages[1].before).toBe(traced.stages[0].after);
    expect(traced.stages[2].before).toBe(traced.stages[1].after);
    expect(traced.stages[2].after).toBe(traced.packet);

    const compat = unwrapOk(runModifierStack(primary, modifiers, new Map(), context));
    expect(compat.packet).toEqual(traced.packet);
  });

  it('skips muted modifiers without emitting a trace stage for them', () => {
    const transposeDef = getModifierDef(TRANSPOSE_ID);
    const solidifyDef = getModifierDef(HARMONIC_SOLIDIFY_ID);
    const primary = makeNotesBlock('n1', [makeNote('note-1', 0)]);

    const modifiers: ModifierInstance[] = [
      makeMod('m1', HARMONIC_SOLIDIFY_ID, {
        ...(solidifyDef?.defaults() ?? {}),
        count: 2,
      }),
      makeMod(
        'm2',
        TRANSPOSE_ID,
        { ...(transposeDef?.defaults() ?? {}), unit: 'edo', steps: 12 },
        true
      ),
      makeMod('m3', STRUM_ID, {
        ...(getModifierDef(STRUM_ID)?.defaults() ?? {}),
        span: 0.25,
      }),
    ];

    const traced = unwrapOk(traceModifierStack(primary, modifiers, new Map(), context));
    expect(traced.stages.map((s) => s.modifierId)).toEqual(['m1', 'm3']);
    expect(traced.stages[1].before).toBe(traced.stages[0].after);
  });

  it('stops tracing at a failing modifier while preserving prior clean stages', () => {
    const solidifyDef = getModifierDef(HARMONIC_SOLIDIFY_ID);
    const primary = makeNotesBlock('n1', [makeNote('note-1', 0)]);

    const modifiers: ModifierInstance[] = [
      makeMod('m1', HARMONIC_SOLIDIFY_ID, {
        ...(solidifyDef?.defaults() ?? {}),
        count: 3,
      }),
      makeMod('m2', 'nonexistent-modifier', {}),
      makeMod('m3', STRUM_ID, {
        ...(getModifierDef(STRUM_ID)?.defaults() ?? {}),
        span: 0.25,
      }),
    ];

    const traced = unwrapErr(traceModifierStack(primary, modifiers, new Map(), context));
    expect(traced.source).toBe(primary.payload.kind === 'packet' ? primary.payload.packet : null);
    expect(traced.stages).toHaveLength(1);
    expect(traced.stages[0].modifierId).toBe('m1');
    expect(traced.stages[0].after.items).toHaveLength(3);
    expect(traced.problems).toHaveLength(1);
    expect(traced.problems[0].modifierId).toBe('m2');

    const compat = runModifierStack(primary, modifiers, new Map(), context);
    expect(compat).toEqual({ ok: false, problems: traced.problems });
  });

  it('returns source: null and empty stages when primary block is not a packet', () => {
    const recordBlock: StoredDataBlock = {
      schemaVersion: DATA_BLOCK_SCHEMA_VERSION,
      id: 'rec1',
      typeId: 'scene',
      name: 'Scene',
      createdAt: '2026-12-04T00:00:00Z',
      payload: { kind: 'record', data: {} },
    };
    const modifiers: ModifierInstance[] = [
      makeMod('m1', STRUM_ID, { ...(getModifierDef(STRUM_ID)?.defaults() ?? {}), span: 0.5 }),
    ];

    const traced = unwrapErr(traceModifierStack(recordBlock, modifiers, new Map(), context));
    expect(traced.source).toBeNull();
    expect(traced.stages).toEqual([]);
    expect(traced.problems[0].modifierId).toBe('m1');
  });
});
