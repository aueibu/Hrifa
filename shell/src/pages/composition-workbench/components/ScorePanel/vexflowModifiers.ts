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
import type {
  DynamicMark,
  KeySignatureFifths,
  NoteDurationKind,
  NoteDurationSpec,
  ScoreDocument,
  ScoreNote,
  StaffClef,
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
  readonly staveNote: StaveNote;
  readonly stave: Stave;
  readonly mark: DynamicMark;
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

/** Returns the middle-line VexFlow rest pitch key for the given clef. */
export function restKeyForClef(clef: StaffClef): string {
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

/** Draws all generated `Beam` instances using `inkColor`. */
export function drawBeamList(beams: readonly Beam[], ctx: RenderContext, inkColor: string): void {
  for (const beam of beams) {
    beam.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
    drawVexElement(beam, ctx);
  }
}

/** Renders a Bravura dynamic glyph below the attached note. */
export function drawDynamicGlyph(
  ctx: RenderContext,
  handle: DynamicDrawHandle,
  inkColor: string
): void {
  const glyph = SMUFL_DYNAMIC_GLYPHS[handle.mark];
  const x = handle.staveNote.getAbsoluteX() + handle.staveNote.getXShift() - 2;
  const y = handle.stave.getBottomLineY() + 26;
  ctx.save();
  ctx.setFillStyle(inkColor);
  ctx.setStrokeStyle('none');
  ctx.setFont('Bravura', DYNAMIC_FONT_SIZE_PT);
  ctx.fillText(glyph, x, y);
  ctx.restore();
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

  const outTie = new StaveTie({
    firstNote: start.staveNote,
    lastNote: null,
    firstIndexes: [start.headIndex],
    lastIndexes: [start.headIndex],
  });
  outTie.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
  drawVexElement(outTie, ctx);

  const inTie = new StaveTie({
    firstNote: null,
    lastNote: stop.staveNote,
    firstIndexes: [stop.headIndex],
    lastIndexes: [stop.headIndex],
  });
  inTie.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
  drawVexElement(inTie, ctx);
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

  const outSlur = new Curve(start.staveNote, undefined, { thickness: 2, yShift: 10 });
  outSlur.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
  drawVexElement(outSlur, ctx);

  const inSlur = new Curve(undefined, stop.staveNote, { thickness: 2, yShift: 10 });
  inSlur.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
  drawVexElement(inSlur, ctx);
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
