import {
  SPECTRUM_LIST,
  voiceHz,
  type Bridge,
  type Cell,
  type ChamberState,
  type SpectrumId,
  type VoiceInput,
  type WorldInfo,
} from '../../lib/onfinthes';
import { Button, ScrubNumber, Select } from '../../ui';
import { CellPitchRing } from './CellPitchRing';
import { MaterialBarcode } from './MaterialBarcode';
import classes from './OnfinthesPage.module.css';

interface VoiceInspectorPanelProps {
  cell: Cell;
  chamber: ChamberState;
  bridge: Bridge | null;
  world: WorldInfo;
  visitedCount: number;
  onUpdateVoice: (voiceIdx: number, patch: Partial<VoiceInput & { held?: boolean }>) => void;
}

const SPECTRUM_OPTIONS = SPECTRUM_LIST.map((sp) => ({
  value: sp.id,
  label: sp.name,
}));

export function VoiceInspectorPanel({
  cell,
  chamber,
  bridge,
  world,
  visitedCount,
  onUpdateVoice,
}: VoiceInspectorPanelProps) {
  const heldSet = new Set(cell.heldIndices);
  const canHold = cell.voices.length >= 4;

  return (
    <section className={`${classes.panel} ${classes.rightTopPanel}`} aria-label="Voice Inspector">
      <div className={classes.panelHeader}>
        <h2 className={classes.panelTitle}>Voices &amp; Cell</h2>
        <span className={classes.panelMeta}>{cell.ratioSummary}</span>
      </div>

      <div className={classes.panelBodyScroll}>
        <div className={classes.cellSummaryRow}>
          <CellPitchRing cell={cell} chamber={chamber} bridge={bridge} active />

          <div className={classes.metricGrid}>
            <div className={classes.metricBox}>
              <span className={classes.metricName}>Root</span>
              <span className={classes.metricVal}>{`${Math.round(cell.rootHz)} Hz`}</span>
            </div>
            <div className={classes.metricBox}>
              <span className={classes.metricName}>Roughness</span>
              <span className={classes.metricVal}>{cell.roughness.toFixed(2)}</span>
            </div>
            <div className={classes.metricBox}>
              <span className={classes.metricName}>Partials</span>
              <span className={classes.metricVal}>{cell.partialCount}</span>
            </div>
            <div className={classes.metricBox}>
              <span className={classes.metricName}>World</span>
              <span className={classes.metricVal}>{world.sizeLabel}</span>
            </div>
            <div className={classes.metricBox}>
              <span className={classes.metricName}>Visited</span>
              <span className={classes.metricVal}>{visitedCount}</span>
            </div>
            <div className={classes.metricBox}>
              <span className={classes.metricName}>Pulse</span>
              <span className={classes.metricVal}>{cell.pulse.join('·')}</span>
            </div>
          </div>
        </div>

        <div className={classes.voiceList} data-testid="voice-inspector">
          <div className={classes.voiceHeaderRow} aria-hidden="true">
            <span>Voice</span>
            <span>Material</span>
            <span>Octave</span>
            <span>Gain</span>
            <span>Hold</span>
          </div>
          {cell.voices.map((v, idx) => {
            const hz = voiceHz(cell, v);
            const isHeld = heldSet.has(idx);
            return (
              <div key={`${idx}-${v.label}`} className={classes.voiceRow}>
                <div className={classes.voiceLabelCell}>
                  <span className={classes.voiceRatio}>{`${idx + 1} · ${v.label}`}</span>
                  <span className={classes.voiceHzSub}>{`${hz.toFixed(1)} Hz`}</span>
                </div>

                <div className={classes.materialCell}>
                  <Select
                    aria-label={`Voice ${idx + 1} material`}
                    allowDeselect={false}
                    value={v.spectrumId}
                    data={SPECTRUM_OPTIONS}
                    onChange={(val) => {
                      if (
                        val === 'harmonic' ||
                        val === 'wood' ||
                        val === 'metallic' ||
                        val === 'pure'
                      ) {
                        onUpdateVoice(idx, { spectrumId: val as SpectrumId });
                      }
                    }}
                  />
                  <MaterialBarcode spectrumId={v.spectrumId} />
                </div>

                <ScrubNumber
                  aria-label={`Voice ${idx + 1} octave`}
                  value={v.octave}
                  range={[-2, 2]}
                  step={1}
                  defaultValue={0}
                  format={(o) => (o > 0 ? `+${o}` : `${o}`)}
                  onChange={(octave) => onUpdateVoice(idx, { octave })}
                />

                <ScrubNumber
                  aria-label={`Voice ${idx + 1} gain`}
                  value={v.gain}
                  range={[0.1, 1]}
                  step={0.05}
                  defaultValue={0.85}
                  format={(g) => `${Math.round(g * 100)}%`}
                  onChange={(gain) => onUpdateVoice(idx, { gain })}
                />

                <Button
                  variant={isHeld ? 'filled' : 'default'}
                  disabled={!canHold}
                  aria-pressed={isHeld}
                  title={
                    canHold
                      ? 'Hold voice out of the 3-voice square'
                      : 'Hold toggles unlock at 4+ voices'
                  }
                  onClick={() => onUpdateVoice(idx, { held: !isHeld })}
                >
                  Hold
                </Button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
