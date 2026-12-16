import { Link } from 'react-router-dom';
import { ColorSchemeToggle } from '../../components/ColorSchemeToggle/ColorSchemeToggle';
import {
  exportMicrotonalMidi,
  exportScalaScl,
  exportScoreSketchMd,
  type Cell,
  type ChamberState,
  type Fraction,
} from '../../lib/onfinthes';
import { Button, ScrubNumber, Select } from '../../ui';
import { buildSoundObjectFromWalk, triggerFileDownload } from './onfinthesHelpers';
import type { WalkStep } from './onfinthesStore';
import classes from './OnfinthesPage.module.css';

interface ChamberBarProps {
  activeCell: Cell;
  chamber: ChamberState;
  inventory: readonly Cell[];
  walkSteps: readonly WalkStep[];
  onToggleDrone: () => void;
  onUpdateChamber: (patch: Partial<ChamberState>) => void;
  onAuditionActive: () => void;
  onStopAll: () => void;
}

const ANCHOR_RATIOS: readonly { label: string; frac: Fraction }[] = [
  { label: '1/1', frac: { num: 1, den: 1 } },
  { label: '9/8', frac: { num: 9, den: 8 } },
  { label: '5/4', frac: { num: 5, den: 4 } },
  { label: '4/3', frac: { num: 4, den: 3 } },
  { label: '3/2', frac: { num: 3, den: 2 } },
  { label: '7/4', frac: { num: 7, den: 4 } },
  { label: '11/8', frac: { num: 11, den: 8 } },
  { label: '13/8', frac: { num: 13, den: 8 } },
];

export function ChamberBar({
  activeCell,
  chamber,
  inventory,
  walkSteps,
  onToggleDrone,
  onUpdateChamber,
  onAuditionActive,
  onStopAll,
}: ChamberBarProps) {
  const ratioValue = `${chamber.droneRatio?.num ?? 1}/${chamber.droneRatio?.den ?? 1}`;
  const ratioOptions = ANCHOR_RATIOS.some((r) => r.label === ratioValue)
    ? ANCHOR_RATIOS.map((r) => ({ value: r.label, label: r.label }))
    : [
        { value: ratioValue, label: ratioValue },
        ...ANCHOR_RATIOS.map((r) => ({ value: r.label, label: r.label })),
      ];

  const handleExportScl = () => {
    const scl = exportScalaScl(activeCell);
    const safeName = (activeCell.name || 'onfinthes').toLowerCase().replace(/[^a-z0-9]+/g, '_');
    triggerFileDownload(`${safeName}.scl`, scl, 'text/plain;charset=utf-8');
  };

  const handleExportMidi = () => {
    const soundObject = buildSoundObjectFromWalk(walkSteps, activeCell);
    const midi = exportMicrotonalMidi(soundObject, { title: 'Onfinthes Walk' });
    triggerFileDownload('onfinthes-walk.mid', midi.bytes, 'audio/midi');
  };

  const handleExportMd = () => {
    const soundObject = buildSoundObjectFromWalk(walkSteps, activeCell);
    const md = exportScoreSketchMd(soundObject, chamber, inventory);
    triggerFileDownload('onfinthes-score.md', md, 'text/markdown;charset=utf-8');
  };

  return (
    <header className={classes.topbar}>
      <Link to="/" className={classes.homeLink}>
        ← Hrifa
      </Link>
      <h1 className={classes.pageTitle}>Onfinthes</h1>
      <span className={classes.badge}>{activeCell.ratioSummary}</span>
      <span className={classes.badge}>{`${Math.round(activeCell.rootHz)} Hz`}</span>
      <span className={chamber.droneOn ? `${classes.badge} ${classes.badgeAccent}` : classes.badge}>
        {chamber.droneOn ? 'Drone on' : 'Audio off'}
      </span>

      <div className={classes.chamberGroup}>
        <Button
          size="xs"
          variant={chamber.droneOn ? 'filled' : 'default'}
          aria-pressed={Boolean(chamber.droneOn)}
          onClick={onToggleDrone}
        >
          Drone
        </Button>

        <ScrubNumber
          aria-label="Anchor Hz"
          className={classes.chamberScrub}
          value={chamber.droneHz}
          range={[40, 520]}
          step={1}
          defaultValue={220}
          suffix=" Hz"
          onChange={(droneHz) => onUpdateChamber({ droneHz })}
        />

        <Select
          aria-label="Anchor Ratio"
          className={classes.chamberSelect}
          size="xs"
          allowDeselect={false}
          value={ratioValue}
          data={ratioOptions}
          onChange={(val) => {
            if (!val) {
              return;
            }
            const found = ANCHOR_RATIOS.find((r) => r.label === val);
            if (found) {
              onUpdateChamber({ droneRatio: found.frac });
            }
          }}
        />

        <ScrubNumber
          aria-label="Temperature"
          className={classes.chamberScrubSmall}
          value={chamber.temperature}
          range={[0, 1]}
          step={0.05}
          defaultValue={0}
          prefix="T "
          format={(v) => v.toFixed(2)}
          onChange={(temperature) => onUpdateChamber({ temperature })}
        />

        <ScrubNumber
          aria-label="Luminosity"
          className={classes.chamberScrubSmall}
          value={chamber.luminosity}
          range={[0, 1]}
          step={0.05}
          defaultValue={0.7}
          prefix="L "
          format={(v) => v.toFixed(2)}
          onChange={(luminosity) => onUpdateChamber({ luminosity })}
        />

        <ScrubNumber
          aria-label="Room Pulse"
          className={classes.chamberScrubSmall}
          value={chamber.pulsePerBar}
          range={[1, 8]}
          step={1}
          defaultValue={2}
          prefix="P "
          onChange={(pulsePerBar) => onUpdateChamber({ pulsePerBar })}
        />
      </div>

      <div className={classes.grow} />

      <div className={classes.chamberGroup}>
        <Button size="xs" variant="default" onClick={onAuditionActive}>
          Audition
        </Button>
        <Button size="xs" variant="default" onClick={onStopAll}>
          Stop
        </Button>
        <Button size="xs" variant="default" onClick={handleExportScl}>
          .scl
        </Button>
        <Button size="xs" variant="default" onClick={handleExportMidi}>
          .mid
        </Button>
        <Button size="xs" variant="default" onClick={handleExportMd}>
          .md
        </Button>
        <ColorSchemeToggle />
      </div>
    </header>
  );
}
