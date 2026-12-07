import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import type {
  PianoRollGhostNote,
  PianoRollNote,
  PianoRollTrail,
  PianoRollTrailOptions,
  PianoRollTrailPoint,
  PianoRollTrailSweep,
} from '../../../components/PianoRoll';
import { pitchToMidicents } from '../../../lib/pitch-output/pitch';
import { useCompositionSettingsSelector } from '../compositionSettings';
import type { StoredDataBlock } from '../dataBlocks/registry';
import { useDeskSelector } from '../desk';
import type { DataPacket } from '../model';
import { rationalToNumber } from '../musicalTime';
import { useNoteEditorPreferences, type TrailMode } from '../noteEditorPreferences';
import { isNoteItem, type NoteItem } from '../notesEdits';
import { transportRhythmContext } from '../rhythmRealization';
import {
  getModifierDef,
  traceModifierStack,
  type ModifierTraceStage,
  type StackTraceResult,
} from '../scene/modifiers';
import { useSceneSessionSelector } from '../scene/sceneSession';
import { deepEqualData } from '../scene/sceneViews';
import { resolveTargetObject } from './ModifierChainStrip';

const ONSET_EPS = 1e-4;
const CENTS_EPS = 0.5;
const EMPTY_HANDLERS = {} as const;
const READ_ONLY_HANDLERS = {
  onAddNote: undefined,
  onPaintNotes: undefined,
  onSplitNote: undefined,
  onMoveNotes: undefined,
  onResizeNotes: undefined,
  onResizeNotesStart: undefined,
  onDeleteNotes: undefined,
  onVelocityChange: undefined,
  onMoveTimeRange: undefined,
  actions: undefined,
} as const;

export function ghostOpacityStyle(
  opacity: number,
  dimSource = false,
  trailOpacity = 0.85
): CSSProperties {
  const clamped = Math.max(0.15, Math.min(0.95, opacity));
  const subtle = Math.max(0.15, Math.round(clamped * 85) / 100);
  const clampedTrail = Math.max(0.15, Math.min(1, trailOpacity));
  return {
    '--ghost-opacity': String(subtle),
    '--ghost-opacity-pinned': String(clamped),
    '--trail-opacity': String(clampedTrail),
    ...(dimSource ? { '--roll-source-opacity': '0.48' } : {}),
  } as CSSProperties;
}

export interface BuildModifierOverlayParams {
  sourcePacket: DataPacket;
  trace: StackTraceResult | null;
  openModifierId: string | null;
  showOutput: boolean;
  showGhosts: boolean;
  trailMode?: TrailMode;
  /** Deprecated alias for tests: maps `true` -> `'all'` and `false` -> `'off'` when `trailMode` is omitted. */
  showTrails?: boolean;
  selectedIds?: readonly string[];
  toRollNotes: (packet: DataPacket) => PianoRollNote[];
}

export interface ModifierOverlayResult {
  active: boolean;
  displayNotes: PianoRollNote[] | null;
  outputPacket: DataPacket | null;
  ghostNotes: PianoRollGhostNote[] | undefined;
  trails: PianoRollTrail[] | undefined;
  trailSweeps: PianoRollTrailSweep[] | undefined;
  readOnlyOutput: boolean;
  stageLabel: string | null;
}

export interface NotesEditorModifierView {
  hasActiveModifiers: boolean;
  showGhosts: boolean;
  showTrails: boolean;
  showOutput: boolean;
  onToggleGhosts: () => void;
  onToggleTrails: () => void;
  onToggleOutput: () => void;
  onSetShowGhosts: (value: boolean) => void;
  onSetShowTrails: (value: boolean) => void;
  onSetShowOutput: (value: boolean) => void;
}

function indexNotesById(packet: DataPacket): Map<string, NoteItem> {
  const map = new Map<string, NoteItem>();
  for (const item of packet.items) {
    if (isNoteItem(item)) {
      map.set(item.id, item);
    }
  }
  return map;
}

function findStageSourceId(item: NoteItem, modifierId: string): string {
  for (let i = item.provenance.length - 1; i >= 0; i -= 1) {
    const entry = item.provenance[i];
    if (entry.sourceNodeInstance === modifierId && entry.sourceItemIds.length > 0) {
      return entry.sourceItemIds[0];
    }
  }
  return item.id;
}

function resolveOriginNoteItem(
  afterItem: NoteItem,
  stages: readonly ModifierTraceStage[],
  startIdx: number,
  endIdx: number,
  beforeById: ReadonlyMap<string, NoteItem>,
  stageItemMaps: readonly ReadonlyMap<string, NoteItem>[]
): NoteItem | null {
  let cur: NoteItem = afterItem;
  for (let idx = endIdx; idx >= startIdx; idx -= 1) {
    const stage = stages[idx];
    const prevId = findStageSourceId(cur, stage.modifierId);
    if (idx === startIdx) {
      return beforeById.get(prevId) ?? beforeById.get(cur.id) ?? null;
    }
    const prevMap = stageItemMaps[idx - 1];
    const prevItem = prevMap?.get(prevId) ?? prevMap?.get(cur.id);
    if (!prevItem) {
      return beforeById.get(prevId) ?? beforeById.get(afterItem.id) ?? null;
    }
    cur = prevItem;
  }
  return null;
}

function isFocusedItem(
  afterItem: NoteItem,
  origin: NoteItem,
  stages: readonly ModifierTraceStage[],
  startIdx: number,
  endIdx: number,
  sourceById: ReadonlyMap<string, NoteItem>,
  stageItemMaps: readonly ReadonlyMap<string, NoteItem>[],
  focusIdSet: ReadonlySet<string> | null
): boolean {
  if (focusIdSet === null) {
    return true;
  }
  if (focusIdSet.has(origin.id) || focusIdSet.has(afterItem.id)) {
    return true;
  }
  if (startIdx > 0) {
    const rootOrigin = resolveOriginNoteItem(
      afterItem,
      stages,
      0,
      endIdx,
      sourceById,
      stageItemMaps
    );
    if (rootOrigin && focusIdSet.has(rootOrigin.id)) {
      return true;
    }
  }
  return false;
}

function buildTrails(
  sourcePacket: DataPacket,
  beforePacket: DataPacket,
  afterPacket: DataPacket,
  stages: readonly ModifierTraceStage[],
  startIdx: number,
  endIdx: number,
  sweptOriginKeys: ReadonlySet<number>,
  focusIdSet: ReadonlySet<string> | null
): PianoRollTrail[] | undefined {
  const sourceById = indexNotesById(sourcePacket);
  const beforeById = indexNotesById(beforePacket);
  const stageItemMaps = stages.slice(0, endIdx).map((stage) => indexNotesById(stage.after));
  const trails: PianoRollTrail[] = [];

  for (const afterItem of afterPacket.items) {
    if (!isNoteItem(afterItem)) {
      continue;
    }
    const origin = resolveOriginNoteItem(
      afterItem,
      stages,
      startIdx,
      endIdx,
      beforeById,
      stageItemMaps
    );
    if (!origin) {
      continue;
    }
    if (
      !isFocusedItem(
        afterItem,
        origin,
        stages,
        startIdx,
        endIdx,
        sourceById,
        stageItemMaps,
        focusIdSet
      )
    ) {
      continue;
    }
    const fromStart = rationalToNumber(origin.value.onset.quarterNotes);
    const originKey = Math.round(fromStart * 10_000);
    const isSweptChord = sweptOriginKeys.has(originKey);
    const toStart = rationalToNumber(afterItem.value.onset.quarterNotes);
    const beforePitches = origin.value.pitches;
    const afterPitches = afterItem.value.pitches;
    if (beforePitches.length === 0 || afterPitches.length === 0) {
      continue;
    }

    if (beforePitches.length === 1) {
      const fromPitch = beforePitches[0];
      const fromMidicents = pitchToMidicents(fromPitch);
      for (const toPitch of afterPitches) {
        const toMidicents = pitchToMidicents(toPitch);
        const pitchChanged = Math.abs(toMidicents - fromMidicents) > CENTS_EPS;
        if (isSweptChord && !pitchChanged) {
          continue;
        }
        if (Math.abs(toStart - fromStart) > ONSET_EPS || pitchChanged) {
          trails.push({
            fromStart,
            fromMidicents,
            fromPitch,
            toStart,
            toMidicents,
            toPitch,
          });
        }
      }
      continue;
    }

    const beforeCents = beforePitches.map((p) => pitchToMidicents(p));
    if (afterPitches.length === 1) {
      const toPitch = afterPitches[0];
      const toMidicents = pitchToMidicents(toPitch);
      let bestIdx = 0;
      let bestDist = Math.abs(beforeCents[0] - toMidicents);
      for (let j = 1; j < beforeCents.length; j += 1) {
        const dist = Math.abs(beforeCents[j] - toMidicents);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = j;
        }
      }
      const fromPitch = beforePitches[bestIdx];
      const fromMidicents = beforeCents[bestIdx];
      const pitchChanged = bestDist > CENTS_EPS;
      if (isSweptChord && !pitchChanged) {
        continue;
      }
      if (Math.abs(toStart - fromStart) > ONSET_EPS || pitchChanged) {
        trails.push({
          fromStart,
          fromMidicents,
          fromPitch,
          toStart,
          toMidicents,
          toPitch,
        });
      }
      continue;
    }

    const pairCount = Math.min(beforePitches.length, afterPitches.length);
    for (let i = 0; i < pairCount; i += 1) {
      const fromPitch = beforePitches[i];
      const toPitch = afterPitches[i];
      const fromMidicents = beforeCents[i];
      const toMidicents = pitchToMidicents(toPitch);
      const pitchChanged = Math.abs(toMidicents - fromMidicents) > CENTS_EPS;
      if (isSweptChord && !pitchChanged) {
        continue;
      }
      if (Math.abs(toStart - fromStart) > ONSET_EPS || pitchChanged) {
        trails.push({
          fromStart,
          fromMidicents,
          fromPitch,
          toStart,
          toMidicents,
          toPitch,
        });
      }
    }
  }

  return trails.length > 0 ? trails : undefined;
}

/**
 * Groups modified voices that originated from the same source beat and emits an onset sweep curve
 * whenever a chord's voices are staggered in time (e.g. Strum, Harmonic Solidify + Strum, Jitter).
 */
function buildChordSweeps(
  sourcePacket: DataPacket,
  beforePacket: DataPacket,
  afterPacket: DataPacket,
  stages: readonly ModifierTraceStage[],
  startIdx: number,
  endIdx: number,
  focusIdSet: ReadonlySet<string> | null
): { sweeps: PianoRollTrailSweep[] | undefined; sweptOriginKeys: Set<number> } {
  const sourceById = indexNotesById(sourcePacket);
  const beforeById = indexNotesById(beforePacket);
  const stageItemMaps = stages.slice(0, endIdx).map((stage) => indexNotesById(stage.after));
  const groups = new Map<number, { points: PianoRollTrailPoint[]; focused: boolean }>();

  for (const afterItem of afterPacket.items) {
    if (!isNoteItem(afterItem)) {
      continue;
    }
    const origin = resolveOriginNoteItem(
      afterItem,
      stages,
      startIdx,
      endIdx,
      beforeById,
      stageItemMaps
    );
    if (!origin) {
      continue;
    }
    const originKey = Math.round(rationalToNumber(origin.value.onset.quarterNotes) * 10_000);
    const toStart = rationalToNumber(afterItem.value.onset.quarterNotes);
    let bucket = groups.get(originKey);
    if (!bucket) {
      bucket = { points: [], focused: focusIdSet === null };
      groups.set(originKey, bucket);
    }
    if (
      !bucket.focused &&
      isFocusedItem(
        afterItem,
        origin,
        stages,
        startIdx,
        endIdx,
        sourceById,
        stageItemMaps,
        focusIdSet
      )
    ) {
      bucket.focused = true;
    }
    for (const pitch of afterItem.value.pitches) {
      bucket.points.push({ start: toStart, midicents: pitchToMidicents(pitch), pitch });
    }
  }

  const sweeps: PianoRollTrailSweep[] = [];
  const sweptOriginKeys = new Set<number>();
  for (const [originKey, group] of groups.entries()) {
    const { points, focused } = group;
    if (!focused || points.length < 2) {
      continue;
    }
    let minStart = Number.POSITIVE_INFINITY;
    let maxStart = Number.NEGATIVE_INFINITY;
    let minCents = Number.POSITIVE_INFINITY;
    let maxCents = Number.NEGATIVE_INFINITY;
    for (const pt of points) {
      if (pt.start < minStart) {
        minStart = pt.start;
      }
      if (pt.start > maxStart) {
        maxStart = pt.start;
      }
      if (pt.midicents < minCents) {
        minCents = pt.midicents;
      }
      if (pt.midicents > maxCents) {
        maxCents = pt.midicents;
      }
    }
    if (maxStart - minStart <= ONSET_EPS || maxCents - minCents <= CENTS_EPS) {
      continue;
    }
    points.sort((a, b) => a.midicents - b.midicents || a.start - b.start);
    sweeps.push({ points });
    sweptOriginKeys.add(originKey);
  }

  return { sweeps: sweeps.length > 0 ? sweeps : undefined, sweptOriginKeys };
}

function hasMatchingNote(solidNotes: readonly PianoRollNote[], candidate: PianoRollNote): boolean {
  return solidNotes.some(
    (solid) =>
      Math.abs(solid.start - candidate.start) <= ONSET_EPS &&
      Math.abs(solid.pitchMidicents - candidate.pitchMidicents) <= CENTS_EPS
  );
}

function toGhostNotes(
  packet: DataPacket,
  solidNotes: readonly PianoRollNote[],
  variant: PianoRollGhostNote['variant'],
  toRollNotes: (packet: DataPacket) => PianoRollNote[]
): PianoRollGhostNote[] | undefined {
  const ghosts: PianoRollGhostNote[] = [];
  for (const note of toRollNotes(packet)) {
    if (hasMatchingNote(solidNotes, note)) {
      continue;
    }
    ghosts.push({
      pitchMidicents: note.pitchMidicents,
      ...(note.pitch ? { pitch: note.pitch } : {}),
      ...(note.rowId !== undefined ? { rowId: note.rowId } : {}),
      start: note.start,
      duration: note.duration,
      variant,
      label: note.label,
    });
  }
  return ghosts.length > 0 ? ghosts : undefined;
}

/** Pure overlay builder connecting source notes to live modifier output (Edit Source & Show Output). */
export function buildModifierOverlay({
  sourcePacket,
  trace,
  openModifierId,
  showOutput,
  showGhosts,
  trailMode,
  showTrails,
  selectedIds,
  toRollNotes,
}: BuildModifierOverlayParams): ModifierOverlayResult {
  if (!trace || trace.stages.length === 0 || !trace.source) {
    return {
      active: false,
      displayNotes: null,
      outputPacket: null,
      ghostNotes: undefined,
      trails: undefined,
      trailSweeps: undefined,
      readOnlyOutput: false,
      stageLabel: null,
    };
  }

  const openIndex = openModifierId
    ? trace.stages.findIndex((stage) => stage.modifierId === openModifierId)
    : -1;
  const openStage = openIndex >= 0 ? trace.stages[openIndex] : null;
  const endIdx = openStage ? openIndex : trace.stages.length - 1;
  const startIdx = showOutput && openStage ? openIndex : 0;

  const afterPacket = openStage
    ? openStage.after
    : trace.ok
      ? trace.packet
      : (trace.stages[trace.stages.length - 1]?.after ?? trace.source);
  const beforePacket = openStage ? (showOutput ? openStage.before : trace.source) : trace.source;
  const stageLabel = openStage
    ? (getModifierDef(openStage.modifierType)?.label ?? openStage.modifierType)
    : null;

  const effectiveTrailMode: TrailMode =
    trailMode ?? (showTrails === false ? 'off' : showTrails === true ? 'all' : 'focus');
  const hasSelection = selectedIds !== undefined && selectedIds.length > 0;
  const trailsActive =
    effectiveTrailMode === 'all' ||
    (effectiveTrailMode === 'focus' && (hasSelection || openModifierId !== null));
  const focusIdSet = effectiveTrailMode === 'focus' && hasSelection ? new Set(selectedIds) : null;

  const sweepResult = trailsActive
    ? buildChordSweeps(
        trace.source,
        beforePacket,
        afterPacket,
        trace.stages,
        startIdx,
        endIdx,
        focusIdSet
      )
    : { sweeps: undefined, sweptOriginKeys: new Set<number>() };
  const trailSweeps = sweepResult.sweeps;
  const trails = trailsActive
    ? buildTrails(
        trace.source,
        beforePacket,
        afterPacket,
        trace.stages,
        startIdx,
        endIdx,
        sweepResult.sweptOriginKeys,
        focusIdSet
      )
    : undefined;

  if (showOutput) {
    const displayNotes = toRollNotes(afterPacket);
    const ghostNotes = showGhosts
      ? toGhostNotes(beforePacket, displayNotes, 'hover', toRollNotes)
      : undefined;
    return {
      active: true,
      displayNotes,
      outputPacket: afterPacket,
      ghostNotes,
      trails,
      trailSweeps,
      readOnlyOutput: true,
      stageLabel,
    };
  }

  const sourceNotes = toRollNotes(sourcePacket);
  const ghostNotes = showGhosts
    ? toGhostNotes(afterPacket, sourceNotes, 'pinned', toRollNotes)
    : undefined;
  return {
    active: true,
    displayNotes: null,
    outputPacket: afterPacket,
    ghostNotes,
    trails,
    trailSweeps,
    readOnlyOutput: false,
    stageLabel,
  };
}

export interface UseModifierRollOverlayParams {
  dataBlock: StoredDataBlock;
  toRollNotes: (packet: DataPacket) => PianoRollNote[];
  selectedIds?: readonly string[];
}

export function useModifierRollOverlay({
  dataBlock,
  toRollNotes,
  selectedIds,
}: UseModifierRollOverlayParams) {
  const allDataBlocks = useDeskSelector((snapshot) => snapshot.allDataBlocks);
  const selectedId = useSceneSessionSelector((session) => session.selectedId);
  const pulseUnit = useCompositionSettingsSelector(
    (settings) => transportRhythmContext(settings.transport).pulseUnit,
    deepEqualData
  );

  const [preferences, updatePreferences] = useNoteEditorPreferences();
  const [openModifierId, setOpenModifierId] = useState<string | null>(null);
  const [showGhosts, setShowGhosts] = useState(true);
  const [showOutput, setShowOutput] = useState(false);
  const showTrails = preferences.trailMode !== 'off';
  const setShowTrails = useCallback(
    (next: boolean) => updatePreferences({ trailMode: next ? 'all' : 'off' }),
    [updatePreferences]
  );

  const trailOptions = useMemo<PianoRollTrailOptions>(
    () => ({ style: preferences.trailStyle, curvature: preferences.trailCurvature }),
    [preferences.trailStyle, preferences.trailCurvature]
  );

  const target = useMemo(
    () => resolveTargetObject(allDataBlocks, selectedId, dataBlock.id),
    [allDataBlocks, selectedId, dataBlock.id]
  );

  const trace = useMemo(() => {
    if (!target || target.modifiers.every((modifier) => modifier.mute)) {
      return null;
    }
    const byId = new Map(allDataBlocks.map((block) => [block.id, block]));
    return traceModifierStack(dataBlock, target.modifiers, byId, { pulseUnit });
  }, [dataBlock, target, allDataBlocks, pulseUnit]);

  const hasActiveModifiers = trace !== null && trace.stages.length > 0;
  const effectiveShowOutput = hasActiveModifiers && showOutput;
  const activeOpenModifierId =
    openModifierId !== null && target?.modifiers.some((modifier) => modifier.id === openModifierId)
      ? openModifierId
      : null;
  const dimSource = hasActiveModifiers && activeOpenModifierId !== null && !effectiveShowOutput;
  const rollStyle = useMemo(
    () => ghostOpacityStyle(preferences.ghostOpacity, dimSource, preferences.trailOpacity),
    [preferences.ghostOpacity, dimSource, preferences.trailOpacity]
  );

  useEffect(() => {
    if (!hasActiveModifiers && showOutput) {
      setShowOutput(false);
    }
  }, [hasActiveModifiers, showOutput]);

  useEffect(() => {
    if (openModifierId !== null && activeOpenModifierId === null) {
      setOpenModifierId(null);
    }
  }, [openModifierId, activeOpenModifierId]);

  const sourcePacket = useMemo<DataPacket>(
    () =>
      dataBlock.payload.kind === 'packet'
        ? dataBlock.payload.packet
        : { kind: 'events', domain: 'note', items: [], warnings: [] },
    [dataBlock]
  );

  const overlay = useMemo(
    () =>
      buildModifierOverlay({
        sourcePacket,
        trace,
        openModifierId: activeOpenModifierId,
        showOutput: effectiveShowOutput,
        showGhosts,
        trailMode: preferences.trailMode,
        selectedIds,
        toRollNotes,
      }),
    [
      sourcePacket,
      trace,
      activeOpenModifierId,
      effectiveShowOutput,
      showGhosts,
      preferences.trailMode,
      selectedIds,
      toRollNotes,
    ]
  );

  const notice = useMemo(() => {
    if (!effectiveShowOutput) {
      return null;
    }
    return overlay.stageLabel
      ? `Showing output after ${overlay.stageLabel} (read-only). Switch Preview back to Edit Source to edit.`
      : 'Showing modified output (read-only). Switch Preview back to Edit Source to edit.';
  }, [effectiveShowOutput, overlay.stageLabel]);

  const onToggleGhosts = useCallback(() => setShowGhosts((prev) => !prev), []);
  const onToggleTrails = useCallback(
    () => updatePreferences({ trailMode: preferences.trailMode === 'off' ? 'all' : 'off' }),
    [preferences.trailMode, updatePreferences]
  );
  const onToggleOutput = useCallback(() => setShowOutput((prev) => !prev), []);

  const modifierView = useMemo<NotesEditorModifierView>(
    () => ({
      hasActiveModifiers,
      showGhosts,
      showTrails,
      showOutput: effectiveShowOutput,
      onToggleGhosts,
      onToggleTrails,
      onToggleOutput,
      onSetShowGhosts: setShowGhosts,
      onSetShowTrails: setShowTrails,
      onSetShowOutput: setShowOutput,
    }),
    [
      hasActiveModifiers,
      showGhosts,
      showTrails,
      effectiveShowOutput,
      onToggleGhosts,
      onToggleTrails,
      onToggleOutput,
    ]
  );

  return {
    openModifierId: activeOpenModifierId,
    setOpenModifierId,
    hasActiveModifiers,
    showGhosts,
    setShowGhosts,
    showTrails,
    setShowTrails,
    showOutput: effectiveShowOutput,
    setShowOutput,
    displayNotes: overlay.displayNotes,
    outputPacket: overlay.outputPacket,
    ghostNotes: overlay.ghostNotes,
    trails: overlay.trails,
    trailSweeps: overlay.trailSweeps,
    rollStyle,
    trailOptions,
    readOnlyOutput: overlay.readOnlyOutput,
    readOnlyHandlers: overlay.readOnlyOutput ? READ_ONLY_HANDLERS : EMPTY_HANDLERS,
    notice,
    modifierView,
  };
}
