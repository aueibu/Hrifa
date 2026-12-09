import { describe, expect, it } from 'vitest';
import { edoPitch } from '../pitch-output/pitch';
import { assignGrandStaffHands, inferTrackClef } from './clefInference';
import { rat, type NotationNoteInput } from './types';

function makeNote(
  id: string,
  stepFromC4: number,
  onsetNum = 0,
  opts?: { readonly sourceObjectId?: string; readonly isDrum?: boolean }
): NotationNoteInput {
  return {
    id,
    sourceObjectId: opts?.sourceObjectId,
    pitch: edoPitch(12, stepFromC4),
    onset: rat(onsetNum),
    duration: rat(1),
    velocity: 0.7,
    isDrum: opts?.isDrum,
  };
}

describe('clefInference', () => {
  it('S4: infers treble, alto, bass, grand, and percussion clefs from range and flags', () => {
    // (a) C5..C6 -> treble
    expect(inferTrackClef([makeNote('a1', 12), makeNote('a2', 24)])).toBe('treble');

    // (b) C3..G4 -> alto
    expect(inferTrackClef([makeNote('b1', -12), makeNote('b2', 7)])).toBe('alto');

    // (c) C2..G3 -> bass
    expect(inferTrackClef([makeNote('c1', -24), makeNote('c2', -5)])).toBe('bass');

    // (d) C3..G5 (span 31 > 18 crossing C4) -> grand
    expect(inferTrackClef([makeNote('d1', -12), makeNote('d2', 19)])).toBe('grand');

    // (e) drum track / drum notes -> percussion
    expect(inferTrackClef([makeNote('e1', 0)], { isDrumTrack: true })).toBe('percussion');
    expect(inferTrackClef([makeNote('e2', 0, 0, { isDrum: true })])).toBe('percussion');

    // Explicit clef override wins over inferred range
    expect(inferTrackClef([makeNote('f1', 12)], { clef: 'tenor' })).toBe('tenor');
  });

  it('splits grand staff hands around middle C with voice-leading hysteresis', () => {
    const notes: NotationNoteInput[] = [
      // LH line starting at G3 (-5), stepping up to D4 (+2) inside hysteresis band -> stays lower
      makeNote('lh1', -5, 0, { sourceObjectId: 'lh' }),
      makeNote('lh2', -1, 1, { sourceObjectId: 'lh' }),
      makeNote('lh3', 2, 2, { sourceObjectId: 'lh' }),
      // RH line starting at G4 (+7), stepping down to B3 (-1) inside hysteresis band -> stays upper
      makeNote('rh1', 7, 0, { sourceObjectId: 'rh' }),
      makeNote('rh2', 0, 1, { sourceObjectId: 'rh' }),
      makeNote('rh3', -1, 2, { sourceObjectId: 'rh' }),
    ];

    const hands = assignGrandStaffHands(notes);
    expect(hands.handByNoteId.get('lh1')).toBe('lower');
    expect(hands.handByNoteId.get('lh2')).toBe('lower');
    expect(hands.handByNoteId.get('lh3')).toBe('lower');
    expect(hands.handByNoteId.get('rh1')).toBe('upper');
    expect(hands.handByNoteId.get('rh2')).toBe('upper');
    expect(hands.handByNoteId.get('rh3')).toBe('upper');
    expect(hands.upper.map((n) => n.id)).toEqual(['rh1', 'rh2', 'rh3']);
    expect(hands.lower.map((n) => n.id)).toEqual(['lh1', 'lh2', 'lh3']);
  });

  it('keeps polyphonic voice lanes independent and never splits an A3-D4-D4-D4-D4 quintuplet across staves', () => {
    const polyNote = (
      id: string,
      stepFromC4: number,
      onset: ReturnType<typeof rat>,
      duration: ReturnType<typeof rat>
    ): NotationNoteInput => ({
      id,
      sourceObjectId: 'poly-obj',
      pitch: edoPitch(12, stepFromC4),
      onset,
      duration,
      velocity: 0.6,
    });

    const notes: NotationNoteInput[] = [
      // Upper quintuplet phrase: A3 (-3), D4 (+2) x 4, plus held D4 in bar 2
      polyNote('q1', -3, rat(0, 5), rat(4, 5)),
      polyNote('q2', 2, rat(4, 5), rat(4, 5)),
      polyNote('q3', 2, rat(8, 5), rat(4, 5)),
      polyNote('q4', 2, rat(12, 5), rat(4, 5)),
      polyNote('q5', 2, rat(16, 5), rat(4, 5)),
      polyNote('q6', 2, rat(4), rat(4)),
      // Lower bass pulse in the SAME object: E3 (-8) x 4, F3, G3, F3, G#3
      polyNote('b1', -8, rat(0), rat(1)),
      polyNote('b2', -8, rat(1), rat(1)),
      polyNote('b3', -8, rat(2), rat(1)),
      polyNote('b4', -8, rat(3), rat(1)),
      polyNote('b5', -7, rat(4), rat(1)),
      polyNote('b6', -5, rat(5), rat(1)),
      polyNote('b7', -7, rat(6), rat(1)),
      polyNote('b8', -4, rat(7), rat(1)),
    ];

    const hands = assignGrandStaffHands(notes);
    expect(hands.upper.map((n) => n.id)).toEqual(['q1', 'q2', 'q3', 'q4', 'q5', 'q6']);
    expect(hands.lower.map((n) => n.id)).toEqual(['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8']);
  });

  it('keeps equal-duration upper E4-D4-E4 notes in treble instead of letting simultaneous bass F3/G#3 pull D4 down', () => {
    const notes: NotationNoteInput[] = [
      // Beat 1: F3
      makeNote('b1', -7, 0, { sourceObjectId: 'bar7' }),
      // Beat 2: G3 + E4
      makeNote('b2', -5, 1, { sourceObjectId: 'bar7' }),
      makeNote('u2', 4, 1, { sourceObjectId: 'bar7' }),
      // Beat 3: F3 + D4 (D4 must stay in upper with E4-D4-E4, NOT jump down to bass!)
      makeNote('b3', -7, 2, { sourceObjectId: 'bar7' }),
      makeNote('u3', 2, 2, { sourceObjectId: 'bar7' }),
      // Beat 4: G#3 + E4
      makeNote('b4', -4, 3, { sourceObjectId: 'bar7' }),
      makeNote('u4', 4, 3, { sourceObjectId: 'bar7' }),
    ];

    const hands = assignGrandStaffHands(notes);
    expect(hands.upper.map((n) => n.id)).toEqual(['u2', 'u3', 'u4']);
    expect(hands.lower.map((n) => n.id)).toEqual(['b1', 'b2', 'b3', 'b4']);
  });
});
