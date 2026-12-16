import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ColorSchemeToggle } from '../../components/ColorSchemeToggle/ColorSchemeToggle';
import {
  analyzeCellSquare,
  computeHarmonicBridges,
  createStarterInventory,
  type ChamberState,
} from '../../lib/onfinthes';
import classes from './OnfinthesPage.module.css';

const DEFAULT_CHAMBER: ChamberState = {
  droneHz: 220,
  droneRatio: { num: 1, den: 1 },
  temperature: 0,
  luminosity: 0.7,
  pulsePerBar: 2,
};

export function OnfinthesPage() {
  const analysis = useMemo(() => {
    const seed = createStarterInventory()[0];
    if (!seed) {
      return null;
    }
    const ctx = analyzeCellSquare(seed, DEFAULT_CHAMBER);
    const harmonicBridges = computeHarmonicBridges(seed, DEFAULT_CHAMBER, ctx);
    const topBridge =
      harmonicBridges.find((bridge) => bridge.rankPriority === 0) ?? harmonicBridges[0];
    return { seed, ctx, topBridge };
  }, []);

  if (!analysis) {
    return null;
  }

  const { seed, ctx, topBridge } = analysis;
  const topTarget = ctx.lightSuggestion.targetNum;

  return (
    <div className={classes.root}>
      <header className={classes.topbar}>
        <Link to="/" className={classes.homeLink}>
          ← Hrifa
        </Link>
        <div className={classes.titleGroup}>
          <h1 className={classes.pageTitle}>Onfinthes</h1>
          <p className={classes.subtitle}>
            Just-intonation 3×3 harmonic square, modal partial resonance, and transition explorer.
          </p>
        </div>
        <div className={classes.grow} />
        <div className={classes.topStatus}>
          <span className={classes.badge}>{seed.ratioSummary}</span>
          <span className={classes.badge}>{`${seed.rootHz} Hz`}</span>
          <span className={classes.badge}>Audio off</span>
        </div>
        <ColorSchemeToggle />
      </header>

      <main className={classes.workspace}>
        <section className={classes.panel} aria-label="3x3 Number Square">
          <div className={classes.panelHeader}>
            <h2 className={classes.panelTitle}>3×3 Number Square</h2>
            <span className={classes.panelMeta}>
              {`Sum ${ctx.square.magicSum} · World ${ctx.world.sizeLabel}`}
            </span>
          </div>
          <div className={classes.panelBody}>
            <div className={classes.squareGrid} data-testid="number-square">
              {ctx.square.grid.flatMap((row, rowIdx) =>
                row.map((val, colIdx) => {
                  const isTopCenter = rowIdx === 0 && colIdx === 1;
                  const isChordTone = ctx.square.chordSet.has(val);
                  const isTopLight = topTarget === val;
                  const lightScore = ctx.light.light[val] ?? 0;
                  const tileClass =
                    isTopCenter || isTopLight
                      ? `${classes.tile} ${classes.tileAccent}`
                      : classes.tile;
                  const roleTag = isTopCenter
                    ? 'Seat (0,1)'
                    : isTopLight
                      ? 'Top Light'
                      : isChordTone
                        ? 'Chord'
                        : 'Candidate';
                  const detailText = isChordTone
                    ? 'Active voice'
                    : `Light ${lightScore.toFixed(2)}`;

                  return (
                    <div
                      key={`${rowIdx}-${colIdx}-${val}`}
                      className={tileClass}
                      data-coord={`${rowIdx},${colIdx}`}
                    >
                      <span className={classes.tileTag}>{roleTag}</span>
                      <span className={classes.tileNum}>{val}</span>
                      <span className={classes.tileMeta}>{detailText}</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>

        <section className={classes.panel} aria-label="Seed Summary and Light Suggestion">
          <div className={classes.panelHeader}>
            <h2 className={classes.panelTitle}>Seed &amp; Top Light</h2>
            <span className={classes.panelMeta}>Arc 0</span>
          </div>
          <div className={classes.panelBody}>
            <div className={classes.metricList}>
              <div className={classes.metricRow}>
                <span className={classes.metricName}>Active seed</span>
                <span className={classes.metricValue}>{seed.ratioSummary}</span>
              </div>
              <div className={classes.metricRow}>
                <span className={classes.metricName}>Root &amp; drone</span>
                <span className={classes.metricValue}>{`${seed.rootHz} Hz`}</span>
              </div>
              <div className={classes.metricRow}>
                <span className={classes.metricName}>Magic sum</span>
                <span className={classes.metricValue}>{ctx.square.magicSum}</span>
              </div>
              <div className={classes.metricRow}>
                <span className={classes.metricName}>World size</span>
                <span className={classes.metricValue}>{ctx.world.sizeLabel}</span>
              </div>
              <div className={classes.metricRow}>
                <span className={classes.metricName}>Audio state</span>
                <span className={classes.metricValue}>Audio off</span>
              </div>
            </div>

            <div className={classes.suggestionCard} data-testid="top-light-suggestion">
              <div className={classes.suggestionHeader}>
                <span className={classes.suggestionTitle}>
                  {topBridge ? topBridge.title : 'No harmonic bridge'}
                </span>
                <span className={classes.suggestionTarget}>
                  {topTarget !== null ? `Target ${topTarget}` : ''}
                </span>
              </div>
              {topBridge && <p className={classes.suggestionWhy}>{topBridge.why}</p>}
            </div>

            <p className={classes.scaffoldNote}>
              Read-only Arc 0 acoustic scaffold. Interactive tuning, audio synthesis, and bridge
              controls arrive in Arcs 1–4.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
