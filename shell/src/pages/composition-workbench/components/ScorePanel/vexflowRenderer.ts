import {
  Articulation,
  BarlineType,
  Beam,
  Dot,
  Formatter,
  Fraction,
  Modifier,
  Renderer,
  Stave,
  StaveHairpin,
  StaveNote,
  Stem,
  VexFlow,
  Voice,
  type StemmableNote,
} from 'vexflow/core';
import {
  ratToNumber,
  type DynamicMark,
  type HairpinKind,
  type ScoreDocument,
  type ScoreItem,
  type ScoreMeasure,
  type ScoreNote,
  type StaffClef,
} from '../../../../lib/notation';
import { BRAVURA_ENGRAVING_DEFAULTS, ensureBravuraLoaded } from './bravuraMetrics';
import {
  KEY_SPEC_BY_FIFTHS,
  SagittalAccidentalModifier,
  addCrossOrSingleSlur,
  addCrossOrSingleTie,
  drawBeamList,
  drawDynamicGlyph,
  drawMeasureConnectors,
  drawVexElement,
  packSagittalAccidentalsOnVoices,
  quarterToScoreX,
  resolveStemDirection,
  restKeyForClef,
  scoreXToQuarter,
  toVexClefSpec,
  toVexDuration,
  toVexKey,
  type DynamicDrawHandle,
  type ScoreTimeMap,
  type ScoreTimeMapSegment,
  type SlurEndpoint,
  type TieEndpoint,
  type VexClefSpec,
} from './vexflowModifiers';

export { quarterToScoreX, scoreXToQuarter, type ScoreTimeMap, type ScoreTimeMapSegment };

export interface RenderScoreOptions {
  readonly zoom?: number;
  readonly staffSpacingPx?: number;
  readonly measureMinWidthPx?: number;
  readonly inkColor?: string;
  readonly staffLineColor?: string;
  readonly showDynamics?: boolean;
  readonly showSlurs?: boolean;
  readonly showArticulations?: boolean;
}

export interface ScoreMeasureBounds {
  readonly measureIndex: number;
  readonly startQuarter: number;
  readonly endQuarter: number;
  readonly x: number;
  readonly width: number;
  readonly noteStartX: number;
  readonly noteEndX: number;
}

export interface ScoreNoteAnchor {
  readonly noteId: string;
  readonly sourceNoteId: string;
  readonly sourceObjectId?: string;
  readonly trackId: string;
  readonly staffId: string;
  readonly measureIndex: number;
  readonly onsetQuarter: number;
  readonly durationQuarter: number;
  readonly x: number;
  readonly y: number;
  readonly label: string;
  readonly deltaCents: number;
}

export interface RenderedScoreStaffBounds {
  readonly staffId: string;
  readonly trackId: string;
  readonly label: string;
  readonly y: number;
  readonly topLineY: number;
  readonly bottomLineY: number;
}

export interface RenderedScoreLayout {
  readonly svg: SVGSVGElement | null;
  readonly width: number;
  readonly height: number;
  readonly staves: readonly RenderedScoreStaffBounds[];
  readonly measures: readonly ScoreMeasureBounds[];
  readonly noteAnchors: readonly ScoreNoteAnchor[];
  readonly timeMap: ScoreTimeMap;
}

const DEFAULT_STAFF_SPACE_PX = 10;
const DEFAULT_STAFF_SPACING_PX = 112;
const DEFAULT_MEASURE_MIN_WIDTH_PX = 136;
const LEFT_MARGIN_PX = 32;
const RIGHT_MARGIN_PX = 24;
const TOP_MARGIN_PX = 22;
const BOTTOM_MARGIN_PX = 110;
const MEASURE_NOTE_RIGHT_PAD_PX = 18;

interface NoteDrawHandle {
  readonly vfId: string;
  readonly staveNote: StaveNote;
  readonly staffId: string;
  readonly trackId: string;
  readonly measureIndex: number;
  readonly notes: readonly ScoreNote[];
}

interface HairpinEndpoint {
  readonly kind: HairpinKind;
  readonly staveNote: StaveNote;
}

interface PendingArticulation {
  readonly staveNote: StaveNote;
  readonly kinds: ReadonlySet<string>;
}

interface BuiltVoiceData {
  readonly voice: Voice;
  readonly staveNotes: StaveNote[];
  readonly explicitStemDirection: number | undefined;
  readonly pendingArticulations: PendingArticulation[];
}

function buildStaveNoteForItem(
  item: ScoreItem,
  clef: StaffClef,
  clefSpec: VexClefSpec,
  stemDirection: number | undefined,
  staffSpacePx: number,
  inkColor: string,
  staffLineColor: string,
  showArticulations: boolean,
  vfId: string
): {
  readonly staveNote: StaveNote;
  readonly itemNotes: readonly ScoreNote[];
  readonly dynamic?: DynamicMark;
  readonly articulations: ReadonlySet<string>;
} {
  const isRest = item.kind === 'rest';
  const durationStr = toVexDuration(item.durationSpec, isRest);
  const itemNotes: readonly ScoreNote[] =
    item.kind === 'note' ? [item.note] : item.kind === 'chord' ? item.notes : [];

  const keys = isRest ? [restKeyForClef(clef)] : itemNotes.map((entry) => toVexKey(entry, clef));

  const staveNote = new StaveNote({
    keys,
    duration: durationStr,
    clef: clefSpec.noteClef,
    octaveShift: isRest ? 0 : clefSpec.octaveShift,
    autoStem: stemDirection === undefined,
    stemDirection,
  });

  staveNote.setAttribute('id', vfId);
  staveNote.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
  staveNote.setStemStyle({ strokeStyle: inkColor, fillStyle: inkColor });
  staveNote.setFlagStyle({ fillStyle: inkColor, strokeStyle: inkColor });
  staveNote.setLedgerLineStyle({ strokeStyle: staffLineColor });

  for (let d = 0; d < item.durationSpec.dots; d += 1) {
    Dot.buildAndAttach([staveNote], { all: true });
  }

  let dynamic: DynamicMark | undefined;
  const attachedArticulations = new Set<string>();

  for (let headIdx = 0; headIdx < itemNotes.length; headIdx += 1) {
    const scoreNote = itemNotes[headIdx];
    if (scoreNote.printedAccidental) {
      const mod = new SagittalAccidentalModifier(
        scoreNote.printedAccidental,
        `${vfId}:${headIdx}`,
        staffSpacePx
      );
      mod.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
      staveNote.addModifier(mod, headIdx);
    }
    if (scoreNote.dynamic && !dynamic) {
      dynamic = scoreNote.dynamic;
    }
    if (showArticulations && !isRest) {
      for (const art of scoreNote.articulations) {
        attachedArticulations.add(art);
      }
    }
  }

  return { staveNote, itemNotes, dynamic, articulations: attachedArticulations };
}

function attachPendingArticulations(
  pending: readonly PendingArticulation[],
  inkColor: string
): void {
  for (const entry of pending) {
    const artPos =
      entry.staveNote.getStemDirection() === Stem.UP
        ? Modifier.Position.BELOW
        : Modifier.Position.ABOVE;
    for (const kind of entry.kinds) {
      const code = kind === 'accent' ? 'a>' : 'a.';
      const art = new Articulation(code).setPosition(artPos);
      art.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
      entry.staveNote.addModifier(art, 0);
    }
  }
}

function tagRenderedNoteElements(
  svg: SVGSVGElement,
  handles: readonly NoteDrawHandle[],
  zoom: number
): ScoreNoteAnchor[] {
  const byDomId = new Map<string, Element>();
  const allGroups = svg.querySelectorAll('g[id]');
  for (const el of allGroups) {
    const idAttr = el.getAttribute('id');
    if (idAttr) {
      byDomId.set(idAttr, el);
    }
  }

  const anchors: ScoreNoteAnchor[] = [];
  for (const handle of handles) {
    const domEl = byDomId.get(`vf-${handle.vfId}`) ?? byDomId.get(handle.vfId);
    const primary = handle.notes[0];
    if (domEl && primary) {
      domEl.setAttribute('data-note-id', primary.id);
      domEl.setAttribute('data-track-id', handle.trackId);
      const noteHeads = handle.staveNote.noteHeads;
      for (let i = 0; i < handle.notes.length; i += 1) {
        const rawHeadId: unknown = noteHeads[i]?.getAttribute('id');
        const headId = typeof rawHeadId === 'string' ? rawHeadId : undefined;
        const headGroup = headId ? (byDomId.get(`vf-${headId}`) ?? byDomId.get(headId)) : undefined;
        if (headGroup) {
          headGroup.setAttribute('data-note-id', handle.notes[i].id);
          headGroup.setAttribute('data-track-id', handle.trackId);
        }
      }
    }

    const ys = handle.staveNote.getYs();
    const xPx = (handle.staveNote.getAbsoluteX() + handle.staveNote.getXShift()) * zoom;
    for (let i = 0; i < handle.notes.length; i += 1) {
      const note = handle.notes[i];
      const yPx = (ys[i] ?? ys[0] ?? 0) * zoom;
      anchors.push({
        noteId: note.id,
        sourceNoteId: note.sourceNoteId,
        sourceObjectId: note.sourceObjectId,
        trackId: handle.trackId,
        staffId: handle.staffId,
        measureIndex: handle.measureIndex,
        onsetQuarter: ratToNumber(note.onset),
        durationQuarter: ratToNumber(note.duration),
        x: xPx,
        y: yPx,
        label: `${note.letter}${note.printedAccidental ?? ''}${note.octave}`,
        deltaCents: note.deltaCents,
      });
    }
  }
  return anchors;
}

function emptyLayout(svg: SVGSVGElement | null): RenderedScoreLayout {
  return {
    svg,
    width: 0,
    height: 0,
    staves: [],
    measures: [],
    noteAnchors: [],
    timeMap: {
      totalQuarters: 0,
      minX: 0,
      maxX: 0,
      segments: [],
    },
  };
}

/**
 * Renders a `ScoreDocument` as a continuous horizontal ("galley view") Bravura/VexFlow 5 SVG
 * inside `container` and returns exact measure, staff, note anchor, and time-map geometry.
 */
export function renderScoreToSvg(
  container: HTMLElement,
  doc: ScoreDocument,
  options?: RenderScoreOptions
): RenderedScoreLayout {
  container.replaceChildren();
  VexFlow.setFonts('Bravura', 'IBM Plex Sans');
  void ensureBravuraLoaded();

  const zoom = Math.max(0.25, options?.zoom ?? 1);
  const staffSpacingPx = options?.staffSpacingPx ?? DEFAULT_STAFF_SPACING_PX;
  const measureMinWidthPx = options?.measureMinWidthPx ?? DEFAULT_MEASURE_MIN_WIDTH_PX;
  const inkColor = options?.inkColor ?? 'var(--score-ink, currentColor)';
  const staffLineColor = options?.staffLineColor ?? 'var(--score-staff-line, currentColor)';
  const showDynamics = options?.showDynamics ?? true;
  const showSlurs = options?.showSlurs ?? true;
  const showArticulations = options?.showArticulations ?? true;
  const staffSpacePx = DEFAULT_STAFF_SPACE_PX;

  const rendererHost =
    container instanceof HTMLDivElement
      ? container
      : (() => {
          const host = document.createElement('div');
          container.appendChild(host);
          return host;
        })();

  const renderer = new Renderer(rendererHost, Renderer.Backends.SVG);
  const measureCount = doc.staves.reduce(
    (maxLen, staff) => Math.max(maxLen, staff.measures.length),
    0
  );

  if (doc.staves.length === 0 || measureCount === 0) {
    renderer.resize(1, 1);
    const svg = rendererHost.querySelector('svg');
    return emptyLayout(svg);
  }

  const ctx = renderer.getContext();
  ctx.setFillStyle(inkColor);
  ctx.setStrokeStyle(inkColor);

  const staffYPositions = doc.staves.map((_staff, idx) => TOP_MARGIN_PX + idx * staffSpacingPx);
  const logicalHeight =
    (staffYPositions[staffYPositions.length - 1] ?? TOP_MARGIN_PX) + BOTTOM_MARGIN_PX;

  const openTies = new Map<string, TieEndpoint>();
  const openSlurs = new Map<string, SlurEndpoint>();
  const openHairpins = new Map<string, HairpinEndpoint>();
  const noteHandles: NoteDrawHandle[] = [];
  const dynamicHandles: DynamicDrawHandle[] = [];
  const dynamicByStaveNote = new Map<StaveNote, DynamicMark>();
  const tiesToDraw: { start: TieEndpoint; stop: TieEndpoint }[] = [];
  const slursToDraw: { start: SlurEndpoint; stop: SlurEndpoint }[] = [];
  const hairpinsToDraw: { kind: HairpinKind; first: StaveNote; last: StaveNote }[] = [];
  const measureBoundsRaw: ScoreMeasureBounds[] = [];
  const firstMeasureStaves: Stave[] = [];

  let cursorX = LEFT_MARGIN_PX;
  let noteSeq = 0;

  for (let m = 0; m < measureCount; m += 1) {
    const measureStaves: Stave[] = [];
    const staffBuiltVoices: BuiltVoiceData[][] = [];
    const allMeasureVoices: Voice[] = [];
    let refMeasure: ScoreMeasure | undefined;

    for (let s = 0; s < doc.staves.length; s += 1) {
      const staff = doc.staves[s];
      const measure = staff.measures[m];
      if (measure && !refMeasure) {
        refMeasure = measure;
      }
      const prevMeasure = m > 0 ? staff.measures[m - 1] : undefined;
      const clefSpec = toVexClefSpec(staff.clef);
      const vfStave = new Stave(cursorX, staffYPositions[s], measureMinWidthPx, {
        spacingBetweenLinesPx: staffSpacePx,
        clef: clefSpec.staveClef,
      });
      vfStave.setMeasure(m + 1);
      vfStave.setStyle({
        strokeStyle: staffLineColor,
        fillStyle: staffLineColor,
        lineWidth: BRAVURA_ENGRAVING_DEFAULTS.staffLineThickness * staffSpacePx,
      });

      if (m === 0) {
        vfStave.addClef(clefSpec.staveClef, undefined, clefSpec.annotation);
      }

      if (measure && staff.clef !== 'percussion') {
        const keySpec = KEY_SPEC_BY_FIFTHS[measure.keySignature];
        if (m === 0 && measure.keySignature !== 0) {
          vfStave.addKeySignature(keySpec);
        } else if (prevMeasure && prevMeasure.keySignature !== measure.keySignature) {
          const cancelSpec =
            prevMeasure.keySignature !== 0
              ? KEY_SPEC_BY_FIFTHS[prevMeasure.keySignature]
              : undefined;
          vfStave.addKeySignature(keySpec, cancelSpec);
        }
      }

      if (measure) {
        const prevTs = prevMeasure?.timeSignature;
        const tsChanged =
          !prevTs ||
          prevTs.numerator !== measure.timeSignature.numerator ||
          prevTs.denominator !== measure.timeSignature.denominator;
        if (m === 0 || tsChanged) {
          vfStave.addTimeSignature(
            `${measure.timeSignature.numerator}/${measure.timeSignature.denominator}`
          );
        }
      }

      if (m === measureCount - 1) {
        vfStave.setEndBarType(BarlineType.END);
      }

      for (const mod of vfStave.getModifiers()) {
        mod.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
      }

      measureStaves.push(vfStave);
    }

    if (m === 0) {
      firstMeasureStaves.push(...measureStaves);
    }

    Stave.formatBegModifiers(measureStaves);
    const alignedNoteStartX = measureStaves.reduce(
      (maxX, stave) => Math.max(maxX, stave.getNoteStartX()),
      cursorX
    );

    const measureFormatter = new Formatter();
    for (let s = 0; s < doc.staves.length; s += 1) {
      const staff = doc.staves[s];
      const measure = staff.measures[m];
      const vfStave = measureStaves[s];
      const clefSpec = toVexClefSpec(staff.clef);
      const voicesForStaff: BuiltVoiceData[] = [];

      if (measure) {
        for (const scoreVoice of measure.voices) {
          const vfVoice = new Voice({
            numBeats: measure.timeSignature.numerator,
            beatValue: measure.timeSignature.denominator,
          }).setStrict(false);

          const voiceStemDir = resolveStemDirection(scoreVoice.stemDirection);
          const builtNotes: StaveNote[] = [];
          const pendingArticulations: PendingArticulation[] = [];

          for (const item of scoreVoice.items) {
            noteSeq += 1;
            const vfId = `score-n-${noteSeq}`;
            const built = buildStaveNoteForItem(
              item,
              staff.clef,
              clefSpec,
              voiceStemDir,
              staffSpacePx,
              inkColor,
              staffLineColor,
              showArticulations,
              vfId
            );
            builtNotes.push(built.staveNote);

            if (built.articulations.size > 0) {
              pendingArticulations.push({
                staveNote: built.staveNote,
                kinds: built.articulations,
              });
            }

            if (built.itemNotes.length > 0) {
              noteHandles.push({
                vfId,
                staveNote: built.staveNote,
                staffId: staff.id,
                trackId: staff.trackId,
                measureIndex: m,
                notes: built.itemNotes,
              });
            }
            if (showDynamics && built.dynamic) {
              dynamicHandles.push({
                staveNote: built.staveNote,
                stave: vfStave,
                mark: built.dynamic,
              });
              dynamicByStaveNote.set(built.staveNote, built.dynamic);
            }

            for (let headIdx = 0; headIdx < built.itemNotes.length; headIdx += 1) {
              const scoreNote = built.itemNotes[headIdx];
              const tieKey = `${staff.id}:${scoreNote.sourceNoteId}`;
              const phraseKey = `${staff.id}:${scoreNote.sourceObjectId ?? scoreVoice.voiceIndex}`;

              if (scoreNote.tieStop) {
                const openTie = openTies.get(tieKey);
                if (openTie) {
                  tiesToDraw.push({
                    start: openTie,
                    stop: { staveNote: built.staveNote, headIndex: headIdx, measureIndex: m },
                  });
                  openTies.delete(tieKey);
                }
              }
              if (scoreNote.tieStart) {
                openTies.set(tieKey, {
                  staveNote: built.staveNote,
                  headIndex: headIdx,
                  measureIndex: m,
                });
              }

              if (headIdx === 0) {
                if (showSlurs && scoreNote.slurStop) {
                  const openSlur = openSlurs.get(phraseKey);
                  if (openSlur) {
                    slursToDraw.push({
                      start: openSlur,
                      stop: { staveNote: built.staveNote, measureIndex: m },
                    });
                    openSlurs.delete(phraseKey);
                  }
                }
                if (showSlurs && scoreNote.slurStart) {
                  openSlurs.set(phraseKey, {
                    staveNote: built.staveNote,
                    measureIndex: m,
                  });
                }

                if (showDynamics && scoreNote.hairpinStop) {
                  const openHp = openHairpins.get(phraseKey);
                  if (openHp) {
                    hairpinsToDraw.push({
                      kind: openHp.kind,
                      first: openHp.staveNote,
                      last: built.staveNote,
                    });
                    openHairpins.delete(phraseKey);
                  }
                }
                if (showDynamics && scoreNote.hairpinStart) {
                  openHairpins.set(phraseKey, {
                    kind: scoreNote.hairpinStart,
                    staveNote: built.staveNote,
                  });
                }
              }
            }
          }

          if (builtNotes.length > 0) {
            vfVoice.addTickables(builtNotes);
            vfVoice.setStave(vfStave);
            voicesForStaff.push({
              voice: vfVoice,
              staveNotes: builtNotes,
              explicitStemDirection: voiceStemDir,
              pendingArticulations,
            });
            allMeasureVoices.push(vfVoice);
          }
        }
      }

      staffBuiltVoices.push(voicesForStaff);
    }

    // Generate beams before packing accidentals or placing stem-side articulations so auto-stems
    // and leftDisplacedHeadPx are finalized first.
    const beamGroups: Beam[] = [];
    for (let s = 0; s < doc.staves.length; s += 1) {
      const staffMeasure = doc.staves[s]?.measures[m] ?? refMeasure;
      const staffVoices = staffBuiltVoices[s];
      let groups: Fraction[] = [new Fraction(1, 4)];
      if (staffMeasure) {
        const { numerator, denominator } = staffMeasure.timeSignature;
        const defaultGroups = Beam.getDefaultBeamGroups(`${numerator}/${denominator}`);
        if (defaultGroups.length > 0) {
          groups = defaultGroups;
        }
      }
      for (const builtVoice of staffVoices) {
        if (staffMeasure) {
          const beams = Beam.generateBeams(builtVoice.staveNotes as StemmableNote[], {
            groups,
            ...(builtVoice.explicitStemDirection !== undefined
              ? { stemDirection: builtVoice.explicitStemDirection }
              : {}),
          });
          beamGroups.push(...beams);
        }
        attachPendingArticulations(builtVoice.pendingArticulations, inkColor);
      }

      if (staffVoices.length > 0) {
        const staffVoicesOnly = staffVoices.map((entry) => entry.voice);
        measureFormatter.joinVoices(staffVoicesOnly);
        packSagittalAccidentalsOnVoices(staffVoicesOnly, staffSpacePx);
      }
    }

    const begModifiersWidth = Math.max(0, alignedNoteStartX - cursorX);
    const minVoicesWidth =
      allMeasureVoices.length > 0
        ? measureFormatter.preCalculateMinTotalWidth(allMeasureVoices)
        : 0;
    const noteAreaWidth = Math.max(
      measureMinWidthPx,
      Math.ceil(minVoicesWidth) + MEASURE_NOTE_RIGHT_PAD_PX
    );
    const measureWidth = begModifiersWidth + noteAreaWidth;

    for (const vfStave of measureStaves) {
      vfStave.setWidth(measureWidth);
    }
    Stave.formatBegModifiers(measureStaves);

    if (allMeasureVoices.length > 0 && refMeasure) {
      const justifyWidth = Math.max(32, noteAreaWidth - MEASURE_NOTE_RIGHT_PAD_PX);
      measureFormatter.format(allMeasureVoices, justifyWidth);
    }

    for (let s = 0; s < measureStaves.length; s += 1) {
      const vfStave = measureStaves[s];
      drawVexElement(vfStave, ctx);

      for (const builtVoice of staffBuiltVoices[s]) {
        builtVoice.voice.draw(ctx, vfStave);
      }
    }

    drawBeamList(beamGroups, ctx, inkColor);
    drawMeasureConnectors(doc, measureStaves, m, measureCount, ctx, inkColor);

    const startQuarter = refMeasure ? ratToNumber(refMeasure.startQuarter) : 0;
    const measureQuarterSpan = refMeasure
      ? (refMeasure.timeSignature.numerator * 4) / refMeasure.timeSignature.denominator
      : 4;
    const finalNoteStartX = measureStaves.reduce(
      (maxX, stave) => Math.max(maxX, stave.getNoteStartX()),
      cursorX
    );
    const noteEndX = Math.max(finalNoteStartX, vfEndX(measureStaves[0], cursorX + measureWidth));

    measureBoundsRaw.push({
      measureIndex: m,
      startQuarter,
      endQuarter: startQuarter + measureQuarterSpan,
      x: cursorX,
      width: measureWidth,
      noteStartX: finalNoteStartX,
      noteEndX,
    });

    cursorX += measureWidth;
  }

  for (const tie of tiesToDraw) {
    addCrossOrSingleTie(tie.start, tie.stop, inkColor, ctx);
  }
  for (const slur of slursToDraw) {
    addCrossOrSingleSlur(slur.start, slur.stop, inkColor, ctx);
  }
  for (const hp of hairpinsToDraw) {
    const type = hp.kind === 'crescendo' ? StaveHairpin.type.CRESC : StaveHairpin.type.DECRESC;
    const hairpin = new StaveHairpin({ firstNote: hp.first, lastNote: hp.last }, type);
    hairpin.setPosition(Modifier.Position.BELOW);
    const firstDyn = dynamicByStaveNote.get(hp.first);
    const lastDyn = dynamicByStaveNote.get(hp.last);
    const distinctEndpoints = hp.first !== hp.last;
    const leftShiftPx =
      distinctEndpoints && firstDyn ? hp.first.getXShift() + 14 + (firstDyn.length - 1) * 6 : 0;
    const rightShiftPx = distinctEndpoints && lastDyn ? hp.last.getXShift() - 10 : 0;
    hairpin.setRenderOptions({
      height: 10,
      yShift: 2,
      leftShiftPx,
      rightShiftPx,
    });
    hairpin.setStyle({ strokeStyle: inkColor, fillStyle: inkColor });
    drawVexElement(hairpin, ctx);
  }
  for (const dyn of dynamicHandles) {
    drawDynamicGlyph(ctx, dyn, inkColor);
  }

  const logicalWidth = cursorX + RIGHT_MARGIN_PX;
  renderer.resize(Math.ceil(logicalWidth * zoom), Math.ceil(logicalHeight * zoom));
  if (zoom !== 1) {
    ctx.scale(zoom, zoom);
  }

  const svg = rendererHost.querySelector('svg');
  const scaledMeasures: ScoreMeasureBounds[] = measureBoundsRaw.map((mb) => ({
    measureIndex: mb.measureIndex,
    startQuarter: mb.startQuarter,
    endQuarter: mb.endQuarter,
    x: mb.x * zoom,
    width: mb.width * zoom,
    noteStartX: mb.noteStartX * zoom,
    noteEndX: mb.noteEndX * zoom,
  }));

  const segments: ScoreTimeMapSegment[] = scaledMeasures.map((mb) => ({
    measureIndex: mb.measureIndex,
    startQuarter: mb.startQuarter,
    endQuarter: mb.endQuarter,
    startX: mb.noteStartX,
    endX: mb.noteEndX,
  }));

  const totalQuarters =
    segments.length > 0 ? segments[segments.length - 1].endQuarter : ratToNumber(doc.totalQuarters);

  const timeMap: ScoreTimeMap = {
    totalQuarters,
    minX: segments.length > 0 ? segments[0].startX : 0,
    maxX: segments.length > 0 ? segments[segments.length - 1].endX : 0,
    segments,
  };

  const staffBounds: RenderedScoreStaffBounds[] = doc.staves.map((staff, idx) => {
    const firstStave = firstMeasureStaves[idx];
    const topLineY = firstStave ? firstStave.getTopLineTopY() : staffYPositions[idx];
    const bottomLineY = firstStave
      ? firstStave.getBottomLineBottomY()
      : staffYPositions[idx] + staffSpacePx * 4;
    return {
      staffId: staff.id,
      trackId: staff.trackId,
      label: staff.label,
      y: staffYPositions[idx] * zoom,
      topLineY: topLineY * zoom,
      bottomLineY: bottomLineY * zoom,
    };
  });

  const noteAnchors = svg ? tagRenderedNoteElements(svg, noteHandles, zoom) : [];

  return {
    svg,
    width: logicalWidth * zoom,
    height: logicalHeight * zoom,
    staves: staffBounds,
    measures: scaledMeasures,
    noteAnchors,
    timeMap,
  };
}

function vfEndX(stave: Stave | undefined, fallback: number): number {
  return stave ? stave.getNoteEndX() : fallback;
}
