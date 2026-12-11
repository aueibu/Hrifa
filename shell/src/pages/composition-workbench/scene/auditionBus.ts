import { useMemo } from 'react';
import type { ScoreDocument } from '../../../lib/notation';
import type { Pitch } from '../../../lib/pitch-output/pitch';
import { DEFAULT_AUDITION_VELOCITY } from '../audio/liveAudition';
import { PREVIEW_BUS_ID } from '../audio/types';
import type { StoredDataBlock } from '../dataBlocks/registry';
import { useDeskSelector } from '../desk';
import type { DataPacket } from '../model';
import { placementsForDataBlock } from './editorPlayheadMap';
import { useSharedStructuralBlocks } from './SceneEvaluationContext';
import { useSceneSessionSelector } from './sceneSession';
import { objectDataOf, trackDataOf } from './sceneTypes';

const NO_BLOCKS: readonly StoredDataBlock[] = [];

/**
 * Resolves the audio bus ID to audition a data-block on, preferring the selected placed Object's
 * track, then a selected Track owning an Object for that data-block, then the first placed
 * Object's track in scene order, and finally `PREVIEW_BUS_ID` when unplaced.
 */
export function resolveAuditionBusId(
  allDataBlocks: readonly StoredDataBlock[],
  activeSceneId: string | null,
  selectedId: string | null,
  dataBlockId: string | null
): string {
  if (!activeSceneId) {
    return PREVIEW_BUS_ID;
  }

  const byId = new Map<string, StoredDataBlock>();
  for (const block of allDataBlocks) {
    byId.set(block.id, block);
  }

  if (dataBlockId === null) {
    if (selectedId !== null) {
      if (trackDataOf(byId.get(selectedId)) !== null) {
        return selectedId;
      }
      const selectedTrackId = objectDataOf(byId.get(selectedId))?.trackRef?.id;
      if (selectedTrackId !== undefined && trackDataOf(byId.get(selectedTrackId)) !== null) {
        return selectedTrackId;
      }
    }
    return PREVIEW_BUS_ID;
  }

  const placements = placementsForDataBlock(allDataBlocks, activeSceneId, dataBlockId);
  const placedTracks: { objectId: string; trackId: string }[] = [];
  for (const placement of placements) {
    const trackId = objectDataOf(byId.get(placement.objectId))?.trackRef?.id;
    if (trackId !== undefined && trackDataOf(byId.get(trackId)) !== null) {
      placedTracks.push({ objectId: placement.objectId, trackId });
    }
  }

  if (placedTracks.length === 0) {
    return PREVIEW_BUS_ID;
  }

  if (selectedId !== null) {
    const selectedObjectMatch = placedTracks.find((entry) => entry.objectId === selectedId);
    if (selectedObjectMatch) {
      return selectedObjectMatch.trackId;
    }
    if (trackDataOf(byId.get(selectedId)) !== null) {
      const selectedTrackMatch = placedTracks.find((entry) => entry.trackId === selectedId);
      if (selectedTrackMatch) {
        return selectedTrackMatch.trackId;
      }
    }
  }

  return placedTracks[0].trackId;
}

/**
 * Redraw-safe hook resolving the active track bus ID for a data-block editor using structural
 * scene blocks + active scene/selection only (zero redraws on mixer/tempo/settings edits).
 */
export function useAuditionBusId(dataBlockId: string | null): string {
  const sharedBlocks = useSharedStructuralBlocks();
  const deskBlocks = useDeskSelector((snapshot) =>
    sharedBlocks ? NO_BLOCKS : snapshot.allDataBlocks
  );
  const allDataBlocks = sharedBlocks ?? deskBlocks;
  const activeSceneId = useSceneSessionSelector((session) => session.activeSceneId);
  const selectedId = useSceneSessionSelector((session) => session.selectedId);

  return useMemo(
    () => resolveAuditionBusId(allDataBlocks, activeSceneId, selectedId, dataBlockId),
    [allDataBlocks, activeSceneId, selectedId, dataBlockId]
  );
}

function auditionTargetForId(
  packet: DataPacket,
  id: string
): { pitches: Pitch[]; velocity: number } | null {
  const item = packet.items.find((entry) => entry.id === id);
  const value = item?.value as { pitches?: readonly Pitch[]; velocity?: number } | undefined;
  if (!value?.pitches || value.pitches.length === 0) {
    return null;
  }
  return {
    pitches: [...value.pitches],
    velocity: value.velocity ?? DEFAULT_AUDITION_VELOCITY,
  };
}

/**
 * Returns the note pitches + velocity to audition for a selection change, or `null` for empty
 * deselections and multi-note marquee / Select-All changes.
 */
export function selectClickAuditionTarget(
  packet: DataPacket,
  prevSelectedIds: readonly string[],
  nextIds: readonly string[]
): { pitches: Pitch[]; velocity: number } | null {
  if (nextIds.length === 1) {
    if (prevSelectedIds.length > 1 && prevSelectedIds.includes(nextIds[0])) {
      return null;
    }
    return auditionTargetForId(packet, nextIds[0]);
  }
  if (nextIds.length > 1) {
    const prevSet = new Set(prevSelectedIds);
    const nextSet = new Set(nextIds);
    if (!prevSelectedIds.every((id) => nextSet.has(id))) {
      return null;
    }
    const added = nextIds.filter((id) => !prevSet.has(id));
    if (added.length !== 1) {
      return null;
    }
    return auditionTargetForId(packet, added[0]);
  }
  return null;
}

/**
 * Looks up a rendered `ScoreNote` by `noteId` in `scoreDocument` for click auditioning.
 */
export function findScoreNoteAudition(
  scoreDocument: ScoreDocument,
  noteId: string
): { pitch: Pitch; velocity: number } | null {
  for (const staff of scoreDocument.staves) {
    for (const measure of staff.measures) {
      for (const voice of measure.voices) {
        for (const item of voice.items) {
          if (item.kind === 'note' && item.note.id === noteId) {
            return { pitch: item.note.pitch, velocity: DEFAULT_AUDITION_VELOCITY };
          }
          if (item.kind === 'chord') {
            const matched = item.notes.find((note) => note.id === noteId);
            if (matched) {
              return { pitch: matched.pitch, velocity: DEFAULT_AUDITION_VELOCITY };
            }
          }
        }
      }
    }
  }
  return null;
}
