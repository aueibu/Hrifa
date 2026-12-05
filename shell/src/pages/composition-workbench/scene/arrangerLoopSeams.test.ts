import { describe, expect, it } from 'vitest';
import { rational } from '../musicalTime';
import { buildLiveResizePreviewPath } from './arrangerLoopSeams';
import {
  claveBlock,
  collectionBlock,
  notesBlock,
  objectBlock,
  sceneBlock,
} from './sceneTestHelpers';

const PX = 16;

function makeLoopScene() {
  return [
    claveBlock(),
    objectBlock('o', { primaryDataRef: { id: 'clave' }, duration: 4, mapping: 'loop' }),
    collectionBlock('root', ['o']),
    sceneBlock('scene', 'root'),
  ];
}

function makeNotesAliasScene() {
  const notes = notesBlock('notes-1', [{ at: 0, pitches: [6000] }], 'Lead');
  const lib = objectBlock('lib-obj', { primaryDataRef: { id: 'notes-1' }, duration: 4 }, 'Lib');
  const alias = objectBlock(
    'alias-obj',
    { primaryDataRef: null, sourceObjectRef: { id: 'lib-obj' }, duration: 4, mapping: 'loop' },
    'Alias'
  );
  return [notes, lib, alias, collectionBlock('root', ['alias-obj']), sceneBlock('scene', 'root')];
}

function subpathCount(layers: readonly { d: string }[] | undefined): number {
  if (!layers) {
    return 0;
  }
  return layers.reduce((sum, layer) => sum + (layer.d.match(/M/g)?.length ?? 0), 0);
}

describe('buildLiveResizePreviewPath', () => {
  it('shows looped repeats while extending clip duration (extendPrimaryLength = false)', () => {
    const blocks = makeLoopScene();
    const single = buildLiveResizePreviewPath(
      blocks,
      'scene',
      'o',
      rational(0),
      rational(4),
      rational(0),
      false,
      PX,
      false
    );
    const doubled = buildLiveResizePreviewPath(
      blocks,
      'scene',
      'o',
      rational(0),
      rational(8),
      rational(0),
      false,
      PX,
      false
    );
    expect(subpathCount(single)).toBe(5);
    expect(subpathCount(doubled)).toBe(10);
  });

  it('keeps the extended tail blank while resizing primary data length (extendPrimaryLength = true)', () => {
    const blocks = makeLoopScene();
    const single = buildLiveResizePreviewPath(
      blocks,
      'scene',
      'o',
      rational(0),
      rational(4),
      rational(0),
      false,
      PX,
      true
    );
    const doubled = buildLiveResizePreviewPath(
      blocks,
      'scene',
      'o',
      rational(0),
      rational(8),
      rational(0),
      false,
      PX,
      true
    );
    expect(subpathCount(single)).toBe(5);
    // Extending the data block's own length adds empty space instead of phantom loop repeats.
    expect(subpathCount(doubled)).toBe(5);
    expect(doubled).toEqual(single);
  });

  it('resolves Notes blocks through linked Alias objects for both looping and data-length resizes', () => {
    const blocks = makeNotesAliasScene();
    const looped = buildLiveResizePreviewPath(
      blocks,
      'scene',
      'alias-obj',
      rational(0),
      rational(8),
      rational(0),
      false,
      PX,
      false
    );
    const extended = buildLiveResizePreviewPath(
      blocks,
      'scene',
      'alias-obj',
      rational(0),
      rational(8),
      rational(0),
      false,
      PX,
      true
    );
    expect(subpathCount(looped)).toBe(2);
    expect(subpathCount(extended)).toBe(1);
  });
});
