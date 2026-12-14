/**
 * Wiki rail: picks the one analysis panel the switcher column shows, and pins panels into their own columns on wide
 * screens. Each entry carries a live count or verdict.
 */
import { useMemo } from 'react';
import { chooseAxes3d, rankAxes3d, type AxisRank } from '../../../lib/harmonic-field';
import type { LabSlow } from '../state/context';
import { effectiveLatMode, isoOf, latAvail } from '../state/derive';
import {
  DEFAULT_VIEWS,
  PAIRS_ID,
  PAIRS_LABEL,
  isViz,
  vizName,
  type PanelId,
  type VizId,
  type VizView,
} from '../state/layout';
import type { LabLiveState } from '../state/liveStore';
import { noteRender } from '../state/renderProbe';
import { VIEW_TIP, type VizSettings } from '../state/vizState';
import type { TipKey } from '../texts';
import { PinIcon } from './icons';
import { PinMenu } from './PinMenu';
import { reachSummary } from './ReachView';
import { Tip, useLabSlow, useLiveSelect } from './ui';
import classes from './lab.module.css';

export type { PanelId } from '../state/layout';

export const PANELS: { id: PanelId; label: string; tip: TipKey }[] = [
  { id: 'chords', label: 'Chords', tip: 'chords' },
  { id: 'shelf', label: 'Shelf', tip: 'shelfPanel' },
  { id: 'composites', label: 'Composites', tip: 'compositesPanel' },
  { id: 'spectrum', label: 'Spectrum', tip: 'spectrum' },
  { id: PAIRS_ID, label: PAIRS_LABEL, tip: 'matrix' },
  { id: 'keys', label: 'Keys', tip: 'keysModes' },
  { id: 'modes', label: 'Modes', tip: 'modes' },
  { id: 'viz1', label: vizName('viz1', DEFAULT_VIEWS.viz1), tip: 'lattice' },
  { id: 'viz2', label: vizName('viz2', DEFAULT_VIEWS.viz2), tip: 'edoFit' },
  { id: 'viz3', label: vizName('viz3', DEFAULT_VIEWS.viz3), tip: 'dissCurve' },
  { id: 'viz4', label: vizName('viz4', DEFAULT_VIEWS.viz4), tip: 'liveRoughness' },
  { id: 'viz5', label: vizName('viz5', DEFAULT_VIEWS.viz5), tip: 'isoKeyboard' },
  { id: 'retuner', label: 'Retuner', tip: 'retunerPanel' },
];
/** A panel's name; a visualizer is named after the view it shows now (`view` says which). */
export const panelLabel = (id: PanelId, view?: (id: VizId) => VizView) =>
  isViz(id) && view ? vizName(id, view(id)) : (PANELS.find((p) => p.id === id)?.label ?? id);
const panelTip = (id: PanelId, tip: TipKey, view: (id: VizId) => VizView): TipKey =>
  isViz(id) ? VIEW_TIP[view(id)] : tip;

const isRoughnessSounding = (s: LabLiveState): boolean =>
  s.sounding.size + s.soundingMarks.size + s.soundingGhosts.length > 0;

function RoughnessSummary() {
  noteRender('RoughnessSummary');
  const sounding = useLiveSelect(isRoughnessSounding);
  return <>{sounding ? 'sounding' : 'silent'}</>;
}

/** Rail summary of a visualizer: a live figure for its view. */
function vizSummary(view: VizView, s: VizSettings, lab: LabSlow, ranks: AxisRank[]): string {
  switch (view) {
    case 'lattice':
      const mode = effectiveLatMode(
        s.latMode,
        latAvail(lab.base.field, lab.base.rep, lab.tab.gen.method)
      );
      return mode === 'prime'
        ? `${s.dim === '3d' ? '3D' : '2D'} ${(chooseAxes3d(ranks, s.axes3).axes ?? []).join('·')}`
        : `2D ${mode === 'gen' ? 'generators' : 'factors'}`;
    case 'edo':
      return `best ${lab.an.edo.best[0] ?? '-'}`;
    case 'dissonance':
      return `${lab.an.diss.dips.length} dips`;
    case 'roughness':
      return isRoughnessSounding(lab.liveStore.get()) ? 'sounding' : 'silent';
    case 'iso':
      return `${
        new Set(
          isoOf(lab.base, s.isoG1, s.isoG2, s.isoTol)
            .filter((c) => c.note !== null)
            .map((c) => c.note)
        ).size
      } of ${lab.base.field.length}`;
    case 'reach':
      return reachSummary(lab.base, lab.state.ui.reach);
  }
}

export function summaryOf(id: PanelId, lab: LabSlow, ranks: AxisRank[]): string {
  switch (id) {
    case 'chords':
      return lab.an.chords ? String(lab.an.chords.chordsAt(lab.state.ui.tol).length) : '–';
    case 'shelf': {
      const n = lab.state.shelf.chords.length;
      return n === 1 ? '1 chord' : `${n} chords`;
    }
    case 'composites': {
      const n = lab.state.composites.list.length;
      return n === 1 ? '1 composite' : `${n} composites`;
    }
    case 'spectrum':
      return lab.an.spectrum?.prop.verdict ?? '–';
    case PAIRS_ID:
      return lab.an.pairs ? `${lab.an.pairs.N * (lab.an.pairs.N - 1)} intervals` : '–';
    case 'keys':
      return lab.an.keys ? `${lab.an.keys.completeKeys.length} of ${lab.base.field.length}` : '–';
    case 'modes':
      return lab.an.keys ? `${lab.an.keys.modeFit.length} rows` : '–';
    case 'viz1':
    case 'viz2':
    case 'viz3':
    case 'viz4':
    case 'viz5':
      return vizSummary(lab.viz.view(id), lab.viz.settings(id), lab, ranks);
    case 'retuner':
      return `${lab.state.retuner.cards.length} cards`;
  }
}

interface Props {
  /** The panel the switcher shows. */
  panel: PanelId;
  onPick: (p: PanelId) => void;
  /** Pinned panels, and those of them that currently have a column. */
  pinned: ReadonlySet<PanelId>;
  shown: ReadonlySet<PanelId>;
  /** Unpin a pinned panel. */
  onTogglePin: (p: PanelId) => void;
  /** Pin an unpinned panel on the inner end of a side. */
  onPin: (p: PanelId, side: 'left' | 'right') => void;
}

export function Rail({ panel, onPick, pinned, shown, onTogglePin, onPin }: Props) {
  noteRender('Rail');
  const lab = useLabSlow();
  const viz = lab.viz;
  const { field, rep, idx } = lab.base;
  // Auto follows the best fit to the selected notes
  const ranks = useMemo(() => rankAxes3d(field, rep, idx), [field, rep, idx]);
  return (
    <nav className={classes.rail} aria-label="Analysis panels">
      <Tip k="analysisRail">
        <span className={classes.railHead}>Analysis</span>
      </Tip>
      <div role="tablist" aria-orientation="vertical" className={classes.railList}>
        {PANELS.map((p) => {
          const isPinned = pinned.has(p.id);
          const isShown = shown.has(p.id);
          const label = panelLabel(p.id, viz.view);
          return (
            <div key={p.id} className={classes.railRow}>
              <Tip
                k={panelTip(p.id, p.tip, viz.view)}
                as="control"
                block
                extra={isViz(p.id) ? label : undefined}
              >
                <button
                  type="button"
                  role="tab"
                  id={`tab-${p.id}`}
                  aria-selected={panel === p.id}
                  aria-controls="analysis-panel"
                  className={classes.railItem}
                  data-wide={isViz(p.id) ? 'true' : undefined}
                  onClick={() => onPick(p.id)}
                >
                  <span className={classes.railLabel}>{label}</span>
                  <span className={classes.railCount}>
                    {isViz(p.id) && viz.view(p.id) === 'roughness' ? (
                      <RoughnessSummary />
                    ) : (
                      summaryOf(p.id, lab, ranks)
                    )}
                  </span>
                </button>
              </Tip>
              <Tip
                k="pinPanel"
                as="control"
                extra={
                  isPinned && !isShown
                    ? 'Pinned, but there is no room for its column at this width.'
                    : undefined
                }
              >
                {isPinned ? (
                  <button
                    type="button"
                    className={classes.pinBtn}
                    aria-pressed
                    aria-label={`Unpin ${label}${isShown ? '' : ' (no room at this width)'}`}
                    data-state={isShown ? 'shown' : 'hidden'}
                    onClick={() => onTogglePin(p.id)}
                  >
                    <PinIcon />
                  </button>
                ) : (
                  <PinMenu onPin={(side) => onPin(p.id, side)}>
                    <button
                      type="button"
                      className={classes.pinBtn}
                      aria-pressed={false}
                      aria-label={`Pin ${label} as a column`}
                      data-state="off"
                    >
                      <PinIcon />
                    </button>
                  </PinMenu>
                )}
              </Tip>
            </div>
          );
        })}
      </div>
    </nav>
  );
}
