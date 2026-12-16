import {
  A3_HZ,
  SPECTRA,
  buildSquareMoveCell,
  expandCellPartials,
  schillingerResultant,
  voiceHz,
  type Bridge,
  type Cell,
  type NumberSquare,
  type SoundObject,
  type SpectrumId,
  type SquareMoveLine,
} from '../../lib/onfinthes';
import type { WalkStep } from './onfinthesStore';

export interface VoiceTransitionRow {
  voiceIdx: number;
  fromNum: number;
  toNum: number;
  fromLabel: string;
  toLabel: string;
  fromHz: number;
  toHz: number;
  fromCentsOct: number;
  toCentsOct: number;
  fromSpec: SpectrumId;
  toSpec: SpectrumId;
  centsDelta: number;
  held: boolean;
  timbreSwapped: boolean;
}

export function centsDiffSigned(fromHz: number, toHz: number): number {
  if (fromHz <= 0 || toHz <= 0) {
    return 0;
  }
  return Math.round(1200 * Math.log2(toHz / fromHz));
}

export function formatSignedCents(cents: number): string {
  const rounded = Math.round(cents);
  if (rounded === 0) {
    return '0¢';
  }
  return rounded > 0 ? `+${rounded}¢` : `−${Math.abs(rounded)}¢`;
}

export function spectrumLabel(specId: SpectrumId): string {
  return SPECTRA[specId]?.short ?? specId;
}

export function spectrumDotClass(specId: SpectrumId): 'harm' | 'wood' | 'metal' | 'pure' {
  switch (specId) {
    case 'wood':
      return 'wood';
    case 'metallic':
      return 'metal';
    case 'pure':
      return 'pure';
    case 'harmonic':
      return 'harm';
  }
}

export function computeVoiceTransitions(
  sourceCell: Cell,
  bridge: Bridge | null,
  square: NumberSquare,
  activeIndices: readonly number[]
): VoiceTransitionRow[] {
  const targetCell = bridge?.targetCell ?? sourceCell;
  const scale = square.scaleApplied;
  const shiftByIdx = new Map<number, { fromW: number; toW: number; cents: number }>();
  if (bridge) {
    for (const sh of bridge.voiceShifts) {
      shiftByIdx.set(sh.voiceIdx, { fromW: sh.fromW, toW: sh.toW, cents: sh.cents });
    }
  }

  return activeIndices.map((vIdx, pos) => {
    const vFrom = sourceCell.voices[vIdx] ?? sourceCell.voices[0];
    const vTo = targetCell.voices[vIdx] ?? targetCell.voices[pos] ?? vFrom;
    const fromHz = voiceHz(sourceCell, vFrom);
    const toHz = voiceHz(targetCell, vTo);
    const shift = shiftByIdx.get(vIdx);
    const isNonSquare = bridge !== null && !bridge.line;
    const sourceBaseNum = sourceCell.workingNumbers[vIdx] ?? 1;
    const fromNum = shift?.fromW ?? Math.round(isNonSquare ? sourceBaseNum : sourceBaseNum * scale);
    const toNum =
      shift?.toW ??
      Math.round(targetCell.workingNumbers[vIdx] ?? targetCell.workingNumbers[pos] ?? fromNum);
    const centsDelta = shift ? Math.round(shift.cents) : centsDiffSigned(fromHz, toHz);
    const pitchHeld = Math.abs(centsDelta) < 1 && Math.abs(fromHz - toHz) < 0.05;
    const timbreSwapped = vFrom.spectrumId !== vTo.spectrumId;

    return {
      voiceIdx: vIdx,
      fromNum,
      toNum: bridge?.line && bridge.world === 'stays' && pitchHeld ? fromNum : toNum,
      fromLabel: vFrom.label,
      toLabel: vTo.label,
      fromHz,
      toHz,
      fromCentsOct: ((vFrom.cents % 1200) + 1200) % 1200,
      toCentsOct: ((vTo.cents % 1200) + 1200) % 1200,
      fromSpec: vFrom.spectrumId,
      toSpec: vTo.spectrumId,
      centsDelta,
      held: pitchHeld,
      timbreSwapped,
    };
  });
}

export function computeSquareLineDirections(
  sourceCell: Cell,
  square: NumberSquare,
  line: SquareMoveLine,
  activeIndices: readonly number[],
  heldIndices: readonly number[]
): Map<number, { dir: 'held' | 'up' | 'down'; cents: number }> {
  const { voiceShifts } = buildSquareMoveCell(sourceCell, square, line, activeIndices, heldIndices);
  const out = new Map<number, { dir: 'held' | 'up' | 'down'; cents: number }>();
  out.set(line.heldNum, { dir: 'held', cents: 0 });
  for (const sh of voiceShifts) {
    const rounded = Math.round(sh.cents);
    out.set(sh.toW, {
      dir: rounded === 0 ? 'held' : rounded > 0 ? 'up' : 'down',
      cents: rounded,
    });
  }
  return out;
}

export function computeSchillingerForLine(
  line: SquareMoveLine,
  center: number
): { label: string; sequence: number[]; isPlain: boolean } {
  const d1 = Math.abs((line.newNums[0] ?? center) - center);
  const d2 = Math.abs((line.newNums[1] ?? center) - center);
  const res = schillingerResultant(d1, d2);
  return {
    label: res.isPlain
      ? `Plain [${res.sequence.join('·')}]`
      : `${res.generators.join('÷')} [${res.sequence.join('·')}]`,
    sequence: res.sequence,
    isPlain: res.isPlain,
  };
}

export function computeSpectralCentroidHz(cell: Cell): number {
  const partials = expandCellPartials(cell);
  let weighted = 0;
  let totalAmp = 0;
  for (const p of partials) {
    if (p.hz > 0 && p.amp > 0) {
      weighted += p.hz * p.amp;
      totalAmp += p.amp;
    }
  }
  return totalAmp > 0 ? weighted / totalAmp : cell.rootHz || A3_HZ;
}

export function buildSoundObjectFromWalk(
  walkSteps: readonly WalkStep[],
  activeCell: Cell
): SoundObject {
  const steps =
    walkSteps.length > 0
      ? walkSteps.map((st) => ({
          cell: st.cell,
          durationSec: st.durationSec,
          pivotHz: st.pivotHz,
        }))
      : [{ cell: activeCell, durationSec: 2.2, pivotHz: [] }];

  return {
    transitionMode: 'glide',
    lanes: [
      {
        id: 'walk-lane-1',
        name: 'Onfinthes Walk',
        muted: false,
        gain: 0.9,
        steps,
      },
    ],
  };
}

export function triggerFileDownload(
  filename: string,
  data: string | Uint8Array,
  mimeType: string
): void {
  const blobParts: BlobPart[] = typeof data === 'string' ? [data] : [new Uint8Array(data)];
  const blob = new Blob(blobParts, { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
