import { deleteBlockFromProject, type RefsProject } from '../dataBlocks/dataBlockRefs';
import { duplicateBlock, type StoredDataBlock } from '../dataBlocks/registry';
import {
  addRational,
  compareRational,
  rational,
  subtractRational,
  type Rational,
} from '../musicalTime';
import {
  copyModifiers,
  done,
  fail,
  mapData,
  ref,
  uniqueName,
  update,
  type Blocks,
  type OpEnv,
  type SceneOpResult,
} from './sceneOps';
import {
  OBJECT_TYPE_ID,
  chainPlacement,
  collectionDataOf,
  objectChain,
  objectDataOf,
  resolvedObjectFields,
  type CollectionData,
  type ObjectData,
} from './sceneTypes';

/**
 * Pure, zero-UI Arranger clip-editing operations (split, multi-move, multi-delete,
 * multi-duplicate, and time-range delete/move/copy). Never mutates input blocks.
 */

interface Span {
  start: Rational;
  end: Rational;
}

const blockMap = (blocks: Blocks): Map<string, StoredDataBlock> =>
  new Map(blocks.map((block) => [block.id, block]));

const maxRational = (a: Rational, b: Rational): Rational => (compareRational(a, b) >= 0 ? a : b);

const minRational = (a: Rational, b: Rational): Rational => (compareRational(a, b) <= 0 ? a : b);

function worldSpan(byId: ReadonlyMap<string, StoredDataBlock>, objectId: string): Span | null {
  const chain = objectChain(byId, objectId);
  if (chain === null || chain.length === 0) {
    return null;
  }
  const start = chainPlacement(chain).start;
  return { start, end: addRational(start, chain[0].data.timeSpan.duration) };
}

function stripLegacyLane(data: ObjectData): ObjectData {
  if (!('lane' in data)) {
    return data;
  }
  const { lane: _lane, ...rest } = data as ObjectData & { lane?: unknown };
  return rest;
}

function uniqueIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

function insertMemberAfter(
  blocks: StoredDataBlock[],
  targetId: string,
  insertedId: string
): StoredDataBlock[] {
  return blocks.map((block) =>
    collectionDataOf(block)?.memberRefs.some((member) => member.id === targetId)
      ? mapData<CollectionData>(block, (collection) => {
          const at = collection.memberRefs.findIndex((member) => member.id === targetId);
          const memberRefs = [...collection.memberRefs];
          memberRefs.splice(at + 1, 0, ref(insertedId));
          return { ...collection, memberRefs };
        })
      : block
  );
}

function removeMemberFromCollections(
  blocks: StoredDataBlock[],
  objectId: string
): StoredDataBlock[] {
  return blocks.map((block) =>
    collectionDataOf(block)?.memberRefs.some((member) => member.id === objectId)
      ? mapData<CollectionData>(block, (collection) => ({
          ...collection,
          memberRefs: collection.memberRefs.filter((member) => member.id !== objectId),
        }))
      : block
  );
}

function clampGroupTrackOffset(
  trackIds: readonly (string | null | undefined)[],
  trackOffset: number,
  orderedTrackIds: readonly string[]
): number {
  const truncated = Math.trunc(trackOffset);
  if (truncated === 0 || orderedTrackIds.length === 0) {
    return 0;
  }
  const indexById = new Map(orderedTrackIds.map((id, index) => [id, index]));
  let minIdx = Infinity;
  let maxIdx = -Infinity;
  for (const trackId of trackIds) {
    if (!trackId) {
      continue;
    }
    const idx = indexById.get(trackId);
    if (idx !== undefined) {
      minIdx = Math.min(minIdx, idx);
      maxIdx = Math.max(maxIdx, idx);
    }
  }
  if (minIdx === Infinity) {
    return 0;
  }
  if (truncated < 0) {
    return Math.max(truncated, -minIdx);
  }
  return Math.min(truncated, orderedTrackIds.length - 1 - maxIdx);
}

function shiftedTrackId(
  currentTrackId: string | null | undefined,
  clampedOffset: number,
  orderedTrackIds: readonly string[]
): string | null | undefined {
  if (clampedOffset === 0 || !currentTrackId) {
    return currentTrackId;
  }
  const idx = orderedTrackIds.indexOf(currentTrackId);
  if (idx < 0) {
    return currentTrackId;
  }
  return orderedTrackIds[idx + clampedOffset] ?? currentTrackId;
}

function cloneLinkedObjectFields(
  env: OpEnv,
  data: ObjectData,
  isAlias: boolean
): Pick<ObjectData, 'primaryDataRef' | 'modifiers' | 'registerSpan'> & {
  sourceObjectRef?: ObjectData['sourceObjectRef'];
} {
  return {
    primaryDataRef: isAlias
      ? null
      : data.primaryDataRef === null
        ? null
        : { ...data.primaryDataRef },
    ...(isAlias && data.sourceObjectRef ? { sourceObjectRef: { ...data.sourceObjectRef } } : {}),
    modifiers: isAlias ? [] : copyModifiers(env, data.modifiers),
    registerSpan: { ...data.registerSpan },
  };
}

/**
 * Non-destructive Bitwig-style split at `cutWorld` (world quarter notes).
 * Left half (`objectId`) is trimmed in place; right half is a new linked object (or alias).
 */
export function splitObjectAt(
  blocks: Blocks,
  env: OpEnv,
  objectId: string,
  cutWorld: Rational
): SceneOpResult {
  const byId = blockMap(blocks);
  const source = byId.get(objectId);
  const data = objectDataOf(source);
  if (!source || !data) {
    return fail('Select an object first.');
  }
  const span = worldSpan(byId, objectId);
  if (!span) {
    return fail('That object has no place in time.');
  }
  if (compareRational(cutWorld, span.start) <= 0 || compareRational(cutWorld, span.end) >= 0) {
    return fail('The split position must fall strictly inside the object.');
  }

  const cutDelta = subtractRational(cutWorld, span.start);
  const rightDuration = subtractRational(span.end, cutWorld);
  const rightId = env.newId();
  const isAlias = data.sourceObjectRef != null;
  const effectiveMapping = resolvedObjectFields(data, byId).effective.mapping;
  const rightContentOffset =
    effectiveMapping === 'stretch' ? data.contentOffset : addRational(data.contentOffset, cutDelta);

  const leftEdited = update(blocks, objectId, (block) =>
    mapData<ObjectData>(block, (object) => ({
      ...object,
      timeSpan: {
        ...object.timeSpan,
        duration: cutDelta,
      },
    }))
  );

  const rightBlock = mapData<ObjectData>(
    {
      ...source,
      id: rightId,
      name: uniqueName(blocks, OBJECT_TYPE_ID, source.name),
      createdAt: env.now,
    },
    (object) => ({
      ...object,
      ...cloneLinkedObjectFields(env, object, isAlias),
      trackRef: object.trackRef === null ? null : { ...object.trackRef },
      parentRef: object.parentRef === null ? null : { ...object.parentRef },
      timeSpan: {
        start: addRational(object.timeSpan.start, cutDelta),
        duration: rightDuration,
      },
      contentOffset: rightContentOffset,
    })
  );

  const withCollectionEntry = insertMemberAfter(leftEdited, objectId, rightId);
  return done([...withCollectionEntry, rightBlock], [rightId]);
}

/**
 * Splits every object in `objectIds` whose world span strictly contains `cutWorld`
 * (`start < cutWorld < end`) in one atomic result.
 */
export function splitObjectsAt(
  blocks: Blocks,
  env: OpEnv,
  objectIds: readonly string[],
  cutWorld: Rational
): SceneOpResult {
  let current: StoredDataBlock[] = [...blocks];
  const created: string[] = [];

  for (const objectId of uniqueIds(objectIds)) {
    const byId = blockMap(current);
    const span = worldSpan(byId, objectId);
    if (
      !span ||
      compareRational(span.start, cutWorld) >= 0 ||
      compareRational(cutWorld, span.end) >= 0
    ) {
      continue;
    }
    const result = splitObjectAt(current, env, objectId, cutWorld);
    if (!result.ok) {
      return result;
    }
    current = result.blocks;
    created.push(...result.created);
  }

  if (created.length === 0) {
    return fail('Nothing to split here.');
  }
  return done(current, created);
}

/**
 * Moves selected objects together in time (`deltaQ`, clamped so the earliest moved root stays >= 0)
 * and optionally across tracks (`trackOffset` within `orderedTrackIds`), skipping descendants whose
 * ancestor is also in `objectIds` so parent+child never double-shift.
 */
export function moveObjects(
  blocks: Blocks,
  objectIds: readonly string[],
  deltaQ: Rational,
  trackOffset: number,
  orderedTrackIds: readonly string[]
): SceneOpResult {
  const byId = blockMap(blocks);
  const validIds = uniqueIds(objectIds).filter((id) => objectDataOf(byId.get(id)) !== null);
  if (validIds.length === 0) {
    return fail('Select an object first.');
  }

  const selectedSet = new Set(validIds);
  const movedRoots: { id: string; data: ObjectData; worldStart: Rational }[] = [];

  for (const id of validIds) {
    const chain = objectChain(byId, id);
    if (chain === null || chain.length === 0) {
      continue;
    }
    const hasSelectedAncestor = chain.slice(1).some((ancestor) => selectedSet.has(ancestor.id));
    if (hasSelectedAncestor) {
      continue;
    }
    movedRoots.push({
      id,
      data: chain[0].data,
      worldStart: chainPlacement(chain).start,
    });
  }

  if (movedRoots.length === 0) {
    return fail('That object has no place in time.');
  }

  let earliestStart = movedRoots[0].worldStart;
  for (let i = 1; i < movedRoots.length; i += 1) {
    earliestStart = minRational(earliestStart, movedRoots[i].worldStart);
  }
  const desiredEarliest = addRational(earliestStart, deltaQ);
  const clampedEarliest = maxRational(desiredEarliest, rational(0));
  const clampedDeltaQ = subtractRational(clampedEarliest, earliestStart);

  const clampedTrackOffset = clampGroupTrackOffset(
    validIds.map((id) => objectDataOf(byId.get(id))?.trackRef?.id),
    trackOffset,
    orderedTrackIds
  );

  const rootById = new Map(movedRoots.map((root) => [root.id, root]));
  let nextBlocks: StoredDataBlock[] = blocks.map((block) => {
    if (!selectedSet.has(block.id)) {
      return block;
    }
    const isRoot = rootById.has(block.id);
    return mapData<ObjectData>(block, (object) => {
      const currentTrackId = object.trackRef?.id;
      const nextTrackId = shiftedTrackId(currentTrackId, clampedTrackOffset, orderedTrackIds);
      const movedTrack = nextTrackId !== undefined && nextTrackId !== currentTrackId;
      const cleaned = movedTrack ? stripLegacyLane(object) : object;
      return {
        ...cleaned,
        ...(movedTrack && nextTrackId !== null ? { trackRef: ref(nextTrackId) } : {}),
        ...(isRoot
          ? {
              timeSpan: {
                ...cleaned.timeSpan,
                start: addRational(cleaned.timeSpan.start, clampedDeltaQ),
              },
            }
          : {}),
      };
    });
  });

  if (clampedTrackOffset !== 0) {
    for (const id of validIds) {
      const currentTrackId = objectDataOf(byId.get(id))?.trackRef?.id;
      const nextTrackId = shiftedTrackId(currentTrackId, clampedTrackOffset, orderedTrackIds);
      if (nextTrackId && nextTrackId !== currentTrackId) {
        nextBlocks = removeMemberFromCollections(nextBlocks, id);
      }
    }
  }

  return done(nextBlocks);
}

/**
 * Deletes all valid object ids through `deleteBlockFromProject` (children keep their world place
 * via the delete hook; collection `memberRefs` are updated).
 */
export function deleteObjects(blocks: Blocks, objectIds: readonly string[]): SceneOpResult {
  const byId = blockMap(blocks);
  const validIds = uniqueIds(objectIds).filter((id) => objectDataOf(byId.get(id)) !== null);
  if (validIds.length === 0) {
    return fail('Select an object first.');
  }

  const initialProject: RefsProject = { dataBlocks: [...blocks], instances: [] };
  const project = validIds.reduce((next, id) => deleteBlockFromProject(next, id), initialProject);
  return done(project.dataBlocks);
}

/**
 * Duplicates all valid object ids as a group, shifted right by the group's total span
 * (`maxEnd - minStart`), preserving relative offsets and internal parent-child links.
 */
export function duplicateObjects(
  blocks: Blocks,
  env: OpEnv,
  objectIds: readonly string[],
  linked = true
): SceneOpResult {
  const byId = blockMap(blocks);
  const valid: { block: StoredDataBlock; data: ObjectData; span: Span }[] = [];

  for (const id of uniqueIds(objectIds)) {
    const block = byId.get(id);
    const data = objectDataOf(block);
    const span = worldSpan(byId, id);
    if (block && data && span) {
      valid.push({ block, data, span });
    }
  }

  if (valid.length === 0) {
    return fail('Select an object first.');
  }

  let minStart = valid[0].span.start;
  let maxEnd = valid[0].span.end;
  for (let i = 1; i < valid.length; i += 1) {
    minStart = minRational(minStart, valid[i].span.start);
    maxEnd = maxRational(maxEnd, valid[i].span.end);
  }
  const groupShift = subtractRational(maxEnd, minStart);

  const copyIdBySourceId = new Map(valid.map((entry) => [entry.block.id, env.newId()]));
  let list: StoredDataBlock[] = [...blocks];
  const createdObjectIds: string[] = [];
  const copiedObjects: StoredDataBlock[] = [];

  for (const { block, data } of valid) {
    const copyId = copyIdBySourceId.get(block.id);
    if (!copyId) {
      continue;
    }
    createdObjectIds.push(copyId);
    const isAlias = data.sourceObjectRef != null;
    let primaryDataRef = isAlias
      ? null
      : data.primaryDataRef === null
        ? null
        : { ...data.primaryDataRef };

    if (!isAlias && !linked) {
      const original = data.primaryDataRef ? byId.get(data.primaryDataRef.id) : undefined;
      if (original) {
        const dataCopyId = env.newId();
        const dataCopy = duplicateBlock(original, { id: dataCopyId, createdAt: env.now });
        const at = list.findIndex((candidate) => candidate.id === original.id);
        list.splice(at + 1, 0, {
          ...dataCopy,
          name: uniqueName(list, original.typeId, `${original.name} (copy)`),
        });
        primaryDataRef = ref(dataCopyId);
      } else {
        primaryDataRef = null;
      }
    }

    const parentId = data.parentRef?.id;
    const copiedParentId = parentId ? copyIdBySourceId.get(parentId) : undefined;
    const nextStart =
      copiedParentId !== undefined
        ? data.timeSpan.start
        : addRational(data.timeSpan.start, groupShift);
    const nextParentRef =
      copiedParentId !== undefined
        ? ref(copiedParentId)
        : data.parentRef === null
          ? null
          : { ...data.parentRef };

    const copied = mapData<ObjectData>(
      {
        ...block,
        id: copyId,
        name: uniqueName([...list, ...copiedObjects], OBJECT_TYPE_ID, block.name),
        createdAt: env.now,
      },
      (object) => ({
        ...object,
        primaryDataRef,
        ...(isAlias && object.sourceObjectRef
          ? { sourceObjectRef: { ...object.sourceObjectRef } }
          : {}),
        parentRef: nextParentRef,
        trackRef: object.trackRef === null ? null : { ...object.trackRef },
        timeSpan: {
          ...object.timeSpan,
          start: nextStart,
        },
        modifiers: isAlias ? [] : copyModifiers(env, object.modifiers),
        registerSpan: { ...object.registerSpan },
      })
    );

    copiedObjects.push(copied);
    list = insertMemberAfter(list, block.id, copyId);
  }

  return done([...list, ...copiedObjects], createdObjectIds);
}

interface OverlappingClip {
  block: StoredDataBlock;
  data: ObjectData;
  span: Span;
}

function overlappingTrackClips(
  blocks: Blocks,
  trackIds: ReadonlySet<string>,
  startWorld: Rational,
  endWorld: Rational
): OverlappingClip[] {
  const byId = blockMap(blocks);
  const hits: OverlappingClip[] = [];
  for (const block of blocks) {
    const data = objectDataOf(block);
    const trackId = data?.trackRef?.id;
    if (!data || !trackId || !trackIds.has(trackId)) {
      continue;
    }
    const span = worldSpan(byId, block.id);
    if (!span) {
      continue;
    }
    if (compareRational(span.end, startWorld) > 0 && compareRational(span.start, endWorld) < 0) {
      hits.push({ block, data, span });
    }
  }
  return hits;
}

function splitOutTimeRange(
  blocks: Blocks,
  env: OpEnv,
  overlaps: readonly OverlappingClip[],
  startWorld: Rational,
  endWorld: Rational
): { ok: true; blocks: StoredDataBlock[]; interiorIds: string[] } | { ok: false; error: string } {
  let current: StoredDataBlock[] = [...blocks];
  const interiorIds: string[] = [];

  for (const { block, span } of overlaps) {
    let interiorId = block.id;
    if (compareRational(span.start, startWorld) < 0 && compareRational(startWorld, span.end) < 0) {
      const splitStart = splitObjectAt(current, env, interiorId, startWorld);
      if (!splitStart.ok) {
        return splitStart;
      }
      current = splitStart.blocks;
      const rightId = splitStart.created[0];
      if (rightId) {
        interiorId = rightId;
      }
    }
    if (compareRational(span.start, endWorld) < 0 && compareRational(endWorld, span.end) < 0) {
      const splitEnd = splitObjectAt(current, env, interiorId, endWorld);
      if (!splitEnd.ok) {
        return splitEnd;
      }
      current = splitEnd.blocks;
    }
    interiorIds.push(interiorId);
  }

  return { ok: true, blocks: current, interiorIds };
}

/**
 * Deletes all clip portions inside `[startWorld, endWorld)` on `trackIds`, splitting straddling
 * clips at the boundaries and leaving remainders outside untouched with zero note shift.
 */
export function deleteTimeRange(
  blocks: Blocks,
  env: OpEnv,
  trackIds: ReadonlySet<string>,
  startWorld: Rational,
  endWorld: Rational
): SceneOpResult {
  if (compareRational(endWorld, startWorld) <= 0) {
    return fail('Select a non-empty time range.');
  }
  const overlaps = overlappingTrackClips(blocks, trackIds, startWorld, endWorld);
  if (overlaps.length === 0) {
    return fail('Nothing in the selected time range.');
  }
  const sliced = splitOutTimeRange(blocks, env, overlaps, startWorld, endWorld);
  if (!sliced.ok) {
    return sliced;
  }
  return deleteObjects(sliced.blocks, sliced.interiorIds);
}

export interface MoveTimeRangeOptions {
  trackIds: ReadonlySet<string>;
  startWorld: Rational;
  endWorld: Rational;
  deltaQ: Rational;
  trackOffset: number;
  orderedTrackIds: readonly string[];
  copy: boolean;
}

/**
 * Moves (`copy: false`) or copies (`copy: true`) the selected time range `[startWorld, endWorld)` on
 * `trackIds` by `deltaQ` and `trackOffset`.
 */
export function moveTimeRange(
  blocks: Blocks,
  env: OpEnv,
  options: MoveTimeRangeOptions
): SceneOpResult {
  const { trackIds, startWorld, endWorld, deltaQ, trackOffset, orderedTrackIds, copy } = options;
  if (compareRational(endWorld, startWorld) <= 0) {
    return fail('Select a non-empty time range.');
  }
  const overlaps = overlappingTrackClips(blocks, trackIds, startWorld, endWorld);
  if (overlaps.length === 0) {
    return fail('Nothing in the selected time range.');
  }

  if (!copy) {
    const sliced = splitOutTimeRange(blocks, env, overlaps, startWorld, endWorld);
    if (!sliced.ok) {
      return sliced;
    }
    const interiorSet = new Set(sliced.interiorIds);
    const slicedById = blockMap(sliced.blocks);
    const rebasedBlocks = sliced.blocks.map((block) => {
      if (interiorSet.has(block.id)) {
        return block;
      }
      const data = objectDataOf(block);
      if (!data?.parentRef || !interiorSet.has(data.parentRef.id)) {
        return block;
      }
      const span = worldSpan(slicedById, block.id);
      if (!span) {
        return block;
      }
      return mapData<ObjectData>(block, (object) => ({
        ...object,
        parentRef: null,
        timeSpan: {
          ...object.timeSpan,
          start: span.start,
        },
      }));
    });
    const moved = moveObjects(
      rebasedBlocks,
      sliced.interiorIds,
      deltaQ,
      trackOffset,
      orderedTrackIds
    );
    return moved.ok ? done(moved.blocks, sliced.interiorIds) : moved;
  }

  const byId = blockMap(blocks);
  const slices = overlaps.map(({ block, data, span }) => {
    const sliceStart = maxRational(span.start, startWorld);
    const sliceEnd = minRational(span.end, endWorld);
    return { block, data, objStart: span.start, sliceStart, sliceEnd };
  });

  let earliestSlice = slices[0].sliceStart;
  for (let i = 1; i < slices.length; i += 1) {
    earliestSlice = minRational(earliestSlice, slices[i].sliceStart);
  }
  const desiredEarliest = addRational(earliestSlice, deltaQ);
  const clampedEarliest = maxRational(desiredEarliest, rational(0));
  const clampedDeltaQ = subtractRational(clampedEarliest, earliestSlice);

  const clampedTrackOffset = clampGroupTrackOffset(
    slices.map((slice) => slice.data.trackRef?.id),
    trackOffset,
    orderedTrackIds
  );

  const copiedIds: string[] = [];
  const copiedBlocks: StoredDataBlock[] = [];

  for (const { block, data, objStart, sliceStart, sliceEnd } of slices) {
    const copyId = env.newId();
    copiedIds.push(copyId);
    const isAlias = data.sourceObjectRef != null;
    const effectiveMapping = resolvedObjectFields(data, byId).effective.mapping;
    const contentOffset =
      effectiveMapping === 'stretch'
        ? data.contentOffset
        : addRational(data.contentOffset, subtractRational(sliceStart, objStart));
    const currentTrackId = data.trackRef?.id;
    const nextTrackId = shiftedTrackId(currentTrackId, clampedTrackOffset, orderedTrackIds);
    const movedTrack = nextTrackId !== undefined && nextTrackId !== currentTrackId;

    const copied = mapData<ObjectData>(
      {
        ...block,
        id: copyId,
        name: uniqueName([...blocks, ...copiedBlocks], OBJECT_TYPE_ID, block.name),
        createdAt: env.now,
      },
      (object) => {
        const cleaned = movedTrack ? stripLegacyLane(object) : object;
        return {
          ...cleaned,
          ...cloneLinkedObjectFields(env, object, isAlias),
          parentRef: null,
          trackRef:
            movedTrack && nextTrackId !== null
              ? ref(nextTrackId)
              : cleaned.trackRef === null
                ? null
                : { ...cleaned.trackRef },
          timeSpan: {
            start: addRational(sliceStart, clampedDeltaQ),
            duration: subtractRational(sliceEnd, sliceStart),
          },
          contentOffset,
        };
      }
    );
    copiedBlocks.push(copied);
  }

  return done([...blocks, ...copiedBlocks], copiedIds);
}
