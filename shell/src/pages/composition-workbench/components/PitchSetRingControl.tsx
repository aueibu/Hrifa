import { useMemo, useState } from 'react';
import {
  PitchRing,
  RING_R,
  type PitchRingGhost,
  type RingDotExtra,
} from '../../../components/PitchRing';
import { Button, SegmentedControl, Select, TextInput } from '../../../ui';
import { useLiveSoundingCents } from '../scene/soundingPitches';

/** Outward radial clip-note tick length and open pinhead radius (in RING_R drawing units), matching ChangeTicks proportions. */
const CLIP_TICK_LEN = 17;
const CLIP_PINHEAD_R = 3.2;
import {
  DEFAULT_PERIOD_CENTS,
  PITCH_SET_PRESETS,
  buildRingDisplayNotes,
  circularDistanceCents,
  foldCents,
  formatCentsLabel,
  formatPitchSetText,
  matchSoundingRingIndices,
  matchingPresetIdForEntries,
  nearestPitchEntry,
  parsePitchSetText,
  togglePitchAtCents,
  type PitchRingRefMode,
  type PitchSetEntry,
} from './pitchSetRingModel';
import classes from './PitchSetRingControl.module.css';

export interface PitchSetRingControlProps {
  entries: readonly PitchSetEntry[];
  onCommitEntries?: (nextEntries: PitchSetEntry[]) => void;
  clipCents?: readonly number[];
  soundingCents?: readonly number[];
  showSnapLines?: boolean;
  showClipPolygon?: boolean;
  clipLegendLabel?: string;
  showPresetRow?: boolean;
  showTextInput?: boolean;
  compact?: boolean;
  fluid?: boolean;
  disabled?: boolean;
  projectEdo?: number;
  periodCents?: number;
  initialRefMode?: PitchRingRefMode;
}

/**
 * Reusable interactive Pitch Set Ring widget wrapping the shared `<PitchRing>` component:
 * reference grid selector (`JI | 12 | EDO | Free`), live dot toggle & perimeter add,
 * clip/output overlay markers with snap lines or chord polygon, preset `<Select>`, and
 * ratio/note/cents text entry.
 */
export function PitchSetRingControl({
  entries,
  onCommitEntries,
  clipCents,
  soundingCents,
  showSnapLines = false,
  showClipPolygon = false,
  clipLegendLabel = 'Clip notes',
  showPresetRow = false,
  showTextInput = false,
  compact = false,
  fluid = false,
  disabled = false,
  projectEdo = 12,
  periodCents = DEFAULT_PERIOD_CENTS,
  initialRefMode = 'ji5',
}: PitchSetRingControlProps) {
  const hasProjectEdo = projectEdo !== 12 && projectEdo > 1 && projectEdo <= 24;
  const [refMode, setRefMode] = useState<PitchRingRefMode>(initialRefMode);
  const effectiveRefMode: PitchRingRefMode = refMode === 'edo' && !hasProjectEdo ? 'ji5' : refMode;
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const formattedText = useMemo(() => formatPitchSetText(entries), [entries]);
  const [seenText, setSeenText] = useState(formattedText);
  const [draft, setDraft] = useState(formattedText);
  const [inputError, setInputError] = useState<string | null>(null);

  if (seenText !== formattedText) {
    setSeenText(formattedText);
    setDraft(formattedText);
    setInputError(null);
  }

  const display = useMemo(
    () => buildRingDisplayNotes(entries, effectiveRefMode, projectEdo, periodCents),
    [entries, effectiveRefMode, projectEdo, periodCents]
  );

  const liveSoundingCents = useLiveSoundingCents(periodCents, soundingCents === undefined);
  const activeSoundingCents = soundingCents ?? liveSoundingCents;
  const matchedSounding = useMemo(
    () => matchSoundingRingIndices(display.notes, activeSoundingCents, periodCents),
    [display.notes, activeSoundingCents, periodCents]
  );
  const soundingGhosts = useMemo<PitchRingGhost[] | undefined>(() => {
    if (matchedSounding.ghosts.length === 0 || periodCents <= 0) {
      return undefined;
    }
    return matchedSounding.ghosts.map((cents, index) => ({
      key: `sounding-ghost-${index}`,
      turn: foldCents(cents, periodCents) / periodCents,
      ariaLabel: `Sounding pitch ${formatCentsLabel(cents)}`,
      title: formatCentsLabel(cents),
    }));
  }, [matchedSounding.ghosts, periodCents]);

  const matchingPresetId = useMemo(
    () => matchingPresetIdForEntries(entries, periodCents),
    [entries, periodCents]
  );
  const selectedPresetLabel =
    PITCH_SET_PRESETS.find((preset) => preset.id === matchingPresetId)?.label ?? '';

  const readOnly = disabled || !onCommitEntries;
  const hasClipOverlay = Boolean(clipCents && clipCents.length > 0);
  const showChordPoly = Boolean(showClipPolygon && clipCents && clipCents.length >= 2);

  const commitText = () => {
    if (readOnly) {
      return;
    }
    const parsed = parsePitchSetText(draft, periodCents);
    if (!parsed.ok) {
      setInputError(parsed.error);
      return;
    }
    setInputError(null);
    onCommitEntries(parsed.entries);
  };

  const refOptions = [
    { value: 'ji5', label: 'JI' },
    { value: '12', label: '12' },
    ...(hasProjectEdo ? [{ value: 'edo', label: String(projectEdo) }] : []),
    { value: 'free', label: 'Free' },
  ];

  const dotProps = (index: number): RingDotExtra => ({
    onMouseEnter: () => setHoverIndex(index),
    onMouseLeave: () => setHoverIndex((cur) => (cur === index ? null : cur)),
    ...(readOnly
      ? {}
      : {
          onClick: (event) => {
            event.stopPropagation();
            const note = display.notes[index];
            const isSelected = display.selected.has(index);
            onCommitEntries(
              togglePitchAtCents(
                entries,
                note.cents,
                12,
                isSelected ? undefined : note.label,
                periodCents
              )
            );
          },
          onKeyDown: (event) => {
            if (event.key !== 'Enter') {
              return;
            }
            event.preventDefault();
            event.stopPropagation();
            const note = display.notes[index];
            const isSelected = display.selected.has(index);
            onCommitEntries(
              togglePitchAtCents(
                entries,
                note.cents,
                12,
                isSelected ? undefined : note.label,
                periodCents
              )
            );
          },
        }),
  });

  return (
    <div className={classes.root}>
      <div className={readOnly ? `${classes.ringWell} ${classes.ringReadOnly}` : classes.ringWell}>
        <div className={classes.ringTopRow}>
          <span className={classes.countText}>
            {entries.length} {entries.length === 1 ? 'pitch' : 'pitches'}
          </span>
          <SegmentedControl
            size="xs"
            aria-label="Reference grid"
            value={effectiveRefMode}
            onChange={(value) => setRefMode(value as PitchRingRefMode)}
            data={refOptions}
          />
        </div>
        <PitchRing
          radius={RING_R}
          periodCents={periodCents}
          notes={display.notes}
          selected={display.selected}
          sounding={matchedSounding.sounding}
          ghosts={soundingGhosts}
          hover={hoverIndex}
          showSubsetPolygon
          showChordPolygon={showChordPoly}
          chordCents={showChordPoly ? clipCents : undefined}
          minHalfPadding={hasClipOverlay ? 20 : undefined}
          className={
            fluid ? classes.ringSvgFluid : compact ? classes.ringSvgCompact : classes.ringSvg
          }
          ariaLabel={`Pitch set ring with ${entries.length} active pitches`}
          dotProps={dotProps}
          onRingClick={
            readOnly
              ? undefined
              : (cents) =>
                  onCommitEntries(togglePitchAtCents(entries, cents, 12, undefined, periodCents))
          }
          overlay={
            hasClipOverlay
              ? ({ at, R, k }) => (
                  <>
                    {showSnapLines &&
                      clipCents?.map((c, idx) => {
                        const nearest = nearestPitchEntry(entries, c, periodCents);
                        if (!nearest || circularDistanceCents(nearest.cents, c, periodCents) <= 2) {
                          return null;
                        }
                        const p1 = at(c);
                        const p2 = at(nearest.cents);
                        return (
                          <line
                            key={`snap-${idx}`}
                            data-testid="clip-snap-line"
                            className={classes.snapLine}
                            x1={p1.x}
                            y1={p1.y}
                            x2={p2.x}
                            y2={p2.y}
                          />
                        );
                      })}
                    {clipCents?.map((c, idx) => {
                      const tickLen = CLIP_TICK_LEN * k;
                      const headR = CLIP_PINHEAD_R * k;
                      const startPt = at(c, R);
                      const stemEndPt = at(c, R + tickLen - 2 * headR);
                      const headPt = at(c, R + tickLen - headR);
                      return (
                        <g key={`clip-${idx}`} data-testid="clip-ring-tick">
                          <line
                            className={classes.clipTickLine}
                            x1={startPt.x}
                            y1={startPt.y}
                            x2={stemEndPt.x}
                            y2={stemEndPt.y}
                          />
                          <circle
                            className={classes.clipTickHead}
                            cx={headPt.x}
                            cy={headPt.y}
                            r={headR}
                          />
                        </g>
                      );
                    })}
                  </>
                )
              : undefined
          }
        />
        {hasClipOverlay && (
          <div className={classes.legend}>
            <span className={classes.legendItem}>
              <span className={classes.swatchSolid} aria-hidden="true" />
              Pitch set
            </span>
            <span className={classes.legendItem}>
              <svg
                width="12"
                height="12"
                viewBox="0 0 12 12"
                fill="none"
                aria-hidden="true"
                className={classes.swatchClip}
              >
                <line
                  x1="1"
                  y1="6"
                  x2="6.5"
                  y2="6"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeDasharray="2.5 1.5"
                />
                <circle cx="9" cy="6" r="2.25" stroke="currentColor" strokeWidth="1.5" />
              </svg>
              {clipLegendLabel}
            </span>
          </div>
        )}
      </div>

      {showPresetRow && (
        <div className={classes.controlRow}>
          <Select
            className={classes.grow}
            aria-label="Load pitch set preset"
            placeholder="Load preset..."
            allowDeselect={false}
            disabled={readOnly}
            data={PITCH_SET_PRESETS.map((preset) => ({ value: preset.id, label: preset.label }))}
            value={matchingPresetId}
            searchValue={selectedPresetLabel}
            comboboxProps={{ transitionProps: { duration: 0 } }}
            onChange={(value) => {
              if (!value || readOnly) {
                return;
              }
              const preset = PITCH_SET_PRESETS.find((item) => item.id === value);
              if (preset) {
                setInputError(null);
                setDraft(formatPitchSetText(preset.entries));
                onCommitEntries([...preset.entries]);
              }
            }}
          />
        </div>
      )}

      {showTextInput && (
        <div className={classes.controlRow}>
          <TextInput
            className={`${classes.grow} ${classes.monoInput}`}
            aria-label="Pitch set ratios or notes"
            placeholder="e.g. 1/1, 9/8, 5/4, 3/2"
            value={draft}
            disabled={readOnly}
            onChange={(event) => {
              setDraft(event.currentTarget.value);
              if (inputError !== null) {
                setInputError(null);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                commitText();
                event.currentTarget.blur();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                setDraft(formattedText);
                setInputError(null);
                event.currentTarget.blur();
              }
            }}
          />
          <Button size="compact-xs" variant="default" disabled={readOnly} onClick={commitText}>
            Set
          </Button>
        </div>
      )}

      {inputError !== null && (
        <div className={classes.errorLine} role="status">
          {inputError}
        </div>
      )}
    </div>
  );
}
