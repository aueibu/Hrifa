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
});
