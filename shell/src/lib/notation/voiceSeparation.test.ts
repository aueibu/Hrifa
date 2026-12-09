import { describe, expect, it } from 'vitest';
import { edoPitch } from '../pitch-output/pitch';
import { NATURAL_GLYPH, SAGITTAL_SHARP_GLYPH } from './keySignature';
import { buildMeasureGrid } from './rhythmSpelling';
import {
  rat,
  ratAdd,
  ratEq,
  type NotationNoteInput,
  type ScoreItem,
  type ScoreNote,
  type ScoreVoice,
} from './types';
import { separateMeasureVoices } from './voiceSeparation';

function expectNoteItem(item: ScoreItem): ScoreNote {
  if (item.kind !== 'note') {
    throw new Error(`Expected note item, got ${item.kind}`);
  }
  return item.note;
}

function note(
  id: string,
  sourceObjectId: string,
  stepFromC4: number,
  onsetNum: number,
  durNum = 4
): NotationNoteInput {
  return {
    id,
    sourceObjectId,
    pitch: edoPitch(12, stepFromC4),
    onset: rat(onsetNum),
    duration: rat(durNum),
    velocity: 0.6,
  };
}

describe('voiceSeparation', () => {
  it('S3: separates overlapping objects in bar 1 (stems up/down) and omits empty Voice 2 in bar 2', () => {
    const grid = buildMeasureGrid(rat(8)); // 2 bars of 4/4
    const notes: NotationNoteInput[] = [
      // Object A: C5-E5 across bars 1 and 2
      note('a1', 'obj-a', 12, 0, 2),
      note('a2', 'obj-a', 16, 2, 2),
      note('a3', 'obj-a', 12, 4, 4),
      // Object B: G3-B3 in bar 1 only
      note('b1', 'obj-b', -5, 0, 2),
      note('b2', 'obj-b', -1, 2, 2),
    ];

    const measures = separateMeasureVoices(notes, grid, 0);
    expect(measures).toHaveLength(2);

    // Bar 1: Voice 1 (Object A, stems up) and Voice 2 (Object B, stems down)
    expect(measures[0].voices).toHaveLength(2);
    expect(measures[0].voices[0].stemDirection).toBe('up');
    expect(measures[0].voices[1].stemDirection).toBe('down');
    expect(measures[0].voices[0].items.every((item) => item.kind === 'note')).toBe(true);
    expect(measures[0].voices[1].items.every((item) => item.kind === 'note')).toBe(true);

    // Bar 2: Single voice with automatic stems, zero Voice 2 rests
    expect(measures[1].voices).toHaveLength(1);
    expect(measures[1].voices[0].stemDirection).toBe('auto');
    expect(measures[1].voices[0].items).toHaveLength(1);
    expect(measures[1].voices[0].items[0].kind).toBe('note');
  });

  it('groups same-onset notes within a voice into chords and honors divisi for 3+ objects', () => {
    const grid = buildMeasureGrid(rat(4));
    const notes: NotationNoteInput[] = [
      // High chord in obj-a
      note('a1', 'obj-a', 12, 0, 4),
      note('a2', 'obj-a', 16, 0, 4),
      // Mid voice in obj-b
      note('b1', 'obj-b', 4, 0, 4),
      // Low voice in obj-c
      note('c1', 'obj-c', -12, 0, 4),
    ];

    const collapsed = separateMeasureVoices(notes, grid, 0, { divisi: false });
    expect(collapsed[0].voices).toHaveLength(2);
    expect(collapsed[0].voices[0].items[0].kind).toBe('chord');
    expect(collapsed[0].voices[1].items[0].kind).toBe('chord');

    const divisi = separateMeasureVoices(notes, grid, 0, { divisi: true });
    expect(divisi[0].voices).toHaveLength(3);
    expect(divisi[0].voices[0].items[0].kind).toBe('chord');
    expect(divisi[0].voices[1].items[0].kind).toBe('note');
    expect(divisi[0].voices[2].items[0].kind).toBe('note');
  });

  it('fills partial-measure trailing and leading gaps with rests', () => {
    const grid = buildMeasureGrid(rat(4));
    const notes: NotationNoteInput[] = [
      {
        id: 'n1',
        sourceObjectId: 'obj-a',
        pitch: edoPitch(12, 0),
        onset: rat(1),
        duration: rat(1),
        velocity: 0.6,
      },
    ];
    const measures = separateMeasureVoices(notes, grid, 0);
    const items = measures[0].voices[0].items;
    expect(items.map((item) => item.kind)).toEqual(['rest', 'note', 'rest']);
    expect(items[0].duration).toEqual(rat(1));
    expect(items[1].duration).toEqual(rat(1));
    expect(items[2].duration).toEqual(rat(2));
  });

  it('spells barMemory chronologically without backward leakage across voices', () => {
    const grid = buildMeasureGrid(rat(4));

    // Case A: Voice 0 has beat-1 F4 + beat-3 F#4; Voice 1 has beat-1 F4 (must NOT get spurious natural)
    const caseA = separateMeasureVoices(
      [
        note('v0a', 'high', 5, 0, 2), // F4 at beat 1
        note('v0b', 'high', 6, 2, 2), // F#4 at beat 3
        note('v1a', 'low', 5, 0, 4), // F4 at beat 1
      ],
      grid,
      0
    );
    const v1Beat1A = expectNoteItem(caseA[0].voices[1].items[0]);
    expect(v1Beat1A.printedAccidental).toBeNull();

    // Case B: Voice 0 has beat-1 F#4 + beat-3 F4; Voice 1 has beat-2 F4 (must get natural; Voice 0 beat 3 inherits)
    const caseB = separateMeasureVoices(
      [
        note('v0a', 'high', 6, 0, 2), // F#4 at beat 1
        note('v0b', 'high', 5, 2, 2), // F4 at beat 3
        note('v1a', 'low', 5, 1, 2), // F4 at beat 2
      ],
      grid,
      0
    );
    const v0Beat1 = expectNoteItem(caseB[0].voices[0].items[0]);
    const v1Beat2 = expectNoteItem(caseB[0].voices[1].items[1]);
    const v0Beat3 = expectNoteItem(caseB[0].voices[0].items[1]);
    expect(v0Beat1.printedAccidental).toBe(SAGITTAL_SHARP_GLYPH);
    expect(v1Beat2.printedAccidental).toBe(NATURAL_GLYPH);
    expect(v0Beat3.printedAccidental).toBeNull();
  });

  it('enforces contiguous non-overlapping voices summing to measure length for incompatible overlaps & unequal chords', () => {
    const assertVoiceContiguous = (
      voice: ScoreVoice,
      measureStart: ReturnType<typeof rat>,
      measureLen: ReturnType<typeof rat>
    ) => {
      let cursor = measureStart;
      let total = rat(0);
      for (const item of voice.items) {
        expect(item.onset).toEqual(cursor);
        cursor = ratAdd(cursor, item.duration);
        total = ratAdd(total, item.duration);
      }
      expect(ratEq(total, measureLen)).toBe(true);
    };

    const grid = buildMeasureGrid(rat(4));

    // (a) 3 overlapping objects with incompatible rhythms under divisi: false
    const threeIncompatible = separateMeasureVoices(
      [note('a1', 'obj-a', 12, 0, 4), note('b1', 'obj-b', 4, 0, 2), note('c1', 'obj-c', -12, 1, 2)],
      grid,
      0,
      { divisi: false }
    );
    expect(threeIncompatible[0].voices.length).toBeGreaterThanOrEqual(3);
    for (const voice of threeIncompatible[0].voices) {
      assertVoiceContiguous(voice, rat(0), rat(4));
    }

    // (b) Same-onset unequal durations (0..2 + 0..4) within a single object
    const unequalSameOnset = separateMeasureVoices(
      [note('u1', 'obj-a', 7, 0, 2), note('u2', 'obj-a', 0, 0, 4)],
      grid,
      0,
      { divisi: false }
    );
    expect(unequalSameOnset[0].voices).toHaveLength(2);
    for (const voice of unequalSameOnset[0].voices) {
      assertVoiceContiguous(voice, rat(0), rat(4));
    }
  });
});
