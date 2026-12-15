/**
 * Pure Layer-1 types and named listening thresholds for Onfinthes.
 * Zero React, DOM, or Web Audio dependencies.
 */

export const PIVOT_TOLERANCE_CENTS = 18;
export const DRONE_TOLERANCE_CENTS = 20;
export const LANDING_WINDOW_CENTS = 35;
export const WIDE_MOTION_CENTS = 240;
export const MAX_CONJUGATE_ATTACKS = 32;
export const WORLD_SIZE_CAP = 2000;

export interface Fraction {
  num: number;
  den: number;
}

export type SpectrumId = 'harmonic' | 'wood' | 'metallic' | 'pure';

export interface SpectrumProfile {
  id: SpectrumId;
  name: string;
  short: string;
  description: string;
  multipliers: readonly number[];
  amps: readonly number[];
  decayBias: number;
  marker: 'dot' | 'square' | 'diamond' | 'circle';
}

export type CellMode = 'klangfarben' | 'unified' | 'cloud';

export type Polarity = 'otonal' | 'utonal';

export interface VoiceInput {
  num?: number;
  den?: number;
  octave?: number;
  spectrumId?: SpectrumId;
  gain?: number;
}

export interface Voice {
  num: number;
  den: number;
  value: number;
  cents: number;
  octave: number;
  spectrumId: SpectrumId;
  gain: number;
  label: string;
}

export interface CellAncestry {
  kind?: string;
  fromCellId?: string;
  fromName?: string;
  bridgeKind?: string;
  bridgeTitle?: string;
  note?: string;
  [key: string]: unknown;
}

export interface Cell {
  id: string;
  name: string;
  ratioSummary: string;
  mode: CellMode;
  rootHz: number;
  polarity: Polarity;
  voices: Voice[];
  workingNumbers: number[];
  heldIndices: number[];
  pulse: number[];
  pulseSource: string;
  timeOctaveShift: number;
  ancestry: CellAncestry | null;
  roughness: number;
  virtualFundamentalHz: number;
  partialCount: number;
}

export interface CreateCellInput {
  id?: string | null;
  name?: string;
  mode?: CellMode;
  rootHz?: number;
  polarity?: Polarity;
  voices?: readonly VoiceInput[];
  workingNumbers?: readonly number[] | null;
  heldIndices?: readonly number[];
  pulse?: readonly number[];
  pulseSource?: string;
  timeOctaveShift?: number;
  ancestry?: CellAncestry | null;
}

export interface CellFromIntegersOptions {
  id?: string | null;
  name?: string;
  mode?: CellMode;
  rootHz?: number;
  polarity?: Polarity;
  anchorDen?: number;
  spectra?: readonly SpectrumId[];
  defaultSpectrum?: SpectrumId;
  octaves?: readonly number[];
  gains?: readonly number[];
  preserveWorking?: boolean;
  heldIndices?: readonly number[];
  pulse?: readonly number[];
  pulseSource?: string;
  timeOctaveShift?: number;
  ancestry?: CellAncestry | null;
}

export interface ExpandedPartial {
  hz: number;
  amp: number;
  mult: number;
  voiceIdx: number;
  partialIdx: number;
  spectrumId: SpectrumId;
  centsOct: number;
}

export interface SchillingerResultant {
  generators: [number, number];
  span: number;
  sequence: number[];
  isPlain: boolean;
}

export interface RingModResult {
  sum: Fraction;
  diff: Fraction;
  cancelled: boolean;
}

export interface ChamberState {
  droneHz: number;
  droneRatio?: Fraction;
  droneOn?: boolean;
  temperature: number;
  luminosity: number;
  pulsePerBar: number;
}

export type SquareCoord = [number, number];

export type SquareGrid = [
  [number, number, number],
  [number, number, number],
  [number, number, number],
];

export interface SquareLine {
  id: string;
  label: string;
  coords: SquareCoord[];
  nums: number[];
  sortedNums: number[];
  valid: boolean;
}

export interface SquareMoveLine extends SquareLine {
  heldNum: number;
  newNums: number[];
  replacedNums: number[];
}

export interface NumberSquare {
  grid: SquareGrid;
  workingTrio: number[];
  originalInput: number[];
  scaleApplied: number;
  center: number;
  magicSum: number;
  middleSlot: number;
  isEvenlySpaced: boolean;
  freeVal: number | null;
  polarity: Polarity;
  sumUnitLabel: string;
  chordCoords: SquareCoord[];
  chordSet: Set<number>;
  candidates: number[];
  lines: SquareLine[];
  moveLines: SquareMoveLine[];
  allPositive: boolean;
  allEqualSums: boolean;
}

export interface ActiveTrioSelection {
  activeIndices: number[];
  heldIndices: number[];
}

export interface MeanBridge {
  kind: 'arithmetic' | 'harmonic';
  label?: string;
  heldPair?: [number, number];
  replacedIdx?: number;
  mean: Fraction;
  fracs: Fraction[];
  workingNumbers?: number[];
  ratioLabel?: string;
  world?: 'stays' | 'leaves';
}

export interface MeanCellResult {
  kind: 'arithmetic' | 'harmonic';
  cell: Cell;
}

export interface WorldInfo {
  id: string;
  magicSum: number;
  polarity: Polarity;
  size: number;
  capped: boolean;
  sizeLabel: string;
  members: Set<string>;
}

export type MotherId = 'timbre' | 'drone' | 'rhythm';

export interface LightBreakdownItem {
  id: string;
  label: string;
  kind: 'voice' | 'drone' | 'rhythm';
  values: Record<number, number>;
}

export interface LightMother {
  id: MotherId;
  label: string;
  values: Record<number, number>;
}

export interface LightResult {
  candidates: number[];
  candHz: Record<number, number>;
  luminosity: number;
  temperature: number;
  voices: LightBreakdownItem[];
  mothers: LightMother[];
  motherMap: {
    timbre: Record<number, number>;
    drone: Record<number, number>;
    rhythm: Record<number, number>;
  };
  baseLight: Record<number, number>;
  clashLight: Record<number, number>;
  totalRaw: Record<number, number>;
  light: Record<number, number>;
  rankedCandidates: number[];
  brightest: number | null;
  resonantMap: Record<number, number[]>;
}

export interface LineSuggestion {
  targetNum: number | null;
  score: number;
  lines: SquareMoveLine[];
  skippedPrev: boolean;
}

export interface FamilySister {
  id: string;
  kind: 'shares' | 'differs';
  pair: [string, string];
  label: string;
  values: Record<number, number>;
}

export interface FamilyDaughterData {
  raw: Record<number, number>;
  values: Record<number, number>;
  suggestion: LineSuggestion;
}

export interface FamilyDaughter extends FamilyDaughterData {
  id: 'agreed' | 'contested';
  label: string;
}

export interface FamilyResult {
  available: boolean;
  reason?: string;
  voices: LightBreakdownItem[];
  mothers: LightMother[];
  sisters: FamilySister[];
  daughters: FamilyDaughter[];
  agreed: FamilyDaughterData | null;
  contested: FamilyDaughterData | null;
}

export interface ArrivalToneScore {
  score: number;
  resonantHz: number[];
}

/* ============================================================================
 * M2 TYPES: BRIDGES, A→B SOLVER, EXPORTS & PURE COMPASS GEOMETRY
 * ========================================================================== */

export interface SquareAnalysisContext {
  activeIndices: number[];
  heldIndices: number[];
  activeTrio: number[];
  square: NumberSquare;
  light: LightResult;
  lightSuggestion: LineSuggestion;
  family: FamilyResult;
  world: WorldInfo;
}

export type BridgeTable = 'harmonic' | 'timbral' | 'rhythmic';

export type BridgeKind =
  | 'square-move'
  | 'plato-mean'
  | 'pivot-hinge'
  | 'polarity-mirror'
  | 'ring-mod'
  | 'voicing-spread'
  | 'held-color'
  | 'klangfarben-rot'
  | 'modal-morph'
  | 'line-spectrum'
  | 'partial-sieve'
  | 'schillinger'
  | 'line-durations'
  | 'pulse-conjugate'
  | 'pulse-rotate'
  | 'rhythm-pitch-shift';

export interface BridgeVoiceShift {
  voiceIdx: number;
  fromW: number;
  toW: number;
  ratio: string;
  cents: number;
  isSuper: boolean;
}

export interface Bridge {
  id: string;
  table: BridgeTable;
  kind: BridgeKind;
  title: string;
  targetCell: Cell;
  why: string;
  world: 'stays' | 'leaves';
  lightScore: number;
  rankTag: string | null;
  rankPriority: number;
  pivotHz: number[];
  resonantHz: number[];
  roughnessDelta: number;
  voiceShifts: BridgeVoiceShift[];
  line?: SquareMoveLine;
}

export interface SharedPartial {
  hz: number;
  deltaCents: number;
  fromVoice: number;
  fromMult: number;
  fromSpec: SpectrumId;
  toVoice: number;
  toMult: number;
  toSpec: SpectrumId;
}

export interface VoiceMatchPair {
  idxA: number;
  idxB: number;
  fromLabel: string;
  toLabel: string;
  cents: number;
}

export interface VoiceMatchingResult {
  pairs: VoiceMatchPair[];
  avgCents: number;
  maxCents: number;
}

export interface InventoryPivotResult {
  cell: Cell;
  pivotsAC: SharedPartial[];
  pivotsCB: SharedPartial[];
}

export interface MeanIntermediate extends MeanCellResult {
  pivotsAM: SharedPartial[];
  pivotsMB: SharedPartial[];
  lightScore: number;
}

export type BridgeABSolution =
  | {
      ok: false;
      reason: string;
    }
  | {
      ok: true;
      cellA: Cell;
      cellB: Cell;
      sharedPivots: SharedPartial[];
      matching: VoiceMatchingResult;
      needsIntermediate: boolean;
      inventoryPivot: InventoryPivotResult | null;
      meanIntermediates: MeanIntermediate[];
    };

export interface SoundObjectStep {
  cell: Cell;
  durationSec?: number;
  pivotHz?: readonly number[];
}

export interface SoundObjectLane {
  id?: string;
  name?: string;
  muted?: boolean;
  gain?: number;
  steps: readonly SoundObjectStep[];
}

export interface SoundObject {
  transitionMode?: string;
  lanes: readonly SoundObjectLane[];
}

export interface MidiBendInfo {
  note: number;
  deltaCents: number;
  bend14: number;
  lsb: number;
  msb: number;
}

export interface MidiExportStats {
  tracks: number;
  noteEvents: number;
  pitchBends: number;
  durationSec: number;
  ppq: number;
  bendRangeSemitones: number;
}

export interface MidiExportResult {
  bytes: Uint8Array;
  stats: MidiExportStats;
}

export interface MidiExportOptions {
  bpm?: number;
  title?: string;
}

export interface StereoAudioBufferLike {
  numberOfChannels: number;
  sampleRate: number;
  length: number;
  getChannelData(channel: number): Float32Array;
}

export interface CompassRefTick {
  cents: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface CompassVertex {
  voiceIdx: number;
  x: number;
  y: number;
  cents: number;
  spectrumId: SpectrumId;
  held: boolean;
  colorVar: string;
}

export interface CompassModel {
  size: number;
  cx: number;
  cy: number;
  radius: number;
  refTicks: CompassRefTick[];
  vertices: CompassVertex[];
  polygonPoints: string;
}
