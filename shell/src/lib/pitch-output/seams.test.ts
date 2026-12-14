import { describe, expect, it, vi } from 'vitest';
import { ratioNote } from '../harmonic-field/intervals';
import type { Note } from '../harmonic-field/types';
import { REF_HZ_C4, monzoToCents } from './monzo';
import { centsPitch, edoPitch, monzoPitch, pitchEquals, pitchToCents, pitchToHz } from './pitch';
import {
  noteToPitch,
  pitchToNote,
  type EmitConnector,
  type HarmonicSeams,
  type PitchContext,
  type PreviewConnector,
  type PreviewTargetSpec,
} from './seams';

describe('pitch-output seams (HARMONICLINK-2)', () => {
  describe('noteToPitch and pitchToNote', () => {
    it('preserves exact monzo coordinates and cents across round-trips', () => {
      const syntonic = ratioNote(81, 80);
      const pitch = noteToPitch(syntonic);
      expect(pitchEquals(pitch, monzoPitch({ '2': -4, '3': 4, '5': -1 }))).toBe(true);

      const roundTripped = pitchToNote(pitch);
      expect(roundTripped.m).toEqual({ '2': -4, '3': 4, '5': -1 });
      expect(roundTripped.c).toBeCloseTo(monzoToCents({ '2': -4, '3': 4, '5': -1 }), 12);
      expect(pitchToHz(pitch)).toBeCloseTo(REF_HZ_C4 * (81 / 80), 12);
    });

    it('preserves high-prime rational commas without rounding', () => {
      const comma = ratioNote(10001, 10000);
      const pitch = noteToPitch(comma);
      expect(pitch).toEqual(monzoPitch({ '2': -4, '5': -4, '73': 1, '137': 1 }));
      const note = pitchToNote(pitch);
      expect(note.m).toEqual({ '2': -4, '5': -4, '73': 1, '137': 1 });
      expect(note.c).toBeCloseTo(1200 * Math.log2(10001 / 10000), 10);
    });

    it('strips zero exponents and clones monzos cleanly', () => {
      const dirtyNote: Note = { m: { '2': 0, '3': 1, '5': -1 }, c: 1200 * Math.log2(3 / 5) };
      const pitch = noteToPitch(dirtyNote);
      expect(pitch).toEqual(monzoPitch({ '3': 1, '5': -1 }));

      const back = pitchToNote(monzoPitch({ '2': 0, '7': 1 }));
      expect(back.m).toEqual({ '7': 1 });
      expect(back.c).toBeCloseTo(1200 * Math.log2(7), 12);
    });

    it('maps irrational notes to centsPitch and keeps EDO/cents pitches irrational in Note form', () => {
      const irrational: Note = { m: null, c: 386.313714 };
      const cents = noteToPitch(irrational);
      expect(cents).toEqual(centsPitch(386.313714));
      expect(pitchToNote(cents)).toEqual({ m: null, c: 386.313714 });

      const edo = edoPitch(19, 11);
      const edoNote = pitchToNote(edo);
      expect(edoNote.m).toBeNull();
      expect(edoNote.c).toBeCloseTo(pitchToCents(edo), 12);
      expect(noteToPitch(edoNote)).toEqual(centsPitch(edoNote.c));
    });
  });

  describe('PitchContext, PreviewConnector, and EmitConnector contracts', () => {
    it('wires PitchContext, PreviewConnector, and EmitConnector in a pure host bundle', () => {
      const unison = ratioNote(1, 1);
      const fifth = ratioNote(3, 2);
      const octave = ratioNote(2, 1);

      const pitchContext: PitchContext = {
        field: [unison, fifth],
        rep: octave,
        subsetIndices: [0, 1],
        mode: 0,
        rootCents: 0,
        refHz: REF_HZ_C4,
        label: 'Fifth dyad',
      };

      const played: PreviewTargetSpec[] = [];
      const stopped: Array<string | undefined> = [];
      const hovered: Array<PreviewTargetSpec | null> = [];
      const release = vi.fn();

      const preview: PreviewConnector = {
        play: (target) => played.push(target),
        stop: (id) => stopped.push(id),
        setHover: (target) => hovered.push(target),
        hold: () => release,
      };

      const emittedChords: string[] = [];
      const emittedSets: string[] = [];
      const emit: EmitConnector = {
        emitChord: (payload) => emittedChords.push(`${payload.name}:${payload.pitches.length}`),
        emitPitchSet: (payload) => emittedSets.push(`${payload.name}:${payload.pitches.length}`),
      };

      const seams: HarmonicSeams = { pitchContext, preview, emit };
      const target: PreviewTargetSpec = {
        id: 'dyad-1',
        pitches: seams.pitchContext.field.map(noteToPitch),
        refHz: seams.pitchContext.refHz,
      };

      seams.preview.setHover?.(target);
      seams.preview.play(target);
      const stopHold = seams.preview.hold?.(target);
      stopHold?.();
      seams.preview.stop('dyad-1');
      seams.preview.setHover?.(null);

      seams.emit.emitChord({
        name: 'Power chord',
        pitches: target.pitches,
        frame: 'parallel',
        refHz: seams.pitchContext.refHz,
        template: '2:3',
      });
      seams.emit.emitPitchSet?.({
        name: 'Dyad set',
        pitches: target.pitches,
        rep: seams.pitchContext.rep,
      });

      expect(played).toEqual([target]);
      expect(hovered).toEqual([target, null]);
      expect(stopped).toEqual(['dyad-1']);
      expect(release).toHaveBeenCalledTimes(1);
      expect(emittedChords).toEqual(['Power chord:2']);
      expect(emittedSets).toEqual(['Dyad set:2']);
    });
  });
});
