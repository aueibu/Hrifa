import { describe, expect, it } from 'vitest';
import {
  centsPitch,
  edoPitch,
  monzoPitch,
  pitchEquals,
  pitchToCents,
  type Pitch,
} from '../../../../../lib/pitch-output/pitch';
import { packet } from '../../../model';
import { musicalDuration, rational, rationalToNumber } from '../../../musicalTime';
import { isNoteItem, type NoteItem } from '../../../notesEdits';
import { HARMONIC_SOLIDIFY_ID, getModifierDef } from '../index';
import type { ModifierDef } from '../registry';

function makeNote(
  id: string,
  onsetQ: number,
  durationQ: number,
  pitches: Pitch[],
  velocity = 0.8
): NoteItem {
  return {
    id,
    provenance: [],
    value: {
      onset: { quarterNotes: rational(Math.round(onsetQ * 1000), 1000) },
      interOnset: musicalDuration(1),
      duration: { quarterNotes: rational(Math.round(durationQ * 1000), 1000) },
      pitches,
      velocity,
    },
  };
}

function getSolidifyDef(): ModifierDef {
  const def = getModifierDef(HARMONIC_SOLIDIFY_ID);
  expect(def).toBeDefined();
  if (!def) {
    throw new Error('harmonic-solidify modifier not registered');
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

describe('harmonicSolidifyModifier', () => {
  const context = { pulseUnit: musicalDuration(1), instanceId: 'mod-hs' };

  it('extrudes 4-5-6-7 overtone stack with exact monzos, combined exponents, and exact cents', () => {
    const def = getSolidifyDef();
    const monzoInput = packet('events', 'note', [makeNote('n1', 0, 1, [monzoPitch({})])]);
    const res = unwrapRunOk(
      def.run(
        monzoInput,
        { ...def.defaults(), mode: 'overtone', anchor: 4, count: 4, stride: 1, velocityTaper: 1 },
        {},
        context
      )
    );

    const voices = res.packet.items.filter(isNoteItem);
    expect(voices).toHaveLength(4);
    expect(voices.map((v) => v.id)).toEqual(['n1:h0', 'n1:h1', 'n1:h2', 'n1:h3']);
    expect(voices.every((v) => v.provenance[0]?.sourceItemIds[0] === 'n1')).toBe(true);
    expect(voices[1].label).toContain('@ 0/1');

    // 4/4 = 1/1, 5/4, 6/4 = 3/2, 7/4
    expect(pitchEquals(voices[0].value.pitches[0], monzoPitch({}))).toBe(true);
    expect(pitchEquals(voices[1].value.pitches[0], monzoPitch({ 5: 1, 2: -2 }))).toBe(true);
    expect(pitchEquals(voices[2].value.pitches[0], monzoPitch({ 3: 1, 2: -1 }))).toBe(true);
    expect(pitchEquals(voices[3].value.pitches[0], monzoPitch({ 7: 1, 2: -2 }))).toBe(true);

    // Non-1/1 monzo base (3/2 = { 3: 1, 2: -1 }): exponents combine cleanly -> 3/2, 15/8, 9/4
    const fifthInput = packet('events', 'note', [
      makeNote('p5', 0, 1, [monzoPitch({ 3: 1, 2: -1 })]),
    ]);
    const fifthRes = unwrapRunOk(
      def.run(fifthInput, { ...def.defaults(), anchor: 4, count: 3, stride: 1 }, {}, context)
    );
    const fifthVoices = fifthRes.packet.items.filter(isNoteItem);
    expect(pitchEquals(fifthVoices[0].value.pitches[0], monzoPitch({ 3: 1, 2: -1 }))).toBe(true);
    expect(pitchEquals(fifthVoices[1].value.pitches[0], monzoPitch({ 3: 1, 5: 1, 2: -3 }))).toBe(
      true
    );
    expect(pitchEquals(fifthVoices[2].value.pitches[0], monzoPitch({ 3: 2, 2: -2 }))).toBe(true);

    // Non-monzo pitch (EDO) keeps voice 0 as EDO and shifts upper voices by exact 1200 * log2(k/anchor) cents
    const edoInput = packet('events', 'note', [makeNote('e1', 0, 1, [edoPitch(12, 0)])]);
    const edoRes = unwrapRunOk(
      def.run(
        edoInput,
        { ...def.defaults(), mode: 'overtone', anchor: 4, count: 4, stride: 1 },
        {},
        context
      )
    );

    const edoVoices = edoRes.packet.items.filter(isNoteItem);
    expect(edoVoices[0].value.pitches[0]).toEqual(edoPitch(12, 0));
    expect(pitchToCents(edoVoices[1].value.pitches[0])).toBeCloseTo(1200 * Math.log2(5 / 4), 6);
    expect(pitchToCents(edoVoices[2].value.pitches[0])).toBeCloseTo(1200 * Math.log2(6 / 4), 6);
    expect(pitchToCents(edoVoices[3].value.pitches[0])).toBeCloseTo(1200 * Math.log2(7 / 4), 6);
  });

  it('supports stride 2 on anchor 5 producing 5-7-9 ratios and explodes multi-pitch inputs', () => {
    const def = getSolidifyDef();
    const input = packet('events', 'note', [makeNote('n1', 0, 1, [monzoPitch({})])]);
    const res = unwrapRunOk(
      def.run(
        input,
        { ...def.defaults(), mode: 'overtone', anchor: 5, count: 3, stride: 2 },
        {},
        context
      )
    );

    const voices = res.packet.items.filter(isNoteItem);
    expect(voices).toHaveLength(3);
    // 5/5 = 1/1, 7/5, 9/5 (3^2 / 5)
    expect(pitchEquals(voices[0].value.pitches[0], monzoPitch({}))).toBe(true);
    expect(pitchEquals(voices[1].value.pitches[0], monzoPitch({ 7: 1, 5: -1 }))).toBe(true);
    expect(pitchEquals(voices[2].value.pitches[0], monzoPitch({ 3: 2, 5: -1 }))).toBe(true);

    // Multi-pitch source note emits separate 1-pitch items with unique ids and provenance
    const multiInput = packet('events', 'note', [
      makeNote('chord', 0, 1, [monzoPitch({}), monzoPitch({ 3: 1, 2: -1 })]),
    ]);
    const multiRes = unwrapRunOk(
      def.run(multiInput, { ...def.defaults(), anchor: 4, count: 3 }, {}, context)
    );
    const multiVoices = multiRes.packet.items.filter(isNoteItem);
    expect(multiVoices).toHaveLength(6);
    expect(multiVoices.map((v) => v.id)).toEqual([
      'chord:p0:h0',
      'chord:p0:h1',
      'chord:p0:h2',
      'chord:p1:h0',
      'chord:p1:h1',
      'chord:p1:h2',
    ]);
    expect(multiVoices.every((v) => v.value.pitches.length === 1)).toBe(true);
    expect(multiVoices.every((v) => v.provenance[0]?.sourceItemIds[0] === 'chord')).toBe(true);
  });

  it('supports utonal mode downward 7/7..7/10 and drops < 0 midicent pitches', () => {
    const def = getSolidifyDef();
    const input = packet('events', 'note', [makeNote('n1', 0, 1, [monzoPitch({})])]);
    const res = unwrapRunOk(
      def.run(
        input,
        { ...def.defaults(), mode: 'utonal', anchor: 7, count: 4, stride: 1 },
        {},
        context
      )
    );

    const voices = res.packet.items.filter(isNoteItem);
    expect(voices).toHaveLength(4);
    expect(pitchEquals(voices[0].value.pitches[0], monzoPitch({}))).toBe(true);
    // 7/8 = 7 * 2^-3
    expect(pitchEquals(voices[1].value.pitches[0], monzoPitch({ 7: 1, 2: -3 }))).toBe(true);
    // 7/9 = 7 * 3^-2
    expect(pitchEquals(voices[2].value.pitches[0], monzoPitch({ 7: 1, 3: -2 }))).toBe(true);
    // 7/10 = 7 * 2^-1 * 5^-1
    expect(pitchEquals(voices[3].value.pitches[0], monzoPitch({ 7: 1, 2: -1, 5: -1 }))).toBe(true);

    // Near lower midicents floor (C4 = 6000; -5850 cents = 150 midicents; 7/8 drops -231 cents -> < 0)
    const lowInput = packet('events', 'note', [makeNote('lo', 0, 1, [centsPitch(-5850)])]);
    const lowRes = unwrapRunOk(
      def.run(
        lowInput,
        { ...def.defaults(), mode: 'utonal', anchor: 7, count: 4, stride: 1 },
        {},
        context
      )
    );
    expect(lowRes.packet.items.filter(isNoteItem)).toHaveLength(1);
  });

  it('applies velocity taper 0.8^i, clamps at 0.05, and drops > 12700 midicent pitches', () => {
    const def = getSolidifyDef();
    const input = packet('events', 'note', [makeNote('n1', 0, 1, [monzoPitch({})], 0.8)]);
    const tapered = unwrapRunOk(
      def.run(input, { ...def.defaults(), anchor: 4, count: 4, velocityTaper: 0.8 }, {}, context)
    );
    const flat = unwrapRunOk(
      def.run(input, { ...def.defaults(), anchor: 4, count: 4, velocityTaper: 1.0 }, {}, context)
    );

    const velsTapered = tapered.packet.items.filter(isNoteItem).map((v) => v.value.velocity);
    expect(velsTapered[0]).toBeCloseTo(0.8, 6);
    expect(velsTapered[1]).toBeCloseTo(0.8 * 0.8, 6);
    expect(velsTapered[2]).toBeCloseTo(0.8 * 0.64, 6);
    expect(velsTapered[3]).toBeCloseTo(0.8 * 0.512, 6);

    const velsFlat = flat.packet.items.filter(isNoteItem).map((v) => v.value.velocity);
    expect(velsFlat).toEqual([0.8, 0.8, 0.8, 0.8]);

    // Velocity clamp at 0.05 floor (0.08 * 0.4 = 0.032 -> 0.05)
    const quietInput = packet('events', 'note', [makeNote('q1', 0, 1, [monzoPitch({})], 0.08)]);
    const quietRes = unwrapRunOk(
      def.run(
        quietInput,
        { ...def.defaults(), anchor: 4, count: 3, velocityTaper: 0.4 },
        {},
        context
      )
    );
    expect(quietRes.packet.items.filter(isNoteItem).map((v) => v.value.velocity)).toEqual([
      0.08, 0.05, 0.05,
    ]);

    // Near upper midicents ceiling (C4 = 6000; +6600 cents = 12600 midicents; 5/4 = +386 cents -> dropped)
    const highInput = packet('events', 'note', [makeNote('hi', 0, 1, [centsPitch(6600)])]);
    const highRes = unwrapRunOk(
      def.run(highInput, { ...def.defaults(), anchor: 4, count: 3, stride: 1 }, {}, context)
    );
    expect(highRes.packet.items.filter(isNoteItem)).toHaveLength(1);
  });

  it('applies positive, negative, and skewed post-extrude strum with beat-0 clamp and end preservation', () => {
    const def = getSolidifyDef();
    const input = packet('events', 'note', [makeNote('n1', 1, 1, [monzoPitch({})])]);
    const pos = unwrapRunOk(
      def.run(
        input,
        { ...def.defaults(), anchor: 4, count: 3, strumSpan: 0.5, strumSkew: 0 },
        {},
        context
      )
    );
    const neg = unwrapRunOk(
      def.run(
        input,
        { ...def.defaults(), anchor: 4, count: 3, strumSpan: -0.5, strumSkew: 0 },
        {},
        context
      )
    );

    const posVoices = pos.packet.items.filter(isNoteItem);
    expect(posVoices.map((v) => rationalToNumber(v.value.onset.quarterNotes))).toEqual([
      1, 1.25, 1.5,
    ]);
    expect(posVoices.map((v) => rationalToNumber(v.value.duration.quarterNotes))).toEqual([
      1, 0.75, 0.5,
    ]);

    const negVoices = neg.packet.items.filter(isNoteItem);
    expect(negVoices.map((v) => rationalToNumber(v.value.onset.quarterNotes))).toEqual([
      0.5, 0.75, 1,
    ]);
    expect(negVoices.map((v) => rationalToNumber(v.value.duration.quarterNotes))).toEqual([
      1.5, 1.25, 1,
    ]);

    // Non-zero strumSkew: -0.5 bunches early (< 1/3 at index 1 across 4 voices on span 1)
    const zeroBase = packet('events', 'note', [makeNote('nz', 0, 2, [monzoPitch({})])]);
    const skewed = unwrapRunOk(
      def.run(
        zeroBase,
        { ...def.defaults(), anchor: 4, count: 4, strumSpan: 1, strumSkew: -0.5 },
        {},
        context
      )
    );
    const skewedOnsets = skewed.packet.items
      .filter(isNoteItem)
      .map((v) => rationalToNumber(v.value.onset.quarterNotes));
    expect(skewedOnsets[0]).toBe(0);
    expect(skewedOnsets[1]).toBeCloseTo(0.2115, 3);
    expect(skewedOnsets[2]).toBeCloseTo(0.5635, 3);
    expect(skewedOnsets[3]).toBe(1);

    // Beat-0 clamp on negative strum
    const atZero = packet('events', 'note', [makeNote('n0', 0, 1, [monzoPitch({})])]);
    const clamped = unwrapRunOk(
      def.run(
        atZero,
        { ...def.defaults(), anchor: 4, count: 3, strumSpan: -0.5, strumSkew: 0 },
        {},
        context
      )
    );
    for (const v of clamped.packet.items.filter(isNoteItem)) {
      expect(rationalToNumber(v.value.onset.quarterNotes)).toBeGreaterThanOrEqual(0);
    }
  });
});
