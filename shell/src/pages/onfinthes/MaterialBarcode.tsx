import { SPECTRA, type SpectrumId } from '../../lib/onfinthes';
import classes from './OnfinthesPage.module.css';

export interface PartialProfileItem {
  ratio: number;
  amp: number;
}

interface MaterialBarcodeProps {
  spectrumId?: SpectrumId;
  partials?: readonly PartialProfileItem[];
  label?: string;
}

/** Log2 octave span covered by the barcode (1× fundamental up to ~11.3× = 3.5 octaves). */
const MAX_OCTAVES = 3.5;
const OCTAVE_TICKS = [1, 2, 3] as const;

/**
 * Scalable partial-profile barcode for any material (starter, Stone's Throw, or custom).
 * Positions each partial left-to-right in proportionate logarithmic pitch space (`log2(ratio)`),
 * with bar height and opacity encoding relative partial amplitude.
 */
export function MaterialBarcode({ spectrumId, partials, label }: MaterialBarcodeProps) {
  const def = spectrumId ? SPECTRA[spectrumId] : undefined;
  const list: readonly PartialProfileItem[] =
    partials ??
    (def ? def.multipliers.map((ratio, i) => ({ ratio, amp: def.amps[i] ?? 0.25 })) : []);
  const maxAmp = list.reduce((m, p) => Math.max(m, p.amp), 0) || 1;
  const maxLog = list.reduce((m, p) => Math.max(m, Math.log2(Math.max(1, p.ratio))), MAX_OCTAVES);
  const span = Math.max(MAX_OCTAVES, maxLog);
  const ariaLabel = label ?? (def ? `${def.name} partial profile` : 'Material partial profile');

  return (
    <svg
      className={classes.materialBarcode}
      viewBox="0 0 100 10"
      preserveAspectRatio="none"
      role="img"
      aria-label={ariaLabel}
    >
      <line x1={0} y1={9.5} x2={100} y2={9.5} stroke="var(--grid)" strokeWidth={1} />
      {OCTAVE_TICKS.map((oct) => {
        const x = (oct / span) * 96 + 2;
        return (
          <line key={oct} x1={x} y1={7.5} x2={x} y2={9.5} stroke="var(--grid)" strokeWidth={0.75} />
        );
      })}
      {list.map((p, idx) => {
        const x = (Math.log2(Math.max(1, p.ratio)) / span) * 96 + 2;
        const norm = Math.max(0.15, Math.min(1, p.amp / maxAmp));
        const h = Math.max(2, norm * 8.5);
        const y = 9.5 - h;
        return (
          <rect
            key={`${idx}-${p.ratio}`}
            x={Number((x - 0.9).toFixed(2))}
            y={Number(y.toFixed(2))}
            width={1.8}
            height={Number(h.toFixed(2))}
            fill="var(--text)"
            fillOpacity={Number((0.35 + norm * 0.65).toFixed(2))}
          />
        );
      })}
    </svg>
  );
}
