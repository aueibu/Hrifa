import { createPersistedStore } from '../../../lib/core';
import {
  DEFAULT_SCORE_HOUSE_STYLE,
  isScoreHouseStyle,
  type ScoreHouseStyle,
} from '../components/ScorePanel/houseStyle';
import type { ScoreScope, ScoreSourceMode } from './scoreAdapter';

export const SCORE_SESSION_KEY = 'hrifa.score-session.v1';
export const MIN_SCORE_ZOOM = 40;
export const MAX_SCORE_ZOOM = 240;
export const SCORE_ZOOM_STEP = 10;

export interface ScoreSession {
  readonly scope: ScoreScope;
  readonly sourceMode: ScoreSourceMode;
  readonly customTrackIds: readonly string[];
  readonly customObjectIds: readonly string[];
  readonly playShownOnly: boolean;
  readonly showDynamics: boolean;
  readonly showSlurs: boolean;
  readonly staccatoShorthand: boolean;
  readonly divisi: boolean;
  readonly showObjectBoundaries: boolean;
  readonly showSagittalCommas: boolean;
  readonly lightPaper: boolean;
  readonly scoreStyle: ScoreHouseStyle;
  readonly zoom: number;
}

export const DEFAULT_SCORE_SESSION: ScoreSession = {
  scope: 'full',
  sourceMode: 'realized',
  customTrackIds: [],
  customObjectIds: [],
  playShownOnly: false,
  showDynamics: true,
  showSlurs: true,
  staccatoShorthand: false,
  divisi: false,
  showObjectBoundaries: true,
  showSagittalCommas: false,
  lightPaper: false,
  scoreStyle: DEFAULT_SCORE_HOUSE_STYLE,
  zoom: 100,
};

export function clampScoreZoom(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_SCORE_SESSION.zoom;
  }
  return Math.min(MAX_SCORE_ZOOM, Math.max(MIN_SCORE_ZOOM, Math.round(value)));
}

function sanitizeIdList(raw: unknown): readonly string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item !== '' && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

export function sanitizeScoreSession(raw: unknown): ScoreSession {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return DEFAULT_SCORE_SESSION;
  }
  const obj = raw as Record<string, unknown>;
  const scope: ScoreScope =
    obj.scope === 'clip' || obj.scope === 'custom' || obj.scope === 'full'
      ? obj.scope
      : DEFAULT_SCORE_SESSION.scope;
  const sourceMode: ScoreSourceMode =
    obj.sourceMode === 'realized' || obj.sourceMode === 'raw'
      ? obj.sourceMode
      : DEFAULT_SCORE_SESSION.sourceMode;

  return {
    scope,
    sourceMode,
    customTrackIds: sanitizeIdList(obj.customTrackIds),
    customObjectIds: sanitizeIdList(obj.customObjectIds),
    playShownOnly: obj.playShownOnly === true,
    showDynamics: obj.showDynamics !== false,
    showSlurs: obj.showSlurs !== false,
    staccatoShorthand: obj.staccatoShorthand === true,
    divisi: obj.divisi === true,
    showObjectBoundaries: obj.showObjectBoundaries !== false,
    showSagittalCommas: obj.showSagittalCommas === true,
    lightPaper: obj.lightPaper === true,
    scoreStyle: isScoreHouseStyle(obj.scoreStyle) ? obj.scoreStyle : DEFAULT_SCORE_HOUSE_STYLE,
    zoom: clampScoreZoom(typeof obj.zoom === 'number' ? obj.zoom : DEFAULT_SCORE_SESSION.zoom),
  };
}

export const scoreSessionStore = createPersistedStore<ScoreSession>({
  key: SCORE_SESSION_KEY,
  defaultValue: DEFAULT_SCORE_SESSION,
  parse: sanitizeScoreSession,
});

function sameStringList(a: readonly string[], b: readonly string[]): boolean {
  return a === b || (a.length === b.length && a.every((item, idx) => item === b[idx]));
}

export function updateScoreSession(patch: Partial<ScoreSession>): void {
  scoreSessionStore.set((prev) => {
    const next = sanitizeScoreSession({ ...prev, ...patch });
    const customTrackIds = sameStringList(prev.customTrackIds, next.customTrackIds)
      ? prev.customTrackIds
      : next.customTrackIds;
    const customObjectIds = sameStringList(prev.customObjectIds, next.customObjectIds)
      ? prev.customObjectIds
      : next.customObjectIds;
    if (
      next.scope === prev.scope &&
      next.sourceMode === prev.sourceMode &&
      customTrackIds === prev.customTrackIds &&
      customObjectIds === prev.customObjectIds &&
      next.playShownOnly === prev.playShownOnly &&
      next.showDynamics === prev.showDynamics &&
      next.showSlurs === prev.showSlurs &&
      next.staccatoShorthand === prev.staccatoShorthand &&
      next.divisi === prev.divisi &&
      next.showObjectBoundaries === prev.showObjectBoundaries &&
      next.showSagittalCommas === prev.showSagittalCommas &&
      next.lightPaper === prev.lightPaper &&
      next.scoreStyle === prev.scoreStyle &&
      next.zoom === prev.zoom
    ) {
      return prev;
    }
    return { ...next, customTrackIds, customObjectIds };
  });
}

function toggleIdInList(list: readonly string[], id: string): readonly string[] {
  if (list.includes(id)) {
    return list.filter((entry) => entry !== id);
  }
  return [...list, id];
}

export function toggleCustomTrack(trackId: string): void {
  scoreSessionStore.set((prev) => ({
    ...prev,
    customTrackIds: toggleIdInList(prev.customTrackIds, trackId),
  }));
}

export function toggleCustomObject(objectId: string): void {
  scoreSessionStore.set((prev) => ({
    ...prev,
    customObjectIds: toggleIdInList(prev.customObjectIds, objectId),
  }));
}
