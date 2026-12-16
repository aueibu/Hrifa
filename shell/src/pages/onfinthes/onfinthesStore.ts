import type { StorageLike } from '../../lib/core/storage';
import { createPersistedStore, type PersistedStore } from '../../lib/core/store';
import {
  A3_HZ,
  createCell,
  createStarterInventory,
  growSquare,
  selectActiveTrio,
  suggestLines,
  trioKey,
  worldOf,
  type Bridge,
  type BridgeTable,
  type Cell,
  type CellAncestry,
  type ChamberState,
  type LineSuggestion,
  type SquareAnalysisContext,
  type VoiceInput,
} from '../../lib/onfinthes';

export const ONFINTHES_STORAGE_KEY = 'hrifa.onfinthes.v1';

export type XyMode = 'cents' | 'hz';

export interface WalkStep {
  id: string;
  cell: Cell;
  durationSec: number;
  moveLabel: string;
  pivotHz: number[];
  world: 'stays' | 'leaves';
}

export interface OnfinthesSessionState {
  inventory: Cell[];
  activeCellId: string;
  chamber: ChamberState;
  middleSlot: 0 | 1 | 2;
  activeTable: BridgeTable;
  activeLensId: string;
  prevTrioKey: string | null;
  walkSteps: WalkStep[];
  visitedByWorld: Record<string, string[]>;
  timelineOpen: boolean;
  xyMode: XyMode;
}

export interface LensScoreSelection {
  label: string;
  scores: Record<number, number>;
  suggestion: LineSuggestion;
  isCombined: boolean;
}

let walkSeqCounter = 0;

function makeWalkStepId(): string {
  walkSeqCounter += 1;
  return `walk-${walkSeqCounter}-${Date.now().toString(36)}`;
}

function defaultChamber(): ChamberState {
  return {
    droneHz: A3_HZ,
    droneRatio: { num: 1, den: 1 },
    droneOn: false,
    temperature: 0,
    luminosity: 0.7,
    pulsePerBar: 2,
  };
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, value));
}

function sanitizeChamber(raw: unknown): ChamberState {
  const base = defaultChamber();
  if (typeof raw !== 'object' || raw === null) {
    return base;
  }
  const obj = raw as Record<string, unknown>;
  const rawRatio = obj.droneRatio;
  let droneRatio = { num: 1, den: 1 };
  if (typeof rawRatio === 'object' && rawRatio !== null) {
    const r = rawRatio as Record<string, unknown>;
    const num = Math.round(clampFinite(r.num, 1, 64, 1));
    const den = Math.round(clampFinite(r.den, 1, 64, 1));
    droneRatio = { num, den };
  }
  return {
    droneHz: clampFinite(obj.droneHz, 20, 2000, base.droneHz),
    droneRatio,
    // Audio MUST NEVER auto-start on load from persisted storage.
    droneOn: false,
    temperature: clampFinite(obj.temperature, 0, 1, base.temperature),
    luminosity: clampFinite(obj.luminosity, 0, 1, base.luminosity),
    pulsePerBar: Math.round(clampFinite(obj.pulsePerBar, 1, 32, base.pulsePerBar)),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeAncestry(raw: unknown): CellAncestry | null {
  if (!isRecord(raw)) {
    return null;
  }
  const clean: CellAncestry = {};
  let hasField = false;
  const stringKeys = [
    'kind',
    'fromCellId',
    'fromName',
    'bridgeKind',
    'bridgeTitle',
    'note',
    'parentId',
    'parentRatio',
    'move',
  ] as const;

  for (const key of stringKeys) {
    const val = raw[key];
    if (typeof val === 'string') {
      clean[key] = val;
      hasField = true;
    }
  }

  if (Array.isArray(raw.heldVoices)) {
    const heldVoices = raw.heldVoices.filter(
      (n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0
    );
    if (heldVoices.length > 0) {
      clean.heldVoices = heldVoices;
      hasField = true;
    }
  }

  if (Array.isArray(raw.sources)) {
    const sources = raw.sources.filter((s): s is string => typeof s === 'string');
    if (sources.length > 0) {
      clean.sources = sources;
      hasField = true;
    }
  }

  return hasField ? clean : null;
}

function sanitizeCell(raw: unknown): Cell | null {
  if (!isRecord(raw) || !Array.isArray(raw.voices) || raw.voices.length === 0) {
    return null;
  }
  const voices: VoiceInput[] = [];
  for (const item of raw.voices) {
    if (!isRecord(item)) {
      return null;
    }
    const num = clampFinite(item.num, 1, 100000, 1);
    const den = clampFinite(item.den, 1, 100000, 1);
    const octave = clampFinite(item.octave, -6, 6, 0);
    const gain = clampFinite(item.gain, 0.1, 1, 0.85);
    const specRaw = item.spectrumId;
    const spectrumId =
      specRaw === 'harmonic' || specRaw === 'wood' || specRaw === 'metallic' || specRaw === 'pure'
        ? specRaw
        : 'harmonic';
    voices.push({ num, den, octave, gain, spectrumId });
  }
  const modeRaw = raw.mode;
  const mode =
    modeRaw === 'klangfarben' || modeRaw === 'unified' || modeRaw === 'cloud'
      ? modeRaw
      : 'klangfarben';
  const polarity = raw.polarity === 'utonal' ? 'utonal' : 'otonal';
  const workingNumbers = Array.isArray(raw.workingNumbers)
    ? raw.workingNumbers.filter(
        (n): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0
      )
    : null;
  const heldIndices = Array.isArray(raw.heldIndices)
    ? raw.heldIndices.filter((n): n is number => typeof n === 'number' && Number.isInteger(n))
    : [];
  const pulse = Array.isArray(raw.pulse)
    ? raw.pulse.filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0)
    : [1, 1, 1, 1];

  return createCell({
    id: typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : null,
    name: typeof raw.name === 'string' ? raw.name : '',
    mode,
    rootHz: clampFinite(raw.rootHz, 20, 4000, A3_HZ),
    polarity,
    voices,
    workingNumbers:
      workingNumbers && workingNumbers.length === voices.length ? workingNumbers : null,
    heldIndices,
    pulse: pulse.length > 0 ? pulse : [1, 1, 1, 1],
    pulseSource: typeof raw.pulseSource === 'string' ? raw.pulseSource : '4-pulse',
    timeOctaveShift: clampFinite(raw.timeOctaveShift, -8, 0, 0),
    ancestry: sanitizeAncestry(raw.ancestry),
  });
}

function recordCellVisit(
  visitedByWorld: Record<string, string[]>,
  cell: Cell
): Record<string, string[]> {
  const sel = selectActiveTrio(cell);
  const trio = sel.activeIndices.map((idx) => cell.workingNumbers[idx]);
  if (trio.length === 0) {
    return visitedByWorld;
  }
  const world = worldOf(trio, cell.polarity);
  const key = trioKey(trio);
  const existing = visitedByWorld[world.id] ?? [];
  if (existing.includes(key)) {
    return visitedByWorld;
  }
  return {
    ...visitedByWorld,
    [world.id]: [...existing, key],
  };
}

export function createDefaultSessionState(): OnfinthesSessionState {
  const inventory = createStarterInventory();
  const starter = inventory[0];
  const visitedByWorld = starter ? recordCellVisit({}, starter) : {};
  const walkSteps: WalkStep[] = starter
    ? [
        {
          id: 'walk-seed-0',
          cell: starter,
          durationSec: 2.2,
          moveLabel: `Seed ${starter.ratioSummary}`,
          pivotHz: [],
          world: 'stays',
        },
      ]
    : [];

  return {
    inventory,
    activeCellId: starter?.id ?? 'starter-457',
    chamber: defaultChamber(),
    middleSlot: 2,
    activeTable: 'harmonic',
    activeLensId: 'combined',
    prevTrioKey: null,
    walkSteps,
    visitedByWorld,
    timelineOpen: true,
    xyMode: 'cents',
  };
}

export function parseOnfinthesSession(raw: unknown): OnfinthesSessionState {
  const fallback = createDefaultSessionState();
  if (!isRecord(raw)) {
    return fallback;
  }

  const parsedInventory: Cell[] = [];
  if (Array.isArray(raw.inventory)) {
    for (const entry of raw.inventory) {
      const cell = sanitizeCell(entry);
      if (cell) {
        parsedInventory.push(cell);
      }
    }
  }
  const inventory = parsedInventory.length > 0 ? parsedInventory : fallback.inventory;
  const rawActiveId =
    typeof raw.activeCellId === 'string' ? raw.activeCellId : fallback.activeCellId;
  const activeCellId = inventory.some((c) => c.id === rawActiveId) ? rawActiveId : inventory[0].id;

  const middleSlotRaw = raw.middleSlot;
  const middleSlot: 0 | 1 | 2 =
    middleSlotRaw === 0 || middleSlotRaw === 1 || middleSlotRaw === 2 ? middleSlotRaw : 2;

  const tableRaw = raw.activeTable;
  const activeTable: BridgeTable =
    tableRaw === 'harmonic' || tableRaw === 'timbral' || tableRaw === 'rhythmic'
      ? tableRaw
      : 'harmonic';

  const activeLensId =
    typeof raw.activeLensId === 'string' && raw.activeLensId.length > 0
      ? raw.activeLensId
      : 'combined';

  const prevTrioKey = typeof raw.prevTrioKey === 'string' ? raw.prevTrioKey : null;

  const walkSteps: WalkStep[] = [];
  if (Array.isArray(raw.walkSteps)) {
    for (const stepRaw of raw.walkSteps) {
      if (!isRecord(stepRaw)) {
        continue;
      }
      const cell = sanitizeCell(stepRaw.cell);
      if (!cell) {
        continue;
      }
      walkSteps.push({
        id: typeof stepRaw.id === 'string' && stepRaw.id.length > 0 ? stepRaw.id : makeWalkStepId(),
        cell,
        durationSec: clampFinite(stepRaw.durationSec, 0.25, 16, 2.2),
        moveLabel: typeof stepRaw.moveLabel === 'string' ? stepRaw.moveLabel : cell.ratioSummary,
        pivotHz: Array.isArray(stepRaw.pivotHz)
          ? stepRaw.pivotHz.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
          : [],
        world: stepRaw.world === 'leaves' ? 'leaves' : 'stays',
      });
    }
  }

  const visitedByWorld: Record<string, string[]> = {};
  if (isRecord(raw.visitedByWorld)) {
    for (const [worldId, keys] of Object.entries(raw.visitedByWorld)) {
      if (Array.isArray(keys)) {
        const cleanKeys = keys.filter((k): k is string => typeof k === 'string' && k.length > 0);
        if (cleanKeys.length > 0) {
          visitedByWorld[worldId] = [...new Set(cleanKeys)];
        }
      }
    }
  }

  return {
    inventory,
    activeCellId,
    chamber: sanitizeChamber(raw.chamber),
    middleSlot,
    activeTable,
    activeLensId,
    prevTrioKey,
    walkSteps: Array.isArray(raw.walkSteps) ? walkSteps : fallback.walkSteps,
    visitedByWorld:
      Object.keys(visitedByWorld).length > 0 ? visitedByWorld : fallback.visitedByWorld,
    timelineOpen: typeof raw.timelineOpen === 'boolean' ? raw.timelineOpen : true,
    xyMode: raw.xyMode === 'hz' ? 'hz' : 'cents',
  };
}

export function selectLensScores(
  ctx: SquareAnalysisContext,
  lensId: string,
  prevTrioKey: string | null = null
): LensScoreSelection {
  if (!lensId || lensId === 'combined') {
    return {
      label: 'Combined Light',
      scores: ctx.light.light,
      suggestion: ctx.lightSuggestion,
      isCombined: true,
    };
  }

  const voiceItem =
    ctx.family.voices.find((v) => v.id === lensId) ?? ctx.light.voices.find((v) => v.id === lensId);
  if (voiceItem) {
    return {
      label: voiceItem.label,
      scores: voiceItem.values,
      suggestion: suggestLines(voiceItem.values, ctx.light.light, ctx.square, prevTrioKey),
      isCombined: false,
    };
  }

  const mother =
    ctx.family.mothers.find((m) => m.id === lensId) ??
    ctx.light.mothers.find((m) => m.id === lensId);
  if (mother) {
    return {
      label: mother.label,
      scores: mother.values,
      suggestion: suggestLines(mother.values, ctx.light.light, ctx.square, prevTrioKey),
      isCombined: false,
    };
  }

  const sister = ctx.family.sisters.find((s) => s.id === lensId);
  if (sister) {
    return {
      label: sister.label,
      scores: sister.values,
      suggestion: suggestLines(sister.values, ctx.light.light, ctx.square, prevTrioKey),
      isCombined: false,
    };
  }

  const daughter = ctx.family.daughters.find((d) => d.id === lensId);
  if (daughter) {
    return {
      label: daughter.label,
      scores: daughter.values,
      suggestion: daughter.suggestion,
      isCombined: false,
    };
  }

  return {
    label: 'Combined Light',
    scores: ctx.light.light,
    suggestion: ctx.lightSuggestion,
    isCombined: true,
  };
}

function bridgeLensValue(
  bridge: Bridge,
  scores: Readonly<Record<number, number>>,
  sourceWorkingSet: ReadonlySet<number>
): number {
  if (bridge.line && bridge.line.newNums.length > 0) {
    return Math.max(...bridge.line.newNums.map((n) => scores[n] ?? 0));
  }
  let best = -1;
  for (const num of bridge.targetCell.workingNumbers) {
    if (!sourceWorkingSet.has(num) && num in scores) {
      const val = scores[num] ?? 0;
      if (val > best) {
        best = val;
      }
    }
  }
  return best;
}

/**
 * Re-orders bridges for the active Light/Family lens.
 * Freedom invariant: NEVER drops or hides any bridge.
 */
export function orderBridgesForLens(
  bridges: readonly Bridge[],
  ctx: SquareAnalysisContext,
  lensId: string,
  prevTrioKey: string | null = null
): Bridge[] {
  const lens = selectLensScores(ctx, lensId, prevTrioKey);
  const indexed = bridges.map((bridge, idx) => ({ bridge, idx }));

  if (lens.isCombined) {
    indexed.sort((a, b) => {
      if (a.bridge.rankPriority !== b.bridge.rankPriority) {
        return a.bridge.rankPriority - b.bridge.rankPriority;
      }
      const scoreDiff = b.bridge.lightScore - a.bridge.lightScore;
      if (Math.abs(scoreDiff) > 1e-9) {
        return scoreDiff;
      }
      return a.idx - b.idx;
    });
    return indexed.map((entry) => entry.bridge);
  }

  const topLineIds = new Set(lens.suggestion.lines.map((ln) => ln.id));
  const sourceWorkingSet = new Set(ctx.square.workingTrio);

  indexed.sort((a, b) => {
    const aTop = a.bridge.line ? topLineIds.has(a.bridge.line.id) : false;
    const bTop = b.bridge.line ? topLineIds.has(b.bridge.line.id) : false;
    if (aTop !== bTop) {
      return aTop ? -1 : 1;
    }
    const aVal = bridgeLensValue(a.bridge, lens.scores, sourceWorkingSet);
    const bVal = bridgeLensValue(b.bridge, lens.scores, sourceWorkingSet);
    const valDiff = bVal - aVal;
    if (Math.abs(valDiff) > 1e-9) {
      return valDiff;
    }
    const lightDiff = b.bridge.lightScore - a.bridge.lightScore;
    if (Math.abs(lightDiff) > 1e-9) {
      return lightDiff;
    }
    return a.idx - b.idx;
  });

  return indexed.map((entry) => entry.bridge);
}

export interface OnfinthesStoreController {
  store: PersistedStore<OnfinthesSessionState>;
  getActiveCell(): Cell;
  selectCell(id: string): void;
  updateChamber(patch: Partial<ChamberState>): void;
  setMiddleSlot(slot: 0 | 1 | 2): void;
  setActiveTable(table: BridgeTable): void;
  setActiveLens(lensId: string): void;
  applyBridge(bridge: Bridge, addToWalk?: boolean): void;
  updateVoice(voiceIdx: number, patch: Partial<VoiceInput & { held?: boolean }>): void;
  jumpToWalkStep(stepIdx: number): void;
  removeWalkStep(stepIdx: number): void;
  clearWalk(): void;
  setTimelineOpen(open: boolean): void;
  setXyMode(mode: XyMode): void;
  resetSession(): void;
}

export function createOnfinthesStore(
  storage?: StorageLike | (() => StorageLike | undefined)
): OnfinthesStoreController {
  const store = createPersistedStore<OnfinthesSessionState>({
    key: ONFINTHES_STORAGE_KEY,
    defaultValue: createDefaultSessionState,
    parse: parseOnfinthesSession,
    storage,
  });

  const findActiveCell = (state: OnfinthesSessionState): Cell => {
    return state.inventory.find((c) => c.id === state.activeCellId) ?? state.inventory[0];
  };

  return {
    store,

    getActiveCell(): Cell {
      return findActiveCell(store.get());
    },

    selectCell(id: string): void {
      store.set((prev) => {
        if (!prev.inventory.some((c) => c.id === id)) {
          return prev;
        }
        return {
          ...prev,
          activeCellId: id,
          prevTrioKey: prev.activeCellId === id ? prev.prevTrioKey : null,
        };
      });
    },

    updateChamber(patch: Partial<ChamberState>): void {
      store.set((prev) => {
        const merged = { ...prev.chamber, ...patch };
        const droneOn =
          typeof patch.droneOn === 'boolean' ? patch.droneOn : Boolean(prev.chamber.droneOn);
        const sanitized = sanitizeChamber(merged);
        return {
          ...prev,
          chamber: {
            ...sanitized,
            droneOn,
          },
        };
      });
    },

    setMiddleSlot(slot: 0 | 1 | 2): void {
      store.set((prev) => (prev.middleSlot === slot ? prev : { ...prev, middleSlot: slot }));
    },

    setActiveTable(table: BridgeTable): void {
      store.set((prev) => (prev.activeTable === table ? prev : { ...prev, activeTable: table }));
    },

    setActiveLens(lensId: string): void {
      store.set((prev) =>
        prev.activeLensId === lensId ? prev : { ...prev, activeLensId: lensId || 'combined' }
      );
    },

    applyBridge(bridge: Bridge, addToWalk = true): void {
      store.set((prev) => {
        const currentCell = findActiveCell(prev);
        const curSel = selectActiveTrio(currentCell);
        const curTrio = curSel.activeIndices.map((idx) => currentCell.workingNumbers[idx]);
        const nextPrevTrioKey =
          curTrio.length > 0
            ? trioKey(growSquare(curTrio, prev.middleSlot, currentCell.polarity).workingTrio)
            : prev.prevTrioKey;

        const target = bridge.targetCell;
        const alreadyInInventory = prev.inventory.some((c) => c.id === target.id);
        const inventory = alreadyInInventory ? prev.inventory : [...prev.inventory, target];
        const visitedByWorld = recordCellVisit(prev.visitedByWorld, target);

        const walkSteps = addToWalk
          ? [
              ...prev.walkSteps,
              {
                id: makeWalkStepId(),
                cell: target,
                durationSec: 2.2,
                moveLabel: bridge.title,
                pivotHz: [...bridge.pivotHz],
                world: bridge.world,
              },
            ]
          : prev.walkSteps;

        return {
          ...prev,
          inventory,
          activeCellId: target.id,
          prevTrioKey: nextPrevTrioKey,
          visitedByWorld,
          walkSteps,
        };
      });
    },

    updateVoice(voiceIdx: number, patch: Partial<VoiceInput & { held?: boolean }>): void {
      store.set((prev) => {
        const currentCell = findActiveCell(prev);
        if (voiceIdx < 0 || voiceIdx >= currentCell.voices.length) {
          return prev;
        }
        const nextVoices: VoiceInput[] = currentCell.voices.map((v, idx) => {
          if (idx !== voiceIdx) {
            return {
              num: v.num,
              den: v.den,
              octave: v.octave,
              spectrumId: v.spectrumId,
              gain: v.gain,
            };
          }
          return {
            num: patch.num ?? v.num,
            den: patch.den ?? v.den,
            octave: patch.octave ?? v.octave,
            spectrumId: patch.spectrumId ?? v.spectrumId,
            gain: patch.gain ?? v.gain,
          };
        });

        let nextHeld = currentCell.heldIndices.slice();
        if (typeof patch.held === 'boolean') {
          if (patch.held && !nextHeld.includes(voiceIdx)) {
            nextHeld.push(voiceIdx);
          } else if (!patch.held) {
            nextHeld = nextHeld.filter((i) => i !== voiceIdx);
          }
        }

        const updatedCell = createCell({
          id: currentCell.id,
          name: currentCell.name === currentCell.ratioSummary ? '' : currentCell.name,
          mode: currentCell.mode,
          rootHz: currentCell.rootHz,
          polarity: currentCell.polarity,
          voices: nextVoices,
          heldIndices: nextHeld,
          pulse: currentCell.pulse,
          pulseSource: currentCell.pulseSource,
          timeOctaveShift: currentCell.timeOctaveShift,
          ancestry: currentCell.ancestry,
        });

        const inventory = prev.inventory.map((c) => (c.id === updatedCell.id ? updatedCell : c));
        const visitedByWorld = recordCellVisit(prev.visitedByWorld, updatedCell);

        return {
          ...prev,
          inventory,
          visitedByWorld,
        };
      });
    },

    jumpToWalkStep(stepIdx: number): void {
      store.set((prev) => {
        if (stepIdx < 0 || stepIdx >= prev.walkSteps.length) {
          return prev;
        }
        const target = prev.walkSteps[stepIdx].cell;
        const inventory = prev.inventory.some((c) => c.id === target.id)
          ? prev.inventory
          : [...prev.inventory, target];
        let prevKey: string | null = null;
        if (stepIdx > 0) {
          const prevCell = prev.walkSteps[stepIdx - 1].cell;
          const prevSel = selectActiveTrio(prevCell);
          const prevTrio = prevSel.activeIndices.map((idx) => prevCell.workingNumbers[idx]);
          if (prevTrio.length > 0) {
            prevKey = trioKey(growSquare(prevTrio, prev.middleSlot, prevCell.polarity).workingTrio);
          }
        }
        return {
          ...prev,
          inventory,
          activeCellId: target.id,
          prevTrioKey: prevKey,
        };
      });
    },

    removeWalkStep(stepIdx: number): void {
      store.set((prev) => {
        if (stepIdx < 0 || stepIdx >= prev.walkSteps.length) {
          return prev;
        }
        return {
          ...prev,
          walkSteps: prev.walkSteps.filter((_, idx) => idx !== stepIdx),
        };
      });
    },

    clearWalk(): void {
      store.set((prev) => (prev.walkSteps.length === 0 ? prev : { ...prev, walkSteps: [] }));
    },

    setTimelineOpen(open: boolean): void {
      store.set((prev) => (prev.timelineOpen === open ? prev : { ...prev, timelineOpen: open }));
    },

    setXyMode(mode: XyMode): void {
      store.set((prev) => (prev.xyMode === mode ? prev : { ...prev, xyMode: mode }));
    },

    resetSession(): void {
      store.reset();
    },
  };
}

const defaultController = createOnfinthesStore();

export const onfinthesStore = defaultController.store;
export const getActiveCell = defaultController.getActiveCell;
export const selectCell = defaultController.selectCell;
export const updateChamber = defaultController.updateChamber;
export const setMiddleSlot = defaultController.setMiddleSlot;
export const setActiveTable = defaultController.setActiveTable;
export const setActiveLens = defaultController.setActiveLens;
export const applyBridge = defaultController.applyBridge;
export const updateVoice = defaultController.updateVoice;
export const jumpToWalkStep = defaultController.jumpToWalkStep;
export const removeWalkStep = defaultController.removeWalkStep;
export const clearWalk = defaultController.clearWalk;
export const setTimelineOpen = defaultController.setTimelineOpen;
export const setXyMode = defaultController.setXyMode;
export const resetSession = defaultController.resetSession;
