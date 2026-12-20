import { useMemo } from 'react';
import {
  PitchRing,
  type PitchRingGhost,
  type PitchRingNote,
} from '../../components/PitchRing/PitchRing';
import { effectiveDroneHz, type Bridge, type Cell, type ChamberState } from '../../lib/onfinthes';
import classes from './OnfinthesPage.module.css';

interface CellPitchRingProps {
  cell: Cell;
  chamber?: ChamberState;
  bridge?: Bridge | null;
  active?: boolean;
  compact?: boolean;
}

const foldCents = (c: number) => ((c % 1200) + 1200) % 1200;

/**
 * Shared Hrifa `PitchRing` adapter for Onfinthes cells.
 * Uses the repo's canonical `PitchRing` marks directly (`.dotOn` neutral fundamentals, `.subsetFill`
 * / `.chordFill` polygon, and `.ringGhost` Orange/Cyan marks for transition previews).
 */
export function CellPitchRing({
  cell,
  chamber,
  bridge = null,
  active = false,
  compact = false,
}: CellPitchRingProps) {
  const { notes, selected, chord, ghosts, droneCents } = useMemo(() => {
    const ringNotes: PitchRingNote[] = cell.voices.map((v, idx) => ({
      cents: foldCents(v.cents),
      label: compact ? '' : v.label,
      ariaLabel: `Voice ${idx + 1} (${v.label}, ${Math.round(foldCents(v.cents))} cents)`,
    }));

    const sel = new Set<number>(ringNotes.map((_, i) => i));
    const ch = active ? new Set<number>(ringNotes.map((_, i) => i)) : new Set<number>();

    const previewGhosts: PitchRingGhost[] = [];
    if (!compact && bridge) {
      const targetVoices = bridge.targetCell.voices;
      for (let i = 0; i < targetVoices.length; i += 1) {
        const tv = targetVoices[i];
        const sv = cell.voices[i];
        const targetFolded = foldCents(tv.cents);
        const shift = bridge.voiceShifts.find((s) => s.voiceIdx === i);
        const delta = shift ? shift.cents : sv ? tv.cents - sv.cents : 0;
        if (Math.abs(delta) < 1) {
          continue;
        }
        previewGhosts.push({
          key: `target-${i}-${tv.label}`,
          turn: targetFolded / 1200,
          tone: delta > 0 ? 'above' : 'below',
          ariaLabel: `Target ${tv.label} (${delta > 0 ? '+' : ''}${Math.round(delta)} cents)`,
          title: `${tv.label} (${delta > 0 ? '+' : ''}${Math.round(delta)}¢)`,
        });
      }
    }

    let dCents: number | null = null;
    if (chamber && cell.rootHz > 0) {
      const dHz = effectiveDroneHz(chamber, cell.rootHz);
      if (dHz > 0) {
        dCents = foldCents(1200 * Math.log2(dHz / cell.rootHz));
      }
    }

    return {
      notes: ringNotes,
      selected: sel,
      chord: ch,
      ghosts: previewGhosts,
      droneCents: dCents,
    };
  }, [active, bridge, cell, chamber, compact]);

  return (
    <div className={compact ? classes.compactRingWrap : classes.fullRingWrap}>
      <PitchRing
        notes={notes}
        periodCents={1200}
        radius={compact ? 22 : 52}
        selected={selected}
        chord={chord}
        showSubsetPolygon={!active}
        showChordPolygon={active}
        trimPolygons
        ghosts={ghosts.length > 0 ? ghosts : undefined}
        minHalfPadding={compact ? 6 : 16}
        ariaLabel={
          compact
            ? `${cell.ratioSummary} pitch ring`
            : `${cell.ratioSummary} active pitch ring${bridge ? ` previewing ${bridge.title}` : ''}`
        }
        overlay={
          droneCents !== null
            ? ({ at, C, R }) => {
                const outer = at(droneCents, R + (compact ? 2.5 : 5));
                const inner = at(droneCents, R - (compact ? 4.5 : 8));
                return (
                  <g aria-hidden="true">
                    {!compact && (
                      <line
                        x1={C}
                        y1={C}
                        x2={inner.x}
                        y2={inner.y}
                        stroke="var(--text-subtle)"
                        strokeDasharray="2 3"
                        strokeWidth={1}
                      />
                    )}
                    <line
                      x1={inner.x}
                      y1={inner.y}
                      x2={outer.x}
                      y2={outer.y}
                      stroke="var(--text-muted)"
                      strokeWidth={compact ? 1.25 : 1.75}
                    />
                  </g>
                );
              }
            : undefined
        }
      />
    </div>
  );
}
