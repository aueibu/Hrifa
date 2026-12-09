import { describe, expect, it } from 'vitest';
import { edoPitch, monzoPitch } from '../pitch-output/pitch';
import {
  NATURAL_GLYPH,
  SAGITTAL_SHARP_GLYPH,
  STANDARD_FLAT_GLYPH,
  STANDARD_SHARP_GLYPH,
  createBarAccidentalMemory,
  keySignatureAlterations,
  resolveKeySignature,
  spellNoteInMeasure,
} from './keySignature';

describe('keySignature', () => {
  it('resolves auto key signatures from 7-note 12-EDO pitch-class sets', () => {
    expect(resolveKeySignature('auto', [2, 4, 6, 7, 9, 11, 1])).toBe(2); // D major
    expect(resolveKeySignature('auto', [7, 9, 11, 0, 2, 4, 6])).toBe(1); // G major
    expect(resolveKeySignature('auto', [5, 7, 9, 10, 0, 2, 4])).toBe(-1); // F major
    expect(resolveKeySignature('auto', [0, 2, 4, 5, 7, 9, 11])).toBe(0); // C major
    expect(resolveKeySignature('auto', [0, 2, 4, 7, 9])).toBe(0); // Pentatonic -> 0
    expect(resolveKeySignature('auto')).toBe(0);
    expect(resolveKeySignature(-3, [2, 4, 6, 7, 9, 11, 1])).toBe(-3);
  });

  it('builds diatonic alteration maps for sharp and flat keys', () => {
    expect(keySignatureAlterations(0)).toEqual({
      C: 0,
      D: 0,
      E: 0,
      F: 0,
      G: 0,
      A: 0,
      B: 0,
    });
    expect(keySignatureAlterations(2)).toEqual({
      C: 1,
      D: 0,
      E: 0,
      F: 1,
      G: 0,
      A: 0,
      B: 0,
    });
    expect(keySignatureAlterations(-3)).toEqual({
      C: 0,
      D: 0,
      E: -1,
      F: 0,
      G: 0,
      A: -1,
      B: -1,
    });
  });

  it('S5: handles 1-sharp key sig with sagittal-13lim JI pitches and barline reset', () => {
    const bar1 = createBarAccidentalMemory();

    // (a) 12-EDO F#4 -> no printed accidental in 1-sharp (+1)
    const fSharp = spellNoteInMeasure(edoPitch(12, 6), 'sagittal-13lim', 'C', 1, bar1);
    expect(fSharp.letter).toBe('F');
    expect(fSharp.octave).toBe(4);
    expect(fSharp.printedAccidental).toBeNull();

    // (b) Pure 5/4 -> E4 + \uE303
    const fiveFour = spellNoteInMeasure(
      monzoPitch({ '5': 1, '2': -2 }),
      'sagittal-13lim',
      'C',
      1,
      bar1
    );
    expect(fiveFour.letter).toBe('E');
    expect(fiveFour.octave).toBe(4);
    expect(fiveFour.printedAccidental).toBe('\uE303');

    // (c) Pure 7/4 -> B4 + \uE321
    const sevenFour = spellNoteInMeasure(
      monzoPitch({ '7': 1, '2': -2 }),
      'sagittal-13lim',
      'C',
      1,
      bar1
    );
    expect(sevenFour.letter).toBe('B');
    expect(sevenFour.octave).toBe(4);
    expect(sevenFour.printedAccidental).toBe('\uE321');

    // (d) 12-EDO F natural 4 -> F4 + natural (\uE261), suppressing a second F4 in same bar
    const fNat1 = spellNoteInMeasure(edoPitch(12, 5), 'sagittal-13lim', 'C', 1, bar1);
    expect(fNat1.letter).toBe('F');
    expect(fNat1.octave).toBe(4);
    expect(fNat1.printedAccidental).toBe(NATURAL_GLYPH);

    const fNat2 = spellNoteInMeasure(edoPitch(12, 5), 'sagittal-13lim', 'C', 1, bar1);
    expect(fNat2.printedAccidental).toBeNull();

    // Re-sharpening F#4 in the same bar prints the sharp accidental
    const fSharpLater = spellNoteInMeasure(edoPitch(12, 6), 'sagittal-13lim', 'C', 1, bar1);
    expect(fSharpLater.printedAccidental).toBe(SAGITTAL_SHARP_GLYPH);

    // Barline reset restores key-signature F#4 with no accidental and F natural prints natural again
    const bar2 = createBarAccidentalMemory();
    const fSharpBar2 = spellNoteInMeasure(edoPitch(12, 6), 'sagittal-13lim', 'C', 1, bar2);
    expect(fSharpBar2.printedAccidental).toBeNull();
    const fNatBar2 = spellNoteInMeasure(edoPitch(12, 5), 'sagittal-13lim', 'C', 1, bar2);
    expect(fNatBar2.printedAccidental).toBe(NATURAL_GLYPH);
  });

  it('S6: suppresses printed accidental on tied continuation across barline while updating bar memory', () => {
    const elevenEight = monzoPitch({ '11': 1, '2': -3 });
    const bar1 = createBarAccidentalMemory();
    const bar1Beat4 = spellNoteInMeasure(elevenEight, 'sagittal-13lim', 'C', 0, bar1, false);
    expect(bar1Beat4.letter).toBe('F');
    expect(bar1Beat4.octave).toBe(4);
    expect(bar1Beat4.printedAccidental).toBe('\uE30A');

    // Bar 2 beat 1: tied continuation suppresses accidental, updates bar2 memory
    const bar2 = createBarAccidentalMemory();
    const bar2Beat1 = spellNoteInMeasure(elevenEight, 'sagittal-13lim', 'C', 0, bar2, true);
    expect(bar2Beat1.letter).toBe('F');
    expect(bar2Beat1.octave).toBe(4);
    expect(bar2Beat1.printedAccidental).toBeNull();

    // Subsequent 11/8 on F4 in bar 2 inherits active bar2 memory (no accidental)
    const bar2Repeated = spellNoteInMeasure(elevenEight, 'sagittal-13lim', 'C', 0, bar2, false);
    expect(bar2Repeated.printedAccidental).toBeNull();

    // Subsequent F natural 4 in bar 2 cancels the active 11/8 accidental with natural
    const bar2Natural = spellNoteInMeasure(edoPitch(12, 5), 'sagittal-13lim', 'C', 0, bar2, false);
    expect(bar2Natural.printedAccidental).toBe(NATURAL_GLYPH);
  });

  it('supports default and sagittal-spartan notation systems with enharmonic key spelling', () => {
    const bar = createBarAccidentalMemory();
    // E major (+4: F#, C#, G#, D#): step 8 (G#/Ab) should spell as G# with no printed accidental
    const gSharp = spellNoteInMeasure(edoPitch(12, 8), 'default', 'C', 4, bar);
    expect(gSharp.letter).toBe('G');
    expect(gSharp.octave).toBe(4);
    expect(gSharp.printedAccidental).toBeNull();

    // Chromatic Bb4 in C major under 'default' uses standard flat glyph
    const barDefault = createBarAccidentalMemory();
    const bFlat = spellNoteInMeasure(edoPitch(12, 10), 'default', 'C', 0, barDefault);
    expect(bFlat.letter).toBe('B');
    expect(bFlat.printedAccidental).toBe(STANDARD_FLAT_GLYPH);

    const fSharp = spellNoteInMeasure(edoPitch(12, 6), 'default', 'C', 0, barDefault);
    expect(fSharp.letter).toBe('F');
    expect(fSharp.printedAccidental).toBe(STANDARD_SHARP_GLYPH);

    // Spartan spells 5/4 as E4 + \uE302/\uE303 (down)
    const barSpartan = createBarAccidentalMemory();
    const fiveFourSpartan = spellNoteInMeasure(
      monzoPitch({ '5': 1, '2': -2 }),
      'sagittal-spartan',
      'C',
      0,
      barSpartan
    );
    expect(fiveFourSpartan.letter).toBe('E');
    expect(fiveFourSpartan.printedAccidental).toBe('\uE303');
  });
});
