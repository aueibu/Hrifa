import type { DataPacket } from '../model';
import { editNotesProperties, readNotesProperties } from '../notesProperties';
import { useLoopBandEdit, type LoopFields, type LoopWrite } from './useLoopBandEdit';

function readLoop(packet: DataPacket): LoopFields {
  const { length, loopStart, loopEnd, loopOn } = readNotesProperties(packet);
  return { length, loopStart, loopEnd, loopOn };
}

function writeLoop(
  packet: DataPacket,
  _fields: LoopFields,
  loop: { start: LoopFields['loopStart']; end: LoopFields['loopEnd']; enableLoop?: boolean }
): LoopWrite {
  return editNotesProperties(packet, {
    loopStart: loop.start,
    loopEnd: loop.end,
    ...(loop.enableLoop ? { loopOn: true } : {}),
  });
}

/** The Notes roll's `onLoopChange`: a drag of the loop brace edits the loop like the Properties panel. */
export function useNotesLoopBand(blockId: string) {
  return useLoopBandEdit(blockId, readLoop, writeLoop);
}
