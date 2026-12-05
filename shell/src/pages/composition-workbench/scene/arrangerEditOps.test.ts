import { describe, expect, it } from 'vitest';
import type { StoredDataBlock } from '../dataBlocks/registry';
import { addRational, rational, rationalFromNumber, rationalToNumber } from '../musicalTime';
import {
  deleteObjects,
  deleteTimeRange,
  duplicateObjects,
  moveObjects,
  moveTimeRange,
  splitObjectAt,
  splitObjectsAt,
} from './arrangerEditOps';
import { evaluateScene } from './evaluateScene';
import { setTimeSpan, type OpEnv, type SceneOpResult } from './sceneOps';
import {
  collectionBlock,
  modifierOf,
  notesBlock,
  objectBlock,
  sceneBlock,
  trackBlock,
  withLegacyLane,
} from './sceneTestHelpers';
import { chainPlacement, collectionDataOf, objectChain, objectDataOf } from './sceneTypes';

const makeEnv = (): OpEnv => {
  let n = 0;
  return { newId: () => `new${(n += 1)}`, now: '2026-12-05T00:00:00Z' };
};

function ok(result: SceneOpResult): Extract<SceneOpResult, { ok: true }> {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result;
}

const get = (blocks: readonly StoredDataBlock[], id: string) =>
  blocks.find((block) => block.id === id);

function worldSpanOf(blocks: readonly StoredDataBlock[], id: string) {
  const byId = new Map(blocks.map((block) => [block.id, block]));
  const chain = objectChain(byId, id);
  if (!chain || chain.length === 0) {
    throw new Error(`Missing chain for ${id}`);
  }
  const start = chainPlacement(chain).start;
  const end = addRational(start, chain[0].data.timeSpan.duration);
  return { start: rationalToNumber(start), end: rationalToNumber(end) };
}

function evaluatedOnsets(blocks: readonly StoredDataBlock[], busId?: string) {
  return evaluateScene(blocks, 'scene')
    .plan.events.filter((event) => (busId ? event.busId === busId : true))
    .map((event) => ({
      at: rationalToNumber(event.at.quarterNotes),
      pitch: event.pitch,
      busId: event.busId,
    }));
}

/** 4-beat looping Notes pattern with hits at 0, 1, 2, 2.5, 3. */
function makeNotesScene() {
  const notes = notesBlock('n1', [
    { at: 0, pitches: [6000], length: 0.5 },
    { at: 1, pitches: [6200], length: 0.5 },
    { at: 2, pitches: [6400], length: 0.25 },
    { at: 2.5, pitches: [6500], length: 0.5 },
    { at: 3, pitches: [6700], length: 0.5 },
  ]);
  return [
    notes,
    trackBlock('t1'),
    trackBlock('t2'),
    trackBlock('t3'),
    collectionBlock('root', ['t1', 't2', 't3']),
    sceneBlock('scene', 'root'),
  ];
}

describe('splitObjectAt', () => {
  it('splits a looping Notes clip at beat 2.5 with identical evaluated note onsets and shared primaryDataRef', () => {
    const base = makeNotesScene();
    const clip = objectBlock('c1', {
      trackRef: { id: 't1' },
      primaryDataRef: { id: 'n1' },
      mapping: 'loop',
      start: 0,
      duration: 8,
      modifiers: [modifierOf('m1', 'transpose', {}, { semitones: 2 })],
    });
    const beforeBlocks = [...base, clip];
    const snapshot = structuredClone(beforeBlocks);
    const beforeEvents = evaluatedOnsets(beforeBlocks, 't1');

    const res = ok(splitObjectAt(beforeBlocks, makeEnv(), 'c1', rationalFromNumber(2.5)));
    expect(beforeBlocks).toEqual(snapshot);
    expect(res.created).toHaveLength(1);
    const rightId = res.created[0];

    const leftData = objectDataOf(get(res.blocks, 'c1'));
    const rightData = objectDataOf(get(res.blocks, rightId));
    expect(leftData?.primaryDataRef).toEqual({ id: 'n1' });
    expect(rightData?.primaryDataRef).toEqual({ id: 'n1' });
    expect(rightData?.modifiers).toHaveLength(1);
    expect(rightData?.modifiers[0].id).not.toBe('m1');
    expect(worldSpanOf(res.blocks, 'c1')).toEqual({ start: 0, end: 2.5 });
    expect(worldSpanOf(res.blocks, rightId)).toEqual({ start: 2.5, end: 8 });
    expect(rightData?.contentOffset).toEqual(rational(5, 2));

    const afterEvents = evaluatedOnsets(res.blocks, 't1');
    expect(afterEvents).toEqual(beforeEvents);

    // Non-destructive: dragging the right half's left edge back to 0 reveals earlier notes
    const restored = ok(
      setTimeSpan(res.blocks, rightId, {
        start: rational(0),
        duration: rational(8),
        contentOffset: rational(0),
      })
    ).blocks.filter((block) => block.id !== 'c1');
    expect(evaluatedOnsets(restored, 't1')).toEqual(beforeEvents);
  });

  it('splits a one-shot clip with existing contentOffset and preserves note onsets', () => {
    const base = makeNotesScene();
    const clip = objectBlock('c1', {
      trackRef: { id: 't1' },
      primaryDataRef: { id: 'n1' },
      mapping: 'one-shot',
      start: 1,
      duration: 3,
      contentOffset: rational(1),
    });
    const beforeBlocks = [...base, clip];
    const beforeEvents = evaluatedOnsets(beforeBlocks, 't1');

    const res = ok(splitObjectAt(beforeBlocks, makeEnv(), 'c1', rationalFromNumber(2.5)));
    const rightId = res.created[0];
    expect(objectDataOf(get(res.blocks, rightId))?.contentOffset).toEqual(rational(5, 2));
    expect(evaluatedOnsets(res.blocks, 't1')).toEqual(beforeEvents);
  });

  it('splits a stretch clip without changing contentOffset', () => {
    const base = makeNotesScene();
    const clip = objectBlock('c1', {
      trackRef: { id: 't1' },
      primaryDataRef: { id: 'n1' },
      mapping: 'stretch',
      start: 0,
      duration: 8,
      contentOffset: rational(1, 2),
    });
    const res = ok(splitObjectAt([...base, clip], makeEnv(), 'c1', rational(3)));
    const rightId = res.created[0];
    expect(objectDataOf(get(res.blocks, rightId))?.contentOffset).toEqual(rational(1, 2));
  });

  it('splits a linked Alias clip into two Aliases sharing sourceObjectRef with exact contentOffset', () => {
    const base = makeNotesScene();
    const lib = objectBlock('lib1', {
      trackRef: null,
      parentRef: null,
      primaryDataRef: { id: 'n1' },
      mapping: 'loop',
    });
    const alias = objectBlock('a1', {
      trackRef: { id: 't1' },
      primaryDataRef: null,
      sourceObjectRef: { id: 'lib1' },
      start: 2,
      duration: 6,
      contentOffset: rational(1, 2),
    });
    const beforeBlocks = [...base, lib, alias];
    const beforeEvents = evaluatedOnsets(beforeBlocks, 't1');

    const res = ok(splitObjectAt(beforeBlocks, makeEnv(), 'a1', rational(4)));
    const rightId = res.created[0];
    const rightData = objectDataOf(get(res.blocks, rightId));
    expect(rightData?.sourceObjectRef).toEqual({ id: 'lib1' });
    expect(rightData?.primaryDataRef).toBeNull();
    expect(rightData?.modifiers).toEqual([]);
    expect(rightData?.contentOffset).toEqual(rational(5, 2));
    expect(worldSpanOf(res.blocks, 'a1')).toEqual({ start: 2, end: 4 });
    expect(worldSpanOf(res.blocks, rightId)).toEqual({ start: 4, end: 8 });
    expect(evaluatedOnsets(res.blocks, 't1')).toEqual(beforeEvents);
  });

  it('preserves legacy lane and inserts right half into legacy collection memberRefs', () => {
    const blocks = [
      trackBlock('t1'),
      withLegacyLane(objectBlock('c1', { trackRef: null, start: 0, duration: 4 }), 3),
      collectionBlock('root', ['t1', 'c1']),
      sceneBlock('scene', 'root'),
    ];
    const res = ok(splitObjectAt(blocks, makeEnv(), 'c1', rational(2)));
    const rightId = res.created[0];
    expect((objectDataOf(get(res.blocks, 'c1')) as { lane?: number }).lane).toBe(3);
    expect((objectDataOf(get(res.blocks, rightId)) as { lane?: number }).lane).toBe(3);
    expect(collectionDataOf(get(res.blocks, 'root'))?.memberRefs.map((m) => m.id)).toEqual([
      't1',
      'c1',
      rightId,
    ]);
  });

  it('refuses invalid object or cut outside strict interior (start < cut < end)', () => {
    const blocks = [
      trackBlock('t1'),
      objectBlock('c1', { trackRef: { id: 't1' }, start: 2, duration: 4 }),
    ];
    expect(splitObjectAt(blocks, makeEnv(), 'missing', rational(3)).ok).toBe(false);
    expect(splitObjectAt(blocks, makeEnv(), 't1', rational(3)).ok).toBe(false);
    expect(splitObjectAt(blocks, makeEnv(), 'c1', rational(2)).ok).toBe(false);
    expect(splitObjectAt(blocks, makeEnv(), 'c1', rational(6)).ok).toBe(false);
    expect(splitObjectAt(blocks, makeEnv(), 'c1', rational(1)).ok).toBe(false);
  });
});

describe('splitObjectsAt', () => {
  it('splits only objects strictly straddling cutWorld and fails when none straddle', () => {
    const blocks = [
      trackBlock('t1'),
      objectBlock('c1', { trackRef: { id: 't1' }, start: 0, duration: 4 }),
      objectBlock('c2', { trackRef: { id: 't1' }, start: 2, duration: 6 }),
      objectBlock('c3', { trackRef: { id: 't1' }, start: 4, duration: 4 }),
    ];
    const res = ok(splitObjectsAt(blocks, makeEnv(), ['c1', 'c2', 'c3', 'c2'], rational(4)));
    expect(res.created).toHaveLength(1);
    expect(worldSpanOf(res.blocks, 'c1')).toEqual({ start: 0, end: 4 });
    expect(worldSpanOf(res.blocks, 'c2')).toEqual({ start: 2, end: 4 });
    expect(worldSpanOf(res.blocks, res.created[0])).toEqual({ start: 4, end: 8 });
    expect(worldSpanOf(res.blocks, 'c3')).toEqual({ start: 4, end: 8 });

    expect(splitObjectsAt(blocks, makeEnv(), ['c1', 'c3'], rational(4)).ok).toBe(false);
  });
});

describe('moveObjects', () => {
  it('moves multiple objects, skips selected descendants to avoid double-shift, clamps at beat 0, and shifts tracks with lane clearing', () => {
    const blocks = [
      trackBlock('t1'),
      trackBlock('t2'),
      trackBlock('t3'),
      withLegacyLane(objectBlock('p', { trackRef: { id: 't1' }, start: 4, duration: 4 }), 2),
      objectBlock('child', {
        trackRef: { id: 't2' },
        parentRef: { id: 'p' },
        start: 2,
        duration: 2,
      }),
      objectBlock('other', { trackRef: { id: 't2' }, start: 10, duration: 2 }),
    ];
    const ordered = ['t1', 't2', 't3'];

    // Move by -6 (clamped to -4 because earliest root 'p' is at 4) and +5 tracks (clamped to +1 because 'other' is on t2)
    const res = ok(moveObjects(blocks, ['p', 'child', 'other'], rational(-6), 5, ordered));
    expect(worldSpanOf(res.blocks, 'p')).toEqual({ start: 0, end: 4 });
    expect(worldSpanOf(res.blocks, 'child')).toEqual({ start: 2, end: 4 });
    expect(worldSpanOf(res.blocks, 'other')).toEqual({ start: 6, end: 8 });
    expect(objectDataOf(get(res.blocks, 'p'))?.trackRef?.id).toBe('t2');
    expect(objectDataOf(get(res.blocks, 'child'))?.trackRef?.id).toBe('t3');
    expect(objectDataOf(get(res.blocks, 'other'))?.trackRef?.id).toBe('t3');
    expect('lane' in (objectDataOf(get(res.blocks, 'p')) as object)).toBe(false);

    expect(moveObjects(blocks, ['missing', 't1'], rational(1), 0, ordered).ok).toBe(false);
  });

  it('clamps cross-track move over selected descendants so child trackRef moves and respects track bounds', () => {
    const ordered = ['t1', 't2', 't3'];
    const blocks = [
      trackBlock('t1'),
      trackBlock('t2'),
      trackBlock('t3'),
      objectBlock('p', { trackRef: { id: 't1' }, start: 0, duration: 4 }),
      withLegacyLane(
        objectBlock('child', {
          trackRef: { id: 't3' },
          parentRef: { id: 'p' },
          start: 2,
          duration: 2,
        }),
        4
      ),
    ];

    // Child is already on last track t3 -> +1 clamps to 0 for the whole group
    const clamped = ok(moveObjects(blocks, ['p', 'child'], rational(2), 1, ordered));
    expect(objectDataOf(get(clamped.blocks, 'p'))?.trackRef?.id).toBe('t1');
    expect(objectDataOf(get(clamped.blocks, 'child'))?.trackRef?.id).toBe('t3');
    expect(worldSpanOf(clamped.blocks, 'p')).toEqual({ start: 2, end: 6 });
    expect(worldSpanOf(clamped.blocks, 'child')).toEqual({ start: 4, end: 6 });

    // Moving down -2 clamps to -1 because p is on t1 -> p stays t1? No, child on t3 moves to t2? Wait: p is on t1 so -2 clamps to 0!
    // Moving child on t2 with p on t2 down -1 moves both to t1, and -3 clamps to -1:
    const movedUp = ok(
      moveObjects(
        [
          trackBlock('t1'),
          trackBlock('t2'),
          trackBlock('t3'),
          objectBlock('p', { trackRef: { id: 't2' }, start: 0, duration: 4 }),
          withLegacyLane(
            objectBlock('child', {
              trackRef: { id: 't3' },
              parentRef: { id: 'p' },
              start: 2,
              duration: 2,
            }),
            4
          ),
        ],
        ['p', 'child'],
        rational(0),
        -3,
        ordered
      )
    );
    expect(objectDataOf(get(movedUp.blocks, 'p'))?.trackRef?.id).toBe('t1');
    expect(objectDataOf(get(movedUp.blocks, 'child'))?.trackRef?.id).toBe('t2');
    expect('lane' in (objectDataOf(get(movedUp.blocks, 'child')) as object)).toBe(false);
  });
});

describe('deleteObjects', () => {
  it('deletes multiple objects via deleteBlockFromProject and preserves remaining children world starts', () => {
    const blocks = [
      trackBlock('t1'),
      objectBlock('p', { trackRef: { id: 't1' }, start: 4, duration: 4 }),
      objectBlock('keptChild', {
        trackRef: { id: 't1' },
        parentRef: { id: 'p' },
        start: 3,
        duration: 2,
      }),
      objectBlock('gone', { trackRef: null, start: 0, duration: 2 }),
      collectionBlock('root', ['t1', 'gone']),
      sceneBlock('scene', 'root'),
    ];
    const res = ok(deleteObjects(blocks, ['p', 'gone']));
    expect(get(res.blocks, 'p')).toBeUndefined();
    expect(get(res.blocks, 'gone')).toBeUndefined();
    expect(worldSpanOf(res.blocks, 'keptChild')).toEqual({ start: 7, end: 9 });
    expect(objectDataOf(get(res.blocks, 'keptChild'))?.parentRef).toBeNull();
    expect(collectionDataOf(get(res.blocks, 'root'))?.memberRefs.map((m) => m.id)).toEqual(['t1']);

    expect(deleteObjects(blocks, ['t1', 'nope']).ok).toBe(false);
  });
});

describe('duplicateObjects', () => {
  it('duplicates a multi-clip group preserving relative offsets and parent-child links (linked and unlinked)', () => {
    const base = makeNotesScene();
    const blocks = [
      ...base,
      objectBlock('p', {
        trackRef: { id: 't1' },
        primaryDataRef: { id: 'n1' },
        start: 2,
        duration: 4,
      }),
      objectBlock('child', {
        trackRef: { id: 't2' },
        parentRef: { id: 'p' },
        primaryDataRef: { id: 'n1' },
        start: 3,
        duration: 5, // world [5, 10) -> group span [2, 10) = 8
      }),
    ];

    const linkedRes = ok(duplicateObjects(blocks, makeEnv(), ['p', 'child'], true));
    expect(linkedRes.created).toHaveLength(2);
    const [pCopyId, childCopyId] = linkedRes.created;
    expect(worldSpanOf(linkedRes.blocks, pCopyId)).toEqual({ start: 10, end: 14 });
    expect(worldSpanOf(linkedRes.blocks, childCopyId)).toEqual({ start: 13, end: 18 });
    expect(objectDataOf(get(linkedRes.blocks, childCopyId))?.parentRef).toEqual({ id: pCopyId });
    expect(objectDataOf(get(linkedRes.blocks, pCopyId))?.primaryDataRef).toEqual({ id: 'n1' });

    const unlinkedRes = ok(duplicateObjects(blocks, makeEnv(), ['p', 'child'], false));
    expect(unlinkedRes.created).toHaveLength(2);
    const [uPId, uCId] = unlinkedRes.created;
    const uPDataRef = objectDataOf(get(unlinkedRes.blocks, uPId))?.primaryDataRef?.id;
    const uCDataRef = objectDataOf(get(unlinkedRes.blocks, uCId))?.primaryDataRef?.id;
    expect(uPDataRef).toBeDefined();
    expect(uPDataRef).not.toBe('n1');
    expect(uCDataRef).toBeDefined();
    expect(uCDataRef).not.toBe('n1');
    expect(uCDataRef).not.toBe(uPDataRef);
  });
});

describe('deleteTimeRange', () => {
  it('slices a hole out of a clip on Track 1 while leaving Track 2 untouched and right-remainder notes at exact beats', () => {
    const base = makeNotesScene();
    const c1 = objectBlock('c1', {
      trackRef: { id: 't1' },
      primaryDataRef: { id: 'n1' },
      mapping: 'loop',
      start: 0,
      duration: 8,
    });
    const c2 = objectBlock('c2', {
      trackRef: { id: 't2' },
      primaryDataRef: { id: 'n1' },
      mapping: 'loop',
      start: 0,
      duration: 8,
    });
    const beforeBlocks = [...base, c1, c2];
    const beforeT1 = evaluatedOnsets(beforeBlocks, 't1');
    const beforeT2 = evaluatedOnsets(beforeBlocks, 't2');

    const res = ok(
      deleteTimeRange(beforeBlocks, makeEnv(), new Set(['t1']), rational(2), rational(6))
    );

    const t1Clips = res.blocks.filter((b) => objectDataOf(b)?.trackRef?.id === 't1');
    expect(t1Clips).toHaveLength(2);
    expect(t1Clips.map((b) => worldSpanOf(res.blocks, b.id))).toEqual([
      { start: 0, end: 2 },
      { start: 6, end: 8 },
    ]);

    // Track 2 untouched
    expect(evaluatedOnsets(res.blocks, 't2')).toEqual(beforeT2);
    // Track 1 notes outside [2, 6) are at their exact original beats
    const afterT1 = evaluatedOnsets(res.blocks, 't1');
    expect(afterT1).toEqual(beforeT1.filter((note) => note.at < 2 || note.at >= 6));
  });

  it('refuses invalid range or empty overlap', () => {
    const blocks = makeNotesScene();
    expect(deleteTimeRange(blocks, makeEnv(), new Set(['t1']), rational(4), rational(4)).ok).toBe(
      false
    );
    expect(deleteTimeRange(blocks, makeEnv(), new Set(['t1']), rational(0), rational(4)).ok).toBe(
      false
    );
  });
});

describe('moveTimeRange', () => {
  it('copy: false splits out [2, 6) from [0, 8) and moves only [2, 6) to [10, 14) with zero note shift on remainders', () => {
    const base = makeNotesScene();
    const c1 = objectBlock('c1', {
      trackRef: { id: 't1' },
      primaryDataRef: { id: 'n1' },
      mapping: 'loop',
      start: 0,
      duration: 8,
    });
    const beforeBlocks = [...base, c1];
    const beforeEvents = evaluatedOnsets(beforeBlocks, 't1');

    const res = ok(
      moveTimeRange(beforeBlocks, makeEnv(), {
        trackIds: new Set(['t1']),
        startWorld: rational(2),
        endWorld: rational(6),
        deltaQ: rational(8),
        trackOffset: 0,
        orderedTrackIds: ['t1', 't2', 't3'],
        copy: false,
      })
    );

    expect(res.created).toHaveLength(1);
    const movedId = res.created[0];
    const t1Clips = res.blocks.filter((b) => objectDataOf(b)?.trackRef?.id === 't1');
    expect(t1Clips.map((b) => worldSpanOf(res.blocks, b.id))).toEqual([
      { start: 0, end: 2 },
      { start: 10, end: 14 },
      { start: 6, end: 8 },
    ]);
    expect(worldSpanOf(res.blocks, movedId)).toEqual({ start: 10, end: 14 });

    // Remainders [0, 2) and [6, 8) keep exact original notes; moved [2, 6) notes shift by +8
    const afterEvents = evaluatedOnsets(res.blocks, 't1');
    const expectedEvents = beforeEvents
      .map((note) => (note.at >= 2 && note.at < 6 ? { ...note, at: note.at + 8 } : note))
      .sort((a, b) => a.at - b.at);
    expect(afterEvents).toEqual(expectedEvents);
  });

  it('copy: true leaves [0, 8) intact and places a linked sliced copy with exact contentOffset at target time/track', () => {
    const base = makeNotesScene();
    const c1 = objectBlock('c1', {
      trackRef: { id: 't1' },
      primaryDataRef: { id: 'n1' },
      mapping: 'loop',
      start: 0,
      duration: 8,
    });
    const beforeBlocks = [...base, c1];
    const beforeT1 = evaluatedOnsets(beforeBlocks, 't1');

    const res = ok(
      moveTimeRange(beforeBlocks, makeEnv(), {
        trackIds: new Set(['t1']),
        startWorld: rational(2),
        endWorld: rational(6),
        deltaQ: rational(8),
        trackOffset: 1,
        orderedTrackIds: ['t1', 't2', 't3'],
        copy: true,
      })
    );

    expect(res.created).toHaveLength(1);
    const copyId = res.created[0];
    // Original clip untouched
    expect(worldSpanOf(res.blocks, 'c1')).toEqual({ start: 0, end: 8 });
    expect(evaluatedOnsets(res.blocks, 't1')).toEqual(beforeT1);

    // Copied slice on t2 at [10, 14) with contentOffset = 2
    const copyData = objectDataOf(get(res.blocks, copyId));
    expect(copyData?.trackRef?.id).toBe('t2');
    expect(copyData?.primaryDataRef).toEqual({ id: 'n1' });
    expect(copyData?.contentOffset).toEqual(rational(2));
    expect(worldSpanOf(res.blocks, copyId)).toEqual({ start: 10, end: 14 });

    const expectedT2 = beforeT1
      .filter((note) => note.at >= 2 && note.at < 6)
      .map((note) => ({ ...note, at: note.at + 8, busId: 't2' }));
    expect(evaluatedOnsets(res.blocks, 't2')).toEqual(expectedT2);
  });

  it('copy: false rebases unselected children of a moved slice so children at [4, 8) on t1 and t2 stay locked at beat 4', () => {
    const base = makeNotesScene();
    const p = objectBlock('p', {
      trackRef: { id: 't1' },
      primaryDataRef: { id: 'n1' },
      start: 0,
      duration: 6,
    });
    const childOnT1 = objectBlock('cT1', {
      trackRef: { id: 't1' },
      parentRef: { id: 'p' },
      primaryDataRef: { id: 'n1' },
      start: 4,
      duration: 4,
    });
    const childOnT2 = objectBlock('cT2', {
      trackRef: { id: 't2' },
      parentRef: { id: 'p' },
      primaryDataRef: { id: 'n1' },
      start: 4,
      duration: 4,
    });
    const beforeBlocks = [...base, p, childOnT1, childOnT2];
    const beforeT2 = evaluatedOnsets(beforeBlocks, 't2');

    const res = ok(
      moveTimeRange(beforeBlocks, makeEnv(), {
        trackIds: new Set(['t1']),
        startWorld: rational(0),
        endWorld: rational(3),
        deltaQ: rational(10),
        trackOffset: 0,
        orderedTrackIds: ['t1', 't2', 't3'],
        copy: false,
      })
    );

    expect(worldSpanOf(res.blocks, 'p')).toEqual({ start: 10, end: 13 });
    expect(worldSpanOf(res.blocks, 'cT1')).toEqual({ start: 4, end: 8 });
    expect(worldSpanOf(res.blocks, 'cT2')).toEqual({ start: 4, end: 8 });
    expect(objectDataOf(get(res.blocks, 'cT1'))?.parentRef).toBeNull();
    expect(objectDataOf(get(res.blocks, 'cT2'))?.parentRef).toBeNull();
    expect(evaluatedOnsets(res.blocks, 't2')).toEqual(beforeT2);
  });
});
