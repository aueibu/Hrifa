import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  VELOCITY_LANE_HEIGHT,
  type PianoRollGhostNote,
  type PianoRollNote,
  type PianoRollTrail,
  type PianoRollTrailSweep,
} from '../../../components/PianoRoll';
import { useCompositionSettingsSelector } from '../compositionSettings';
import type { DataItem, DataPacket } from '../model';
import { useNoteEditorPreferences } from '../noteEditorPreferences';
import {
  HUMANIZE_CONTROLS,
  HUMANIZE_QUICK_DEFAULTS,
  STRUM_QUICK_CONTROLS,
  STRUM_QUICK_DEFAULTS,
  fingerJitterNotes,
  strumNotes,
  type JitterTiming,
  type JitterUnit,
  type NotePerformResult,
  type StrumDirection,
  type StrumScope,
} from '../notePerformOps';
import { isNoteItem } from '../notesEdits';
import { selectIds, type NoteSelection } from '../noteSelection';
import { withFreshSeeds, type ModifierControl, type StackTraceResult } from '../scene/modifiers';
import { buildModifierOverlay, ghostOpacityStyle } from './useModifierRollOverlay';

export type QuickBarOp = 'strum' | 'finger-jitter';

export interface StrumQuickParams extends Record<string, unknown> {
  direction: StrumDirection;
  scope: StrumScope;
  span: number;
  skew: number;
  preserveEnd: boolean;
}

export interface FingerJitterQuickParams extends Record<string, unknown> {
  unit: JitterUnit;
  spreadBeats: number;
  spreadMs: number;
  timing: JitterTiming;
  velocityPct: number;
  seed: number;
}

export const DEFAULT_STRUM_QUICK_PARAMS: StrumQuickParams = STRUM_QUICK_DEFAULTS;
export const DEFAULT_JITTER_QUICK_PARAMS: FingerJitterQuickParams = HUMANIZE_QUICK_DEFAULTS;

const QUICK_BAR_INSTANCE_ID = 'quick-bar';
const EXPLODED_SUFFIX_RE = /:v\d+(?:~\d+)?$/;
const BAR_BOTTOM_GAP_PX = 28;

export interface UseSelectionQuickBarParams {
  packet: DataPacket;
  selectedIds: readonly string[];
  disabled: boolean;
  toRollNotes: (packet: DataPacket) => PianoRollNote[];
  onCommit: (
    edit: (current: DataPacket) => DataPacket,
    after?: (next: DataPacket) => NoteSelection
  ) => unknown;
}

export interface QuickBarPosition {
  left: number;
  top: number;
}

export interface SelectionQuickBarState {
  visible: boolean;
  selectedVoiceCount: number;
  activeOp: QuickBarOp | null;
  activeControls: readonly ModifierControl[];
  activeParams: Record<string, unknown>;
  activeDefaults: Record<string, unknown>;
  bottomOffsetPx: number;
  position: QuickBarPosition | null;
  bpm: number;
  strumParams: StrumQuickParams;
  jitterParams: FingerJitterQuickParams;
  error: string | null;
  ghostNotes: PianoRollGhostNote[] | undefined;
  trails: PianoRollTrail[] | undefined;
  trailSweeps: PianoRollTrailSweep[] | undefined;
  rollStyle: CSSProperties | undefined;
  onToggleOp: (op: QuickBarOp) => void;
  onDismiss: () => void;
  onCancel: () => void;
  onApply: () => void;
  onPositionChange: (next: QuickBarPosition | null) => void;
  onSetParam: (key: string, value: unknown) => string | null;
}

function runQuickOp(
  packet: DataPacket,
  op: QuickBarOp,
  strumParams: StrumQuickParams,
  jitterParams: FingerJitterQuickParams,
  bpm: number,
  selectedIds: ReadonlySet<string>
): NotePerformResult {
  if (op === 'strum') {
    return strumNotes(packet, {
      direction: strumParams.direction,
      scope: strumParams.scope,
      span: strumParams.span,
      skew: strumParams.skew,
      preserveEnd: strumParams.preserveEnd,
      selectedIds,
    });
  }
  return fingerJitterNotes(packet, {
    unit: jitterParams.unit,
    spreadBeats: jitterParams.spreadBeats,
    spreadMs: jitterParams.spreadMs,
    bpm,
    timing: jitterParams.timing,
    velocityPct: jitterParams.velocityPct,
    seed: jitterParams.seed,
    selectedIds,
  });
}

function attachPreviewProvenance(
  beforePacket: DataPacket,
  afterPacket: DataPacket,
  op: QuickBarOp
): DataPacket {
  const beforeIds = new Set<string>();
  for (const item of beforePacket.items) {
    if (isNoteItem(item)) {
      beforeIds.add(item.id);
    }
  }
  let patched = false;
  const nextItems: DataItem[] = afterPacket.items.map((item) => {
    if (!isNoteItem(item) || beforeIds.has(item.id)) {
      return item;
    }
    const origId = item.id.replace(EXPLODED_SUFFIX_RE, '');
    patched = true;
    return {
      ...item,
      provenance: [
        ...item.provenance,
        {
          sourceNodeInstance: QUICK_BAR_INSTANCE_ID,
          sourceItemIds: [origId],
          transformation: op,
          parameters: {},
        },
      ],
    };
  });
  return patched ? { ...afterPacket, items: nextItems } : afterPacket;
}

function buildAfterSelection(
  beforePacket: DataPacket,
  nextPacket: DataPacket,
  targetedIds: readonly string[]
): NoteSelection {
  const beforeIds = new Set<string>();
  for (const item of beforePacket.items) {
    if (isNoteItem(item)) {
      beforeIds.add(item.id);
    }
  }
  const presentIds = new Set<string>();
  const noteItems = nextPacket.items.filter(isNoteItem);
  for (const item of noteItems) {
    presentIds.add(item.id);
  }
  const kept: string[] = [];
  const seen = new Set<string>();
  const pushUnique = (id: string) => {
    if (!seen.has(id)) {
      seen.add(id);
      kept.push(id);
    }
  };
  for (const id of targetedIds) {
    if (presentIds.has(id)) {
      pushUnique(id);
      continue;
    }
    for (const item of noteItems) {
      if (
        !beforeIds.has(item.id) &&
        EXPLODED_SUFFIX_RE.test(item.id) &&
        item.id.replace(EXPLODED_SUFFIX_RE, '') === id
      ) {
        pushUnique(item.id);
      }
    }
  }
  return selectIds(nextPacket, kept);
}

/**
 * Manages the contextual selection Quick-Bar (`Strum...` / `Finger Jitter...`), its live
 * preview overlay (ghosts, trails, chord sweeps, source dimming), and single-step commits.
 */
export function useSelectionQuickBar({
  packet,
  selectedIds,
  disabled,
  toRollNotes,
  onCommit,
}: UseSelectionQuickBarParams): SelectionQuickBarState {
  const [preferences] = useNoteEditorPreferences();

  const [activeOp, setActiveOp] = useState<QuickBarOp | null>(null);
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [position, setPosition] = useState<QuickBarPosition | null>(null);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [strumParams, setStrumParams] = useState<StrumQuickParams>(DEFAULT_STRUM_QUICK_PARAMS);
  const [jitterParams, setJitterParams] = useState<FingerJitterQuickParams>(
    DEFAULT_JITTER_QUICK_PARAMS
  );

  // Subscribe to project tempo ONLY while Humanize is open in milliseconds mode, so routine tempo
  // changes never redraw NotesEditor (verified by redrawGuard.page.test.tsx).
  const needsTempo = !disabled && activeOp === 'finger-jitter' && jitterParams.unit === 'ms';
  const rawTempo = useCompositionSettingsSelector((settings) =>
    needsTempo ? settings.transport.tempo : null
  );
  const bpm = rawTempo !== null && Number.isFinite(rawTempo) && rawTempo > 0 ? rawTempo : 120;

  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;

  const uniqueSortedIds = useMemo(() => [...new Set(selectedIds)].sort(), [selectedIds]);
  const selectionKey = useMemo(() => uniqueSortedIds.join('|'), [uniqueSortedIds]);
  const selectedIdSet = useMemo(() => new Set(uniqueSortedIds), [uniqueSortedIds]);

  const selectedVoiceCount = useMemo(() => {
    if (selectedIdSet.size === 0) {
      return 0;
    }
    let voices = 0;
    for (const item of packet.items) {
      if (isNoteItem(item) && selectedIdSet.has(item.id)) {
        voices += item.value.pitches.length;
      }
    }
    return voices;
  }, [packet.items, selectedIdSet]);

  useEffect(() => {
    setDismissedKey((prev) => (prev !== null && prev !== selectionKey ? null : prev));
  }, [selectionKey]);

  useEffect(() => {
    if ((disabled || selectedVoiceCount < 2) && activeOp !== null) {
      setActiveOp(null);
      setCommitError(null);
    }
  }, [disabled, selectedVoiceCount, activeOp]);

  const visible = !disabled && selectedVoiceCount >= 2 && dismissedKey !== selectionKey;
  const effectiveOp = !disabled && selectedVoiceCount >= 2 ? activeOp : null;

  const preview = useMemo(() => {
    if (effectiveOp === null) {
      return {
        error: null as string | null,
        ghostNotes: undefined,
        trails: undefined,
        trailSweeps: undefined,
        rollStyle: undefined,
      };
    }
    // Preview operates strictly on the targeted items so stationary unselected notes at the same
    // beat never join chord sweep curves or suppress displaced ghosts.
    const targetedPacket: DataPacket = {
      ...packet,
      items: packet.items.filter((item) => isNoteItem(item) && selectedIdSet.has(item.id)),
    };
    const result = runQuickOp(
      targetedPacket,
      effectiveOp,
      strumParams,
      jitterParams,
      bpm,
      selectedIdSet
    );
    if (!result.ok) {
      return {
        error: result.error,
        ghostNotes: undefined,
        trails: undefined,
        trailSweeps: undefined,
        rollStyle: undefined,
      };
    }
    const afterPacket = attachPreviewProvenance(targetedPacket, result.packet, effectiveOp);
    const trace: StackTraceResult = {
      ok: true,
      source: targetedPacket,
      stages: [
        {
          modifierId: QUICK_BAR_INSTANCE_ID,
          modifierType: effectiveOp,
          before: targetedPacket,
          after: afterPacket,
        },
      ],
      packet: afterPacket,
    };
    const overlay = buildModifierOverlay({
      sourcePacket: targetedPacket,
      trace,
      openModifierId: QUICK_BAR_INSTANCE_ID,
      showOutput: false,
      showGhosts: true,
      trailMode: preferences.trailMode === 'off' ? 'off' : 'focus',
      selectedIds,
      toRollNotes,
    });
    return {
      error: null as string | null,
      ghostNotes: overlay.ghostNotes,
      trails: overlay.trails,
      trailSweeps: overlay.trailSweeps,
      rollStyle: ghostOpacityStyle(preferences.ghostOpacity, true, preferences.trailOpacity),
    };
  }, [
    effectiveOp,
    packet,
    strumParams,
    jitterParams,
    bpm,
    selectedIdSet,
    preferences.trailMode,
    preferences.ghostOpacity,
    preferences.trailOpacity,
    selectedIds,
    toRollNotes,
  ]);

  const bottomOffsetPx =
    (preferences.velocityLaneCollapsed ? 0 : (preferences.laneHeight ?? VELOCITY_LANE_HEIGHT)) +
    BAR_BOTTOM_GAP_PX;

  const onToggleOp = useCallback(
    (op: QuickBarOp) => {
      setCommitError(null);
      if (activeOp === op) {
        setActiveOp(null);
        return;
      }
      // Every time an operator with a seed control is opened, roll a fresh seed.
      if (op === 'strum') {
        setStrumParams((current) => withFreshSeeds(STRUM_QUICK_CONTROLS, current, current));
      } else {
        setJitterParams((current) => withFreshSeeds(HUMANIZE_CONTROLS, current, current));
      }
      setActiveOp(op);
    },
    [activeOp]
  );

  const onDismiss = useCallback(() => {
    setDismissedKey(selectionKey);
    setActiveOp(null);
    setCommitError(null);
  }, [selectionKey]);

  const onCancel = useCallback(() => {
    setActiveOp(null);
    setCommitError(null);
  }, []);

  const onSetParam = useCallback(
    (key: string, value: unknown): string | null => {
      setCommitError(null);
      if (effectiveOp === 'strum') {
        setStrumParams((prev) => ({ ...prev, [key]: value }));
      } else if (effectiveOp === 'finger-jitter') {
        setJitterParams((prev) => ({ ...prev, [key]: value }));
      }
      return null;
    },
    [effectiveOp]
  );

  const onApply = useCallback(() => {
    if (effectiveOp === null) {
      return;
    }
    let opError: string | null = null;
    let beforeCommit: DataPacket | null = null;
    onCommitRef.current(
      (current) => {
        beforeCommit = current;
        const targeted = new Set(selectedIdsRef.current);
        const result = runQuickOp(current, effectiveOp, strumParams, jitterParams, bpm, targeted);
        if (!result.ok) {
          opError = result.error;
          return current;
        }
        return result.packet;
      },
      (nextPacket) =>
        buildAfterSelection(beforeCommit ?? nextPacket, nextPacket, selectedIdsRef.current)
    );
    if (opError !== null) {
      setCommitError(opError);
      return;
    }
    setCommitError(null);
    setActiveOp(null);
  }, [effectiveOp, strumParams, jitterParams, bpm]);

  const activeControls =
    effectiveOp === 'strum'
      ? STRUM_QUICK_CONTROLS
      : effectiveOp === 'finger-jitter'
        ? HUMANIZE_CONTROLS
        : [];
  const activeParams: Record<string, unknown> =
    effectiveOp === 'strum' ? strumParams : jitterParams;
  const activeDefaults: Record<string, unknown> =
    effectiveOp === 'strum' ? DEFAULT_STRUM_QUICK_PARAMS : DEFAULT_JITTER_QUICK_PARAMS;

  return {
    visible,
    selectedVoiceCount,
    activeOp: effectiveOp,
    activeControls,
    activeParams,
    activeDefaults,
    bottomOffsetPx,
    position,
    bpm,
    strumParams,
    jitterParams,
    error: commitError ?? preview.error,
    ghostNotes: preview.ghostNotes,
    trails: preview.trails,
    trailSweeps: preview.trailSweeps,
    rollStyle: preview.rollStyle,
    onToggleOp,
    onDismiss,
    onCancel,
    onApply,
    onPositionChange: setPosition,
    onSetParam,
  };
}
