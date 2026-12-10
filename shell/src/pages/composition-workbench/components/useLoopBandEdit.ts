import { useCallback } from 'react';
import { useDeskActions, useDeskStatus } from '../desk';
import type { DataPacket } from '../model';
import { compareRational, rationalToNumber, type Rational } from '../musicalTime';
import { fromQuarters } from '../notesProperties';

/** The history operation name the Properties panels write the loop under (one name for both block types). */
const LOOP_EDIT_OPERATION = 'edit-properties';

/** A block's length and loop as the Properties panel reads them. */
export interface LoopFields {
  length: Rational;
  loopStart: Rational;
  loopEnd: Rational;
  loopOn?: boolean;
}

export interface LoopChangeOptions {
  /** Enable looping when setting the range (e.g. `Ctrl+L`). */
  enableLoop?: boolean;
  /** Keep the requested exact range clamped to `[0, length]` without body-sliding equal spans. */
  exact?: boolean;
}

export type LoopWrite = { ok: true; packet: DataPacket } | { ok: false; error: string };

/**
 * The loop a drag asks for, kept inside the block. A body drag (the length did not change) slides back
 * so the loop keeps its length; an edge drag stops at the block's end. A drag never grows the block.
 * Null when nothing positive is left.
 */
export function clampLoopToLength(
  wanted: { start: number; end: number },
  current: { start: number; end: number },
  length: number
): { start: number; end: number } | null {
  const span = wanted.end - wanted.start;
  const moved = Math.abs(span - (current.end - current.start)) < 1e-9;
  let { start, end } = wanted;
  if (moved) {
    start = Math.max(0, Math.min(start, length - span));
    end = start + span;
  } else {
    end = Math.min(end, length);
  }
  return end > start && start >= 0 ? { start, end } : null;
}

/**
 * The roll's `onLoopChange` for a data-block editor: a drag of the loop brace writes the loop through the
 * same edit the Properties panel uses (`write`), so the panel rows, the brace, playback and undo agree.
 * The whole drag shares one coalesce key, so it is one undo step. Looping stays as it is.
 */
export function useLoopBandEdit(
  blockId: string,
  read: (packet: DataPacket) => LoopFields | null,
  write: (
    packet: DataPacket,
    fields: LoopFields,
    loop: { start: Rational; end: Rational; enableLoop?: boolean }
  ) => LoopWrite
) {
  const { commitDataBlockEditById, latestDataBlockById } = useDeskActions();
  const { loading, locked } = useDeskStatus();
  return useCallback(
    (loop: { start: number; end: number }, options?: LoopChangeOptions) => {
      if (loading || locked) {
        return;
      }
      const latest = latestDataBlockById(blockId)?.payload;
      if (!latest || latest.kind !== 'packet') {
        return;
      }
      const fields = read(latest.packet);
      if (!fields) {
        return;
      }
      const maxLen = rationalToNumber(fields.length);
      const clamped = options?.exact
        ? (() => {
            const start = Math.max(0, loop.start);
            const end = Math.min(maxLen, loop.end);
            return end > start ? { start, end } : null;
          })()
        : clampLoopToLength(
            loop,
            { start: rationalToNumber(fields.loopStart), end: rationalToNumber(fields.loopEnd) },
            maxLen
          );
      if (!clamped) {
        return;
      }
      const start = fromQuarters(clamped.start);
      const end = fromQuarters(clamped.end);
      const needsEnable = Boolean(options?.enableLoop && fields.loopOn === false);
      if (
        !needsEnable &&
        compareRational(start, fields.loopStart) === 0 &&
        compareRational(end, fields.loopEnd) === 0
      ) {
        return;
      }
      const edit = write(latest.packet, fields, {
        start,
        end,
        enableLoop: options?.enableLoop,
      });
      if (edit.ok) {
        commitDataBlockEditById(blockId, edit.packet, LOOP_EDIT_OPERATION, {
          coalesceKey: `${blockId}:loopBand`,
        });
      }
    },
    [blockId, read, write, commitDataBlockEditById, latestDataBlockById, loading, locked]
  );
}
