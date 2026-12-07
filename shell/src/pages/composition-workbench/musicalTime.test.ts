import {
  addDuration,
  defaultMusicalTimeline,
  formatBarBeatTickPercent,
  musicalDuration,
  musicalPosition,
  musicalPositionToSeconds,
  musicalPositionToTicks,
  pulsesToMusicalDuration,
  rational,
} from './musicalTime';

describe('exact musical time', () => {
  it('normalizes rational values and maps integer pulses without floating-point drift', () => {
    expect(rational(6, -8)).toEqual({ numerator: -3, denominator: 4 });
    expect(pulsesToMusicalDuration(7, musicalDuration(1, 4))).toEqual(musicalDuration(7, 4));
    expect(addDuration(musicalPosition(1, 3), musicalDuration(1, 6))).toEqual(
      musicalPosition(1, 2)
    );
  });

  it('formats Bitwig-style bar, beat, tick, and sub-tick positions', () => {
    expect(formatBarBeatTickPercent(musicalPosition(23, 8), defaultMusicalTimeline)).toBe(
      '1.3.4.50'
    );
  });

  it('respects meter changes at bar boundaries', () => {
    const timeline = {
      ...defaultMusicalTimeline,
      meterMap: [
        { atBar: 1, numerator: 4, denominator: 4 },
        { atBar: 3, numerator: 3, denominator: 4 },
      ],
    };
    expect(formatBarBeatTickPercent(musicalPosition(9), timeline)).toBe('3.2.1.00');
  });

  it('converts exact positions through step tempo changes only at render time', () => {
    const tempoMap = [
      { at: musicalPosition(0), bpm: 120 },
      { at: musicalPosition(2), bpm: 60 },
    ];
    expect(musicalPositionToSeconds(musicalPosition(4), tempoMap)).toBe(3);
    expect(musicalPositionToTicks(musicalPosition(23, 8), 960)).toBe(2760);
  });
});
