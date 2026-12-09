import {
  Beam,
  Curve,
  Element as VexElement,
  Modifier,
  ModifierContext,
  Stave,
  StaveConnector,
  StaveNote,
  StaveTie,
  Stem,
  type RenderContext,
  type StaveConnectorType,
} from 'vexflow/core';
import {
  ratAdd,
  ratCmp,
  type DynamicMark,
  type KeySignatureFifths,
  type NoteDurationKind,
  type NoteDurationSpec,
  type NotationRational,
  type ScoreDocument,
  type ScoreMeasure,
  type ScoreNote,
  type StaffClef,
} from '../../../../lib/notation';
import { SMUFL_DYNAMIC_GLYPHS, getAccidentalBBox, packAccidentalColumns } from './bravuraMetrics';

const DYNAMIC_FONT_SIZE_PT = 24;

export interface ScoreTimeMapSegment {
  readonly measureIndex: number;
  readonly startQuarter: number;
  readonly endQuarter: number;
  readonly startX: number;
  readonly endX: number;
}

export interface ScoreTimeMap {
  readonly totalQuarters: number;
  readonly minX: number;
  readonly maxX: number;
  readonly segments: readonly ScoreTimeMapSegment[];
}

export interface VexClefSpec {
  readonly staveClef: string;
  readonly annotation?: string;
  readonly noteClef: string;
  readonly octaveShift: number;
}

export interface DynamicDrawHandle {
  readonly staffId: string;
  readonly staveNote: StaveNote;
  readonly stave: Stave;
  readonly mark: DynamicMark;
}

export interface SkylineObstacle {
  readonly x0: number;
  readonly x1: number;
  readonly bottomY: number;
}

/** Queries the lowest occupied Y coordinate in `[x0, x1]` from a per-staff bottom skyline. */
export function querySkylineBottomY(
  obstacles: readonly SkylineObstacle[] | undefined,
  x0: number,
  x1: number
): number {
  if (!obstacles || obstacles.length === 0) {
    return Number.NEGATIVE_INFINITY;
  }
  const lo = Math.min(x0, x1);
  const hi = Math.max(x0, x1);
  let maxBottom = Number.NEGATIVE_INFINITY;
  for (const obs of obstacles) {
    if (obs.x1 >= lo && obs.x0 <= hi && obs.bottomY > maxBottom) {
      maxBottom = obs.bottomY;
    }
  }
  return maxBottom;
}

export interface TieEndpoint {
  readonly staveNote: StaveNote;
  readonly headIndex: number;
  readonly measureIndex: number;
}

export interface SlurEndpoint {
  readonly staveNote: StaveNote;
  readonly measureIndex: number;
}

export const KEY_SPEC_BY_FIFTHS: Readonly<Record<KeySignatureFifths, string>> = {
  [-7]: 'Cb',
  [-6]: 'Gb',
  [-5]: 'Db',
  [-4]: 'Ab',
  [-3]: 'Eb',
  [-2]: 'Bb',
  [-1]: 'F',
  [0]: 'C',
  [1]: 'G',
  [2]: 'D',
  [3]: 'A',
  [4]: 'E',
  [5]: 'B',
  [6]: 'F#',
  [7]: 'C#',
};

const DURATION_CODE_BY_KIND: Readonly<Record<NoteDurationKind, string>> = {
  whole: 'w',
  half: 'h',
  quarter: 'q',
  eighth: '8',
  sixteenth: '16',
  thirtysecond: '32',
};

/** Resolves a `StaffClef` into VexFlow stave/note clef names and octave transposition. */
export function toVexClefSpec(clef: StaffClef): VexClefSpec {
  switch (clef) {
    case 'treble-8va':
      return { staveClef: 'treble', annotation: '8va', noteClef: 'treble', octaveShift: 1 };
    case 'treble-8vb':
      return { staveClef: 'treble', annotation: '8vb', noteClef: 'treble', octaveShift: -1 };
    case 'bass-8vb':
      return { staveClef: 'bass', annotation: '8vb', noteClef: 'bass', octaveShift: -1 };
    case 'alto':
      return { staveClef: 'alto', noteClef: 'alto', octaveShift: 0 };
    case 'tenor':
      return { staveClef: 'tenor', noteClef: 'tenor', octaveShift: 0 };
    case 'bass':
      return { staveClef: 'bass', noteClef: 'bass', octaveShift: 0 };
    case 'percussion':
      return { staveClef: 'percussion', noteClef: 'percussion', octaveShift: 0 };
    case 'treble':
    default:
      return { staveClef: 'treble', noteClef: 'treble', octaveShift: 0 };
  }
}

/**
 * Returns the VexFlow rest pitch key for `clef`, optionally shifted above (`Stem.UP`) or below
 * (`Stem.DOWN`) the middle staff line for multi-voice measures.
 */
export function restKeyForClef(clef: StaffClef, voiceStemDirection?: number): string {
  if (voiceStemDirection === Stem.UP) {
    switch (clef) {
      case 'alto':
        return 'g/4';
      case 'tenor':
        return 'e/4';
      case 'bass':
      case 'bass-8vb':
        return 'a/3';
      case 'percussion':
      case 'treble':
      case 'treble-8va':
      case 'treble-8vb':
      default:
        return 'f/5';
    }
  }
  if (voiceStemDirection === Stem.DOWN) {
    switch (clef) {
      case 'alto':
        return 'f/3';
      case 'tenor':
        return 'd/3';
      case 'bass':
      case 'bass-8vb':
        return 'g/2';
      case 'percussion':
      case 'treble':
      case 'treble-8va':
      case 'treble-8vb':
      default:
        return 'e/4';
    }
  }
  switch (clef) {
    case 'alto':
      return 'c/4';
    case 'tenor':
      return 'a/3';
    case 'bass':
    case 'bass-8vb':
      return 'd/3';
    case 'percussion':
    case 'treble':
    case 'treble-8va':
    case 'treble-8vb':
    default:
      return 'b/4';
  }
}

export interface MultiVoiceRestPlan {
  readonly hide: boolean;
  readonly offsetVoiceRest: boolean;
}

interface SoundingInterval {
  readonly start: NotationRational;
  readonly end: NotationRational;
}

function intervalsCoverRange(
  intervals: readonly SoundingInterval[],
  start: NotationRational,
  end: NotationRational
): boolean {
  let covered = start;
  for (const iv of intervals) {
    if (ratCmp(iv.end, covered) <= 0) {
      continue;
    }
    if (ratCmp(iv.start, covered) > 0) {
      return false;
    }
    if (ratCmp(iv.end, covered) > 0) {
      covered = iv.end;
      if (ratCmp(covered, end) >= 0) {
        return true;
      }
    }
  }
  return ratCmp(covered, end) >= 0;
}

function intervalsOverlapRange(
  intervals: readonly SoundingInterval[],
  start: NotationRational,
  end: NotationRational
): boolean {
  for (const iv of intervals) {
    if (ratCmp(iv.start, end) < 0 && ratCmp(start, iv.end) < 0) {
      return true;
    }
  }
  return false;
}

/**
 * Plans multi-voice rest visibility and vertical voice offsets within a measure:
 * - Leading/trailing non-tuplet padding rests covered by another sounding voice (or duplicated
 *   in secondary voices during shared silence) are hidden while keeping exact VexFlow ticks.
 * - Visible rests that overlap another sounding voice offset vertically by voice stem direction.
 */
export function planMultiVoiceRests(
  measure: ScoreMeasure
): ReadonlyMap<string, MultiVoiceRestPlan> {
  const plan = new Map<string, MultiVoiceRestPlan>();
  if (measure.voices.length <= 1) {
    return plan;
  }

  const voiceIntervals: SoundingInterval[][] = measure.voices.map((voice) => {
    const spans: SoundingInterval[] = [];
    for (const item of voice.items) {
      if (item.kind !== 'rest') {
        spans.push({ start: item.onset, end: ratAdd(item.onset, item.duration) });
      }
    }
    spans.sort((a, b) => ratCmp(a.start, b.start));
    return spans;
  });

  for (let vIdx = 0; vIdx < measure.voices.length; vIdx += 1) {
    const voice = measure.voices[vIdx];
    const own = voiceIntervals[vIdx];
    const firstSound = own.length > 0 ? own[0].start : null;
    const lastSound = own.length > 0 ? own[own.length - 1].end : null;

    const otherSounding: SoundingInterval[] = [];
    for (let o = 0; o < voiceIntervals.length; o += 1) {
      if (o !== vIdx) {
        otherSounding.push(...voiceIntervals[o]);
      }
    }
    otherSounding.sort((a, b) => ratCmp(a.start, b.start));

    for (let iIdx = 0; iIdx < voice.items.length; iIdx += 1) {
      const item = voice.items[iIdx];
      if (item.kind !== 'rest') {
        continue;
      }
      const rStart = item.onset;
      const rEnd = ratAdd(item.onset, item.duration);
      const otherOverlaps = intervalsOverlapRange(otherSounding, rStart, rEnd);
      const otherCovers = intervalsCoverRange(otherSounding, rStart, rEnd);
      const isPadding =
        !item.tuplet &&
        (firstSound === null ||
          lastSound === null ||
          ratCmp(rEnd, firstSound) <= 0 ||
          ratCmp(rStart, lastSound) >= 0);

      const hide = !item.tuplet && ((isPadding && otherCovers) || (!otherOverlaps && vIdx > 0));
      plan.set(`${vIdx}:${iIdx}`, {
        hide,
        offsetVoiceRest: !hide && otherOverlaps,
      });
    }
  }

  return plan;
}

/** Formats a `NoteDurationSpec` as a VexFlow duration string. */
export function toVexDuration(spec: NoteDurationSpec, isRest: boolean): string {
  const base = DURATION_CODE_BY_KIND[spec.kind];
  const dots = 'd'.repeat(spec.dots);
  return isRest ? `${base}${dots}r` : `${base}${dots}`;
}

/** Formats a `ScoreNote` pitch into a VexFlow `letter/octave` key string. */
export function toVexKey(note: ScoreNote, clef: StaffClef): string {
  if (clef === 'percussion') {
    const safeOctave = Math.min(5, Math.max(4, note.octave));
    return `${note.letter.toLowerCase()}/${safeOctave}`;
  }
  return `${note.letter.toLowerCase()}/${note.octave}`;
}

/** Converts voice stem direction preference into VexFlow `Stem` constant or `undefined` for auto. */
export function resolveStemDirection(dir: 'up' | 'down' | 'auto'): number | undefined {
  if (dir === 'up') {
    return Stem.UP;
  }
  if (dir === 'down') {
    return Stem.DOWN;
  }
  return undefined;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Maps a score quarter-note position to a horizontal pixel X coordinate using piecewise-linear
 * interpolation across rendered measure segments.
 */
export function quarterToScoreX(timeMap: ScoreTimeMap, quarter: number): number {
  const { segments } = timeMap;
  if (segments.length === 0) {
    return 0;
  }
  const first = segments[0];
  const last = segments[segments.length - 1];
  const q = clamp(quarter, first.startQuarter, last.endQuarter);

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const isLast = i === segments.length - 1;
    if (q < seg.endQuarter || (isLast && q <= seg.endQuarter)) {
      const spanQ = seg.endQuarter - seg.startQuarter;
      if (spanQ <= 0) {
        return seg.startX;
      }
      const ratio = (q - seg.startQuarter) / spanQ;
      return seg.startX + ratio * (seg.endX - seg.startX);
    }
  }
  return last.endX;
}

/**
 * Maps a horizontal pixel X coordinate back to a quarter-note position across measure segments.
 */
export function scoreXToQuarter(timeMap: ScoreTimeMap, x: number): number {
  const { segments } = timeMap;
  if (segments.length === 0) {
    return 0;
  }
  const first = segments[0];
  const last = segments[segments.length - 1];
  if (x <= first.startX) {
    return first.startQuarter;
  }
  if (x >= last.endX) {
    return last.endQuarter;
  }

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (x <= seg.endX) {
      if (x <= seg.startX) {
        return seg.startQuarter;
      }
      const spanX = seg.endX - seg.startX;
      if (spanX <= 0) {
        return seg.startQuarter;
      }
      const ratio = (x - seg.startX) / spanX;
      return seg.startQuarter + ratio * (seg.endQuarter - seg.startQuarter);
    }
    const next = segments[i + 1];
    if (next && x < next.startX) {
      return seg.endQuarter;
    }
  }
  return last.endQuarter;
}

/**
 * Custom VexFlow Modifier rendering both standard SMuFL and Spartan/Athenian Sagittal
 * microtonal accidentals in Bravura while reserving real horizontal width in `Formatter`.
 */
export class SagittalAccidentalModifier extends Modifier {
  static get CATEGORY(): string {
    return 'SagittalAccidental';
  }

  readonly glyph: string;
  readonly idKey: string;
  private readonly fixedWidthPx: number;

  constructor(glyph: string, idKey: string, staffSpacePx: number) {
    super();
    this.glyph = glyph;
    this.idKey = idKey;
    this.position = Modifier.Position.LEFT;
    this.setFont('Bravura', 30);
    this.setText(glyph);
    this.fixedWidthPx = getAccidentalBBox(glyph).width * staffSpacePx;
    this.setWidth(this.fixedWidthPx);
  }

  override getWidth(): number {
    return this.fixedWidthPx;
  }

  getStaffLine(): number {
    const note = this.getNote();
    const index = this.checkIndex();
    const props = note.getKeyProps()[index];
    return props ? props.line : 3;
  }

  override draw(): void {
    const ctx = this.checkContext();
    const note = this.checkAttachedNote();
    const index = this.checkIndex();
    const start = note.getModifierStartXY(this.position, index);
    this.x = start.x - this.fixedWidthPx;
    this.y = start.y;
    this.setRendered();
    ctx.save();
    ctx.setFont(this.fontInfo);
    ctx.fillText(this.glyph, this.x + this.xShift, this.y + this.yShift);
    ctx.restore();
  }
}

/**
 * Packs `SagittalAccidentalModifier` glyphs across each voice's `ModifierContext` after stem
 * directions and notehead displacements have been finalized.
 */
export function packSagittalAccidentalsOnVoices(
  voices: readonly { getTickables(): { getModifierContext(): ModifierContext | undefined }[] }[],
  staffSpacePx: number
): void {
  const seenContexts = new Set<ModifierContext>();
  for (const voice of voices) {
    for (const tickable of voice.getTickables()) {
      const mc = tickable.getModifierContext();
      if (!mc || seenContexts.has(mc)) {
        continue;
      }
      seenContexts.add(mc);
      mc.preFormat();

      const members = mc.getMembers(SagittalAccidentalModifier.CATEGORY);
      if (members.length === 0) {
        continue;
      }

      const accMods: SagittalAccidentalModifier[] = [];
      let maxExtraLeftDisplacedPx = 0;
      for (const member of members) {
        if (member instanceof SagittalAccidentalModifier) {
          accMods.push(member);
          const owner = member.getNote();
          const displacedPx = Math.max(0, owner.getLeftDisplacedHeadPx() - owner.getXShift());
          if (displacedPx > maxExtraLeftDisplacedPx) {
            maxExtraLeftDisplacedPx = displacedPx;
          }
        }
      }

      if (accMods.length === 0) {
        continue;
      }

      const packed = packAccidentalColumns(
        accMods.map((mod) => ({
          id: mod.idKey,
          staffLine: mod.getStaffLine(),
          glyph: mod.glyph,
        })),
        staffSpacePx
      );

      for (const mod of accMods) {
        const entry = packed.byId.get(mod.idKey);
        if (entry) {
          mod.setXShift(entry.xShiftPx + maxExtraLeftDisplacedPx);
        }
      }

      const state = mc.getState();
      state.leftShift = Math.max(state.leftShift, packed.totalWidthPx + maxExtraLeftDisplacedPx);
    }
  }
}

/** Attaches a VexFlow `RenderContext` to `el` and renders it with its configured style. */
export function drawVexElement(el: VexElement, ctx: RenderContext): void {
  // Attach VexFlow RenderContext via prototype call (distinct from Tone audio context).
  VexElement.prototype.setContext.call(el, ctx);
  el.drawWithStyle();
}

function drawConnector(
  ctx: RenderContext,
  topStave: Stave,
  bottomStave: Stave,
  type: StaveConnectorType,
  inkColor: string
): void {
  const connector = new StaveConnector(topStave, bottomStave);
  connector.setType(type);
  connector.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
  drawVexElement(connector, ctx);
}

/** Tags every top-level SVG node emitted by `draw` with `data-score-track` (zero wrapper `<g>`). */
export function withTrackGroup(ctx: RenderContext, trackId: string, draw: () => void): void {
  if (!trackId) {
    draw();
    return;
  }
  const svg = (ctx as unknown as { readonly svg?: Element }).svg;
  const beforeCount = svg ? svg.childElementCount : 0;
  draw();
  if (svg) {
    for (let i = beforeCount; i < svg.childElementCount; i += 1) {
      svg.children[i].setAttribute('data-score-track', trackId);
    }
  }
}

/** Draws all generated `Beam` instances using `inkColor`, tagged per track when `trackIdForBeam` is provided. */
export function drawBeamList(
  beams: readonly Beam[],
  ctx: RenderContext,
  inkColor: string,
  trackIdForBeam?: (beam: Beam) => string
): void {
  for (const beam of beams) {
    beam.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
    const trackId = trackIdForBeam?.(beam) ?? '';
    withTrackGroup(ctx, trackId, () => drawVexElement(beam, ctx));
  }
}

/** Renders a Bravura dynamic glyph below the attached note, clearing any bottom-skyline obstacles. */
export function drawDynamicGlyph(
  ctx: RenderContext,
  handle: DynamicDrawHandle,
  inkColor: string,
  baselineY?: number
): void {
  const glyph = SMUFL_DYNAMIC_GLYPHS[handle.mark];
  const x = handle.staveNote.getAbsoluteX() + handle.staveNote.getXShift() - 2;
  const y = baselineY ?? handle.stave.getBottomLineY() + 26;
  ctx.save();
  ctx.setFillStyle(inkColor);
  ctx.setStrokeStyle('none');
  ctx.setFont('Bravura', DYNAMIC_FONT_SIZE_PT);
  ctx.fillText(glyph, x, y);
  ctx.restore();
}

/** Draws a single outgoing (`lastNote: null`) or incoming (`firstNote: null`) half-tie at a chunk edge. */
export function addHalfTie(
  endpoint: TieEndpoint,
  direction: 'outgoing' | 'incoming',
  inkColor: string,
  ctx: RenderContext
): void {
  const tie = new StaveTie({
    firstNote: direction === 'outgoing' ? endpoint.staveNote : null,
    lastNote: direction === 'incoming' ? endpoint.staveNote : null,
    firstIndexes: [endpoint.headIndex],
    lastIndexes: [endpoint.headIndex],
  });
  tie.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
  drawVexElement(tie, ctx);
}

/** Draws either an intra-measure tie or a split outgoing/incoming cross-barline tie. */
export function addCrossOrSingleTie(
  start: TieEndpoint,
  stop: TieEndpoint,
  inkColor: string,
  ctx: RenderContext
): void {
  if (start.measureIndex === stop.measureIndex) {
    const tie = new StaveTie({
      firstNote: start.staveNote,
      lastNote: stop.staveNote,
      firstIndexes: [start.headIndex],
      lastIndexes: [stop.headIndex],
    });
    tie.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
    drawVexElement(tie, ctx);
    return;
  }

  addHalfTie(start, 'outgoing', inkColor, ctx);
  addHalfTie(stop, 'incoming', inkColor, ctx);
}

/** Draws a single outgoing or incoming half-slur curve at a chunk boundary. */
export function addHalfSlur(
  endpoint: SlurEndpoint,
  direction: 'outgoing' | 'incoming',
  inkColor: string,
  ctx: RenderContext
): void {
  const slur =
    direction === 'outgoing'
      ? new Curve(endpoint.staveNote, undefined, { thickness: 2, yShift: 10 })
      : new Curve(undefined, endpoint.staveNote, { thickness: 2, yShift: 10 });
  slur.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
  drawVexElement(slur, ctx);
}

/** Draws either an intra-measure slur or split outgoing/incoming cross-barline curves. */
export function addCrossOrSingleSlur(
  start: SlurEndpoint,
  stop: SlurEndpoint,
  inkColor: string,
  ctx: RenderContext
): void {
  if (start.measureIndex === stop.measureIndex) {
    const slur = new Curve(start.staveNote, stop.staveNote, { thickness: 2, yShift: 10 });
    slur.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
    drawVexElement(slur, ctx);
    return;
  }

  addHalfSlur(start, 'outgoing', inkColor, ctx);
  addHalfSlur(stop, 'incoming', inkColor, ctx);
}

/** Draws system-opening connectors, braces/brackets, and system-closing right barline connectors. */
export function drawMeasureConnectors(
  doc: ScoreDocument,
  measureStaves: readonly Stave[],
  measureIndex: number,
  measureCount: number,
  ctx: RenderContext,
  inkColor: string
): void {
  if (measureStaves.length === 0) {
    return;
  }
  const staffIndexById = new Map<string, number>();
  doc.staves.forEach((staff, idx) => staffIndexById.set(staff.id, idx));

  if (measureIndex === 0) {
    if (measureStaves.length > 1) {
      drawConnector(
        ctx,
        measureStaves[0],
        measureStaves[measureStaves.length - 1],
        StaveConnector.type.SINGLE_LEFT,
        inkColor
      );
    }

    for (const group of doc.bracketGroups) {
      const indices = group.staffIds
        .map((id) => staffIndexById.get(id))
        .filter((idx): idx is number => idx !== undefined)
        .sort((a, b) => a - b);
      if (indices.length === 0) {
        continue;
      }
      const topStave = measureStaves[indices[0]];
      const bottomStave = measureStaves[indices[indices.length - 1]];
      if (group.kind === 'brace') {
        drawConnector(ctx, topStave, bottomStave, StaveConnector.type.BRACE, inkColor);
        if (measureStaves.length === 1) {
          drawConnector(ctx, topStave, bottomStave, StaveConnector.type.SINGLE_LEFT, inkColor);
        }
      } else {
        drawConnector(ctx, topStave, bottomStave, StaveConnector.type.BRACKET, inkColor);
      }
    }
  }

  if (measureIndex === measureCount - 1 && measureStaves.length > 1) {
    drawConnector(
      ctx,
      measureStaves[0],
      measureStaves[measureStaves.length - 1],
      StaveConnector.type.SINGLE_RIGHT,
      inkColor
    );
  }
}
