import { describe, expect, it } from 'vitest';
import {
  formatNotationPitch,
  formatNotationPitchClass,
  getNotationSystem,
  isNotationId,
  isNotationRoot,
  spellNotationPitch,
  spellSagittal13Pitch,
  spellSpartanPitch,
} from './notation';
import { centsPitch, edoPitch, monzoPitch } from './pitch';

describe('notation pipeline & Spartan / 13-limit Sagittal', () => {
  it('validates notation ids and roots, and defers default mode to callers', () => {
    expect(isNotationId('default')).toBe(true);
    expect(isNotationId('sagittal-spartan')).toBe(true);
    expect(isNotationId('sagittal-13lim')).toBe(true);
    expect(isNotationId('unknown')).toBe(false);

    expect(isNotationRoot('C')).toBe(true);
    expect(isNotationRoot('A')).toBe(true);
    expect(isNotationRoot('H')).toBe(false);

    expect(formatNotationPitch(monzoPitch({ 3: 1, 2: -1 }), 'default')).toBeNull();
    expect(formatNotationPitchClass(1, 31, 'default')).toBeNull();
  });

  it('formats JI monzos in Spartan Sagittal', () => {
    expect(formatNotationPitch(monzoPitch({}), 'sagittal-spartan')).toBe('C4');
    expect(formatNotationPitch(monzoPitch({ 2: 1 }), 'sagittal-spartan')).toBe('C5');
    expect(formatNotationPitch(monzoPitch({ 2: -1 }), 'sagittal-spartan')).toBe('C3');
    // 5/4 (~386.31c) -> E (407.82c) - 21.51c (5C down = \uE303)
    expect(formatNotationPitch(monzoPitch({ 5: 1, 2: -2 }), 'sagittal-spartan')).toBe('E\uE3034');
    // 6/5 (~315.64c) -> E (407.82c) - 92.18c (b5C-up = \uE315)
    expect(formatNotationPitch(monzoPitch({ 2: 1, 3: 1, 5: -1 }), 'sagittal-spartan')).toBe(
      'E\uE3154'
    );
    // 11/8 (~551.32c) -> F (498.04c) + 53.27c (11M up = \uE30A)
    expect(formatNotationPitch(monzoPitch({ 11: 1, 2: -3 }), 'sagittal-spartan')).toBe('F\uE30A4');
  });

  it('formats 13-limit JI monzos with exact prime-factorized spelling', () => {
    expect(formatNotationPitch(monzoPitch({}), 'sagittal-13lim', 'C')).toBe('C4');
    expect(formatNotationPitch(monzoPitch({ 3: 1, 2: -1 }), 'sagittal-13lim', 'C')).toBe('G4');
    expect(formatNotationPitch(monzoPitch({ 5: 1, 2: -2 }), 'sagittal-13lim', 'C')).toBe(
      'E\uE3034'
    );
    expect(formatNotationPitch(monzoPitch({ 2: 1, 3: 1, 5: -1 }), 'sagittal-13lim', 'C')).toBe(
      'E\uE3154'
    );
    expect(formatNotationPitch(monzoPitch({ 7: 1, 2: -2 }), 'sagittal-13lim', 'C')).toBe(
      'B\uE3214'
    );
    expect(formatNotationPitch(monzoPitch({ 11: 1, 2: -3 }), 'sagittal-13lim', 'C')).toBe(
      'F\uE30A4'
    );
    expect(formatNotationPitch(monzoPitch({ 13: 1, 2: -3 }), 'sagittal-13lim', 'C')).toBe(
      'A\uE30F4'
    );
    expect(formatNotationPitch(monzoPitch({ 3: 1, 5: 1, 2: -3 }), 'sagittal-13lim', 'C')).toBe(
      'B\uE3034'
    );
    expect(formatNotationPitch(monzoPitch({ 7: 1, 5: -1 }), 'sagittal-13lim', 'C')).toBe(
      'G\uE31D4'
    );
  });

  it('supports display-time reference roots (A, D, etc.) across JI and 12-EDO', () => {
    // 1/1 = A4
    expect(formatNotationPitch(monzoPitch({}), 'sagittal-13lim', 'A')).toBe('A4');
    expect(formatNotationPitch(monzoPitch({ 3: 1, 2: -1 }), 'sagittal-13lim', 'A')).toBe('E5');
    expect(formatNotationPitch(monzoPitch({ 2: 2, 3: -1 }), 'sagittal-13lim', 'A')).toBe('D5');
    expect(formatNotationPitch(monzoPitch({ 5: 1, 2: -2 }), 'sagittal-13lim', 'A')).toBe(
      'C\uE3145'
    );
    expect(formatNotationPitch(monzoPitch({ 7: 1, 2: -2 }), 'sagittal-13lim', 'A')).toBe(
      'G\uE3055'
    );

    // 1/1 = D4
    expect(formatNotationPitch(monzoPitch({}), 'sagittal-13lim', 'D')).toBe('D4');
    expect(formatNotationPitch(monzoPitch({ 3: 1, 2: -1 }), 'sagittal-13lim', 'D')).toBe('A4');
    expect(formatNotationPitch(monzoPitch({ 5: 1, 2: -2 }), 'sagittal-13lim', 'D')).toBe(
      'F\uE3144'
    );
    expect(formatNotationPitch(monzoPitch({ 7: 1, 2: -2 }), 'sagittal-13lim', 'D')).toBe(
      'C\uE3055'
    );

    // 12-EDO with root D
    expect(formatNotationPitch(edoPitch(12, 0), 'sagittal-13lim', 'D')).toBe('D4');
    expect(formatNotationPitch(edoPitch(12, 2), 'sagittal-13lim', 'D')).toBe('E4');
  });

  it('formats 12-EDO cleanly and distinguishes non-12 EDO steps', () => {
    expect(formatNotationPitch(edoPitch(12, 0), 'sagittal-spartan')).toBe('C4');
    expect(formatNotationPitch(edoPitch(12, 1), 'sagittal-spartan')).toBe('C\uE3184');
    expect(formatNotationPitch(edoPitch(12, 3), 'sagittal-spartan')).toBe('E\uE3194');
    expect(formatNotationPitchClass(1, 12, 'sagittal-spartan')).toBe('C\uE318');

    const edo31 = [0, 1, 2, 3, 4, 5].map((step) =>
      formatNotationPitch(edoPitch(31, step), 'sagittal-spartan')
    );
    expect(new Set(edo31).size).toBe(6);
    expect(edo31[0]).toBe('C4');

    // 22-EDO step 7 (~381.82c) -> E (407.82c) - 26.00c (7C down = \uE305)
    expect(formatNotationPitch(edoPitch(22, 7), 'sagittal-spartan')).toBe('E\uE3054');
    // 53-EDO step 1 (~22.64c) -> C + 22.64c (5C up = \uE302)
    expect(formatNotationPitch(edoPitch(53, 1), 'sagittal-spartan')).toBe('C\uE3024');
  });

  it('wraps octaves cleanly across the B/C boundary', () => {
    // -20c from C4 should spell as C4 lowered by 5C (\uE303), not B3 raised
    expect(formatNotationPitch(centsPitch(-20), 'sagittal-spartan')).toBe('C\uE3034');
  });

  it('produces structured SpelledPitch matching formatted strings across systems and pitches', () => {
    const samples = [
      edoPitch(12, 0),
      edoPitch(12, 6),
      edoPitch(12, -1),
      edoPitch(19, 3),
      edoPitch(19, 11),
      edoPitch(31, 5),
      edoPitch(31, 18),
      monzoPitch({ 5: 1, 2: -2 }),
      monzoPitch({ 7: 1, 2: -2 }),
      monzoPitch({ 11: 1, 2: -3 }),
      monzoPitch({ 13: 1, 2: -3 }),
      centsPitch(-20),
      centsPitch(350),
    ];

    for (const root of ['C', 'D', 'A'] as const) {
      for (const pitch of samples) {
        const spartan = spellNotationPitch(pitch, 'sagittal-spartan', root);
        const directSpartan = spellSpartanPitch(pitch, root);
        expect(spartan).toEqual(directSpartan);
        expect(spartan).toEqual(getNotationSystem('sagittal-spartan').spellPitch(pitch, root));
        expect(`${directSpartan.letter}${directSpartan.glyph}${directSpartan.octave}`).toBe(
          formatNotationPitch(pitch, 'sagittal-spartan', root)
        );

        const sag13 = spellNotationPitch(pitch, 'sagittal-13lim', root);
        const directSag13 = spellSagittal13Pitch(pitch, root);
        expect(sag13).toEqual(directSag13);
        expect(sag13).toEqual(getNotationSystem('sagittal-13lim').spellPitch(pitch, root));
        expect(`${directSag13.letter}${directSag13.glyph}${directSag13.octave}`).toBe(
          formatNotationPitch(pitch, 'sagittal-13lim', root)
        );

        expect(spellNotationPitch(pitch, 'default', root)).toBeNull();
        expect(getNotationSystem('default').spellPitch(pitch, root)).toBeNull();
      }
    }
  });

  it('returns exact Scenario S5 structured fields under sagittal-13lim and non-C roots', () => {
    const fSharp4 = spellNotationPitch(edoPitch(12, 6), 'sagittal-13lim', 'C');
    expect(fSharp4).toEqual({
      letter: 'F',
      glyph: '\uE318',
      octave: 4,
      deltaCents: 100,
      edo12Alteration: 1,
    });

    const ji54 = spellNotationPitch(monzoPitch({ 5: 1, 2: -2 }), 'sagittal-13lim', 'C');
    expect(ji54).toMatchObject({
      letter: 'E',
      glyph: '\uE303',
      octave: 4,
      edo12Alteration: null,
    });
    expect(ji54?.deltaCents).toBeCloseTo(1200 * Math.log2(5 / 4) - 1200 * Math.log2(81 / 64), 6);

    const ji74 = spellNotationPitch(monzoPitch({ 7: 1, 2: -2 }), 'sagittal-13lim', 'C');
    expect(ji74).toMatchObject({
      letter: 'B',
      glyph: '\uE321',
      octave: 4,
      edo12Alteration: null,
    });
    expect(ji74?.deltaCents).toBeCloseTo(1200 * Math.log2(7 / 4) - 1200 * Math.log2(243 / 128), 6);

    const fNatural4 = spellNotationPitch(edoPitch(12, 5), 'sagittal-13lim', 'C');
    expect(fNatural4).toEqual({
      letter: 'F',
      glyph: '',
      octave: 4,
      deltaCents: 0,
      edo12Alteration: 0,
    });

    // Non-C root shifts: 12-EDO step 3 over D -> F natural 4; 5/4 over A -> C#5-down (\uE314)
    expect(spellNotationPitch(edoPitch(12, 3), 'sagittal-13lim', 'D')).toEqual({
      letter: 'F',
      glyph: '',
      octave: 4,
      deltaCents: 0,
      edo12Alteration: 0,
    });
    expect(spellNotationPitch(edoPitch(12, 1), 'sagittal-13lim', 'D')).toEqual({
      letter: 'E',
      glyph: '\uE319',
      octave: 4,
      deltaCents: -100,
      edo12Alteration: -1,
    });
    expect(spellNotationPitch(monzoPitch({ 5: 1, 2: -2 }), 'sagittal-13lim', 'A')).toMatchObject({
      letter: 'C',
      glyph: '\uE314',
      octave: 5,
      edo12Alteration: null,
    });
  });

  it('handles fractional 12-EDO steps, >13-limit and >175c monzo fallbacks, and deep negative octaves', () => {
    const frac12 = spellNotationPitch(edoPitch(12, 1.5), 'sagittal-13lim', 'C');
    expect(frac12).not.toBeNull();
    expect(frac12?.edo12Alteration).toBeNull();
    expect(formatNotationPitch(edoPitch(12, 1.5), 'sagittal-13lim', 'C')).toBe(
      `${frac12?.letter}${frac12?.glyph}${frac12?.octave}`
    );

    const prime17 = spellNotationPitch(monzoPitch({ 17: 1, 2: -4 }), 'sagittal-13lim', 'C');
    expect(prime17).not.toBeNull();
    expect(prime17?.edo12Alteration).toBeNull();
    expect(formatNotationPitch(monzoPitch({ 17: 1, 2: -4 }), 'sagittal-13lim', 'C')).toBe(
      `${prime17?.letter}${prime17?.glyph}${prime17?.octave}`
    );

    // 5^10 / 2^23 (~263.1c): spellMonzo13 exceeds |175c| and falls back to spellCents
    const wideDelta = spellNotationPitch(monzoPitch({ 5: 10, 2: -23 }), 'sagittal-13lim', 'C');
    expect(wideDelta).not.toBeNull();
    expect(wideDelta?.edo12Alteration).toBeNull();
    expect(Math.abs(wideDelta?.deltaCents ?? 999)).toBeLessThan(120);

    expect(spellNotationPitch(edoPitch(12, -60), 'sagittal-13lim', 'C')).toEqual({
      letter: 'C',
      glyph: '',
      octave: -1,
      deltaCents: 0,
      edo12Alteration: 0,
    });
  });
});
