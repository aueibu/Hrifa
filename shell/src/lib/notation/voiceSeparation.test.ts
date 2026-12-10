import { describe, expect, it } from 'vitest';
import { edoPitch, pitchFromMidicents } from '../pitch-output/pitch';
import { NATURAL_GLYPH, SAGITTAL_SHARP_GLYPH } from './keySignature';
import { assignTwoLines } from './lineFollowing';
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
    expect(threeIncompatible[0].voices[0].stemDirection).toBe('up');
    expect(threeIncompatible[0].voices[1].stemDirection).toBe('down');
    expect(threeIncompatible[0].voices[2].stemDirection).toBe('down');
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

  it('does not emit cross-voice slurs for polyphonic voices in one object (5-against-4) while keeping in-voice legato slurs', () => {
    const grid = buildMeasureGrid(rat(4));
    const polyNote = (
      id: string,
      sourceObjectId: string,
      step: number,
      onset: ReturnType<typeof rat>,
      duration: ReturnType<typeof rat>,
      velocity = 0.4
    ): NotationNoteInput => ({
      id,
      sourceObjectId,
      pitch: edoPitch(12, step),
      onset,
      duration,
      velocity,
    });

    const fiveAgainstFour: NotationNoteInput[] = [
      // Upper 5-tuplet: A3, B3, C#4, D4, E4 (each 4/5 beat, non-overlapping within voice)
      polyNote('q1', 'empty-11', -3, rat(0, 5), rat(4, 5)),
      polyNote('q2', 'empty-11', -1, rat(4, 5), rat(4, 5)),
      polyNote('q3', 'empty-11', 1, rat(8, 5), rat(4, 5)),
      polyNote('q4', 'empty-11', 2, rat(12, 5), rat(4, 5)),
      polyNote('q5', 'empty-11', 4, rat(16, 5), rat(4, 5)),
      // Lower 4-quarter pulse: E3 x 4 (each 1 beat, non-overlapping within voice)
      polyNote('b1', 'empty-11', -8, rat(0), rat(1)),
      polyNote('b2', 'empty-11', -8, rat(1), rat(1)),
      polyNote('b3', 'empty-11', -8, rat(2), rat(1)),
      polyNote('b4', 'empty-11', -8, rat(3), rat(1)),
    ];

    const polyMeasures = separateMeasureVoices(fiveAgainstFour, grid, 0);
    expect(polyMeasures[0].voices).toHaveLength(2);
    const allPolyNotes = polyMeasures[0].voices.flatMap((voice) =>
      voice.items.flatMap((item) =>
        item.kind === 'note' ? [item.note] : item.kind === 'chord' ? item.notes : []
      )
    );
    expect(allPolyNotes.filter((n) => n.slurStart || n.slurStop)).toEqual([]);

    // Genuine single-voice legato overlap (110%) still produces an in-voice slur.
    const legato: NotationNoteInput[] = [
      polyNote('l1', 'mel', 0, rat(0), rat(11, 10), 0.6),
      polyNote('l2', 'mel', 2, rat(1), rat(1), 0.6),
    ];
    const legatoMeasures = separateMeasureVoices(legato, grid, 0);
    expect(legatoMeasures[0].voices).toHaveLength(1);
    const firstLegato = expectNoteItem(legatoMeasures[0].voices[0].items[0]);
    const secondLegato = expectNoteItem(legatoMeasures[0].voices[0].items[1]);
    expect(firstLegato.slurStart).toBe(true);
    expect(secondLegato.slurStop).toBe(true);
  });

  it('preserves a bar-crossing 5/5 quintuplet note tied cleanly into a whole note in the next bar', () => {
    const grid = buildMeasureGrid(rat(8)); // 2 bars of 4/4
    const make = (
      id: string,
      step: number,
      onset: ReturnType<typeof rat>,
      duration: ReturnType<typeof rat>
    ): NotationNoteInput => ({
      id,
      sourceObjectId: 'obj',
      pitch: edoPitch(12, step),
      onset,
      duration,
      velocity: 0.4,
    });
    const notes: NotationNoteInput[] = [
      make('q1', -3, rat(0, 5), rat(4, 5)),
      make('q2', 2, rat(4, 5), rat(4, 5)),
      make('q3', 2, rat(8, 5), rat(4, 5)),
      make('q4', 2, rat(12, 5), rat(4, 5)),
      // 5th quintuplet note (D#4) starts at 16/5 and holds across barline 2 through the next bar (24/5)
      make('q5', 3, rat(16, 5), rat(24, 5)),
    ];

    const measures = separateMeasureVoices(notes, grid, 0);
    expect(measures).toHaveLength(2);

    // Bar 1: clean 5:4 quintuplet with outgoing tie on the 5th note
    const bar1Items = measures[0].voices[0].items;
    expect(bar1Items).toHaveLength(5);
    expect(bar1Items.every((item) => item.tuplet?.actual === 5 && item.tuplet.normal === 4)).toBe(
      true
    );
    const fifthNote = expectNoteItem(bar1Items[4]);
    expect(fifthNote.sourceNoteId).toBe('q5');
    expect(fifthNote.tieStart).toBe(true);
    expect(fifthNote.tieStop).toBe(false);

    // Bar 2: single clean tied whole note (no extra rests, no repeated accidental, no dynamic duplicate)
    const bar2Items = measures[1].voices[0].items;
    expect(bar2Items).toHaveLength(1);
    const heldNote = expectNoteItem(bar2Items[0]);
    expect(bar2Items[0].durationSpec).toEqual({ kind: 'whole', dots: 0 });
    expect(heldNote.sourceNoteId).toBe('q5');
    expect(heldNote.tieStop).toBe(true);
    expect(heldNote.tieStart).toBe(false);
    expect(heldNote.printedAccidental).toBeNull();
    expect(heldNote.dynamic).toBeUndefined();
  });
});

describe('voiceSeparation two-line streams (M2c, option D)', () => {
  const mk = (id: string, midi: number, onset: [number, number?], dur: [number, number?]) => ({
    id,
    sourceObjectId: 'clip',
    pitch: pitchFromMidicents(midi * 100),
    onset: rat(onset[0], onset[1] ?? 1),
    duration: rat(dur[0], dur[1] ?? 1),
    velocity: 0.6,
  });

  /** voiceIndex and item kind per source note id, over all bars. */
  const placement = (measures: ReturnType<typeof separateMeasureVoices>) => {
    const out = new Map<string, { voice: number; kind: string }>();
    for (const measure of measures) {
      for (const voice of measure.voices) {
        for (const item of voice.items) {
          if (item.kind === 'note') {
            out.set(item.note.sourceNoteId, { voice: voice.voiceIndex, kind: 'note' });
          } else if (item.kind === 'chord') {
            for (const n of item.notes) {
              out.set(n.sourceNoteId, { voice: voice.voiceIndex, kind: 'chord' });
            }
          }
        }
      }
    }
    return out;
  };
  const chordCount = (measures: ReturnType<typeof separateMeasureVoices>) =>
    measures.flatMap((m) => m.voices.flatMap((v) => v.items)).filter((i) => i.kind === 'chord')
      .length;

  it('row 1: bwv66.6 bar 1 treble, S voice 0 and A voice 1, no chords (other bar has separate lines)', () => {
    const grid = buildMeasureGrid(rat(8));
    const notes = [
      mk('S1', 69, [0], [1]),
      mk('S2', 71, [1], [1]),
      mk('S3', 73, [2], [1]),
      mk('S4', 76, [3], [1]),
      mk('A1', 66, [0], [1]),
      mk('A2', 64, [1], [1]),
      mk('A3', 64, [2], [1]),
      mk('A4', 64, [3], [1]),
      // bar 2: lines move separately
      mk('S5', 76, [4], [2]),
      mk('S6', 74, [6], [2]),
      mk('A5', 64, [4], [1, 2]),
      mk('A6', 62, [9, 2], [1, 2]),
      mk('A7', 64, [5], [1, 2]),
      mk('A8', 66, [11, 2], [1, 2]),
      mk('A9', 64, [6], [2]),
    ];
    const measures = separateMeasureVoices(notes, grid, 0);
    expect(chordCount(measures)).toBe(0);
    const placed = placement(measures);
    for (const id of ['S1', 'S2', 'S3', 'S4', 'S5', 'S6']) {
      expect(placed.get(id)).toEqual({ voice: 0, kind: 'note' });
    }
    for (const id of ['A1', 'A2', 'A3', 'A4', 'A5', 'A9']) {
      expect(placed.get(id)).toEqual({ voice: 1, kind: 'note' });
    }
    expect(measures[0].voices.map((v) => v.stemDirection)).toEqual(['up', 'down']);
  });

  it('row 2: bwv66.6 bar 4 bass, T voice 0 and B voice 1', () => {
    const grid = buildMeasureGrid(rat(4));
    const notes = [
      mk('T1', 59, [0], [1]),
      mk('T2', 59, [1], [1]),
      mk('T3', 59, [2], [1, 2]),
      mk('T4', 57, [5, 2], [1, 2]),
      mk('T5', 56, [3], [1]),
      mk('B1', 56, [0], [1, 2]),
      mk('B2', 54, [1, 2], [1, 2]),
      mk('B3', 56, [1], [1, 2]),
      mk('B4', 57, [3, 2], [1, 2]),
      mk('B5', 59, [2], [1, 2]),
      mk('B6', 47, [5, 2], [1, 2]),
      mk('B7', 49, [3], [1]),
    ];
    const measures = separateMeasureVoices(notes, grid, 0);
    expect(chordCount(measures)).toBe(0);
    const placed = placement(measures);
    // T1/T2 sound together with B1/B3 at different pitches; T3 and B5 form a unison at beat 2.
    for (const id of ['T1', 'T2', 'T4', 'T5']) {
      expect(placed.get(id)).toEqual({ voice: 0, kind: 'note' });
    }
    for (const id of ['B1', 'B2', 'B3', 'B4', 'B6', 'B7']) {
      expect(placed.get(id)).toEqual({ voice: 1, kind: 'note' });
    }
    expect([placed.get('T3')?.voice, placed.get('B5')?.voice].sort()).toEqual([0, 1]);
  });

  it('row 3: bwv324 bar 6 end, unison E4 gives one E4 in each voice', () => {
    const grid = buildMeasureGrid(rat(8));
    const notes: NotationNoteInput[] = [];
    for (let k = 0; k < 8; k += 1) {
      notes.push(mk(`S${k}`, 69, [k, 4], [1, 4]), mk(`A${k}`, 62, [k, 4], [1, 4]));
    }
    notes.push(mk('S8', 64, [2], [2]), mk('A8', 64, [2], [2]));
    // bar 2: lines move separately so the clip is two-line
    notes.push(mk('S9', 69, [4], [4]), mk('A9', 62, [4], [2]), mk('A10', 64, [6], [2]));
    const measures = separateMeasureVoices(notes, grid, 0);
    expect(chordCount(measures)).toBe(0);
    const placed = placement(measures);
    for (let k = 0; k < 8; k += 1) {
      expect(placed.get(`S${k}`)).toEqual({ voice: 0, kind: 'note' });
      expect(placed.get(`A${k}`)).toEqual({ voice: 1, kind: 'note' });
    }
    // Unison: the rule cannot tell the two E4s apart, so one note lands in each voice.
    expect(placed.get('S8')?.kind).toBe('note');
    expect(placed.get('A8')?.kind).toBe('note');
    expect([placed.get('S8')?.voice, placed.get('A8')?.voice].sort()).toEqual([0, 1]);
  });

  it('row 4: parallel thirds with no separate lines stay 3 chords in one voice', () => {
    const grid = buildMeasureGrid(rat(4));
    const notes = [
      mk('L1', 60, [0], [1]),
      mk('U1', 64, [0], [1]),
      mk('L2', 62, [1], [1]),
      mk('U2', 65, [1], [1]),
      mk('L3', 64, [2], [1]),
      mk('U3', 67, [2], [1]),
    ];
    const measures = separateMeasureVoices(notes, grid, 0);
    expect(measures[0].voices).toHaveLength(1);
    expect(measures[0].voices[0].items.filter((i) => i.kind === 'chord')).toHaveLength(3);
  });

  it('a clip with a 3-note chord and a moving line keeps today behavior (chord stays)', () => {
    const grid = buildMeasureGrid(rat(4));
    const notes = [
      mk('C1', 60, [0], [2]),
      mk('C2', 64, [0], [2]),
      mk('C3', 67, [0], [2]),
      mk('M1', 72, [2], [1]),
      mk('M2', 74, [3], [1]),
      mk('X1', 48, [1], [1]),
    ];
    const measures = separateMeasureVoices(notes, grid, 0);
    const chords = measures[0].voices.flatMap((v) => v.items).filter((i) => i.kind === 'chord');
    expect(chords).toHaveLength(1);
    expect(chords[0].kind === 'chord' && chords[0].notes).toHaveLength(3);
  });

  it('lower line entering first still ends up as voice 1 (upper is voice 0)', () => {
    const grid = buildMeasureGrid(rat(4));
    const notes = [mk('L1', 48, [0], [2]), mk('U1', 72, [1], [2])];
    const measures = separateMeasureVoices(notes, grid, 0);
    expect(chordCount(measures)).toBe(0);
    const placed = placement(measures);
    expect(placed.get('U1')).toEqual({ voice: 0, kind: 'note' });
    expect(placed.get('L1')).toEqual({ voice: 1, kind: 'note' });
  });

  it('a lone note with both lines free goes to the line whose last pitch is nearer', () => {
    const grid = buildMeasureGrid(rat(4));
    // U 72 ends at 2, L 48 ends at 1; at beat 2 both are free and 50 is nearer to line 1 (48).
    const notes = [mk('U1', 72, [0], [2]), mk('L1', 48, [0], [1]), mk('N1', 50, [2], [1])];
    const placed = placement(separateMeasureVoices(notes, grid, 0));
    expect(placed.get('U1')?.voice).toBe(0);
    expect(placed.get('L1')?.voice).toBe(1);
    expect(placed.get('N1')).toEqual({ voice: 1, kind: 'note' });
  });

  it('a line resting a whole bar keeps the other line voice index; the resting voice holds only rests', () => {
    const grid = buildMeasureGrid(rat(12));
    const notes = [
      mk('U1', 72, [0], [2]),
      mk('L1', 48, [0], [1]),
      mk('L2', 50, [1], [1]),
      mk('U2', 74, [4], [4]),
      mk('L3', 48, [8], [4]),
    ];
    const measures = separateMeasureVoices(notes, grid, 0);
    const noteVoices = (m: number) =>
      measures[m].voices
        .filter((v) => v.items.some((i) => i.kind === 'note' || i.kind === 'chord'))
        .map((v) => v.voiceIndex);
    expect(noteVoices(1)).toEqual([0]);
    expect(noteVoices(2)).toEqual([1]);
    const placed = placement(measures);
    expect(placed.get('U2')?.voice).toBe(0);
    expect(placed.get('L3')?.voice).toBe(1);
  });

  it('several streams on one staff never fuse the two lines of one stream into chords', () => {
    const grid = buildMeasureGrid(rat(8));
    const ids = (sourceObjectId: string, list: NotationNoteInput[]) =>
      list.map((n) => ({ ...n, sourceObjectId }));
    const upper = [72, 74, 76, 77];
    const lower = [60, 62, 64, 65];
    const stream = ids('a', [
      ...upper.map((m, k) => mk(`aU${k}`, m, [k], [1])),
      ...lower.map((m, k) => mk(`aL${k}`, m, [k], [1])),
      // bar 2: the lines move separately, so the stream is two-line
      mk('aU4', 72, [4], [4]),
      mk('aL4', 60, [4], [2]),
      mk('aL5', 62, [6], [2]),
    ]);
    const third = ids('c', [mk('c0', 90, [0], [2]), mk('c1', 90, [2], [2])]);
    const measures = separateMeasureVoices([...stream, ...third], grid, 0);
    const items = measures.flatMap((m) => m.voices.flatMap((v) => v.items));
    const linesPerChord = items.map((item) =>
      item.kind === 'chord'
        ? new Set(
            item.notes
              .map((n) => n.sourceNoteId)
              .filter((id) => id.startsWith('a'))
              .map((id) => id.charAt(1))
          ).size
        : 0
    );
    expect(Math.max(...linesPerChord)).toBeLessThanOrEqual(1);
  });
});

describe('voiceSeparation unison look-ahead (M2d)', () => {
  const mk = (id: string, midi: number, onset: [number, number?], dur: [number, number?]) => ({
    id,
    sourceObjectId: 'clip',
    pitch: pitchFromMidicents(midi * 100),
    onset: rat(onset[0], onset[1] ?? 1),
    duration: rat(dur[0], dur[1] ?? 1),
    velocity: 0.6,
  });
  const voiceOf = (measures: ReturnType<typeof separateMeasureVoices>) => {
    const out = new Map<string, number>();
    for (const measure of measures) {
      for (const voice of measure.voices) {
        for (const item of voice.items) {
          if (item.kind === 'note') {
            out.set(item.note.sourceNoteId, voice.voiceIndex);
          } else if (item.kind === 'chord') {
            for (const n of item.notes) {
              out.set(n.sourceNoteId, voice.voiceIndex);
            }
          }
        }
      }
    }
    return out;
  };

  it('bwv66.6 bar 7: the shorter unison note follows the line that then drops', () => {
    const grid = buildMeasureGrid(rat(4));
    const notes = [
      mk('S1', 66, [0], [1]),
      mk('A1', 66, [0], [1, 2]),
      mk('A2', 54, [1, 2], [1, 2]),
      mk('S2', 69, [1], [1]),
      mk('A3', 64, [1], [1]),
      mk('S3', 71, [2], [1]),
      mk('A4', 64, [2], [1]),
      mk('S4', 73, [3], [1]),
      mk('A5', 64, [3], [1]),
    ];
    const v = voiceOf(separateMeasureVoices(notes, grid, 0));
    for (const id of ['S1', 'S2', 'S3', 'S4']) {
      expect(v.get(id)).toBe(0);
    }
    for (const id of ['A1', 'A2', 'A3', 'A4', 'A5']) {
      expect(v.get(id)).toBe(1);
    }
  });

  it('mirror: the shorter unison note follows the line that then rises', () => {
    const grid = buildMeasureGrid(rat(4));
    const notes = [
      mk('u1', 66, [0], [1, 2]),
      mk('u2', 78, [1, 2], [1, 2]),
      mk('L1', 66, [0], [1]),
      mk('u3', 76, [1], [1]),
      mk('L2', 60, [1], [1]),
      mk('u4', 76, [2], [1]),
      mk('L3', 60, [2], [1]),
      mk('u5', 76, [3], [1]),
      mk('L4', 60, [3], [1]),
    ];
    const v = voiceOf(separateMeasureVoices(notes, grid, 0));
    for (const id of ['u1', 'u2', 'u3', 'u4', 'u5']) {
      expect(v.get(id)).toBe(0);
    }
    for (const id of ['L1', 'L2', 'L3', 'L4']) {
      expect(v.get(id)).toBe(1);
    }
  });

  it('a unison with equal durations keeps today choice (first listed to the lower line)', () => {
    const lines = assignTwoLines([
      mk('a0', 66, [0], [1]),
      mk('b0', 66, [0], [1]),
      mk('a1', 70, [1], [2]),
      mk('b1', 60, [1], [1]),
      mk('b2', 60, [2], [1]),
    ]);
    expect(lines?.get('a0')).toBe(1);
    expect(lines?.get('b0')).toBe(0);
  });

  it('a unison of different lengths with no note in the window keeps today choice', () => {
    const lines = assignTwoLines([
      mk('a0', 66, [0], [1, 2]),
      mk('b0', 66, [0], [1]),
      mk('c1', 78, [1], [1]),
    ]);
    expect(lines?.get('a0')).toBe(1);
    expect(lines?.get('b0')).toBe(0);
  });

  it('a unison of different lengths followed by the unison pitch keeps today choice', () => {
    const lines = assignTwoLines([
      mk('a0', 66, [0], [1, 2]),
      mk('b0', 66, [0], [1]),
      mk('c1', 66, [1, 2], [1, 4]),
    ]);
    expect(lines?.get('a0')).toBe(1);
    expect(lines?.get('b0')).toBe(0);
  });

  it('a note after a legato overhang goes to the line that truly ended', () => {
    const grid = buildMeasureGrid(rat(4));
    const notes = [
      mk('A', 66, [0], [1, 2]),
      mk('S', 66, [0], [9, 16]),
      mk('L', 54, [1, 2], [1, 2]),
    ];
    const lines = assignTwoLines(notes);
    expect(lines?.get('A')).toBe(1);
    expect(lines?.get('S')).toBe(0);
    expect(lines?.get('L')).toBe(1);
    const measures = separateMeasureVoices(notes, grid, 0);
    const v = voiceOf(measures);
    expect(v.get('L')).toBe(1);
    expect(v.get('A')).toBe(1);
    expect(v.get('S')).toBe(0);
    const items = measures.flatMap((m) => m.voices.flatMap((x) => x.items));
    expect(items.some((i) => i.kind === 'chord')).toBe(false);
  });
});
