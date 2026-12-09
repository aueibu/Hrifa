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
  Tuplet,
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
  type ScoreTupletSpec,
  type StaffClef,
} from '../../../../lib/notation';
import {
  BRAVURA_ENGRAVING_DEFAULTS,
  configureVexFlowFonts,
  ensureBravuraLoaded,
} from './bravuraMetrics';
import {
  KEY_SPEC_BY_FIFTHS,
  SagittalAccidentalModifier,
  addCrossOrSingleSlur,
  addCrossOrSingleTie,
  addHalfSlur,
  addHalfTie,
  drawBeamList,
  drawDynamicGlyph,
  drawMeasureConnectors,
  drawVexElement,
  packSagittalAccidentalsOnVoices,
  planMultiVoiceRests,
  quarterToScoreX,
  querySkylineBottomY,
  resolveStemDirection,
  restKeyForClef,
  scoreXToQuarter,
  toVexClefSpec,
  toVexDuration,
  toVexKey,
  withTrackGroup,
  type DynamicDrawHandle,
  type ScoreTimeMap,
  type ScoreTimeMapSegment,
  type SkylineObstacle,
  type SlurEndpoint,
  type TieEndpoint,
  type VexClefSpec,
} from './vexflowModifiers';

export { quarterToScoreX, scoreXToQuarter, type ScoreTimeMap, type ScoreTimeMapSegment };

export interface ScoreMeasureRange {
  /** Inclusive 0-based start measure index. */
  readonly start: number;
  /** Exclusive end measure index. */
  readonly end: number;
}

export interface RenderScoreOptions {
  readonly zoom?: number;
  readonly staffSpacingPx?: number;
  readonly measureMinWidthPx?: number;
  readonly inkColor?: string;
  readonly staffLineColor?: string;
  readonly showDynamics?: boolean;
  readonly showSlurs?: boolean;
  readonly showArticulations?: boolean;
  /** Optional slice `[start, end)` for virtualized chunk engraving. Defaults to all measures. */
  readonly measureRange?: ScoreMeasureRange;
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
  readonly beatInMeasure: number;
  readonly onsetQuarter: number;
  readonly durationQuarter: number;
  readonly x: number;
  readonly y: number;
  readonly label: string;
  readonly deltaCents: number;
  readonly pitchDetail?: string;
  readonly dynamic?: DynamicMark;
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

export const DEFAULT_STAFF_SPACE_PX = 10;
export const DEFAULT_STAFF_SPACING_PX = 124;
export const DEFAULT_MEASURE_MIN_WIDTH_PX = 136;
export const LEFT_MARGIN_PX = 32;
export const RIGHT_MARGIN_PX = 24;
export const TOP_MARGIN_PX = 22;
export const BOTTOM_MARGIN_PX = 150;
const MEASURE_NOTE_RIGHT_PAD_PX = 18;

interface NoteDrawHandle {
  readonly vfId: string;
  readonly staveNote: StaveNote;
  readonly staffId: string;
  readonly trackId: string;
  readonly measureIndex: number;
  readonly measureStartQuarter: number;
  readonly beatLengthQuarters: number;
  readonly notes: readonly ScoreNote[];
}

interface HairpinEndpoint {
  readonly staffId: string;
  readonly kind: HairpinKind;
  readonly staveNote: StaveNote;
}

interface PendingArticulation {
  readonly staveNote: StaveNote;
  readonly kinds: ReadonlySet<string>;
}

interface BuiltTupletGroup {
  readonly tuplet: Tuplet;
  readonly spec: ScoreTupletSpec;
  readonly notes: readonly StaveNote[];
  location: number;
}

interface BuiltVoiceData {
  readonly voice: Voice;
  readonly staveNotes: StaveNote[];
  readonly explicitStemDirection: number | undefined;
  readonly pendingArticulations: PendingArticulation[];
  readonly tupletGroups: readonly BuiltTupletGroup[];
}

function isBeamableTupletNote(note: StaveNote): boolean {
  if (note.isRest()) {
    return false;
  }
  const base = note.getDuration().replace(/d+$/, '');
  return base === '8' || base === '16' || base === '32' || base === '64';
}

function buildStaveNoteForItem(
  item: ScoreItem,
  clef: StaffClef,
  clefSpec: VexClefSpec,
  stemDirection: number | undefined,
  restStemDirection: number | undefined,
  hideRest: boolean,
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

  const keys = isRest
    ? [restKeyForClef(clef, restStemDirection)]
    : itemNotes.map((entry) => toVexKey(entry, clef));

  const staveNote = new StaveNote({
    keys,
    duration: durationStr,
    clef: clefSpec.noteClef,
    octaveShift: isRest ? 0 : clefSpec.octaveShift,
    autoStem: stemDirection === undefined,
    stemDirection,
  });

  if (isRest && hideRest) {
    staveNote.renderOptions.draw = false;
  }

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

function formatPitchDetail(pitch: ScoreNote['pitch']): string | undefined {
  if (pitch.kind === 'monzo') {
    let num = 1n;
    let den = 1n;
    let ok = true;
    for (const [primeStr, exp] of Object.entries(pitch.monzo)) {
      if (!exp) {
        continue;
      }
      const p = BigInt(primeStr);
      const absExp = Math.abs(exp);
      if (absExp > 20) {
        ok = false;
        break;
      }
      const factor = p ** BigInt(absExp);
      if (exp > 0) {
        num *= factor;
      } else {
        den *= factor;
      }
      if (num > 999_999n || den > 999_999n) {
        ok = false;
        break;
      }
    }
    return ok ? `${num.toString()}/${den.toString()}` : undefined;
  }
  if (pitch.kind === 'edo' && pitch.edo !== 12) {
    return `${pitch.edo}-EDO #${pitch.step}`;
  }
  return undefined;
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
      const objectIds = new Set<string>();
      for (const n of handle.notes) {
        if (n.sourceObjectId) {
          objectIds.add(n.sourceObjectId);
        }
      }
      if (objectIds.size > 0) {
        domEl.setAttribute('data-object-ids', [...objectIds].join(' '));
      }
      if (primary.sourceObjectId) {
        domEl.setAttribute('data-object-id', primary.sourceObjectId);
      }
      const noteHeads = handle.staveNote.noteHeads;
      for (let i = 0; i < handle.notes.length; i += 1) {
        const rawHeadId: unknown = noteHeads[i]?.getAttribute('id');
        const headId = typeof rawHeadId === 'string' ? rawHeadId : undefined;
        const headGroup = headId ? (byDomId.get(`vf-${headId}`) ?? byDomId.get(headId)) : undefined;
        if (headGroup) {
          headGroup.setAttribute('data-note-id', handle.notes[i].id);
          headGroup.setAttribute('data-track-id', handle.trackId);
          const headObjectId = handle.notes[i].sourceObjectId;
          if (headObjectId) {
            headGroup.setAttribute('data-object-id', headObjectId);
          }
        }
      }
    }

    const ys = handle.staveNote.getYs();
    const xPx = (handle.staveNote.getAbsoluteX() + handle.staveNote.getXShift()) * zoom;
    for (let i = 0; i < handle.notes.length; i += 1) {
      const note = handle.notes[i];
      const yPx = (ys[i] ?? ys[0] ?? 0) * zoom;
      const onsetQuarter = ratToNumber(note.onset);
      const beatInMeasure =
        1 + Math.max(0, onsetQuarter - handle.measureStartQuarter) / handle.beatLengthQuarters;
      const pitchDetail = formatPitchDetail(note.pitch);
      anchors.push({
        noteId: note.id,
        sourceNoteId: note.sourceNoteId,
        sourceObjectId: note.sourceObjectId,
        trackId: handle.trackId,
        staffId: handle.staffId,
        measureIndex: handle.measureIndex,
        beatInMeasure,
        onsetQuarter,
        durationQuarter: ratToNumber(note.duration),
        x: xPx,
        y: yPx,
        label: `${note.letter}${note.printedAccidental ?? ''}${note.octave}`,
        deltaCents: note.deltaCents,
        ...(pitchDetail ? { pitchDetail } : {}),
        ...(note.dynamic ? { dynamic: note.dynamic } : {}),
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
  configureVexFlowFonts();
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

  const measureCount = doc.staves.reduce(
    (maxLen, staff) => Math.max(maxLen, staff.measures.length),
    0
  );

  const rangeStart = Math.max(0, Math.min(measureCount, options?.measureRange?.start ?? 0));
  const rangeEnd = Math.max(
    rangeStart,
    Math.min(measureCount, options?.measureRange?.end ?? measureCount)
  );

  // Build SVG offscreen to avoid incremental live-DOM layout thrashing during engraving.
  const offscreenHost = document.createElement('div');
  const renderer = new Renderer(offscreenHost, Renderer.Backends.SVG);

  if (doc.staves.length === 0 || measureCount === 0 || rangeStart >= rangeEnd) {
    renderer.resize(1, 1);
    const svg = offscreenHost.querySelector('svg');
    if (svg) {
      container.replaceChildren(svg);
    } else {
      container.replaceChildren();
    }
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
  const firstNoteByPhrase = new Map<string, StaveNote>();
  const lastNoteByPhrase = new Map<string, StaveNote>();
  const noteHandles: NoteDrawHandle[] = [];
  const dynamicHandles: DynamicDrawHandle[] = [];
  const dynamicByStaveNote = new Map<StaveNote, DynamicMark>();
  const seenDynamicSlots = new Set<string>();
  const trackIdByStaffId = new Map<string, string>(doc.staves.map((s) => [s.id, s.trackId]));
  const trackIdByStaveNote = new Map<StaveNote, string>();
  const tiesToDraw: { start: TieEndpoint; stop: TieEndpoint }[] = [];
  const halfTiesToDraw: { endpoint: TieEndpoint; direction: 'outgoing' | 'incoming' }[] = [];
  const slursToDraw: { start: SlurEndpoint; stop: SlurEndpoint }[] = [];
  const halfSlursToDraw: { endpoint: SlurEndpoint; direction: 'outgoing' | 'incoming' }[] = [];
  const hairpinsToDraw: {
    staffId: string;
    kind: HairpinKind;
    first: StaveNote;
    last: StaveNote;
  }[] = [];
  const skylineByStaff = new Map<string, SkylineObstacle[]>();
  const pushSkyline = (staffId: string, x0: number, x1: number, bottomY: number) => {
    if (!Number.isFinite(x0) || !Number.isFinite(x1) || !Number.isFinite(bottomY)) {
      return;
    }
    const list = skylineByStaff.get(staffId);
    const entry: SkylineObstacle = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), bottomY };
    if (list) {
      list.push(entry);
    } else {
      skylineByStaff.set(staffId, [entry]);
    }
  };
  const measureBoundsRaw: ScoreMeasureBounds[] = [];
  const firstMeasureStaves: Stave[] = [];

  let cursorX = rangeStart === 0 ? LEFT_MARGIN_PX : 0;
  let noteSeq = rangeStart * 1000;

  for (let m = rangeStart; m < rangeEnd; m += 1) {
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

    if (m === rangeStart) {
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
        const restPlan = planMultiVoiceRests(measure);
        for (let vIdx = 0; vIdx < measure.voices.length; vIdx += 1) {
          const scoreVoice = measure.voices[vIdx];
          const vfVoice = new Voice({
            numBeats: measure.timeSignature.numerator,
            beatValue: measure.timeSignature.denominator,
          }).setStrict(false);

          const voiceStemDir = resolveStemDirection(scoreVoice.stemDirection);
          const builtNotes: StaveNote[] = [];
          const pendingArticulations: PendingArticulation[] = [];
          const tupletGroups: BuiltTupletGroup[] = [];
          let activeTupletSpec: ScoreTupletSpec | undefined;
          let activeTupletNotes: StaveNote[] = [];

          const flushActiveTuplet = () => {
            if (activeTupletSpec && activeTupletNotes.length > 0) {
              const tuplet = new Tuplet(activeTupletNotes, {
                numNotes: activeTupletSpec.actual,
                notesOccupied: activeTupletSpec.normal,
                bracketed: activeTupletSpec.bracketed ?? true,
              });
              tuplet.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
              tupletGroups.push({
                tuplet,
                spec: activeTupletSpec,
                notes: activeTupletNotes,
                location: Tuplet.LOCATION_TOP,
              });
            }
            activeTupletSpec = undefined;
            activeTupletNotes = [];
          };

          for (let iIdx = 0; iIdx < scoreVoice.items.length; iIdx += 1) {
            const item = scoreVoice.items[iIdx];
            const restRule = restPlan.get(`${vIdx}:${iIdx}`);
            noteSeq += 1;
            const vfId = `score-n-${noteSeq}`;
            const built = buildStaveNoteForItem(
              item,
              staff.clef,
              clefSpec,
              voiceStemDir,
              restRule?.offsetVoiceRest ? voiceStemDir : undefined,
              restRule?.hide ?? false,
              staffSpacePx,
              inkColor,
              staffLineColor,
              showArticulations,
              vfId
            );
            builtNotes.push(built.staveNote);

            if (item.tuplet) {
              if (activeTupletSpec && activeTupletSpec.id === item.tuplet.id) {
                activeTupletNotes.push(built.staveNote);
              } else {
                flushActiveTuplet();
                activeTupletSpec = item.tuplet;
                activeTupletNotes = [built.staveNote];
              }
            } else {
              flushActiveTuplet();
            }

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
                measureStartQuarter: ratToNumber(measure.startQuarter),
                beatLengthQuarters: 4 / measure.timeSignature.denominator,
                notes: built.itemNotes,
              });
            }
            if (showDynamics && built.dynamic) {
              const dynSlotKey = `${staff.id}:${m}:${item.onset.num}/${item.onset.den}:${built.dynamic}`;
              if (!seenDynamicSlots.has(dynSlotKey)) {
                seenDynamicSlots.add(dynSlotKey);
                dynamicHandles.push({
                  staffId: staff.id,
                  staveNote: built.staveNote,
                  stave: vfStave,
                  mark: built.dynamic,
                });
                dynamicByStaveNote.set(built.staveNote, built.dynamic);
              }
            }

            for (let headIdx = 0; headIdx < built.itemNotes.length; headIdx += 1) {
              const scoreNote = built.itemNotes[headIdx];
              const tieKey = `${staff.id}:${scoreNote.sourceNoteId}`;
              const phraseKey = `${staff.id}:${scoreVoice.voiceIndex}:${scoreNote.sourceObjectId ?? ''}`;

              if (scoreNote.tieStop) {
                const openTie = openTies.get(tieKey);
                if (openTie) {
                  tiesToDraw.push({
                    start: openTie,
                    stop: { staveNote: built.staveNote, headIndex: headIdx, measureIndex: m },
                  });
                  openTies.delete(tieKey);
                } else if (rangeStart > 0) {
                  halfTiesToDraw.push({
                    endpoint: { staveNote: built.staveNote, headIndex: headIdx, measureIndex: m },
                    direction: 'incoming',
                  });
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
                if (!firstNoteByPhrase.has(phraseKey)) {
                  firstNoteByPhrase.set(phraseKey, built.staveNote);
                }
                lastNoteByPhrase.set(phraseKey, built.staveNote);

                if (showSlurs && scoreNote.slurStop) {
                  const openSlur = openSlurs.get(phraseKey);
                  if (openSlur) {
                    slursToDraw.push({
                      start: openSlur,
                      stop: { staveNote: built.staveNote, measureIndex: m },
                    });
                    openSlurs.delete(phraseKey);
                  } else if (rangeStart > 0) {
                    halfSlursToDraw.push({
                      endpoint: { staveNote: built.staveNote, measureIndex: m },
                      direction: 'incoming',
                    });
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
                      staffId: openHp.staffId,
                      kind: openHp.kind,
                      first: openHp.staveNote,
                      last: built.staveNote,
                    });
                    openHairpins.delete(phraseKey);
                  } else if (rangeStart > 0) {
                    const chunkStartNote = firstNoteByPhrase.get(phraseKey);
                    if (chunkStartNote && chunkStartNote !== built.staveNote) {
                      hairpinsToDraw.push({
                        staffId: staff.id,
                        kind: scoreNote.hairpinStop,
                        first: chunkStartNote,
                        last: built.staveNote,
                      });
                    }
                  }
                }
                if (showDynamics && scoreNote.hairpinStart) {
                  openHairpins.set(phraseKey, {
                    staffId: staff.id,
                    kind: scoreNote.hairpinStart,
                    staveNote: built.staveNote,
                  });
                }
              }
            }
          }

          flushActiveTuplet();

          if (builtNotes.length > 0) {
            vfVoice.addTickables(builtNotes);
            vfVoice.setStave(vfStave);
            voicesForStaff.push({
              voice: vfVoice,
              staveNotes: builtNotes,
              explicitStemDirection: voiceStemDir,
              pendingArticulations,
              tupletGroups,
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
          let beams = Beam.generateBeams(builtVoice.staveNotes as StemmableNote[], {
            groups,
            ...(builtVoice.explicitStemDirection !== undefined
              ? { stemDirection: builtVoice.explicitStemDirection }
              : {}),
          });

          // Keep contiguous all-beamable tuplet groups (e.g. 2-beat 5:4 quintuplets) under one beam.
          for (const group of builtVoice.tupletGroups) {
            if (group.notes.length >= 2 && group.notes.every(isBeamableTupletNote)) {
              const groupSet = new Set<StemmableNote>(group.notes);
              const alreadySingleBeam = beams.some(
                (beam) =>
                  beam.getNotes().length === group.notes.length &&
                  beam.getNotes().every((n) => groupSet.has(n))
              );
              if (!alreadySingleBeam) {
                beams = beams.filter((beam) => !beam.getNotes().some((n) => groupSet.has(n)));
                if (builtVoice.explicitStemDirection !== undefined) {
                  for (const n of group.notes) {
                    n.setStemDirection(builtVoice.explicitStemDirection);
                  }
                }
                beams.push(
                  new Beam(
                    [...group.notes] as StemmableNote[],
                    builtVoice.explicitStemDirection === undefined
                  )
                );
              }
            }

            // MuseScore / Gould rule: place beamed tuplets on the beam/stem side; place unbeamed
            // single-voice bracketed tuplets above the staff so below-staff dynamics stay clear.
            const firstNonRest = group.notes.find((n) => !n.isRest()) ?? group.notes[0];
            const isBeamedGroup = group.notes.some((n) => n.hasBeam());
            const preferBottom = isBeamedGroup
              ? Boolean(firstNonRest && firstNonRest.getStemDirection() === Stem.DOWN)
              : builtVoice.explicitStemDirection === Stem.DOWN;
            const location = preferBottom ? Tuplet.LOCATION_BOTTOM : Tuplet.LOCATION_TOP;
            group.location = location;
            group.tuplet.setTupletLocation(location);
            group.tuplet.setBracketed(group.spec.bracketed ?? true);
          }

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
      const trackId = doc.staves[s].trackId;
      withTrackGroup(ctx, trackId, () => {
        drawVexElement(vfStave, ctx);
        for (const builtVoice of staffBuiltVoices[s]) {
          for (const note of builtVoice.staveNotes) {
            trackIdByStaveNote.set(note, trackId);
          }
          builtVoice.voice.draw(ctx, vfStave);
        }
      });
    }

    drawBeamList(beamGroups, ctx, inkColor, (beam) => {
      const firstNote = beam.getNotes()[0] as StaveNote | undefined;
      return firstNote ? (trackIdByStaveNote.get(firstNote) ?? '') : '';
    });
    for (let s = 0; s < staffBuiltVoices.length; s += 1) {
      const staffId = doc.staves[s].id;
      const trackId = doc.staves[s].trackId;
      for (const builtVoice of staffBuiltVoices[s]) {
        for (const note of builtVoice.staveNotes) {
          if (note.renderOptions.draw === false) {
            continue;
          }
          const x = note.getAbsoluteX() + note.getXShift();
          const ys = note.getYs();
          let lowestY = ys.length > 0 ? Math.max(...ys) + 6 : Number.NEGATIVE_INFINITY;
          if (!note.isRest() && note.hasStem() && note.getStemDirection() === Stem.DOWN) {
            const stemExt = note.getStemExtents();
            lowestY = Math.max(lowestY, stemExt.topY, stemExt.baseY);
          }
          if (note.getModifiersByType('Articulation').length > 0) {
            lowestY += 10;
          }
          pushSkyline(staffId, x - 6, x + 14, lowestY);
        }
        for (const group of builtVoice.tupletGroups) {
          withTrackGroup(ctx, trackId, () => drawVexElement(group.tuplet, ctx));
          if (group.location === Tuplet.LOCATION_BOTTOM) {
            const firstN = group.notes[0];
            const lastN = group.notes[group.notes.length - 1];
            const x0 = firstN ? firstN.getAbsoluteX() + firstN.getXShift() - 6 : cursorX;
            const x1 = lastN ? lastN.getAbsoluteX() + lastN.getXShift() + 14 : x0 + 24;
            const tupletBottomY = group.tuplet.getYPosition() + 12;
            pushSkyline(staffId, x0, x1, tupletBottomY);
          }
        }
      }
    }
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

  if (rangeEnd < measureCount) {
    for (const openTie of openTies.values()) {
      halfTiesToDraw.push({ endpoint: openTie, direction: 'outgoing' });
    }
    for (const openSlur of openSlurs.values()) {
      halfSlursToDraw.push({ endpoint: openSlur, direction: 'outgoing' });
    }
    for (const [phraseKey, openHp] of openHairpins) {
      const chunkEndNote = lastNoteByPhrase.get(phraseKey);
      if (chunkEndNote && chunkEndNote !== openHp.staveNote) {
        hairpinsToDraw.push({
          staffId: openHp.staffId,
          kind: openHp.kind,
          first: openHp.staveNote,
          last: chunkEndNote,
        });
      }
    }
  }

  for (const tie of tiesToDraw) {
    const trackId = trackIdByStaveNote.get(tie.start.staveNote) ?? '';
    withTrackGroup(ctx, trackId, () => addCrossOrSingleTie(tie.start, tie.stop, inkColor, ctx));
  }
  for (const halfTie of halfTiesToDraw) {
    const trackId = trackIdByStaveNote.get(halfTie.endpoint.staveNote) ?? '';
    withTrackGroup(ctx, trackId, () =>
      addHalfTie(halfTie.endpoint, halfTie.direction, inkColor, ctx)
    );
  }
  for (const slur of slursToDraw) {
    const trackId = trackIdByStaveNote.get(slur.start.staveNote) ?? '';
    withTrackGroup(ctx, trackId, () => addCrossOrSingleSlur(slur.start, slur.stop, inkColor, ctx));
  }
  for (const halfSlur of halfSlursToDraw) {
    const trackId = trackIdByStaveNote.get(halfSlur.endpoint.staveNote) ?? '';
    withTrackGroup(ctx, trackId, () =>
      addHalfSlur(halfSlur.endpoint, halfSlur.direction, inkColor, ctx)
    );
  }

  const alignedDynamicYByNote = new Map<StaveNote, number>();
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
    const firstX = hp.first.getAbsoluteX() + hp.first.getXShift() - 6;
    const lastX = hp.last.getAbsoluteX() + hp.last.getXShift() + 14;
    const obstacleBottomY = querySkylineBottomY(skylineByStaff.get(hp.staffId), firstX, lastX);
    const staveBottomY = hp.first.getStave()?.getBottomLineY() ?? 0;
    const hairpinCenterY = Math.max(staveBottomY + 21, obstacleBottomY + 14);
    hairpin.setLayoutBaseline(hairpinCenterY);
    hairpin.setRenderOptions({
      height: 10,
      yShift: 0,
      leftShiftPx,
      rightShiftPx,
    });
    hairpin.setStyle({ strokeStyle: inkColor, fillStyle: inkColor });
    withTrackGroup(ctx, trackIdByStaffId.get(hp.staffId) ?? '', () => drawVexElement(hairpin, ctx));

    const alignedDynY = hairpinCenterY + 5;
    alignedDynamicYByNote.set(
      hp.first,
      Math.max(alignedDynamicYByNote.get(hp.first) ?? Number.NEGATIVE_INFINITY, alignedDynY)
    );
    alignedDynamicYByNote.set(
      hp.last,
      Math.max(alignedDynamicYByNote.get(hp.last) ?? Number.NEGATIVE_INFINITY, alignedDynY)
    );
  }
  for (const dyn of dynamicHandles) {
    const x = dyn.staveNote.getAbsoluteX() + dyn.staveNote.getXShift() - 2;
    const dynWidth = Math.max(18, dyn.mark.length * 10);
    const obstacleBottomY = querySkylineBottomY(
      skylineByStaff.get(dyn.staffId),
      x - 4,
      x + dynWidth + 4
    );
    const baselineY = Math.max(
      dyn.stave.getBottomLineY() + 26,
      obstacleBottomY + 18,
      alignedDynamicYByNote.get(dyn.staveNote) ?? Number.NEGATIVE_INFINITY
    );
    withTrackGroup(ctx, trackIdByStaffId.get(dyn.staffId) ?? '', () =>
      drawDynamicGlyph(ctx, dyn, inkColor, baselineY)
    );
  }

  const logicalWidth = cursorX + (rangeEnd === measureCount ? RIGHT_MARGIN_PX : 0);
  const scaledWidth = Math.ceil(logicalWidth * zoom);
  const scaledHeight = Math.ceil(logicalHeight * zoom);
  renderer.resize(logicalWidth, logicalHeight);

  const svg = offscreenHost.querySelector('svg');
  if (svg) {
    svg.setAttribute('viewBox', `0 0 ${logicalWidth} ${logicalHeight}`);
    svg.setAttribute('preserveAspectRatio', 'xMinYMin meet');
    svg.setAttribute('width', String(scaledWidth));
    svg.setAttribute('height', String(scaledHeight));
    svg.style.width = `${scaledWidth}px`;
    svg.style.height = `${scaledHeight}px`;
    svg.style.display = 'block';
  }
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

  if (svg) {
    container.replaceChildren(svg);
  } else {
    container.replaceChildren();
  }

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
