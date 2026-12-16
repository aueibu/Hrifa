import { describe, expect, it } from 'vitest';
import { cellFromIntegers, createCell, createStarterInventory } from './spectralCore';
import { growSquare } from './square';
import {
  LANDING_TOLERANCE_CENTS,
  effectiveDroneHz,
  familyOf,
  lightSquare,
  makeWorkingToHz,
  rhythmAlignment,
  scoreArrivalTones,
  scoreTargetToneSet,
  suggestLines,
} from './suggest';
import {
  DRONE_TOLERANCE_CENTS,
  LANDING_WINDOW_CENTS,
  MAX_CONJUGATE_ATTACKS,
  PIVOT_TOLERANCE_CENTS,
  WIDE_MOTION_CENTS,
  WORLD_SIZE_CAP,
  type ChamberState,
} from './types';

describe('suggest', () => {
  it('exports exact named listening threshold constants', () => {
    expect(PIVOT_TOLERANCE_CENTS).toBe(18);
    expect(DRONE_TOLERANCE_CENTS).toBe(20);
    expect(LANDING_WINDOW_CENTS).toBe(35);
    expect(LANDING_TOLERANCE_CENTS).toBe(35);
    expect(WIDE_MOTION_CENTS).toBe(240);
    expect(MAX_CONJUGATE_ATTACKS).toBe(32);
    expect(WORLD_SIZE_CAP).toBe(2000);
  });

  // verify_onfinthes #4 (Light, Suggestions, Temperature curve, prevTrioKey skip, Family)
  it('reproduces exact One Round Light vectors, Suggestions, Temperature curve & Family', () => {
    const inv = createStarterInventory();
    const cell = inv[0]; // 4:5:7 metallic/harmonic/harmonic, 220 Hz, steady 4-attack pulse [1,1,1,1]
    const chamber: ChamberState = {
      droneHz: 220,
      droneRatio: { num: 1, den: 1 },
      temperature: 0,
      luminosity: 0.7,
      pulsePerBar: 2,
    };
    const sq = growSquare([4, 5, 7]);
    const light = lightSquare(cell, chamber, sq);

    const order = [19, 16, 13, 17, 11, 20];
    const mTimbre = light.mothers.find((m) => m.id === 'timbre')?.values ?? {};
    const mDrone = light.mothers.find((m) => m.id === 'drone')?.values ?? {};
    const mRhythm = light.mothers.find((m) => m.id === 'rhythm')?.values ?? {};

    const expectVec = (actual: number[], expected: number[]) => {
      actual.forEach((v, i) => {
        expect(Math.abs(v - expected[i])).toBeLessThanOrEqual(0.03);
      });
    };

    expectVec(
      order.map((n) => mTimbre[n]),
      [1, 0.64, 0.53, 0.03, 0, 0.29]
    );
    expectVec(
      order.map((n) => mDrone[n]),
      [0.19, 1, 0, 0, 0, 0]
    );
    expectVec(
      order.map((n) => mRhythm[n]),
      [0.54, 0, 1, 0.25, 0.94, 0.61]
    );

    // Suggestions
    expect(suggestLines(light.light, light.light, sq).targetNum).toBe(19);

    // All harmonic -> 16
    const cellHarm = createCell({
      ...cell,
      voices: cell.voices.map((v) => ({ ...v, spectrumId: 'harmonic' })),
    });
    const lHarm = lightSquare(cellHarm, chamber, sq).light;
    expect(suggestLines(lHarm, lHarm, sq).targetNum).toBe(16);

    // Temperature curve: 0 -> 19, 0.2 -> 16, 0.5 -> 13, 1.0 -> 13
    const l02 = lightSquare(cell, { ...chamber, temperature: 0.2 }, sq).light;
    const l05 = lightSquare(cell, { ...chamber, temperature: 0.5 }, sq).light;
    const l10 = lightSquare(cell, { ...chamber, temperature: 1.0 }, sq).light;
    expect(suggestLines(l02, l02, sq).targetNum).toBe(16);
    expect(suggestLines(l05, l05, sq).targetNum).toBe(13);
    expect(suggestLines(l10, l10, sq).targetNum).toBe(13);

    // Family: Agreed -> 19, Contested -> 16
    const fam = familyOf(light, sq);
    expect(fam.available).toBe(true);
    expect(fam.agreed?.suggestion.targetNum).toBe(19);
    expect(fam.contested?.suggestion.targetNum).toBe(16);

    // Stepping to 12:17:19 with prevTrioKey '12:15:21' avoids backtracking to 12:15:21
    const nextCell = cellFromIntegers([12, 17, 19], { rootHz: 220, preserveWorking: true });
    const nextSq = growSquare([12, 17, 19]);
    const nextLight = lightSquare(nextCell, chamber, nextSq);
    const nextSug = suggestLines(nextLight.light, nextLight.light, nextSq, '12:15:21');
    expect(nextSug.lines.some((ln) => ln.sortedNums.join(':') === '12:15:21')).toBe(false);
  });

  // verify_onfinthes #5
  it('ensures no source is silenced at Temperature = 1', () => {
    const inv = createStarterInventory();
    const cell = inv[0];
    const sq = growSquare([4, 5, 7]);
    const baseCh: ChamberState = {
      droneHz: 130,
      droneRatio: { num: 1, den: 1 },
      temperature: 1.0,
      luminosity: 0.5,
      pulsePerBar: 4,
    };
    const lBase = lightSquare(cell, baseCh, sq).light;
    const diffVec = (a: Record<number, number>, b: Record<number, number>) =>
      Object.keys(a).some((k) => {
        const key = Number(k);
        return Math.abs((a[key] || 0) - (b[key] || 0)) > 1e-4;
      });

    const cellWood = createCell({
      ...cell,
      voices: cell.voices.map((v) => ({ ...v, spectrumId: 'wood' })),
    });
    expect(diffVec(lBase, lightSquare(cellWood, baseCh, sq).light)).toBe(true);
    expect(diffVec(lBase, lightSquare(cell, { ...baseCh, droneHz: 155 }, sq).light)).toBe(true);
    const cellRhy = createCell({ ...cell, pulse: [3, 1, 2] });
    expect(diffVec(lBase, lightSquare(cellRhy, baseCh, sq).light)).toBe(true);
    expect(diffVec(lBase, lightSquare(cell, { ...baseCh, pulsePerBar: 7 }, sq).light)).toBe(true);
  });

  // verify_onfinthes #12
  it('passes 700-trial seeded random sensitivity check with balanced sources', () => {
    let seed = 424242;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
    const pickOther = <T>(a: readonly T[], cur: T): T => {
      let x = pick(a);
      while (x === cur && a.length > 1) {
        x = pick(a);
      }
      return x;
    };

    const specs = ['harmonic', 'wood', 'metallic', 'pure'] as const;
    const pulses = [
      [1, 1, 1, 1],
      [2, 1, 1, 2],
      [3, 1, 2, 2, 1, 3],
      [2, 2, 1, 2, 1],
      [3, 2, 1, 2],
      [1, 2, 1, 3, 1],
    ];
    const trios = [
      [4, 5, 7],
      [6, 7, 11],
      [5, 7, 9],
      [8, 11, 13],
      [4, 5, 6],
      [5, 6, 8],
      [7, 8, 10],
    ];
    const temps = [0, 0.35, 0.7, 1.0];
    const lums = [0, 0.35, 0.7, 1.0];
    const roomPulses = [1, 2, 3, 4, 5, 6, 7, 8];

    const N = 700;
    let chTimbre = 0;
    let chDrone = 0;
    let chRhythm = 0;
    let chLum = 0;
    let chTemp = 0;
    let chRoom = 0;

    for (let i = 0; i < N; i++) {
      const trio = pick(trios);
      const sq = growSquare(trio);
      const sp: [(typeof specs)[number], (typeof specs)[number], (typeof specs)[number]] = [
        pick(specs),
        pick(specs),
        pick(specs),
      ];
      const pu = pick(pulses);
      const ch: ChamberState = {
        droneHz: 90 + rnd() * 160,
        droneRatio: { num: 1, den: 1 },
        temperature: pick(temps),
        luminosity: pick(lums),
        pulsePerBar: pick(roomPulses),
      };
      const cell = cellFromIntegers(trio, { spectra: sp, pulse: pu, rootHz: 220 });
      const lObj = lightSquare(cell, ch, sq);
      const baseTop = suggestLines(lObj.light, lObj.light, sq).targetNum;

      const topOf = (c: typeof cell, chObj: ChamberState) => {
        const l = lightSquare(c, chObj, sq).light;
        return suggestLines(l, l, sq).targetNum;
      };

      const c2 = cellFromIntegers(trio, {
        spectra: [pickOther(specs, sp[0]), sp[1], sp[2]],
        pulse: pu,
        rootHz: 220,
      });
      if (topOf(c2, ch) !== baseTop) {
        chTimbre++;
      }
      if (topOf(cell, { ...ch, droneHz: 90 + rnd() * 160 }) !== baseTop) {
        chDrone++;
      }
      const c3 = cellFromIntegers(trio, {
        spectra: sp,
        pulse: pickOther(pulses, pu),
        rootHz: 220,
      });
      if (topOf(c3, ch) !== baseTop) {
        chRhythm++;
      }
      if (topOf(cell, { ...ch, luminosity: pickOther(lums, ch.luminosity) }) !== baseTop) {
        chLum++;
      }
      if (topOf(cell, { ...ch, temperature: pickOther(temps, ch.temperature) }) !== baseTop) {
        chTemp++;
      }
      if (topOf(cell, { ...ch, pulsePerBar: pickOther(roomPulses, ch.pulsePerBar) }) !== baseTop) {
        chRoom++;
      }
    }

    const rates = {
      timbre: Math.round((chTimbre / N) * 100),
      drone: Math.round((chDrone / N) * 100),
      rhythm: Math.round((chRhythm / N) * 100),
      roomPulse: Math.round((chRoom / N) * 100),
      luminosity: Math.round((chLum / N) * 100),
      temperature: Math.round((chTemp / N) * 100),
    };

    expect(rates.timbre).toBeGreaterThanOrEqual(15);
    expect(rates.drone).toBeGreaterThanOrEqual(15);
    expect(rates.rhythm).toBeGreaterThanOrEqual(15);
    expect(rates.roomPulse).toBeGreaterThanOrEqual(15);
    expect(rates.luminosity).toBeGreaterThanOrEqual(15);
    expect(rates.temperature).toBeGreaterThanOrEqual(15);
    expect(rates.drone).toBeLessThanOrEqual(60);
    expect(rates.timbre).toBeLessThanOrEqual(60);
  });

  it('supports makeWorkingToHz, rhythmAlignment, and scoreArrivalTones / scoreTargetToneSet', () => {
    const cellO = cellFromIntegers([4, 5, 7], { rootHz: 220 });
    const sqO = growSquare([4, 5, 7]);
    const fnO = makeWorkingToHz(cellO, sqO, [0, 1, 2]);
    expect(fnO(12)).toBeCloseTo(220, 6);
    expect(fnO(15)).toBeCloseTo(275, 6);

    const cellU = cellFromIntegers([4, 5, 7], { polarity: 'utonal', anchorDen: 4, rootHz: 220 });
    const sqU = growSquare([4, 5, 7], 2, 'utonal');
    const fnU = makeWorkingToHz(cellU, sqU, [0, 1, 2]);
    expect(fnU(12)).toBeCloseTo(220, 6);
    expect(fnU(15)).toBeCloseTo((220 * 12) / 15, 6);

    expect(rhythmAlignment([0, 12, 24, 36], 12)).toBeCloseTo(1, 6);
    expect(rhythmAlignment([], 12)).toBe(0);

    const ch: ChamberState = { droneHz: 220, temperature: 0, luminosity: 0.7, pulsePerBar: 2 };
    const s1 = scoreArrivalTones([220, 330], cellO, ch);
    const s2 = scoreTargetToneSet([220, 330], cellO, ch, sqO);
    expect(s1).toEqual(s2);
    expect(s1.score).toBeGreaterThan(0);
  });

  it('applies droneRatio in effectiveDroneHz, lightSquare, and scoreArrivalTones, keeps makeWorkingToHz octave-independent, and uses real source partials in scoreArrivalTones', () => {
    expect(
      effectiveDroneHz(
        {
          droneHz: 220,
          droneRatio: { num: 3, den: 2 },
          temperature: 0,
          luminosity: 0.7,
          pulsePerBar: 2,
        },
        220
      )
    ).toBeCloseTo(330, 6);
    expect(
      effectiveDroneHz(
        {
          droneHz: 220,
          droneRatio: { num: 0, den: 2 },
          temperature: 0,
          luminosity: 0.7,
          pulsePerBar: 2,
        },
        220
      )
    ).toBeCloseTo(220, 6);

    const cell = createStarterInventory()[0];
    const sq = growSquare([4, 5, 7]);
    const chRatio: ChamberState = {
      droneHz: 220,
      droneRatio: { num: 3, den: 2 },
      temperature: 0.25,
      luminosity: 0.7,
      pulsePerBar: 2,
    };
    const chScaled: ChamberState = {
      droneHz: 330,
      droneRatio: { num: 1, den: 1 },
      temperature: 0.25,
      luminosity: 0.7,
      pulsePerBar: 2,
    };
    expect(lightSquare(cell, chRatio, sq).light).toEqual(lightSquare(cell, chScaled, sq).light);
    expect(scoreArrivalTones([330, 495], cell, chRatio)).toEqual(
      scoreArrivalTones([330, 495], cell, chScaled)
    );

    // Octave-independent makeWorkingToHz
    const openCell = cellFromIntegers([4, 5, 7], { octaves: [1, 0, -1], rootHz: 220 });
    const openFn = makeWorkingToHz(openCell, sq, [0, 1, 2]);
    expect(openFn(12)).toBeCloseTo(220, 6);
    expect(openFn(15)).toBeCloseTo(275, 6);
    expect(openFn(21)).toBeCloseTo(385, 6);

    // Material-aware scoreArrivalTones (metallic vs pure source partials at T=0.8)
    const pureSrc = cellFromIntegers([4, 5, 7], { spectra: ['pure', 'pure', 'pure'], rootHz: 220 });
    const metalSrc = cellFromIntegers([4, 5, 7], {
      spectra: ['metallic', 'metallic', 'metallic'],
      rootHz: 220,
    });
    const hotCh: ChamberState = { droneHz: 220, temperature: 0.8, luminosity: 0.7, pulsePerBar: 2 };
    expect(scoreArrivalTones([235, 350], metalSrc, hotCh).score).not.toBe(
      scoreArrivalTones([235, 350], pureSrc, hotCh).score
    );
  });
});
