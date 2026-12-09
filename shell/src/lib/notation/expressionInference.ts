import { canUseStaccatoShorthand } from './rhythmSpelling';
import {
  ratCmp,
  ratSub,
  type ArticulationKind,
  type DynamicMark,
  type HairpinKind,
  type NotationNoteInput,
} from './types';

export interface ExpressionInferenceOptions {
  readonly showDynamics?: boolean;
  readonly showArticulations?: boolean;
  readonly staccatoShorthand?: boolean;
}

export interface NoteExpressionAnnotation {
  readonly dynamic?: DynamicMark;
  readonly hairpinStart?: HairpinKind;
  readonly hairpinStop?: HairpinKind;
  readonly articulations: readonly ArticulationKind[];
  readonly slurStart: boolean;
  readonly slurStop: boolean;
}

interface OnsetGroup {
  readonly notes: readonly NotationNoteInput[];
  readonly onset: NotationNoteInput['onset'];
  readonly maxDuration: NotationNoteInput['duration'];
  readonly velocity: number;
}

const SPIKE_JUMP_THRESHOLD = 0.2;
const SPIKE_BASELINE_TOLERANCE = 0.12;
const HAIRPIN_MIN_STEP = 0.03;
const HAIRPIN_MIN_TOTAL_DELTA = 0.2;

/** Maps a normalized `[0, 1]` velocity to a standard musical dynamic marking (`ppp`..`fff`). */
export function velocityToDynamic(velocity: number): DynamicMark {
  if (!Number.isFinite(velocity)) {
    return 'mf';
  }
  const v = Math.max(0, Math.min(1, velocity));
  if (v < 0.15) {
    return 'ppp';
  }
  if (v < 0.28) {
    return 'pp';
  }
  if (v < 0.42) {
    return 'p';
  }
  if (v < 0.56) {
    return 'mp';
  }
  if (v < 0.72) {
    return 'mf';
  }
  if (v < 0.88) {
    return 'f';
  }
  if (v < 0.96) {
    return 'ff';
  }
  return 'fff';
}

function safeVelocity(velocity: number): number {
  return Number.isFinite(velocity) ? Math.max(0, Math.min(1, velocity)) : 0.6;
}

function groupByOnset(notes: readonly NotationNoteInput[]): readonly OnsetGroup[] {
  const sorted = [...notes].sort((a, b) => ratCmp(a.onset, b.onset));
  const groups: OnsetGroup[] = [];
  let i = 0;
  while (i < sorted.length) {
    const first = sorted[i];
    const bucket: NotationNoteInput[] = [first];
    let maxDur = first.duration;
    let maxVel = safeVelocity(first.velocity);
    let j = i + 1;
    while (j < sorted.length && ratCmp(sorted[j].onset, first.onset) === 0) {
      const candidate = sorted[j];
      bucket.push(candidate);
      if (ratCmp(candidate.duration, maxDur) > 0) {
        maxDur = candidate.duration;
      }
      const v = safeVelocity(candidate.velocity);
      if (v > maxVel) {
        maxVel = v;
      }
      j += 1;
    }
    groups.push({
      notes: bucket,
      onset: first.onset,
      maxDuration: maxDur,
      velocity: maxVel,
    });
    i = j;
  }
  return groups;
}

/**
 * Infers dynamics, crescendo/diminuendo hairpins, isolated velocity accents, overlap slurs,
 * and optional staccato shorthand annotations for a single voice's notes.
 */
export function inferVoiceExpressions(
  notes: readonly NotationNoteInput[],
  opts?: ExpressionInferenceOptions
): ReadonlyMap<string, NoteExpressionAnnotation> {
  const result = new Map<string, NoteExpressionAnnotation>();
  if (notes.length === 0) {
    return result;
  }

  const showDynamics = opts?.showDynamics ?? true;
  const showArticulations = opts?.showArticulations ?? true;
  const staccatoShorthand = opts?.staccatoShorthand ?? false;

  const groups = groupByOnset(notes);
  const count = groups.length;

  const dynamics: (DynamicMark | undefined)[] = new Array<DynamicMark | undefined>(count).fill(
    undefined
  );
  const hairpinStarts: (HairpinKind | undefined)[] = new Array<HairpinKind | undefined>(count).fill(
    undefined
  );
  const hairpinStops: (HairpinKind | undefined)[] = new Array<HairpinKind | undefined>(count).fill(
    undefined
  );
  const articulations: ArticulationKind[][] = Array.from({ length: count }, () => []);
  const slurStarts: boolean[] = new Array<boolean>(count).fill(false);
  const slurStops: boolean[] = new Array<boolean>(count).fill(false);

  // 1. Detect isolated accent spikes (S7)
  const isSpike: boolean[] = new Array<boolean>(count).fill(false);
  for (let i = 1; i < count - 1; i += 1) {
    const prevV = groups[i - 1].velocity;
    const currV = groups[i].velocity;
    const nextV = groups[i + 1].velocity;
    if (
      currV - prevV >= SPIKE_JUMP_THRESHOLD &&
      currV - nextV >= SPIKE_JUMP_THRESHOLD &&
      Math.abs(nextV - prevV) <= SPIKE_BASELINE_TOLERANCE
    ) {
      isSpike[i] = true;
      if (showArticulations) {
        articulations[i].push('accent');
      }
    }
  }

  // 2. Detect dynamics & monotonic hairpins over non-spike phrase points (S7)
  if (showDynamics) {
    const phraseIndices: number[] = [];
    for (let i = 0; i < count; i += 1) {
      if (!isSpike[i]) {
        phraseIndices.push(i);
      }
    }

    let activeDynamic: DynamicMark | undefined;
    let p = 0;
    while (p < phraseIndices.length) {
      const startIdx = phraseIndices[p];
      const startVel = groups[startIdx].velocity;
      const startDyn = velocityToDynamic(startVel);

      let bestEndPos = p;
      let runDir: 1 | -1 | 0 = 0;
      if (p + 2 < phraseIndices.length) {
        const firstStep = groups[phraseIndices[p + 1]].velocity - startVel;
        if (Math.abs(firstStep) >= HAIRPIN_MIN_STEP) {
          const dir: 1 | -1 = firstStep > 0 ? 1 : -1;
          let endPos = p + 1;
          while (endPos + 1 < phraseIndices.length) {
            const delta =
              groups[phraseIndices[endPos + 1]].velocity - groups[phraseIndices[endPos]].velocity;
            if (delta * dir < HAIRPIN_MIN_STEP) {
              break;
            }
            endPos += 1;
          }
          const endVel = groups[phraseIndices[endPos]].velocity;
          const endDyn = velocityToDynamic(endVel);
          if (
            endPos - p >= 2 &&
            Math.abs(endVel - startVel) >= HAIRPIN_MIN_TOTAL_DELTA &&
            endDyn !== startDyn
          ) {
            bestEndPos = endPos;
            runDir = dir;
          }
        }
      }

      if (runDir !== 0) {
        const endIdx = phraseIndices[bestEndPos];
        const endDyn = velocityToDynamic(groups[endIdx].velocity);
        const kind: HairpinKind = runDir > 0 ? 'crescendo' : 'diminuendo';
        if (startDyn !== activeDynamic) {
          dynamics[startIdx] = startDyn;
        }
        hairpinStarts[startIdx] = kind;
        hairpinStops[endIdx] = kind;
        dynamics[endIdx] = endDyn;
        activeDynamic = endDyn;
        p = bestEndPos + 1;
      } else {
        if (startDyn !== activeDynamic) {
          dynamics[startIdx] = startDyn;
          activeDynamic = startDyn;
        }
        p += 1;
      }
    }
  }

  // 3. Detect legato overlap slurs and optional staccato shorthand (S8)
  let inSlur = false;
  for (let i = 0; i < count - 1; i += 1) {
    const interOnset = ratSub(groups[i + 1].onset, groups[i].onset);
    const overlapsNext = ratCmp(groups[i].maxDuration, interOnset) > 0;
    if (overlapsNext) {
      if (!inSlur) {
        slurStarts[i] = true;
        inSlur = true;
      }
    } else if (inSlur) {
      slurStops[i] = true;
      inSlur = false;
    }

    if (
      staccatoShorthand &&
      showArticulations &&
      canUseStaccatoShorthand(groups[i].maxDuration, interOnset)
    ) {
      articulations[i].push('staccato');
    }
  }
  if (inSlur) {
    slurStops[count - 1] = true;
  }

  // 4. Attach group annotations uniformly across chord noteheads
  for (let i = 0; i < count; i += 1) {
    const groupNotes = groups[i].notes;
    for (let nIdx = 0; nIdx < groupNotes.length; nIdx += 1) {
      const note = groupNotes[nIdx];
      const isPrimary = nIdx === 0;
      result.set(note.id, {
        dynamic: isPrimary ? dynamics[i] : undefined,
        hairpinStart: isPrimary ? hairpinStarts[i] : undefined,
        hairpinStop: isPrimary ? hairpinStops[i] : undefined,
        articulations: [...articulations[i]],
        slurStart: isPrimary ? slurStarts[i] : false,
        slurStop: isPrimary ? slurStops[i] : false,
      });
    }
  }

  return result;
}
