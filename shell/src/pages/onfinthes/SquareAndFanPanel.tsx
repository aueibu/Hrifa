import { useState } from 'react';
import { UnstyledButton } from '@mantine/core';
import {
  growSquare,
  type Bridge,
  type BridgeTable,
  type Cell,
  type SquareAnalysisContext,
  type SquareMoveLine,
} from '../../lib/onfinthes';
import { Button, SegmentedControl } from '../../ui';
import {
  computeSchillingerForLine,
  computeSquareLineDirections,
  computeVoiceTransitions,
  formatSignedCents,
  spectrumDotClass,
  spectrumLabel,
  type VoiceTransitionRow,
} from './onfinthesHelpers';
import { selectLensScores } from './onfinthesStore';
import classes from './OnfinthesPage.module.css';

interface SquareAndFanPanelProps {
  cell: Cell;
  ctx: SquareAnalysisContext;
  middleSlot: 0 | 1 | 2;
  activeTable: BridgeTable;
  activeLensId: string;
  prevTrioKey: string | null;
  orderedBridges: readonly Bridge[];
  hoveredBridgeId: string | null;
  selectedBridge: Bridge | null;
  onHoverBridge: (id: string | null) => void;
  onSelectBridge: (id: string) => void;
  onSetMiddleSlot: (slot: 0 | 1 | 2) => void;
  onSetActiveTable: (table: BridgeTable) => void;
  onSetActiveLens: (lensId: string) => void;
  onPreviewBridge: (bridge: Bridge) => void;
  onWalkBridge: (bridge: Bridge) => void;
}

const TABLE_TAB_OPTIONS: { value: BridgeTable; label: string }[] = [
  { value: 'harmonic', label: 'Harmonic' },
  { value: 'timbral', label: 'Klangfarben' },
  { value: 'rhythmic', label: 'Rhythmic' },
];

export function SquareAndFanPanel({
  cell,
  ctx,
  middleSlot,
  activeTable,
  activeLensId,
  prevTrioKey,
  orderedBridges,
  hoveredBridgeId,
  selectedBridge,
  onHoverBridge,
  onSelectBridge,
  onSetMiddleSlot,
  onSetActiveTable,
  onSetActiveLens,
  onPreviewBridge,
  onWalkBridge,
}: SquareAndFanPanelProps) {
  const [showVoicesAndSisters, setShowVoicesAndSisters] = useState(false);

  const activeLens = selectLensScores(ctx, activeLensId, prevTrioKey);
  const topTarget = activeLens.suggestion.targetNum;
  const sortedTrio = ctx.square.workingTrio.slice().sort((a, b) => a - b);

  // Square-line bridges for the 5-Line Geometric Fan (never hidden-gated)
  const fanBridges =
    activeTable === 'harmonic'
      ? orderedBridges.filter((b) => b.kind === 'square-move')
      : activeTable === 'timbral'
        ? orderedBridges.filter((b) => b.kind === 'held-color')
        : orderedBridges.filter((b) => b.kind === 'line-durations');

  const schillingerByLineId = new Map<string, Bridge>();
  if (activeTable === 'rhythmic') {
    for (const b of orderedBridges) {
      if (b.kind === 'schillinger' && b.line) {
        schillingerByLineId.set(b.line.id, b);
      }
    }
  }

  const fanBridgeIds = new Set(fanBridges.map((b) => b.id));
  const nonSquareBridges = orderedBridges.filter((b) => !fanBridgeIds.has(b.id));

  const displayBridge =
    (hoveredBridgeId ? orderedBridges.find((b) => b.id === hoveredBridgeId) : null) ??
    selectedBridge ??
    fanBridges[0] ??
    orderedBridges[0] ??
    null;

  const transitions: VoiceTransitionRow[] = computeVoiceTransitions(
    cell,
    displayBridge,
    ctx.square,
    ctx.activeIndices
  );

  // Highlight coordinates and signed cents on the 3x3 square for the hovered/active line
  const activeLine: SquareMoveLine | null = displayBridge?.line ?? null;
  const hlCoordKeys = new Set(activeLine ? activeLine.coords.map(([r, c]) => `${r},${c}`) : []);
  const lineDirections = activeLine
    ? computeSquareLineDirections(cell, ctx.square, activeLine, ctx.activeIndices, ctx.heldIndices)
    : null;
  const hasSquareHighlight = hlCoordKeys.size > 0;

  const topHarmonicSquareBridge =
    (activeLensId === 'combined' ? fanBridges.find((b) => b.rankPriority === 0) : undefined) ??
    fanBridges[0] ??
    orderedBridges[0] ??
    null;

  const renderFanTileBody = (bridge: Bridge, ln: SquareMoveLine) => {
    const dirs = computeSquareLineDirections(
      cell,
      ctx.square,
      ln,
      ctx.activeIndices,
      ctx.heldIndices
    );

    if (activeTable === 'harmonic') {
      const childSq = growSquare(ln.nums, middleSlot, cell.polarity);
      const topSet = new Set(ln.nums);
      return (
        <div className={classes.childMini}>
          {childSq.grid.flat().map((v, idx) => {
            const info = topSet.has(v) ? dirs.get(v) : undefined;
            const cls =
              info?.dir === 'held'
                ? `${classes.childCell} ${classes.childCellHeld}`
                : info?.dir === 'up'
                  ? `${classes.childCell} ${classes.childCellUp}`
                  : info?.dir === 'down'
                    ? `${classes.childCell} ${classes.childCellDown}`
                    : classes.childCell;
            return (
              <span key={`${idx}-${v}`} className={cls}>
                {v}
              </span>
            );
          })}
        </div>
      );
    }

    if (activeTable === 'timbral') {
      const rows = computeVoiceTransitions(cell, bridge, ctx.square, ctx.activeIndices);
      return (
        <div className={classes.klangMiniList}>
          {rows.map((tr) => {
            if (tr.held) {
              return (
                <div
                  key={tr.voiceIdx}
                  className={`${classes.klangMiniItem} ${classes.klangMiniItemSwapped}`}
                >
                  <span>{`${tr.fromNum} HOLD`}</span>
                  <span>{`${spectrumLabel(tr.fromSpec)}→${spectrumLabel(tr.toSpec)}`}</span>
                </div>
              );
            }
            return (
              <div key={tr.voiceIdx} className={classes.klangMiniItem}>
                <span>{`${tr.fromNum}→${tr.toNum}`}</span>
                <span className={tr.centsDelta >= 0 ? classes.deltaUp : classes.deltaDown}>
                  {formatSignedCents(tr.centsDelta)}
                </span>
              </div>
            );
          })}
        </div>
      );
    }

    const sch = computeSchillingerForLine(ln, ctx.square.center);
    return (
      <>
        <div className={classes.rhyBar}>
          {ln.sortedNums.map((d) => {
            const info = dirs.get(d);
            const segCls =
              info?.dir === 'up'
                ? `${classes.rhySeg} ${classes.rhySegUp}`
                : info?.dir === 'down'
                  ? `${classes.rhySeg} ${classes.rhySegDown}`
                  : classes.rhySeg;
            return (
              <div key={d} className={segCls} style={{ flex: `${d} 0 0` }}>
                {d}
              </div>
            );
          })}
        </div>
        <span className={classes.metaNote}>{sch.label}</span>
      </>
    );
  };

  return (
    <section className={classes.panel} aria-label="3x3 Number Square and Moves">
      <div className={classes.panelHeader}>
        <h2 className={classes.panelTitle}>3×3 Square &amp; Moves</h2>
        <span className={classes.panelMeta}>
          {`Sum ${ctx.square.magicSum} · World ${ctx.world.sizeLabel}`}
        </span>
        <SegmentedControl
          size="xs"
          aria-label="Bridge Table"
          value={activeTable}
          onChange={(val) => {
            if (val === 'harmonic' || val === 'timbral' || val === 'rhythmic') {
              onSetActiveTable(val);
            }
          }}
          data={TABLE_TAB_OPTIONS}
        />
      </div>

      <div className={classes.panelBodyScroll}>
        {/* Top Row: 3x3 Number Square + Voice Motion Ledger */}
        <div className={classes.topSplit}>
          <div className={classes.squareWrap}>
            <div
              className={
                hasSquareHighlight
                  ? `${classes.squareGrid} ${classes.squareGridDim}`
                  : classes.squareGrid
              }
              data-testid="number-square"
            >
              {ctx.square.grid.flatMap((row, rowIdx) =>
                row.map((val, colIdx) => {
                  const isChordTone = ctx.square.chordSet.has(val);
                  const isSeat = !ctx.square.isEvenlySpaced && rowIdx === 0 && colIdx === 1;
                  const isTopRowSwap =
                    !ctx.square.isEvenlySpaced &&
                    rowIdx === 0 &&
                    (colIdx === 0 || colIdx === 2) &&
                    isChordTone;
                  const isHl = hlCoordKeys.has(`${rowIdx},${colIdx}`);
                  const lightScore = activeLens.scores[val] ?? ctx.light.light[val] ?? 0;

                  let hlClass = '';
                  let subText = isSeat
                    ? 'Seat'
                    : isChordTone
                      ? 'Chord'
                      : topTarget === val
                        ? `Top ${lightScore.toFixed(2)}`
                        : lightScore.toFixed(2);

                  if (isHl && lineDirections) {
                    const dirInfo = lineDirections.get(val);
                    if (!dirInfo || dirInfo.dir === 'held') {
                      hlClass = classes.sqTileHeld;
                      subText = '0¢';
                    } else if (dirInfo.dir === 'up') {
                      hlClass = classes.sqTileUp;
                      subText = formatSignedCents(dirInfo.cents);
                    } else {
                      hlClass = classes.sqTileDown;
                      subText = formatSignedCents(dirInfo.cents);
                    }
                  }

                  const tileCls = [
                    classes.sqTile,
                    isChordTone ? classes.sqTileChord : '',
                    isSeat ? classes.sqTileSeat : '',
                    isTopRowSwap ? classes.sqTileButton : '',
                    hasSquareHighlight && !isHl ? classes.sqTileDimTarget : '',
                    hlClass,
                  ]
                    .filter(Boolean)
                    .join(' ');

                  const litPct = isChordTone
                    ? 0
                    : Math.round(Math.max(0, Math.min(1, lightScore)) * 100);

                  const inner = (
                    <>
                      <span className={classes.sqNum}>{val}</span>
                      <span className={classes.sqSub}>{subText}</span>
                      {litPct > 0 && (
                        <span className={classes.sqLightBar} style={{ width: `${litPct}%` }} />
                      )}
                    </>
                  );

                  if (isTopRowSwap) {
                    const targetSlot = sortedTrio.indexOf(val);
                    const nextSlot: 0 | 1 | 2 =
                      targetSlot === 0 || targetSlot === 1 || targetSlot === 2 ? targetSlot : 1;
                    return (
                      <UnstyledButton
                        key={`${rowIdx}-${colIdx}-${val}`}
                        type="button"
                        className={tileCls}
                        data-coord={`${rowIdx},${colIdx}`}
                        aria-label={`Set ${val} as Top-Center Seat`}
                        onClick={() => onSetMiddleSlot(nextSlot)}
                      >
                        {inner}
                      </UnstyledButton>
                    );
                  }

                  return (
                    <div
                      key={`${rowIdx}-${colIdx}-${val}`}
                      className={tileCls}
                      data-coord={`${rowIdx},${colIdx}`}
                    >
                      {inner}
                    </div>
                  );
                })
              )}
            </div>

            {ctx.square.isEvenlySpaced ? (
              <p className={classes.metaNote}>
                Evenly spaced chord: center seat fixed automatically.
              </p>
            ) : (
              <p className={classes.metaNote}>
                Click top-left or top-right chord cell to swap Top-Center Seat (0,1).
              </p>
            )}
          </div>

          <div className={classes.ledgerBox} data-testid="voice-motion-ledger">
            <div className={classes.ledgerHead}>
              <span className={classes.ledgerTitle}>
                {displayBridge
                  ? `${displayBridge.line ? displayBridge.line.label : displayBridge.title} · ${displayBridge.targetCell.ratioSummary}`
                  : cell.ratioSummary}
              </span>
              {displayBridge && (
                <div className={classes.ledgerActions}>
                  <span
                    className={
                      displayBridge.world === 'stays'
                        ? `${classes.badge} ${classes.badgeAccent}`
                        : classes.badge
                    }
                  >
                    {displayBridge.world}
                  </span>
                  <Button
                    size="xs"
                    variant="default"
                    onClick={() => onPreviewBridge(displayBridge)}
                  >
                    Preview
                  </Button>
                  <Button size="xs" variant="filled" onClick={() => onWalkBridge(displayBridge)}>
                    Walk
                  </Button>
                </div>
              )}
            </div>

            <div className={classes.ledgerTable}>
              {transitions.map((tr) => {
                const rowCls = tr.timbreSwapped
                  ? `${classes.voiceLine} ${classes.voiceLineSwapped}`
                  : tr.held
                    ? `${classes.voiceLine} ${classes.voiceLineHeld}`
                    : classes.voiceLine;
                const dotFrom = spectrumDotClass(tr.fromSpec);
                const dotTo = spectrumDotClass(tr.toSpec);

                return (
                  <div key={tr.voiceIdx} className={rowCls}>
                    <span>{`V${tr.voiceIdx + 1} · ${tr.fromNum}`}</span>
                    <span className={classes.matTag}>
                      <span
                        className={`${classes.dot} ${classes[`dot${dotFrom[0].toUpperCase()}${dotFrom.slice(1)}`]}`}
                      />
                      <span>{spectrumLabel(tr.fromSpec)}</span>
                    </span>
                    <span className={classes.voiceOp}>
                      {tr.timbreSwapped ? '⇄' : tr.held ? '=' : '→'}
                    </span>
                    <span>
                      {tr.timbreSwapped ? (
                        <span className={classes.matTag}>
                          <span>{`${tr.toNum} ·`}</span>
                          <span
                            className={`${classes.dot} ${classes[`dot${dotTo[0].toUpperCase()}${dotTo.slice(1)}`]}`}
                          />
                          <span>{spectrumLabel(tr.toSpec)}</span>
                        </span>
                      ) : tr.held ? (
                        <span className={classes.deltaHeld}>{`${tr.toNum} (0¢)`}</span>
                      ) : (
                        <>
                          <span>{`${tr.toNum} `}</span>
                          <span
                            className={tr.centsDelta >= 0 ? classes.deltaUp : classes.deltaDown}
                          >
                            {formatSignedCents(tr.centsDelta)}
                          </span>
                        </>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>

            {displayBridge && <p className={classes.metaNote}>{displayBridge.why}</p>}

            <div className={classes.tileRow} data-testid="top-light-suggestion">
              <span className={classes.metaNote}>
                {topHarmonicSquareBridge ? topHarmonicSquareBridge.title : 'No suggestion'}
              </span>
              <span className={classes.badge}>
                {topTarget !== null ? `Target ${topTarget}` : 'Target —'}
              </span>
            </div>
          </div>
        </div>

        {/* Family Lens Bar */}
        <div className={classes.lensBar} data-testid="family-lens-bar">
          <div className={classes.lensRow}>
            <span className={classes.lensGroupLabel}>Lens:</span>
            <Button
              size="xs"
              variant={activeLensId === 'combined' ? 'filled' : 'default'}
              onClick={() => onSetActiveLens('combined')}
            >
              Combined Light
            </Button>
            {ctx.light.mothers.map((m) => (
              <Button
                key={m.id}
                size="xs"
                variant={activeLensId === m.id ? 'filled' : 'default'}
                onClick={() => onSetActiveLens(m.id)}
              >
                {m.label}
              </Button>
            ))}
            {ctx.family.available &&
              ctx.family.daughters.map((d) => (
                <Button
                  key={d.id}
                  size="xs"
                  variant={activeLensId === d.id ? 'filled' : 'default'}
                  onClick={() => onSetActiveLens(d.id)}
                >
                  {d.label}
                </Button>
              ))}
            <Button
              size="xs"
              variant={showVoicesAndSisters ? 'filled' : 'default'}
              onClick={() => setShowVoicesAndSisters((prev) => !prev)}
            >
              Voices &amp; Sisters
            </Button>
          </div>

          {showVoicesAndSisters && ctx.family.available && (
            <div className={classes.lensRow}>
              {ctx.family.voices.map((v) => (
                <Button
                  key={v.id}
                  size="xs"
                  variant={activeLensId === v.id ? 'filled' : 'default'}
                  onClick={() => onSetActiveLens(v.id)}
                >
                  {v.label}
                </Button>
              ))}
              {ctx.family.sisters.map((s) => (
                <Button
                  key={s.id}
                  size="xs"
                  variant={activeLensId === s.id ? 'filled' : 'default'}
                  onClick={() => onSetActiveLens(s.id)}
                >
                  {s.label}
                </Button>
              ))}
            </div>
          )}

          {!activeLens.isCombined && (
            <div className={classes.lensStatusBar} data-testid="active-lens-banner">
              <span className={classes.metaNote}>
                {`Lens: ${activeLens.label} · Re-orders all moves without hiding any bridge`}
              </span>
              <Button size="xs" variant="default" onClick={() => onSetActiveLens('combined')}>
                Reset to Combined
              </Button>
            </div>
          )}
        </div>

        {/* 5-Line Geometric Fan */}
        <div className={classes.sectionLabel}>
          <span>
            {activeTable === 'harmonic'
              ? '5 Square Lines (stays · child 3×3 squares)'
              : activeTable === 'timbral'
                ? '5 Square Lines (stays · held-voice timbre swaps)'
                : '5 Square Lines (stays · proportional bars & Schillinger a ÷ b)'}
          </span>
          <span className={classes.panelMeta}>{`${fanBridges.length} square lines`}</span>
        </div>

        <div className={classes.fanGrid} data-testid="five-line-fan">
          {fanBridges.map((bridge) => {
            const ln = bridge.line;
            if (!ln) {
              return null;
            }
            const isSelected = displayBridge?.id === bridge.id;
            const schBridge = schillingerByLineId.get(ln.id);
            return (
              <div
                key={bridge.id}
                className={classes.fanTile}
                data-active={isSelected ? 'true' : 'false'}
                data-bridge-id={bridge.id}
                onMouseEnter={() => onHoverBridge(bridge.id)}
                onMouseLeave={() => onHoverBridge(null)}
              >
                <UnstyledButton
                  type="button"
                  className={classes.fanTileBtn}
                  onFocus={() => onHoverBridge(bridge.id)}
                  onBlur={() => onHoverBridge(null)}
                  onClick={() => onSelectBridge(bridge.id)}
                >
                  <div className={classes.tileRow}>
                    <span className={classes.tileTitle}>{ln.label}</span>
                    <span className={classes.tileChord}>{ln.sortedNums.join(':')}</span>
                  </div>
                  <div className={classes.tileRow}>
                    <span
                      className={
                        bridge.rankPriority === 0
                          ? `${classes.badge} ${classes.badgeAccent}`
                          : classes.badge
                      }
                    >
                      {bridge.rankTag ?? `${Math.round(bridge.lightScore * 100)}%`}
                    </span>
                    <span className={classes.panelMeta}>
                      {`${Math.round(bridge.lightScore * 100)}%`}
                    </span>
                  </div>
                  {renderFanTileBody(bridge, ln)}
                </UnstyledButton>

                <div className={classes.fanActions}>
                  <Button size="xs" variant="default" onClick={() => onPreviewBridge(bridge)}>
                    Preview
                  </Button>
                  {schBridge && (
                    <Button
                      size="xs"
                      variant="default"
                      onClick={() => onWalkBridge(schBridge)}
                      title={schBridge.title}
                    >
                      Pulse
                    </Button>
                  )}
                  <Button size="xs" variant="filled" onClick={() => onWalkBridge(bridge)}>
                    Walk
                  </Button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Chord-Level / Non-Square Moves */}
        <div className={classes.sectionLabel}>
          <span>Chord-Level &amp; Non-Square Moves</span>
          <span className={classes.panelMeta}>{`${nonSquareBridges.length} moves`}</span>
        </div>

        <div className={classes.bridgeList} data-testid="chord-level-moves">
          {nonSquareBridges.map((bridge) => {
            const isSelected = displayBridge?.id === bridge.id;
            return (
              <div
                key={bridge.id}
                className={classes.bridgeRow}
                data-active={isSelected ? 'true' : 'false'}
                onMouseEnter={() => onHoverBridge(bridge.id)}
                onMouseLeave={() => onHoverBridge(null)}
              >
                <UnstyledButton
                  type="button"
                  className={classes.bridgeInfoBtn}
                  onFocus={() => onHoverBridge(bridge.id)}
                  onBlur={() => onHoverBridge(null)}
                  onClick={() => onSelectBridge(bridge.id)}
                >
                  <div className={classes.bridgeHead}>
                    <span className={classes.bridgeTitle}>{bridge.title}</span>
                    <span
                      className={
                        bridge.world === 'stays'
                          ? `${classes.badge} ${classes.badgeAccent}`
                          : classes.badge
                      }
                    >
                      {bridge.world}
                    </span>
                    <span className={classes.panelMeta}>
                      {`${Math.round(bridge.lightScore * 100)}%`}
                    </span>
                  </div>
                  <span className={classes.metaNote}>{bridge.why}</span>
                </UnstyledButton>

                <div className={classes.fanActions}>
                  <Button size="xs" variant="default" onClick={() => onPreviewBridge(bridge)}>
                    Preview
                  </Button>
                  <Button size="xs" variant="filled" onClick={() => onWalkBridge(bridge)}>
                    Walk
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
