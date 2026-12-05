import { describe, expect, it } from 'vitest';
import { pitchFromMidicents } from '../../../lib/pitch-output/pitch';
import type { MusicalPerformanceEvent } from '../audio/types';
import { rational } from '../musicalTime';
import {
  BAR_HEIGHT_PX,
  PADDING,
  PREVIEW_HEIGHT,
  PREVIEW_VELOCITY_OPACITIES,
  groupEventsByObject,
  previewSegments,
  segmentsToLayers,
  segmentsToPath,
  toPreviewNotes,
  velocityOpacityBucket,
  type PreviewNote,
} from './arrangerPreview';

const PX = 48;
const note = (
  start: number,
  end: number,
  midicents: number,
  unpitched = false,
  velocity?: number
): PreviewNote => ({
  start,
  end,
  midicents,
  unpitched,
  ...(velocity !== undefined ? { velocity } : {}),
});

function event(
  objectId: string,
  at: [number, number],
  length: [number, number],
  pitch: number,
  instrumentId: MusicalPerformanceEvent['instrumentId'] = 'preview.triangle',
  velocity = 1
): MusicalPerformanceEvent {
  return {
    id: `${objectId}:e`,
    at: { quarterNotes: rational(...at) },
    duration: { quarterNotes: rational(...length) },
    pitch: pitchFromMidicents(pitch),
    velocity,
    instrumentId,
    busId: 'preview',
    provenance: [
      { sourceNodeInstance: objectId, sourceItemIds: [], transformation: 'scene-object' },
    ] as MusicalPerformanceEvent['provenance'],
  };
}

describe('previewSegments', () => {
  it('scales y to the block own pitch range: highest at the top, lowest at the bottom', () => {
    const segments = previewSegments([note(0, 1, 6000), note(1, 2, 7200)], 4, PX);
    expect(segments[1].y).toBeLessThan(segments[0].y);
    expect(segments[1].y).toBeCloseTo(PADDING);
    expect(segments[0].y).toBeCloseTo(PREVIEW_HEIGHT - PADDING);
    expect(segments[0].x).toBe(0);
    expect(segments[0].width).toBe(PX);
    expect(segments[1].x).toBe(PX);
  });

  it('puts a single pitch in the middle', () => {
    const [seg] = previewSegments([note(0, 1, 6000)], 4, PX);
    expect(seg.y).toBeCloseTo(PREVIEW_HEIGHT / 2);
  });

  it('does not stretch a narrow range to the full height', () => {
    const segments = previewSegments([note(0, 1, 6000), note(1, 2, 6100)], 4, PX);
    expect(segments[0].y - segments[1].y).toBeLessThan((PREVIEW_HEIGHT - 2 * PADDING) / 2);
  });

  it('places fractional midicents of a non-12-EDO set between their neighbors', () => {
    const segments = previewSegments(
      [note(0, 1, 6000), note(1, 2, 6342.857), note(2, 3, 6685.714)],
      4,
      PX
    );
    expect(segments[1].y).toBeGreaterThan(segments[2].y);
    expect(segments[1].y).toBeLessThan(segments[0].y);
    expect((segments[0].y + segments[2].y) / 2).toBeCloseTo(segments[1].y, 5);
  });

  it('clips a note at the block edge and drops one outside it', () => {
    const segments = previewSegments(
      [note(3.5, 5, 6000), note(4, 5, 6000), note(-2, -1, 6000)],
      4,
      PX
    );
    expect(segments).toHaveLength(1);
    expect(segments[0].x).toBe(3.5 * PX);
    expect(segments[0].width).toBe(0.5 * PX);
  });

  it('draws every repeat of a loop', () => {
    const notes = [0, 2, 4, 6].map((start) => note(start, start + 1, 6000));
    const segments = previewSegments(notes, 8, PX);
    expect(segments.map((s) => s.x)).toEqual([0, 2 * PX, 4 * PX, 6 * PX]);
  });

  it('draws unpitched notes as full-height vertical ticks and keeps them out of the pitch range', () => {
    const segments = previewSegments([note(0, 0.1, 6000, true), note(1, 2, 6000)], 4, PX);
    expect(segments[0]).toMatchObject({ y: 0, height: PREVIEW_HEIGHT, width: 0, unpitched: true });
    expect(segments[1].y).toBeCloseTo(PREVIEW_HEIGHT / 2);
  });

  it('draws nothing for no notes', () => {
    expect(previewSegments([], 4, PX)).toEqual([]);
    expect(segmentsToPath([])).toBe('');
    expect(segmentsToLayers([])).toEqual([]);
  });

  it('gives a very short note a visible width', () => {
    const [seg] = previewSegments([note(0, 0.001, 6000)], 4, PX);
    expect(seg.width).toBe(1);
  });

  it('caps fixed pixel bar height to Bitwig hairline scale (1..3 px, independent of lane height)', () => {
    expect(BAR_HEIGHT_PX).toBeGreaterThanOrEqual(1);
    expect(BAR_HEIGHT_PX).toBeLessThanOrEqual(3);
    const [seg] = previewSegments([note(0, 1, 6000)], 4, PX);
    expect(seg.height).toBe(0);
  });
});

describe('segmentsToPath and segmentsToLayers', () => {
  it('writes one horizontal stroke subpath per pitched note and vertical stroke per unpitched tick', () => {
    const path = segmentsToPath([
      { x: 0, y: 16, width: 24, height: 0, unpitched: false, velocityBucket: 4 },
      { x: 5, y: 0, width: 0, height: 32, unpitched: true, velocityBucket: 4 },
    ]);
    expect(path).toBe('M0 16h24M5 0v32');
  });

  it('buckets 0/25/50/75/100% velocity notes into 5 ascending Bitwig opacity layers and collapses uniform velocity to 1 layer', () => {
    expect([0, 0.25, 0.5, 0.75, 1].map(velocityOpacityBucket)).toEqual([0, 1, 2, 3, 4]);
    expect(velocityOpacityBucket(undefined)).toBe(4);
    expect(velocityOpacityBucket(-0.5)).toBe(0);
    expect(velocityOpacityBucket(1.5)).toBe(4);

    const stepped = previewSegments(
      [
        note(0, 1, 6000, false, 1),
        note(1, 2, 6000, false, 0.75),
        note(2, 3, 6000, false, 0.5),
        note(3, 4, 6000, false, 0.25),
        note(4, 5, 6000, false, 0),
      ],
      6,
      PX
    );
    const layers = segmentsToLayers(stepped);
    expect(layers).toHaveLength(5);
    expect(layers.map((layer) => layer.opacity)).toEqual([...PREVIEW_VELOCITY_OPACITIES]);

    const uniform = previewSegments(
      [note(0, 1, 6000, false, 1), note(1, 2, 6400, false, 1)],
      4,
      PX
    );
    expect(segmentsToLayers(uniform)).toHaveLength(1);
    expect(segmentsToLayers(uniform)[0].opacity).toBe(PREVIEW_VELOCITY_OPACITIES[4]);
  });
});

describe('groupEventsByObject and toPreviewNotes', () => {
  it('groups by the object named in the last provenance step', () => {
    const groups = groupEventsByObject([
      event('a', [0, 1], [1, 1], 6000),
      event('b', [0, 1], [1, 1], 6000),
      event('a', [1, 1], [1, 1], 6100),
    ]);
    expect(groups.get('a')).toHaveLength(2);
    expect(groups.get('b')).toHaveLength(1);
  });

  it('turns events into notes relative to the block start, preserves velocity, and marks clicks unpitched', () => {
    const notes = toPreviewNotes(
      [
        event('a', [9, 2], [1, 2], 6000, 'preview.triangle', 0.5),
        event('a', [5, 1], [1, 4], 6000, 'sound.woodblock', 0.25),
      ],
      4
    );
    expect(notes[0]).toEqual({
      start: 0.5,
      end: 1,
      midicents: 6000,
      unpitched: false,
      velocity: 0.5,
    });
    expect(notes[1].start).toBe(1);
    expect(notes[1].unpitched).toBe(true);
    expect(notes[1].velocity).toBe(0.25);
  });
});
