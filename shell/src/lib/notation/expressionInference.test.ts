import { describe, expect, it } from 'vitest';
import { edoPitch } from '../pitch-output/pitch';
import { inferVoiceExpressions, velocityToDynamic } from './expressionInference';
import { rat, type NotationNoteInput } from './types';

function seqNote(
  id: string,
  onsetNum: number,
  onsetDen: number,
  durNum: number,
  durDen: number,
  velocity: number
): NotationNoteInput {
  return {
    id,
    pitch: edoPitch(12, 0),
    onset: rat(onsetNum, onsetDen),
    duration: rat(durNum, durDen),
    velocity,
  };
}

describe('expressionInference', () => {
  it('S7: emits dynamic ramp + crescendo hairpin across [0.34, 0.50, 0.68, 0.86]', () => {
    expect(velocityToDynamic(0.34)).toBe('p');
    expect(velocityToDynamic(0.86)).toBe('f');

    const notes = [
      seqNote('n1', 0, 1, 1, 1, 0.34),
      seqNote('n2', 1, 1, 1, 1, 0.5),
      seqNote('n3', 2, 1, 1, 1, 0.68),
      seqNote('n4', 3, 1, 1, 1, 0.86),
    ];
    const map = inferVoiceExpressions(notes);

    expect(map.get('n1')).toMatchObject({ dynamic: 'p', hairpinStart: 'crescendo' });
    expect(map.get('n2')?.dynamic).toBeUndefined();
    expect(map.get('n3')?.dynamic).toBeUndefined();
    expect(map.get('n4')).toMatchObject({ dynamic: 'f', hairpinStop: 'crescendo' });
  });

  it('S7: detects isolated velocity spike [0.50, 0.85, 0.50] as accent without changing dynamic', () => {
    const notes = [
      seqNote('s1', 0, 1, 1, 1, 0.5),
      seqNote('s2', 1, 1, 1, 1, 0.85),
      seqNote('s3', 2, 1, 1, 1, 0.5),
    ];
    const map = inferVoiceExpressions(notes);

    expect(map.get('s1')?.dynamic).toBe('mp');
    expect(map.get('s2')?.articulations).toEqual(['accent']);
    expect(map.get('s2')?.dynamic).toBeUndefined();
    expect(map.get('s3')?.dynamic).toBeUndefined();
  });

  it('S8 Option A: emits overlap slurs (>100%) and gates staccato on staccatoShorthand', () => {
    const overlapNotes = [
      seqNote('o1', 0, 1, 11, 10, 0.6), // 110% overlap into o2
      seqNote('o2', 1, 1, 1, 1, 0.6),
    ];
    const overlapMap = inferVoiceExpressions(overlapNotes);
    expect(overlapMap.get('o1')?.slurStart).toBe(true);
    expect(overlapMap.get('o2')?.slurStop).toBe(true);

    const shortNotes = [
      seqNote('g1', 0, 1, 9, 20, 0.6), // 45% gate
      seqNote('g2', 1, 1, 1, 1, 0.6),
    ];
    const defaultMap = inferVoiceExpressions(shortNotes, { staccatoShorthand: false });
    expect(defaultMap.get('g1')?.articulations).toEqual([]);

    const shorthandMap = inferVoiceExpressions(shortNotes, { staccatoShorthand: true });
    expect(shorthandMap.get('g1')?.articulations).toEqual(['staccato']);
  });

  it('bounds staccatoShorthand on long rests/unequal chords and guards non-finite velocity', () => {
    expect(velocityToDynamic(Number.NaN)).toBe('mf');
    expect(velocityToDynamic(Number.POSITIVE_INFINITY)).toBe('mf');

    const longRestNotes = [
      seqNote('lr1', 0, 1, 1, 1, 0.6), // 1 q before 3-beat rest (interOnset = 4 q)
      seqNote('lr2', 4, 1, 1, 1, 0.6),
    ];
    const longRestMap = inferVoiceExpressions(longRestNotes, { staccatoShorthand: true });
    expect(longRestMap.get('lr1')?.articulations).toEqual([]);

    // Unequal chord at onset 0 (maxDuration = 1 q) does not get staccato
    const unequalChord = [
      seqNote('uc1', 0, 1, 9, 20, 0.6),
      seqNote('uc2', 0, 1, 1, 1, 0.6),
      seqNote('uc3', 1, 1, 1, 1, 0.6),
    ];
    const chordMap = inferVoiceExpressions(unequalChord, { staccatoShorthand: true });
    expect(chordMap.get('uc1')?.articulations).toEqual([]);
    expect(chordMap.get('uc2')?.articulations).toEqual([]);
  });
});
