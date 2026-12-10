import { describe, expect, it } from 'vitest';
import { centsPitch, edoPitch, monzoPitch } from '../../../lib/pitch-output/pitch';
import type { MusicalPerformancePlan, SecondsPerformancePlan } from '../audio/types';
import { matchSoundingRingIndices } from '../components/pitchSetRingModel';
import { musicalDuration, musicalPosition } from '../musicalTime';
import { MIN_SOUNDING_VISUAL_GATE_QUARTERS, soundingCentsAtQuarter } from './soundingPitches';

function makeMusicalPlan(events: MusicalPerformancePlan['events']): MusicalPerformancePlan {
  return {
    id: 'plan-1',
    sourceId: 'scene-1',
    warnings: [],
    timebase: {
      kind: 'musical',
      timeline: {
        id: 'tl-1',
        tempoMap: [{ at: musicalPosition(0), bpm: 120 }],
        meterMap: [{ atBar: 1, numerator: 4, denominator: 4 }],
        displayTick: musicalDuration(1, 4),
      },
    },
    duration: musicalDuration(4),
    events,
  };
}

function makeEvent(
  id: string,
  atNum: number,
  atDen: number,
  durNum: number,
  durDen: number,
  pitch: MusicalPerformancePlan['events'][number]['pitch'],
  detuneCents?: number
): MusicalPerformancePlan['events'][number] {
  return {
    id,
    pitch,
    velocity: 0.8,
    instrumentId: 'preview.sine',
    busId: 'track-1',
    provenance: [],
    at: musicalPosition(atNum, atDen),
    duration: musicalDuration(durNum, durDen),
    ...(detuneCents !== undefined ? { expression: { detuneCents } } : {}),
  };
}

describe('soundingCentsAtQuarter', () => {
  it('returns empty for null, undefined, non-musical plans, or non-finite playhead', () => {
    expect(soundingCentsAtQuarter(null, 0)).toEqual([]);
    expect(soundingCentsAtQuarter(undefined, 0)).toEqual([]);

    const secondsPlan: SecondsPerformancePlan = {
      id: 'sec-1',
      sourceId: 'src-1',
      warnings: [],
      timebase: { kind: 'seconds' },
      durationSeconds: 2,
      events: [],
    };
    expect(soundingCentsAtQuarter(secondsPlan, 0)).toEqual([]);
    expect(soundingCentsAtQuarter(makeMusicalPlan([]), Number.NaN)).toEqual([]);
  });

  it('extracts active JI, EDO, and detuned pitches wrapped into [0, periodCents), sorted and deduped', () => {
    const plan = makeMusicalPlan([
      // 3/2 one octave above (1901.955c -> 702.0c)
      makeEvent('e1', 0, 1, 1, 1, monzoPitch({ 3: 1 })),
      // 5/4 (386.31c -> 386.3c)
      makeEvent('e2', 0, 1, 1, 2, monzoPitch({ 2: -2, 5: 1 })),
      // 1/1 duplicate in lower octave (0c)
      makeEvent('e3', 0, 1, 1, 1, edoPitch(12, -12)),
      // 1/1 in C4 (0c)
      makeEvent('e4', 0, 1, 1, 1, edoPitch(12, 0)),
      // Detuned cents pitch: 400 - 13.7 = 386.3 (same quantized bucket as 5/4)
      makeEvent('e5', 0, 1, 1, 2, centsPitch(400), -13.686),
      // Negative cents pitch wrapped: -200c -> 1000c
      makeEvent('e6', 1, 1, 1, 1, centsPitch(-200)),
    ]);

    expect(soundingCentsAtQuarter(plan, 0)).toEqual([0, 386.3, 702]);
    // At 0.5, e2 (dur 0.5) has ended because interval is [atQ, atQ + durQ)
    expect(soundingCentsAtQuarter(plan, 0.5)).toEqual([0, 702]);
    // At 1.0, only e6 is active
    expect(soundingCentsAtQuarter(plan, 1.0)).toEqual([1000]);
  });

  it('enforces minimum visual gate for very short staccato hits and supports custom periods', () => {
    const plan = makeMusicalPlan([
      makeEvent('staccato', 2, 1, 1, 100, edoPitch(12, 7)), // durQ = 0.01 < 0.05
      makeEvent('tritave', 0, 1, 1, 1, monzoPitch({ 3: 1 })), // ~1901.955c
    ]);

    expect(MIN_SOUNDING_VISUAL_GATE_QUARTERS).toBe(0.05);
    expect(soundingCentsAtQuarter(plan, 2.04)).toEqual([700]);
    expect(soundingCentsAtQuarter(plan, 2.05)).toEqual([]);
    // On a tritave period (1901.955c), 3/2 (1901.955c) wraps to 0c
    expect(soundingCentsAtQuarter(plan, 0.5, 1200 * Math.log2(3))).toEqual([0]);
  });

  it('skips unpitched click and percussion placeholder instruments', () => {
    const plan = makeMusicalPlan([
      { ...makeEvent('drum', 0, 1, 1, 1, edoPitch(12, 0)), instrumentId: 'sound.drum' },
      { ...makeEvent('click', 0, 1, 1, 1, edoPitch(12, 7)), instrumentId: 'preview.click' },
      { ...makeEvent('pitched', 0, 1, 1, 1, edoPitch(12, 4)), instrumentId: 'gm.piano' },
    ]);
    expect(soundingCentsAtQuarter(plan, 0.25)).toEqual([400]);
  });
});

describe('matchSoundingRingIndices', () => {
  it('matches sounding cents within tolerance and puts unmatched pitches into ghosts', () => {
    const notes = [{ cents: 0 }, { cents: 386.31 }, { cents: 701.96 }, { cents: 1000 }];
    const matched = matchSoundingRingIndices(notes, [1197, 386.3, 550, 700, 1750]);
    expect(Array.from(matched.sounding).sort((a, b) => a - b)).toEqual([0, 1, 2]);
    expect(matched.ghosts).toEqual([550]);
  });

  it('returns empty sounding set and all ghosts when notes list is empty', () => {
    const matched = matchSoundingRingIndices([], [0, 386.3, 1200]);
    expect(matched.sounding.size).toBe(0);
    expect(matched.ghosts).toHaveLength(2);
    expect(matched.ghosts[0]).toBe(0);
    expect(matched.ghosts[1]).toBeCloseTo(386.3, 5);
  });
});
