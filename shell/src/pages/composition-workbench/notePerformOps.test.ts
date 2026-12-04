import { describe, expect, it } from 'vitest';
import { edoPitch, monzoPitch, pitchToMidicents, type Pitch } from '../../lib/pitch-output/pitch';
import { packet, type DataPacket } from './model';
import { musicalDuration, rational, rationalToNumber } from './musicalTime';
import {
  MIN_NOTE_QUARTERS,
  fingerJitterNotes,
  strumNotes,
  type NotePerformResult,
} from './notePerformOps';
import { isNoteItem, type NoteItem } from './notesEdits';
import { FINGER_JITTER_ID, STRUM_ID, getModifierDef } from './scene/modifiers';
import type { ModifierDef } from './scene/modifiers/registry';

function makeNote(
  id: string,
  onsetQ: number,
  durationQ: number,
  pitches: Pitch[] = [edoPitch(12, 0)],
  velocity = 0.8
): NoteItem {
  return {
    id,
    provenance: [],
    value: {
      onset: { quarterNotes: rational(Math.round(onsetQ * 10000), 10000) },
      interOnset: musicalDuration(1),
      duration: { quarterNotes: rational(Math.round(durationQ * 10000), 10000) },
      pitches,
      velocity,
    },
  };
}

function noteItemsOf(pkt: DataPacket): NoteItem[] {
  return pkt.items.filter(isNoteItem);
}

function onsetOf(item: NoteItem): number {
  return rationalToNumber(item.value.onset.quarterNotes);
}

function durOf(item: NoteItem): number {
  return rationalToNumber(item.value.duration.quarterNotes);
}

function unwrapOk(result: NotePerformResult): DataPacket {
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.packet;
}

function unwrapModifierDef(id: string): ModifierDef {
  const def = getModifierDef(id);
  expect(def).toBeDefined();
  if (!def) {
    throw new Error(`Modifier ${id} not registered`);
  }
  return def;
}

function unwrapRunOk(
  result: ReturnType<ModifierDef['run']>
): Extract<ReturnType<ModifierDef['run']>, { ok: true }> {
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error('Expected modifier run to succeed');
  }
  return result;
}

describe('strumNotes', () => {
  it('strums positive span upward and downward, refreshes labels, and clamps end-preserved duration to 1/32 Q', () => {
    const chord = packet('events', 'note', [
      makeNote('n-high', 1, 0.5, [edoPitch(12, 7)]),
      makeNote('n-low', 1, 0.5, [edoPitch(12, 0)]),
      makeNote('n-mid', 1, 0.5, [edoPitch(12, 4)]),
    ]);

    const up = unwrapOk(
      strumNotes(chord, {
        direction: 'up',
        span: 0.6,
        skew: 0,
        preserveEnd: true,
        scope: 'chords',
      })
    );
    const upById = new Map(noteItemsOf(up).map((n) => [n.id, n]));
    expect(onsetOf(upById.get('n-low') as NoteItem)).toBeCloseTo(1.0, 6);
    expect(onsetOf(upById.get('n-mid') as NoteItem)).toBeCloseTo(1.3, 6);
    expect(onsetOf(upById.get('n-high') as NoteItem)).toBeCloseTo(1.6, 6);
    expect(upById.get('n-mid')?.label).toBe('E4 @ 13/10');
    expect(durOf(upById.get('n-low') as NoteItem)).toBeCloseTo(0.5, 6);
    expect(durOf(upById.get('n-mid') as NoteItem)).toBeCloseTo(0.2, 6);
    // 1.5 - 1.6 = -0.1 -> clamped to MIN_NOTE_QUARTERS (1/32)
    expect(durOf(upById.get('n-high') as NoteItem)).toBeCloseTo(MIN_NOTE_QUARTERS, 6);

    const down = unwrapOk(
      strumNotes(chord, {
        direction: 'down',
        span: 0.6,
        skew: 0,
        preserveEnd: false,
        scope: 'chords',
      })
    );
    const downById = new Map(noteItemsOf(down).map((n) => [n.id, n]));
    expect(onsetOf(downById.get('n-high') as NoteItem)).toBeCloseTo(1.0, 6);
    expect(onsetOf(downById.get('n-mid') as NoteItem)).toBeCloseTo(1.3, 6);
    expect(onsetOf(downById.get('n-low') as NoteItem)).toBeCloseTo(1.6, 6);
    expect(durOf(downById.get('n-low') as NoteItem)).toBeCloseTo(0.5, 6);
  });

  it('supports negative pre-beat strum with skew and clamps onsets at >= 0', () => {
    const chordAt2 = packet('events', 'note', [
      makeNote('a', 2, 1, [edoPitch(12, 0)]),
      makeNote('b', 2, 1, [edoPitch(12, 4)]),
      makeNote('c', 2, 1, [edoPitch(12, 7)]),
    ]);

    const res = unwrapOk(
      strumNotes(chordAt2, {
        direction: 'up',
        span: -0.5,
        skew: 0,
        preserveEnd: true,
        scope: 'chords',
      })
    );
    const byId = new Map(noteItemsOf(res).map((n) => [n.id, n]));
    // Last voice lands at t0 = 2, earlier voices roll from 1.5 up to 2.0; end time 3.0 preserved
    expect(onsetOf(byId.get('a') as NoteItem)).toBeCloseTo(1.5, 6);
    expect(durOf(byId.get('a') as NoteItem)).toBeCloseTo(1.5, 6);
    expect(onsetOf(byId.get('b') as NoteItem)).toBeCloseTo(1.75, 6);
    expect(durOf(byId.get('b') as NoteItem)).toBeCloseTo(1.25, 6);
    expect(onsetOf(byId.get('c') as NoteItem)).toBeCloseTo(2.0, 6);
    expect(durOf(byId.get('c') as NoteItem)).toBeCloseTo(1.0, 6);

    const negSkewed = unwrapOk(
      strumNotes(chordAt2, {
        direction: 'up',
        span: -0.5,
        skew: -0.5,
        preserveEnd: true,
        scope: 'chords',
      })
    );
    const posSkewed = unwrapOk(
      strumNotes(chordAt2, {
        direction: 'up',
        span: -0.5,
        skew: 0.5,
        preserveEnd: true,
        scope: 'chords',
      })
    );
    const negMid = onsetOf(noteItemsOf(negSkewed)[1]);
    const posMid = onsetOf(noteItemsOf(posSkewed)[1]);
    // At u = 0.5: skew -0.5 -> 0.5^sqrt(2) ≈ 0.375 -> 2 - 0.5*(1 - 0.375) ≈ 1.688 (< 1.75)
    expect(negMid).toBeGreaterThan(1.5);
    expect(negMid).toBeLessThan(1.75);
    // skew +0.5 -> 0.5^(1/sqrt(2)) ≈ 0.613 -> 2 - 0.5*(1 - 0.613) ≈ 1.806 (> 1.75)
    expect(posMid).toBeGreaterThan(1.75);
    expect(posMid).toBeLessThan(2.0);

    const chordAtZero = packet('events', 'note', [
      makeNote('a', 0, 1, [edoPitch(12, 0)]),
      makeNote('b', 0, 1, [edoPitch(12, 7)]),
    ]);
    const clamped = unwrapOk(
      strumNotes(chordAtZero, {
        direction: 'up',
        span: -0.5,
        skew: 0,
        preserveEnd: true,
        scope: 'chords',
      })
    );
    for (const item of noteItemsOf(clamped)) {
      expect(onsetOf(item)).toBeGreaterThanOrEqual(0);
    }
  });

  it('bunches early for negative skew and accelerates late for positive skew on 4 voices', () => {
    const four = packet('events', 'note', [
      makeNote('n0', 0, 2, [edoPitch(12, 0)]),
      makeNote('n1', 0, 2, [edoPitch(12, 4)]),
      makeNote('n2', 0, 2, [edoPitch(12, 7)]),
      makeNote('n3', 0, 2, [edoPitch(12, 12)]),
    ]);

    const neg = unwrapOk(
      strumNotes(four, {
        direction: 'up',
        span: 1,
        skew: -0.5,
        preserveEnd: false,
        scope: 'chords',
      })
    );
    const pos = unwrapOk(
      strumNotes(four, {
        direction: 'up',
        span: 1,
        skew: 0.5,
        preserveEnd: false,
        scope: 'chords',
      })
    );

    const negOnsets = noteItemsOf(neg).map(onsetOf);
    const posOnsets = noteItemsOf(pos).map(onsetOf);

    // Negative skew: u ** sqrt(2) -> bunched early (< linear 1/3, 2/3)
    expect(negOnsets[0]).toBe(0);
    expect(negOnsets[1]).toBeLessThan(1 / 3);
    expect(negOnsets[1]).toBeCloseTo(0.2115, 3);
    expect(negOnsets[2]).toBeCloseTo(0.5635, 3);
    expect(negOnsets[3]).toBe(1);

    // Positive skew: u ** (1 / sqrt(2)) -> accelerates late (> linear 1/3, 2/3)
    expect(posOnsets[0]).toBe(0);
    expect(posOnsets[1]).toBeGreaterThan(1 / 3);
    expect(posOnsets[1]).toBeCloseTo(0.4598, 3);
    expect(posOnsets[2]).toBeCloseTo(0.7506, 3);
    expect(posOnsets[3]).toBe(1);
  });

  it('clusters within 1/128 Q, keeps > 1/128 Q separate, alternates direction, and supports group scope', () => {
    const pkt = packet('events', 'note', [
      // Chord 1 at beat 0 and exact 1/128 Q boundary -> clustered
      makeNote('c1a', 0, 1, [edoPitch(12, 0)]),
      makeNote('c1b', 1 / 128, 1, [edoPitch(12, 7)]),
      // Two notes 1/64 Q apart (> 1/128 Q) -> separate standalone notes, untouched
      makeNote('sepA', 1, 1, [edoPitch(12, 5)]),
      makeNote('sepB', 1 + 1 / 64, 1, [edoPitch(12, 9)]),
      // Chord 2 at beat 2
      makeNote('c2a', 2, 1, [edoPitch(12, 0)]),
      makeNote('c2b', 2, 1, [edoPitch(12, 7)]),
    ]);

    const alt = unwrapOk(
      strumNotes(pkt, {
        direction: 'alternate',
        span: 0.2,
        skew: 0,
        preserveEnd: false,
        scope: 'chords',
      })
    );
    const altMap = new Map(noteItemsOf(alt).map((n) => [n.id, n]));
    // Chord 1 goes Up: low first (0), high second (0.2)
    expect(onsetOf(altMap.get('c1a') as NoteItem)).toBeCloseTo(0, 6);
    expect(onsetOf(altMap.get('c1b') as NoteItem)).toBeCloseTo(0.2, 6);
    // Standalone notes separated by > 1/128 Q remain untouched by reference
    expect(altMap.get('sepA')).toBe(pkt.items[2]);
    expect(altMap.get('sepB')).toBe(pkt.items[3]);
    // Chord 2 goes Down: high first (2.0), low second (2.2)
    expect(onsetOf(altMap.get('c2b') as NoteItem)).toBeCloseTo(2.0, 6);
    expect(onsetOf(altMap.get('c2a') as NoteItem)).toBeCloseTo(2.2, 6);

    // Group scope with selectedIds treats targeted notes as a single strum group
    const selectedIds = new Set(['c1a', 'sepA']);
    const grouped = unwrapOk(
      strumNotes(pkt, {
        direction: 'up',
        span: 0.4,
        skew: 0,
        preserveEnd: false,
        scope: 'group',
        selectedIds,
      })
    );
    const gMap = new Map(noteItemsOf(grouped).map((n) => [n.id, n]));
    expect(onsetOf(gMap.get('c1a') as NoteItem)).toBeCloseTo(0, 6);
    expect(onsetOf(gMap.get('sepA') as NoteItem)).toBeCloseTo(0.4, 6);
    expect(gMap.get('c1b')).toBe(pkt.items[1]);
    expect(gMap.get('c2a')).toBe(pkt.items[4]);
  });

  it('explodes targeted multi-pitch NoteItems without ID collisions against existing items', () => {
    const multi = packet('events', 'note', [
      makeNote('chord1', 0, 1, [
        monzoPitch({}),
        monzoPitch({ 5: 1, 2: -2 }),
        monzoPitch({ 3: 1, 2: -1 }),
      ]),
    ]);
    const separate = packet('events', 'note', [
      makeNote('v0', 0, 1, [monzoPitch({})]),
      makeNote('v1', 0, 1, [monzoPitch({ 5: 1, 2: -2 })]),
      makeNote('v2', 0, 1, [monzoPitch({ 3: 1, 2: -1 })]),
    ]);

    const resMulti = unwrapOk(
      strumNotes(multi, {
        direction: 'up',
        span: 0.5,
        skew: 0,
        preserveEnd: true,
        scope: 'chords',
      })
    );
    const resSep = unwrapOk(
      strumNotes(separate, {
        direction: 'up',
        span: 0.5,
        skew: 0,
        preserveEnd: true,
        scope: 'chords',
      })
    );

    const itemsMulti = noteItemsOf(resMulti);
    expect(itemsMulti.map((i) => i.id)).toEqual(['chord1:v0', 'chord1:v1', 'chord1:v2']);
    expect(itemsMulti.every((i) => i.value.pitches.length === 1)).toBe(true);
    expect(
      itemsMulti.map((i) => [pitchToMidicents(i.value.pitches[0]), onsetOf(i), durOf(i)])
    ).toEqual(
      noteItemsOf(resSep).map((i) => [pitchToMidicents(i.value.pitches[0]), onsetOf(i), durOf(i)])
    );

    // Collision guard when 'n1:v0' already exists in packet
    const colliding = packet('events', 'note', [
      makeNote('n1', 0, 1, [edoPitch(12, 0), edoPitch(12, 7)]),
      makeNote('n1:v0', 2, 1, [edoPitch(12, 4)]),
    ]);
    const noCollision = unwrapOk(
      strumNotes(colliding, {
        direction: 'up',
        span: 0.25,
        skew: 0,
        preserveEnd: false,
        scope: 'chords',
      })
    );
    const outIds = noteItemsOf(noCollision).map((i) => i.id);
    expect(new Set(outIds).size).toBe(outIds.length);
    expect(outIds).toContain('n1:v0');
    expect(outIds).toContain('n1:v0~1');
  });

  it('is a no-op when span is 0', () => {
    const pkt = packet('events', 'note', [makeNote('a', 0, 1, [edoPitch(12, 0), edoPitch(12, 4)])]);
    const res = unwrapOk(
      strumNotes(pkt, {
        direction: 'up',
        span: 0,
        skew: 0.5,
        preserveEnd: true,
        scope: 'chords',
      })
    );
    expect(res).toBe(pkt);
  });
});

describe('fingerJitterNotes', () => {
  it('applies strict early, late, and centered offsets with beat-0 clamping and updated labels', () => {
    const notes = packet('events', 'note', [
      makeNote('n0', 0, 1),
      makeNote('n1', 1, 1),
      makeNote('n2', 2, 1),
      makeNote('n3', 3, 1),
    ]);

    const early = unwrapOk(
      fingerJitterNotes(notes, {
        unit: 'beats',
        spreadBeats: 0.2,
        spreadMs: 0,
        timing: 'early',
        velocityPct: 0,
        seed: 42,
      })
    );
    const late = unwrapOk(
      fingerJitterNotes(notes, {
        unit: 'beats',
        spreadBeats: 0.2,
        spreadMs: 0,
        timing: 'late',
        velocityPct: 0,
        seed: 42,
      })
    );
    const centered = unwrapOk(
      fingerJitterNotes(notes, {
        unit: 'beats',
        spreadBeats: 0.2,
        spreadMs: 0,
        timing: 'centered',
        velocityPct: 0,
        seed: 42,
      })
    );

    const earlyItems = noteItemsOf(early);
    const lateItems = noteItemsOf(late);
    const centeredItems = noteItemsOf(centered);

    expect(onsetOf(earlyItems[0])).toBe(0); // clamped >= 0
    for (let i = 1; i < earlyItems.length; i += 1) {
      expect(onsetOf(earlyItems[i])).toBeLessThan(i);
      expect(onsetOf(earlyItems[i])).toBeGreaterThanOrEqual(i - 0.2 - 1e-3);
      expect(onsetOf(lateItems[i])).toBeGreaterThan(i);
      expect(onsetOf(lateItems[i])).toBeLessThanOrEqual(i + 0.2 + 1e-3);
      expect(Math.abs(onsetOf(centeredItems[i]) - i)).toBeLessThanOrEqual(0.2 + 1e-3);
      expect(onsetOf(centeredItems[i])).not.toBeCloseTo(onsetOf(earlyItems[i]), 4);
      expect(onsetOf(centeredItems[i])).not.toBeCloseTo(onsetOf(lateItems[i]), 4);
      expect(earlyItems[i].label).toContain('@');
    }
  });

  it('converts ms unit via 120 BPM default and scales proportionally at bpm = 60', () => {
    const pkt = packet('events', 'note', [
      makeNote('chord', 2, 1, [edoPitch(12, 0), edoPitch(12, 4)]),
    ]);

    // 100 ms at 120 BPM = 0.2 Q; equivalent to spreadBeats = 0.2
    const ms120 = unwrapOk(
      fingerJitterNotes(pkt, {
        unit: 'ms',
        spreadBeats: 0,
        spreadMs: 100,
        timing: 'late',
        velocityPct: 20,
        seed: 12,
      })
    );
    const beatsRes = unwrapOk(
      fingerJitterNotes(pkt, {
        unit: 'beats',
        spreadBeats: 0.2,
        spreadMs: 0,
        timing: 'late',
        velocityPct: 20,
        seed: 12,
      })
    );

    expect(ms120).toEqual(beatsRes);
    expect(noteItemsOf(ms120).map((n) => n.id)).toEqual(['chord:v0', 'chord:v1']);

    // Custom BPM = 60 -> 100 ms = 0.1 Q (strictly half the Q offset of 120 BPM, and > 0)
    const ms60 = unwrapOk(
      fingerJitterNotes(pkt, {
        unit: 'ms',
        spreadBeats: 0,
        spreadMs: 100,
        bpm: 60,
        timing: 'late',
        velocityPct: 0,
        seed: 12,
      })
    );
    const items120 = noteItemsOf(ms120);
    const items60 = noteItemsOf(ms60);
    for (let i = 0; i < items60.length; i += 1) {
      const delta120 = onsetOf(items120[i]) - 2;
      const delta60 = onsetOf(items60[i]) - 2;
      expect(delta60).toBeGreaterThan(0);
      expect(delta60).toBeCloseTo(delta120 / 2, 2);
    }
  });

  it('is deterministic by seed, perturbs velocity, and clamps to [0.05, 1]', () => {
    const pkt = packet('events', 'note', [
      makeNote('q0', 1, 1, [edoPitch(12, 0)], 0.055),
      makeNote('q1', 2, 1, [edoPitch(12, 0)], 0.055),
      makeNote('q2', 3, 1, [edoPitch(12, 0)], 0.055),
      makeNote('q3', 4, 1, [edoPitch(12, 0)], 0.055),
      makeNote('q4', 5, 1, [edoPitch(12, 0)], 0.055),
      makeNote('q5', 6, 1, [edoPitch(12, 0)], 0.055),
      makeNote('l0', 7, 1, [edoPitch(12, 4)], 0.98),
      makeNote('l1', 8, 1, [edoPitch(12, 4)], 0.98),
      makeNote('l2', 9, 1, [edoPitch(12, 4)], 0.98),
      makeNote('l3', 10, 1, [edoPitch(12, 4)], 0.98),
      makeNote('l4', 11, 1, [edoPitch(12, 4)], 0.98),
      makeNote('l5', 12, 1, [edoPitch(12, 4)], 0.98),
      makeNote('mid', 13, 1, [edoPitch(12, 7)], 0.5),
    ]);

    const run1 = unwrapOk(
      fingerJitterNotes(pkt, {
        unit: 'beats',
        spreadBeats: 0,
        spreadMs: 0,
        timing: 'centered',
        velocityPct: 50,
        seed: 99,
      })
    );
    const run2 = unwrapOk(
      fingerJitterNotes(pkt, {
        unit: 'beats',
        spreadBeats: 0,
        spreadMs: 0,
        timing: 'centered',
        velocityPct: 50,
        seed: 99,
      })
    );
    const diffSeed = unwrapOk(
      fingerJitterNotes(pkt, {
        unit: 'beats',
        spreadBeats: 0,
        spreadMs: 0,
        timing: 'centered',
        velocityPct: 50,
        seed: 100,
      })
    );

    expect(run1).toEqual(run2);
    expect(run1).not.toEqual(diffSeed);

    const outItems = noteItemsOf(run1);
    for (const item of outItems) {
      expect(item.value.velocity).toBeGreaterThanOrEqual(0.05);
      expect(item.value.velocity).toBeLessThanOrEqual(1);
    }
    expect(outItems.some((item) => item.value.velocity === 0.05)).toBe(true);
    expect(outItems.some((item) => item.value.velocity === 1)).toBe(true);
    expect(outItems[12].value.velocity).not.toBe(0.5);
  });

  it('respects selectedIds and is a no-op when spread and velocityPct are 0', () => {
    const pkt = packet('events', 'note', [
      makeNote('sel', 1, 1, [edoPitch(12, 0)]),
      makeNote('other', 2, 1, [edoPitch(12, 7)]),
    ]);

    const neutral = unwrapOk(
      fingerJitterNotes(pkt, {
        unit: 'beats',
        spreadBeats: 0,
        spreadMs: 100,
        timing: 'centered',
        velocityPct: 0,
        seed: 1,
      })
    );
    expect(neutral).toBe(pkt);

    const partial = unwrapOk(
      fingerJitterNotes(pkt, {
        unit: 'beats',
        spreadBeats: 0.1,
        spreadMs: 0,
        timing: 'centered',
        velocityPct: 10,
        seed: 5,
        selectedIds: new Set(['sel']),
      })
    );
    expect(partial.items[1]).toBe(pkt.items[1]);
    expect(partial.items[0]).not.toBe(pkt.items[0]);
  });
});

describe('strumModifier and fingerJitterModifier wrappers', () => {
  const context = { pulseUnit: musicalDuration(1), instanceId: 'mod-perf' };

  it('strumModifier validates params and records longest-prefix provenance', () => {
    const def = unwrapModifierDef(STRUM_ID);
    expect(def.validateParams({ ...def.defaults(), direction: 'bad' })).not.toBeNull();
    expect(def.validateParams({ ...def.defaults(), span: 3 })).not.toBeNull();
    expect(def.validateParams({ ...def.defaults(), skew: -2 })).not.toBeNull();
    expect(def.validateParams({ ...def.defaults(), preserveEnd: 'yes' })).not.toBeNull();

    // Includes both 'n1' and 'n1:piece' to verify longest-prefix provenance resolution
    const input = packet('events', 'note', [
      makeNote('n1', 0, 1, [edoPitch(12, 0)]),
      makeNote('n1:piece', 1, 1, [edoPitch(12, 0), edoPitch(12, 7)]),
    ]);
    const res = unwrapRunOk(def.run(input, { ...def.defaults(), span: 0.25 }, {}, context));
    const items = noteItemsOf(res.packet);
    expect(items[0].provenance[0]?.sourceItemIds).toEqual(['n1']);
    expect(items[1].provenance[0]?.sourceItemIds).toEqual(['n1:piece']);
    expect(items[2].provenance[0]?.sourceItemIds).toEqual(['n1:piece']);
  });

  it('fingerJitterModifier validates params, supports ms at 120 BPM, and records provenance', () => {
    const def = unwrapModifierDef(FINGER_JITTER_ID);
    expect(def.validateParams({ ...def.defaults(), unit: 'sec' })).not.toBeNull();
    expect(def.validateParams({ ...def.defaults(), spreadBeats: 1 })).not.toBeNull();
    expect(def.validateParams({ ...def.defaults(), spreadMs: 200 })).not.toBeNull();
    expect(def.validateParams({ ...def.defaults(), timing: 'random' })).not.toBeNull();
    expect(def.validateParams({ ...def.defaults(), velocityPct: 80 })).not.toBeNull();
    expect(def.validateParams({ ...def.defaults(), seed: 0 })).not.toBeNull();

    const input = packet('events', 'note', [makeNote('n1', 2, 1, [edoPitch(12, 0)])]);
    const res = unwrapRunOk(
      def.run(
        input,
        { ...def.defaults(), unit: 'ms', spreadMs: 100, timing: 'late', seed: 5 },
        {},
        context
      )
    );
    const out = noteItemsOf(res.packet);
    expect(onsetOf(out[0])).toBeGreaterThan(2);
    expect(onsetOf(out[0])).toBeLessThanOrEqual(2.2 + 1e-3);
    expect(out[0].provenance[0]?.sourceItemIds).toEqual(['n1']);
  });
});
