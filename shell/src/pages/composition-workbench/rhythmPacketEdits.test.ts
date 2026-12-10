import { describe, expect, it } from 'vitest';
import { pitchToMidicents } from '../../lib/pitch-output/pitch';
import { rhythmOperators } from './dataBlockTransformPacks';
import type { NoteEventValue } from './melodicization';
import { packet } from './model';
import { musicalDuration, rationalToNumber } from './musicalTime';
import { readNotesProperties } from './notesProperties';
import {
  BARE_RHYTHM_PITCH_MC,
  DEFAULT_RHYTHM_VELOCITY,
  attacksToRhythmPacket,
  compositedOnsetVelocities,
  readRhythmLanesMetadata,
  rhythmBlockToNotesBlock,
  rhythmPacketToRoll,
} from './rhythmPacketEdits';
import { defaultEditorModeForPacket, withRhythmVoiceProvenance } from './rhythmRollModel';

describe('rhythmPacketEdits (M4 Option A)', () => {
  it('projects list | duration with generator provenance onto named voice rows and commits edits cleanly', () => {
    const gen2 = packet(
      'list',
      'duration',
      [
        {
          id: 'g1:0',
          value: 2,
          provenance: [
            {
              sourceNodeInstance: 'interference',
              sourceItemIds: ['gen1'],
              transformation: 'interference-generator-row',
              parameters: { generatorIndex: 1 },
            },
          ],
        },
        {
          id: 'g1:1',
          value: 3,
          provenance: [
            {
              sourceNodeInstance: 'interference',
              sourceItemIds: ['gen1'],
              transformation: 'interference-generator-row',
              parameters: { generatorIndex: 1 },
            },
          ],
        },
      ],
      [],
      {},
      { role: 'interOnset', frame: { topology: 'cyclic', unit: 'pulse', extent: 5, origin: 0 } }
    );

    const view = rhythmPacketToRoll(gen2, musicalDuration(1, 2));
    expect(view.entries).toHaveLength(2);
    expect(view.entries[0].rowId).toBe('gen:1');
    expect(view.entries[0].startQuarters).toBe(0);
    expect(view.entries[1].startQuarters).toBe(1);
    expect(view.rows.rowCount).toBe(4);

    // Move hit 1 to 1.5 quarters (pulse 3) and add a new hit at 2.0 quarters (pulse 4)
    const updated = attacksToRhythmPacket(
      gen2,
      [
        view.entries[0],
        { ...view.entries[1], startQuarters: 1.5 },
        { id: 'hit:2', startQuarters: 2, provenance: view.entries[0].provenance },
      ],
      view.pulseQuarters
    );
    expect(updated.items.map((item) => item.value)).toEqual([3, 1, 1]);
  });

  it('converts a rhythm block into a Notes block preserving generator provenance and Rhythm default', () => {
    const genBlock = {
      schemaVersion: 2 as const,
      id: 'rb1',
      typeId: 'rhythm',
      name: 'Interference · Generator 2',
      createdAt: '2026-11-27T00:00:00Z',
      payload: {
        kind: 'packet' as const,
        packet: packet(
          'list',
          'duration',
          [
            {
              id: 'i0',
              value: 2,
              provenance: [
                {
                  sourceNodeInstance: 'interference',
                  sourceItemIds: ['gen1'],
                  transformation: 'interference-generator-row',
                  parameters: { generatorIndex: 1 },
                },
              ],
            },
            {
              id: 'i1',
              value: 2,
              provenance: [
                {
                  sourceNodeInstance: 'interference',
                  sourceItemIds: ['gen1'],
                  transformation: 'interference-generator-row',
                  parameters: { generatorIndex: 1 },
                },
              ],
            },
          ],
          [],
          {},
          {
            role: 'interOnset',
            frame: { topology: 'cyclic', unit: 'pulse', extent: 4, origin: 0 },
          }
        ),
      },
    };
    const notesBlock = rhythmBlockToNotesBlock(genBlock, musicalDuration(1), '4/4', {
      id: 'notes-copy',
      name: 'Interference · Generator 2 (Notes)',
      createdAt: '2026-11-27T00:00:00Z',
    });
    expect(notesBlock.typeId).toBe('notes');
    expect(notesBlock.payload.packet.items).toHaveLength(2);
    expect(
      rationalToNumber(
        (
          notesBlock.payload.packet.items[1].value as {
            onset: { quarterNotes: { numerator: number; denominator: number } };
          }
        ).onset.quarterNotes
      )
    ).toBe(2);
    expect(defaultEditorModeForPacket(notesBlock.payload.packet)).toBe('pitch');
    expect(readNotesProperties(notesBlock.payload.packet).subdivision).toBeNull();

    // Convert to Notes copies the project's subdivision with the meter (W-149, M14 review).
    const withSubdivision = rhythmBlockToNotesBlock(genBlock, musicalDuration(1), '5/4', {
      id: 'notes-copy-2',
      name: 'Interference · Generator 2 (Notes)',
      createdAt: '2026-11-27T00:00:00Z',
      subdivision: 3,
    });
    const properties = readNotesProperties(withSubdivision.payload.packet);
    expect(properties.timeSignature).toBe('5/4');
    expect(properties.subdivision).toBe(3);
  });

  it('keeps row order and default pitches stable when adding a hit to lane 3 (no row jumping)', () => {
    const empty = packet('list', 'duration', [], [], {}, { role: 'interOnset' });
    const before = rhythmPacketToRoll(empty, musicalDuration(1));
    expect(before.voices.map((v) => v.id)).toEqual(['voice:1', 'voice:2', 'voice:3', 'voice:4']);
    const lane3Before = before.voiceByRowId.get('voice:3')!;

    const withHitOnLane3 = attacksToRhythmPacket(
      empty,
      [
        {
          id: 'h1',
          startQuarters: 0,
          durationQuarters: 2,
          explicitDuration: true,
          provenance: withRhythmVoiceProvenance([], lane3Before),
        },
      ],
      before.pulseQuarters
    );
    const after = rhythmPacketToRoll(withHitOnLane3, musicalDuration(1));
    expect(after.voices.map((v) => v.id)).toEqual(['voice:1', 'voice:2', 'voice:3', 'voice:4']);
    expect(after.voiceByRowId.get('voice:3')?.defaultMidicents).toBe(lane3Before.defaultMidicents);
    expect(after.entries[0].durationQuarters).toBe(2);
  });

  it('preserves explicit resized duration by emitting a rest before the next attack', () => {
    const base = packet('list', 'duration', [], [], {}, { role: 'interOnset' });
    const updated = attacksToRhythmPacket(
      base,
      [
        { id: 'a1', startQuarters: 0, durationQuarters: 1, explicitDuration: true, provenance: [] },
        { id: 'a2', startQuarters: 3, durationQuarters: 2, explicitDuration: true, provenance: [] },
      ],
      1
    );
    expect(updated.items.map((i) => i.value)).toEqual([1, -2, 2]);
    const view = rhythmPacketToRoll(updated, musicalDuration(1));
    expect(view.entries.map((e) => [e.startQuarters, e.durationQuarters])).toEqual([
      [0, 1],
      [3, 2],
    ]);
  });
  it('round trip packet -> roll -> packet keeps a shortened hit and its rest', () => {
    const p = packet(
      'list',
      'duration',
      [
        { id: 'a', value: 1, provenance: [] },
        { id: 'r1', value: -2, provenance: [] },
        { id: 'b', value: 1, provenance: [] },
      ],
      [],
      {},
      { role: 'interOnset' }
    );
    const view = rhythmPacketToRoll(p, musicalDuration(1));
    const out = attacksToRhythmPacket(p, view.entries, 1);
    expect(out.items.map((i) => i.value)).toEqual([1, -2, 1]);
  });

  it('editing hit B after shortening hit A keeps A rest', () => {
    const base = packet('list', 'duration', [], [], {}, { role: 'interOnset' });
    const first = attacksToRhythmPacket(
      base,
      [
        { id: 'a', startQuarters: 0, durationQuarters: 1, explicitDuration: true, provenance: [] },
        { id: 'b', startQuarters: 3, durationQuarters: 2, explicitDuration: true, provenance: [] },
      ],
      1
    );
    // Same path commitEntries uses: rebuild from the roll view, change only B.
    const entries = rhythmPacketToRoll(first, musicalDuration(1)).entries.map((e) =>
      e.id === 'b' ? { ...e, startQuarters: 4, explicitDuration: true } : e
    );
    const second = attacksToRhythmPacket(first, entries, 1);
    expect(second.items.map((i) => i.value)).toEqual([1, -3, 2]);
  });

  it('round trip keeps an untouched long last hit', () => {
    const p = packet(
      'list',
      'duration',
      [
        { id: 'a', value: 1, provenance: [] },
        { id: 'b', value: 3, provenance: [] },
      ],
      [],
      {},
      { role: 'interOnset' }
    );
    const view = rhythmPacketToRoll(p, musicalDuration(1));
    const out = attacksToRhythmPacket(p, view.entries, 1);
    expect(out.items.map((i) => i.value)).toEqual([1, 3]);
  });

  it('round trip keeps a trailing rest in a cyclic frame (cycle length unchanged)', () => {
    const p = packet(
      'list',
      'duration',
      [
        { id: 'a', value: 1, provenance: [] },
        { id: 'r1', value: -1, provenance: [] },
        { id: 'b', value: 1, provenance: [] },
        { id: 'r2', value: -1, provenance: [] },
      ],
      [],
      {},
      { role: 'interOnset', frame: { topology: 'cyclic', unit: 'pulse', extent: 4, origin: 0 } }
    );
    const out = attacksToRhythmPacket(p, rhythmPacketToRoll(p, musicalDuration(1)).entries, 1);
    expect(out.items.map((i) => i.value)).toEqual([1, -1, 1, -1]);
    expect(out.frame?.extent).toBe(4);
  });

  it('round trip does not grow a cyclic frame when the last hit is tied across the wrap', () => {
    const p = packet(
      'list',
      'duration',
      [
        { id: 'a', value: 1, provenance: [] },
        { id: 'b', value: 1, provenance: [] },
        { id: 'c', value: 2, tie: true, provenance: [] },
      ],
      [],
      {},
      { role: 'interOnset', frame: { topology: 'cyclic', unit: 'pulse', extent: 4, origin: 0 } }
    );
    const out = attacksToRhythmPacket(p, rhythmPacketToRoll(p, musicalDuration(1)).entries, 1);
    const sum = out.items.reduce((acc, i) => acc + Math.abs(Number(i.value)), 0);
    expect(sum).toBe(4);
    expect(out.frame?.extent).toBe(4);
  });

  it('editing hit A after shortening the last hit keeps the last hit short', () => {
    const base = packet('list', 'duration', [], [], {}, { role: 'interOnset' });
    const first = attacksToRhythmPacket(
      base,
      [
        { id: 'a', startQuarters: 0, durationQuarters: 2, explicitDuration: true, provenance: [] },
        { id: 'b', startQuarters: 2, durationQuarters: 1, explicitDuration: true, provenance: [] },
      ],
      1
    );
    const entries = rhythmPacketToRoll(first, musicalDuration(1)).entries.map((e) =>
      e.id === 'a' ? { ...e, durationQuarters: 1, explicitDuration: true } : e
    );
    const second = attacksToRhythmPacket(first, entries, 1);
    expect(second.items.map((i) => i.value)).toEqual([1, -1, 1]);
  });

  it('S1: preserves independent multi-lane durations without cross-lane truncation', () => {
    const base = packet('list', 'duration', [], [], {}, { role: 'interOnset' });
    const edited = attacksToRhythmPacket(
      base,
      [
        {
          id: 'h1',
          rowId: 'voice:1',
          startQuarters: 0,
          durationQuarters: 2,
          velocity: 0.9,
          explicitDuration: true,
          provenance: [],
        },
        {
          id: 'h2',
          rowId: 'voice:2',
          startQuarters: 1,
          durationQuarters: 1,
          velocity: 0.5,
          explicitDuration: true,
          provenance: [],
        },
      ],
      1
    );
    expect(edited.items.map((i) => i.value)).toEqual([1, 1]);
    const meta = readRhythmLanesMetadata(edited);
    expect(meta?.hits).toHaveLength(2);
    expect(meta?.hits.find((h) => h.id === 'h1')).toMatchObject({
      laneId: 'voice:1',
      startPulses: 0,
      durationPulses: 2,
      velocity: 0.9,
    });
    expect(meta?.hits.find((h) => h.id === 'h2')).toMatchObject({
      laneId: 'voice:2',
      startPulses: 1,
      durationPulses: 1,
      velocity: 0.5,
    });
    const roll = rhythmPacketToRoll(edited, musicalDuration(1));
    expect(
      roll.entries.map((e) => [e.rowId, e.startQuarters, e.durationQuarters, e.velocity])
    ).toEqual([
      ['voice:1', 0, 2, 0.9],
      ['voice:2', 1, 1, 0.5],
    ]);
  });

  it('S2: keeps simultaneous hits across lanes and resolves composited onset velocity by max', () => {
    const base = packet('list', 'duration', [], [], {}, { role: 'interOnset' });
    const edited = attacksToRhythmPacket(
      base,
      [
        {
          id: 'h1',
          rowId: 'voice:1',
          startQuarters: 0,
          durationQuarters: 2,
          velocity: 0.9,
          explicitDuration: true,
          provenance: [],
        },
        {
          id: 'h2',
          rowId: 'voice:2',
          startQuarters: 0,
          durationQuarters: 0.5,
          velocity: 0.4,
          explicitDuration: true,
          provenance: [],
        },
      ],
      1
    );
    const roll = rhythmPacketToRoll(edited, musicalDuration(1));
    expect(roll.entries).toHaveLength(2);
    expect(compositedOnsetVelocities(edited)?.get(0)).toBe(0.9);
  });

  it('S5: Convert to Notes emits single reference pitch C4 (6000 mc) and inherited velocity', () => {
    const base = packet('list', 'duration', [], [], {}, { role: 'interOnset' });
    const multi = attacksToRhythmPacket(
      base,
      [
        {
          id: 'h1',
          rowId: 'voice:1',
          startQuarters: 0,
          durationQuarters: 2,
          velocity: 0.9,
          explicitDuration: true,
          provenance: [],
        },
        {
          id: 'h2',
          rowId: 'voice:2',
          startQuarters: 1,
          durationQuarters: 1,
          explicitDuration: true,
          provenance: [],
        },
      ],
      1
    );
    const notesBlock = rhythmBlockToNotesBlock(
      {
        schemaVersion: 2,
        id: 'rb-s5',
        typeId: 'rhythm',
        name: 'Multi',
        createdAt: '2026-11-30T00:00:00Z',
        payload: { kind: 'packet', packet: multi },
      },
      musicalDuration(1),
      '4/4',
      { id: 'notes-s5', name: 'Multi (Notes)', createdAt: '2026-11-30T00:00:00Z' }
    );
    const items = notesBlock.payload.packet.items.map((item) => item.value as NoteEventValue);
    expect(items).toHaveLength(2);
    expect(
      items.every(
        (v) => v.pitches.length === 1 && pitchToMidicents(v.pitches[0]) === BARE_RHYTHM_PITCH_MC
      )
    ).toBe(true);
    expect(items.map((v) => v.velocity)).toEqual([0.9, DEFAULT_RHYTHM_VELOCITY]);
    expect(items.map((v) => rationalToNumber(v.duration.quarterNotes))).toEqual([2, 1]);
  });

  it('S6: invalidates stale metadata.rhythmLanes when an external 1D rhythm operator mutates items', () => {
    const base = packet('list', 'duration', [], [], {}, { role: 'interOnset' });
    const multi = attacksToRhythmPacket(
      base,
      [
        {
          id: 'h1',
          rowId: 'voice:1',
          startQuarters: 0,
          durationQuarters: 1,
          velocity: 0.9,
          provenance: [],
        },
        {
          id: 'h2',
          rowId: 'voice:2',
          startQuarters: 1,
          durationQuarters: 1,
          velocity: 0.5,
          provenance: [],
        },
      ],
      1
    );
    const scaleOp = rhythmOperators.find((op) => op.id === 'scale')!;
    const scaled = scaleOp.run(
      multi,
      { selection: { ids: [], range: null }, newId: () => 'op-id' },
      { factor: 2 }
    );
    expect(scaled.ok).toBe(true);
    if (!scaled.ok) {
      return;
    }
    expect(scaled.packet.items.map((i) => i.value)).toEqual([2, 2]);
    expect(readRhythmLanesMetadata(scaled.packet)).toBeNull();
    const view = rhythmPacketToRoll(scaled.packet, musicalDuration(1));
    expect(view.entries.map((e) => e.startQuarters)).toEqual([0, 2]);
  });

  it('Q1: does not double-count frame.origin with or without leading rests across round-trips', () => {
    const withOriginOnly = packet(
      'list',
      'duration',
      [
        { id: 'a', value: 2, provenance: [] },
        { id: 'b', value: 2, provenance: [] },
      ],
      [],
      {},
      { role: 'interOnset', frame: { topology: 'linear', unit: 'pulse', extent: 6, origin: 2 } }
    );
    const rt1 = attacksToRhythmPacket(
      withOriginOnly,
      rhythmPacketToRoll(withOriginOnly, musicalDuration(1)).entries,
      1
    );
    expect(rt1.items.map((i) => i.value)).toEqual([2, 2]);
    expect(rt1.frame?.origin).toBe(2);
    expect(rt1.frame?.extent).toBe(6);

    const withOriginAndRest = packet(
      'list',
      'duration',
      [
        { id: 'r0', value: -1, provenance: [] },
        { id: 'a', value: 2, provenance: [] },
        { id: 'b', value: 1, provenance: [] },
      ],
      [],
      {},
      { role: 'interOnset', frame: { topology: 'linear', unit: 'pulse', extent: 6, origin: 2 } }
    );
    const r1 = rhythmPacketToRoll(withOriginAndRest, musicalDuration(1));
    expect(r1.entries.map((e) => e.startQuarters)).toEqual([3, 5]);
    const p1 = attacksToRhythmPacket(withOriginAndRest, r1.entries, 1);
    expect(p1.items.map((i) => i.value)).toEqual([-1, 2, 1]);
    expect(p1.frame?.origin).toBe(2);
    expect(p1.frame?.extent).toBe(6);

    // A second round-trip and a 1D fallback without metadata both land at [3, 5].
    const r2 = rhythmPacketToRoll(p1, musicalDuration(1));
    expect(r2.entries.map((e) => e.startQuarters)).toEqual([3, 5]);
    const noMeta = { ...p1, metadata: {} };
    expect(
      rhythmPacketToRoll(noMeta, musicalDuration(1)).entries.map((e) => e.startQuarters)
    ).toEqual([3, 5]);

    // Cyclic frame with origin + leading rest keeps cycle extent intact.
    const cyclicOrigin = packet(
      'list',
      'duration',
      [
        { id: 'r0', value: -1, provenance: [] },
        { id: 'a', value: 2, provenance: [] },
        { id: 'b', value: 3, provenance: [] },
      ],
      [],
      {},
      { role: 'interOnset', frame: { topology: 'cyclic', unit: 'pulse', extent: 6, origin: 2 } }
    );
    const cyclicOut = attacksToRhythmPacket(
      cyclicOrigin,
      rhythmPacketToRoll(cyclicOrigin, musicalDuration(1)).entries,
      1
    );
    expect(cyclicOut.items.map((i) => i.value)).toEqual([-1, 2, 3]);
    expect(cyclicOut.frame?.origin).toBe(2);
    expect(cyclicOut.frame?.extent).toBe(6);

    // Moving the first hit earlier than frame.origin resets origin to 0 so the hit stays put.
    const movedEarlier = attacksToRhythmPacket(
      withOriginOnly,
      r1.entries.map((e) => (e.id === 'a' ? { ...e, startQuarters: 1 } : e)),
      1
    );
    expect(movedEarlier.frame?.origin).toBe(0);
    expect(
      rhythmPacketToRoll(movedEarlier, musicalDuration(1)).entries.map((e) => e.startQuarters)
    ).toEqual([1, 5]);
  });

  it('Q2: preserves distinct-lane hits at the same start and uses max composite duration', () => {
    const base = packet('list', 'duration', [], [], {}, { role: 'interOnset' });
    // Shorter hit on voice:2 precedes longer hit on voice:1 at startQuarters=0.
    const edited = attacksToRhythmPacket(
      base,
      [
        {
          id: 'h2',
          rowId: 'voice:2',
          startQuarters: 0,
          durationQuarters: 0.5,
          velocity: 0.4,
          explicitDuration: true,
          provenance: [],
        },
        {
          id: 'h1',
          rowId: 'voice:1',
          startQuarters: 0,
          durationQuarters: 2,
          velocity: 0.9,
          explicitDuration: true,
          provenance: [],
        },
        {
          id: 'h3',
          rowId: 'voice:1',
          startQuarters: 3,
          durationQuarters: 1,
          velocity: 0.85,
          explicitDuration: true,
          provenance: [],
        },
      ],
      1
    );
    expect(edited.items.map((i) => i.value)).toEqual([2, -1, 1]);
    const meta = readRhythmLanesMetadata(edited);
    expect(meta?.hits).toHaveLength(3);
    const roll = rhythmPacketToRoll(edited, musicalDuration(1));
    expect(roll.entries.map((e) => [e.id, e.rowId, e.startQuarters, e.durationQuarters])).toEqual([
      ['h1', 'voice:1', 0, 2],
      ['h2', 'voice:2', 0, 0.5],
      ['h3', 'voice:1', 3, 1],
    ]);
  });

  it('Q3: preserves linear and cyclic wrap ties across round-trips and breaks on resize', () => {
    const linearTie = packet(
      'list',
      'duration',
      [
        { id: 'a', value: 2, tie: true, provenance: [] },
        { id: 'b', value: 1, provenance: [] },
        { id: 'c', value: 1, provenance: [] },
      ],
      [],
      {},
      { role: 'interOnset' }
    );
    const rt1 = attacksToRhythmPacket(
      linearTie,
      rhythmPacketToRoll(linearTie, musicalDuration(1)).entries,
      1
    );
    expect(rt1.items.map((i) => ({ id: i.id, value: i.value, tie: i.tie }))).toEqual([
      { id: 'a', value: 2, tie: true },
      { id: 'b', value: 1, tie: undefined },
      { id: 'c', value: 1, tie: undefined },
    ]);
    const rt2 = attacksToRhythmPacket(rt1, rhythmPacketToRoll(rt1, musicalDuration(1)).entries, 1);
    expect(rt2.items.map((i) => ({ id: i.id, value: i.value, tie: i.tie }))).toEqual([
      { id: 'a', value: 2, tie: true },
      { id: 'b', value: 1, tie: undefined },
      { id: 'c', value: 1, tie: undefined },
    ]);

    // Resizing the tied hit breaks the tie cleanly to the new duration.
    const resized = attacksToRhythmPacket(
      rt1,
      rhythmPacketToRoll(rt1, musicalDuration(1)).entries.map((e) =>
        e.id === 'a' ? { ...e, durationQuarters: 2, explicitDuration: true } : e
      ),
      1
    );
    expect(resized.items.map((i) => ({ id: i.id, value: i.value, tie: i.tie }))).toEqual([
      { id: 'a', value: 2, tie: undefined },
      { id: 'rhythm:rest:1', value: -1, tie: undefined },
      { id: 'c', value: 1, tie: undefined },
    ]);

    // Cyclic wrap tie [1, 1, 2~] stays [1, 1, 2~] across round-trips.
    const cyclicWrap = packet(
      'list',
      'duration',
      [
        { id: 'a', value: 1, provenance: [] },
        { id: 'b', value: 1, provenance: [] },
        { id: 'c', value: 2, tie: true, provenance: [] },
      ],
      [],
      {},
      { role: 'interOnset', frame: { topology: 'cyclic', unit: 'pulse', extent: 4, origin: 0 } }
    );
    const wrap1 = attacksToRhythmPacket(
      cyclicWrap,
      rhythmPacketToRoll(cyclicWrap, musicalDuration(1)).entries,
      1
    );
    expect(wrap1.items.map((i) => ({ id: i.id, value: i.value, tie: i.tie }))).toEqual([
      { id: 'a', value: 1, tie: undefined },
      { id: 'b', value: 1, tie: undefined },
      { id: 'c', value: 2, tie: true },
    ]);
    const wrap2 = attacksToRhythmPacket(
      wrap1,
      rhythmPacketToRoll(wrap1, musicalDuration(1)).entries,
      1
    );
    expect(wrap2.items.map((i) => ({ id: i.id, value: i.value, tie: i.tie }))).toEqual([
      { id: 'a', value: 1, tie: undefined },
      { id: 'b', value: 1, tie: undefined },
      { id: 'c', value: 2, tie: true },
    ]);
  });

  it('Q4: preserves trailing rests on frameless packets without clamping extensions', () => {
    const frameless = packet(
      'list',
      'duration',
      [
        { id: 'a', value: 1, provenance: [] },
        { id: 'r1', value: -1, provenance: [] },
        { id: 'b', value: 1, provenance: [] },
        { id: 'r2', value: -2, provenance: [] },
      ],
      [],
      {},
      { role: 'interOnset' }
    );
    const roll1 = rhythmPacketToRoll(frameless, musicalDuration(1));
    expect(roll1.durationQuarters).toBe(5);
    const out1 = attacksToRhythmPacket(frameless, roll1.entries, 1);
    expect(out1.items.map((i) => i.value)).toEqual([1, -1, 1, -2]);
    const roll2 = rhythmPacketToRoll(out1, musicalDuration(1));
    expect(roll2.durationQuarters).toBe(5);
    const out2 = attacksToRhythmPacket(out1, roll2.entries, 1);
    expect(out2.items.map((i) => i.value)).toEqual([1, -1, 1, -2]);

    // Extending the last hit past the previous trailing rest grows freely without clamping.
    const extended = attacksToRhythmPacket(
      out1,
      roll2.entries.map((e) =>
        e.id === 'b' ? { ...e, durationQuarters: 4, explicitDuration: true } : e
      ),
      1
    );
    expect(extended.items.map((i) => i.value)).toEqual([1, -1, 4]);

    // Combined: frame.origin without extent + leading rest + tie + trailing rest.
    const combined = packet(
      'list',
      'duration',
      [
        { id: 'r0', value: -1, provenance: [] },
        { id: 'a', value: 2, tie: true, provenance: [] },
        { id: 'b', value: 1, provenance: [] },
        { id: 'r1', value: -2, provenance: [] },
      ],
      [],
      {},
      { role: 'interOnset', frame: { topology: 'linear', unit: 'pulse', origin: 2 } }
    );
    const combinedOut = attacksToRhythmPacket(
      combined,
      rhythmPacketToRoll(combined, musicalDuration(1)).entries,
      1
    );
    expect(combinedOut.items.map((i) => ({ value: i.value, tie: i.tie }))).toEqual([
      { value: -1, tie: undefined },
      { value: 2, tie: true },
      { value: 1, tie: undefined },
      { value: -2, tie: undefined },
    ]);
    expect(combinedOut.frame?.origin).toBe(2);
  });
});
