import { afterEach, describe, expect, it } from 'vitest';
import { evaluateScene } from './evaluateScene';
import {
  collectionBlock,
  notesBlock,
  objectBlock,
  sceneBlock,
  trackBlock,
} from './sceneTestHelpers';
import { trackDataOf } from './sceneTypes';
import {
  applyScorePlaybackFilter,
  clearScorePlaybackFilter,
  scorePlaybackFilterStore,
  setScorePlaybackFilter,
} from './scorePlaybackFilter';

function stringQuartetSubsetScene() {
  return [
    notesBlock('vn-notes', [
      { at: 0, pitches: [7200] },
      { at: 1, pitches: [7400] },
    ]),
    notesBlock('va-notes', [
      { at: 0, pitches: [6000] },
      { at: 1, pitches: [6200] },
    ]),
    notesBlock('vc-notes', [
      { at: 0, pitches: [4800] },
      { at: 1, pitches: [5000] },
    ]),
    trackBlock('violin', false, 'Violin'),
    trackBlock('viola', false, 'Viola'),
    trackBlock('cello', false, 'Cello'),
    objectBlock('vn-clip', { primaryDataRef: { id: 'vn-notes' }, trackRef: { id: 'violin' } }),
    objectBlock('va-clip', { primaryDataRef: { id: 'va-notes' }, trackRef: { id: 'viola' } }),
    objectBlock('vc-clip', { primaryDataRef: { id: 'vc-notes' }, trackRef: { id: 'cello' } }),
    collectionBlock('strings', ['violin', 'viola', 'cello']),
    collectionBlock('root', ['strings']),
    sceneBlock('scene', 'root'),
  ];
}

describe('scorePlaybackFilter (Scenario S9)', () => {
  afterEach(() => {
    clearScorePlaybackFilter();
  });

  it('passes only Violin & Cello events when active and leaves Mixer solo/mute untouched', () => {
    const blocks = stringQuartetSubsetScene();
    const evaluated = evaluateScene(blocks, 'scene');
    expect(evaluated.plan.events).toHaveLength(6);

    const filtered = applyScorePlaybackFilter(evaluated.plan, {
      active: true,
      allowedTrackIds: ['violin', 'cello'],
      allowedObjectIds: null,
    });

    expect(filtered.events).toHaveLength(4);
    expect(filtered.events.every((e) => e.busId === 'violin' || e.busId === 'cello')).toBe(true);
    expect(filtered.events.some((e) => e.busId === 'viola')).toBe(false);

    // Mixer solo and mute flags stay untouched on all tracks
    for (const id of ['violin', 'viola', 'cello']) {
      const track = trackDataOf(blocks.find((b) => b.id === id));
      expect(track?.mute).toBe(false);
      expect(track?.solo).toBeUndefined();
    }
  });

  it('returns the exact plan reference untouched when active is false', () => {
    const blocks = stringQuartetSubsetScene();
    const evaluated = evaluateScene(blocks, 'scene');
    const result = applyScorePlaybackFilter(evaluated.plan, {
      active: false,
      allowedTrackIds: ['violin'],
      allowedObjectIds: null,
    });
    expect(result).toBe(evaluated.plan);
  });

  it('filters by allowedObjectIds and returns a stable reference for identical inputs', () => {
    const blocks = stringQuartetSubsetScene();
    const evaluated = evaluateScene(blocks, 'scene');
    const filter = {
      active: true,
      allowedTrackIds: null,
      allowedObjectIds: ['vn-clip'],
    };
    const first = applyScorePlaybackFilter(evaluated.plan, filter);
    const second = applyScorePlaybackFilter(evaluated.plan, {
      active: true,
      allowedTrackIds: null,
      allowedObjectIds: ['vn-clip'],
    });
    expect(first.events).toHaveLength(2);
    expect(first.events.every((e) => e.busId === 'violin')).toBe(true);
    expect(second).toBe(first);
  });

  it('uses union semantics for mixed whole-track + single-clip and empty-array subsets', () => {
    const blocks = stringQuartetSubsetScene();
    const evaluated = evaluateScene(blocks, 'scene');

    const mixed = applyScorePlaybackFilter(evaluated.plan, {
      active: true,
      allowedTrackIds: ['cello'],
      allowedObjectIds: ['vn-clip'],
    });
    expect(mixed.events).toHaveLength(4);
    expect(mixed.events.every((e) => e.busId === 'cello' || e.busId === 'violin')).toBe(true);
    expect(mixed.events.some((e) => e.busId === 'viola')).toBe(false);

    const objectOnlyWithEmptyTracks = applyScorePlaybackFilter(evaluated.plan, {
      active: true,
      allowedTrackIds: [],
      allowedObjectIds: ['vn-clip'],
    });
    expect(objectOnlyWithEmptyTracks.events).toHaveLength(2);
    expect(objectOnlyWithEmptyTracks.events.every((e) => e.busId === 'violin')).toBe(true);

    const trackOnlyWithEmptyObjects = applyScorePlaybackFilter(evaluated.plan, {
      active: true,
      allowedTrackIds: ['violin'],
      allowedObjectIds: [],
    });
    expect(trackOnlyWithEmptyObjects.events).toHaveLength(2);
    expect(trackOnlyWithEmptyObjects.events.every((e) => e.busId === 'violin')).toBe(true);

    const bothEmpty = applyScorePlaybackFilter(evaluated.plan, {
      active: true,
      allowedTrackIds: [],
      allowedObjectIds: [],
    });
    expect(bothEmpty.events).toHaveLength(0);
  });

  it('updates and resets scorePlaybackFilterStore', () => {
    expect(scorePlaybackFilterStore.get()).toEqual({
      active: false,
      allowedTrackIds: null,
      allowedObjectIds: null,
    });

    let notifications = 0;
    const sub = scorePlaybackFilterStore.subscribe(() => {
      notifications += 1;
    });

    setScorePlaybackFilter({
      active: true,
      allowedTrackIds: ['violin', 'cello'],
      allowedObjectIds: null,
    });
    expect(notifications).toBe(1);
    expect(scorePlaybackFilterStore.get()).toEqual({
      active: true,
      allowedTrackIds: ['violin', 'cello'],
      allowedObjectIds: null,
    });

    clearScorePlaybackFilter();
    expect(notifications).toBe(2);
    expect(scorePlaybackFilterStore.get()).toEqual({
      active: false,
      allowedTrackIds: null,
      allowedObjectIds: null,
    });
    sub.terminate();
  });
});
