import { Element as VexElement, VexFlow } from 'vexflow/core';
import { describe, expect, it, vi } from 'vitest';
import {
  RAT_ZERO,
  rat,
  ratAdd,
  type ScoreDocument,
  type ScoreItem,
  type ScoreMeasure,
  type ScoreNote,
  type ScoreStaff,
} from '../../../../lib/notation';
import type { Pitch } from '../../../../lib/pitch-output/pitch';
import {
  BRAVURA_ENGRAVING_DEFAULTS,
  SAGITTAL_GLYPH_BBOXES,
  SMUFL_DYNAMIC_GLYPHS,
  ensureBravuraLoaded,
  getAccidentalBBox,
  packAccidentalColumns,
} from './bravuraMetrics';
import { formatAnchorPitchMeta } from './scorePanelSelectors';
import { formatPitchDetail, formatSagittalCommaLabel } from './vexflowModifiers';
import { quarterToScoreX, renderScoreToSvg, scoreXToQuarter } from './vexflowRenderer';

const PITCH_C4: Pitch = { kind: 'edo', edo: 12, step: 0 };
const PITCH_E4: Pitch = { kind: 'edo', edo: 12, step: 4 };
const PITCH_G4: Pitch = { kind: 'edo', edo: 12, step: 7 };
const PITCH_C3: Pitch = { kind: 'edo', edo: 12, step: -12 };

function makeNote(
  id: string,
  overrides: Partial<ScoreNote> & {
    readonly letter?: ScoreNote['letter'];
    readonly octave?: number;
  } = {}
): ScoreNote {
  return {
    id,
    sourceNoteId: overrides.sourceNoteId ?? id,
    sourceObjectId: overrides.sourceObjectId,
    letter: overrides.letter ?? 'C',
    octave: overrides.octave ?? 4,
    printedAccidental: overrides.printedAccidental ?? null,
    deltaCents: overrides.deltaCents ?? 0,
    edo12Alteration: overrides.edo12Alteration ?? 0,
    tieStart: overrides.tieStart ?? false,
    tieStop: overrides.tieStop ?? false,
    articulations: overrides.articulations ?? [],
    slurStart: overrides.slurStart ?? false,
    slurStop: overrides.slurStop ?? false,
    dynamic: overrides.dynamic,
    hairpinStart: overrides.hairpinStart,
    hairpinStop: overrides.hairpinStop,
    pitch: overrides.pitch ?? PITCH_C4,
    onset: overrides.onset ?? RAT_ZERO,
    duration: overrides.duration ?? rat(1),
  };
}

function makeNoteItem(
  id: string,
  onset: ScoreNote['onset'],
  duration: ScoreNote['duration'],
  durationSpec: ScoreItem['durationSpec'],
  noteOverrides: Partial<ScoreNote> = {}
): ScoreItem {
  return {
    kind: 'note',
    id,
    onset,
    duration,
    durationSpec,
    note: makeNote(id, { onset, duration, ...noteOverrides }),
  };
}

function makeRealisticScoreDocument(): ScoreDocument {
  const vlnBar1: ScoreMeasure = {
    measureIndex: 0,
    startQuarter: RAT_ZERO,
    timeSignature: { numerator: 4, denominator: 4 },
    keySignature: 1,
    voices: [
      {
        voiceIndex: 0,
        stemDirection: 'up',
        items: [
          makeNoteItem(
            'vln-b1-v1-n1',
            rat(0),
            rat(1, 2),
            { kind: 'eighth', dots: 0 },
            {
              letter: 'G',
              octave: 4,
              pitch: PITCH_G4,
              printedAccidental: '\uE303',
              deltaCents: -21.5,
              dynamic: 'mp',
              hairpinStart: 'crescendo',
              articulations: ['accent'],
            }
          ),
          makeNoteItem(
            'vln-b1-v1-n2',
            rat(1, 2),
            rat(1, 2),
            { kind: 'eighth', dots: 0 },
            {
              letter: 'A',
              octave: 4,
              articulations: ['staccato'],
            }
          ),
          makeNoteItem(
            'vln-b1-v1-n3',
            rat(1),
            rat(1),
            { kind: 'quarter', dots: 0 },
            {
              letter: 'B',
              octave: 4,
              printedAccidental: '\uE321',
              deltaCents: -140.9,
            }
          ),
          makeNoteItem(
            'vln-b1-v1-n4',
            rat(2),
            rat(2),
            { kind: 'half', dots: 0 },
            {
              letter: 'D',
              octave: 5,
              sourceNoteId: 'vln-tied-d5',
              tieStart: true,
            }
          ),
        ],
      },
      {
        voiceIndex: 1,
        stemDirection: 'down',
        items: [
          makeNoteItem(
            'vln-b1-v2-n1',
            rat(0),
            rat(2),
            { kind: 'half', dots: 0 },
            {
              letter: 'E',
              octave: 4,
              pitch: PITCH_E4,
            }
          ),
          makeNoteItem(
            'vln-b1-v2-n2',
            rat(2),
            rat(2),
            { kind: 'half', dots: 0 },
            {
              letter: 'F',
              octave: 4,
              printedAccidental: '\uE262',
            }
          ),
        ],
      },
    ],
  };

  const vlnBar2: ScoreMeasure = {
    measureIndex: 1,
    startQuarter: rat(4),
    timeSignature: { numerator: 4, denominator: 4 },
    keySignature: 1,
    voices: [
      {
        voiceIndex: 0,
        stemDirection: 'auto',
        items: [
          makeNoteItem(
            'vln-b2-v1-n1',
            rat(4),
            rat(2),
            { kind: 'half', dots: 0 },
            {
              letter: 'D',
              octave: 5,
              sourceNoteId: 'vln-tied-d5',
              tieStop: true,
            }
          ),
          makeNoteItem(
            'vln-b2-v1-n2',
            rat(6),
            rat(2),
            { kind: 'half', dots: 0 },
            {
              letter: 'G',
              octave: 5,
              dynamic: 'f',
              hairpinStop: 'crescendo',
            }
          ),
        ],
      },
    ],
  };

  const vclBar1: ScoreMeasure = {
    measureIndex: 0,
    startQuarter: RAT_ZERO,
    timeSignature: { numerator: 4, denominator: 4 },
    keySignature: 1,
    voices: [
      {
        voiceIndex: 0,
        stemDirection: 'auto',
        items: [
          makeNoteItem(
            'vcl-b1-n1',
            rat(0),
            rat(2),
            { kind: 'half', dots: 0 },
            {
              letter: 'C',
              octave: 3,
              pitch: PITCH_C3,
              slurStart: true,
            }
          ),
          makeNoteItem(
            'vcl-b1-n2',
            rat(2),
            rat(2),
            { kind: 'half', dots: 0 },
            {
              letter: 'G',
              octave: 3,
              slurStop: true,
            }
          ),
        ],
      },
    ],
  };

  const vclBar2: ScoreMeasure = {
    measureIndex: 1,
    startQuarter: rat(4),
    timeSignature: { numerator: 4, denominator: 4 },
    keySignature: 1,
    voices: [
      {
        voiceIndex: 0,
        stemDirection: 'auto',
        items: [
          {
            kind: 'rest',
            id: 'vcl-b2-r1',
            onset: rat(4),
            duration: rat(4),
            durationSpec: { kind: 'whole', dots: 0 },
          },
        ],
      },
    ],
  };

  const pianoRhBar1: ScoreMeasure = {
    measureIndex: 0,
    startQuarter: RAT_ZERO,
    timeSignature: { numerator: 4, denominator: 4 },
    keySignature: 1,
    voices: [
      {
        voiceIndex: 0,
        stemDirection: 'auto',
        items: [
          {
            kind: 'chord',
            id: 'pno-rh-b1-c1',
            onset: rat(0),
            duration: rat(4),
            durationSpec: { kind: 'whole', dots: 0 },
            notes: [
              makeNote('pno-rh-b1-c1-0', {
                letter: 'E',
                octave: 4,
                printedAccidental: '\uE303',
              }),
              makeNote('pno-rh-b1-c1-1', {
                letter: 'F',
                octave: 4,
                printedAccidental: '\uE321',
              }),
            ],
          },
        ],
      },
    ],
  };

  const pianoRhBar2: ScoreMeasure = {
    measureIndex: 1,
    startQuarter: rat(4),
    timeSignature: { numerator: 4, denominator: 4 },
    keySignature: 1,
    voices: [
      {
        voiceIndex: 0,
        stemDirection: 'auto',
        items: [
          makeNoteItem(
            'pno-rh-b2-n1',
            rat(4),
            rat(4),
            { kind: 'whole', dots: 0 },
            {
              letter: 'G',
              octave: 4,
            }
          ),
        ],
      },
    ],
  };

  const pianoLhBar1: ScoreMeasure = {
    measureIndex: 0,
    startQuarter: RAT_ZERO,
    timeSignature: { numerator: 4, denominator: 4 },
    keySignature: 1,
    voices: [
      {
        voiceIndex: 0,
        stemDirection: 'auto',
        items: [
          makeNoteItem(
            'pno-lh-b1-n1',
            rat(0),
            rat(4),
            { kind: 'whole', dots: 0 },
            {
              letter: 'C',
              octave: 3,
            }
          ),
        ],
      },
    ],
  };

  const pianoLhBar2: ScoreMeasure = {
    measureIndex: 1,
    startQuarter: rat(4),
    timeSignature: { numerator: 4, denominator: 4 },
    keySignature: 1,
    voices: [
      {
        voiceIndex: 0,
        stemDirection: 'auto',
        items: [
          makeNoteItem(
            'pno-lh-b2-n1',
            rat(4),
            rat(4),
            { kind: 'whole', dots: 0 },
            {
              letter: 'G',
              octave: 2,
            }
          ),
        ],
      },
    ],
  };

  const percBar1: ScoreMeasure = {
    measureIndex: 0,
    startQuarter: RAT_ZERO,
    timeSignature: { numerator: 4, denominator: 4 },
    keySignature: 1,
    voices: [
      {
        voiceIndex: 0,
        stemDirection: 'up',
        items: [
          makeNoteItem(
            'perc-b1-n1',
            rat(0),
            rat(3, 2),
            { kind: 'quarter', dots: 1 },
            {
              letter: 'C',
              octave: 5,
            }
          ),
          makeNoteItem(
            'perc-b1-n2',
            rat(3, 2),
            rat(5, 2),
            { kind: 'half', dots: 0 },
            {
              letter: 'F',
              octave: 4,
            }
          ),
        ],
      },
    ],
  };

  const percBar2: ScoreMeasure = {
    measureIndex: 1,
    startQuarter: rat(4),
    timeSignature: { numerator: 4, denominator: 4 },
    keySignature: 1,
    voices: [
      {
        voiceIndex: 0,
        stemDirection: 'up',
        items: [
          {
            kind: 'rest',
            id: 'perc-b2-r1',
            onset: rat(4),
            duration: rat(4),
            durationSpec: { kind: 'whole', dots: 0 },
          },
        ],
      },
    ],
  };

  const staves: ScoreStaff[] = [
    {
      id: 'staff-vln',
      trackId: 'track-vln',
      label: 'Violin',
      clef: 'treble',
      measures: [vlnBar1, vlnBar2],
    },
    {
      id: 'staff-vcl',
      trackId: 'track-vcl',
      label: 'Cello',
      clef: 'tenor',
      measures: [vclBar1, vclBar2],
    },
    {
      id: 'staff-pno-rh',
      trackId: 'track-pno',
      label: 'Piano (RH)',
      clef: 'treble',
      hand: 'upper',
      measures: [pianoRhBar1, pianoRhBar2],
    },
    {
      id: 'staff-pno-lh',
      trackId: 'track-pno',
      label: 'Piano (LH)',
      clef: 'bass',
      hand: 'lower',
      measures: [pianoLhBar1, pianoLhBar2],
    },
    {
      id: 'staff-perc',
      trackId: 'track-perc',
      label: 'Drums',
      clef: 'percussion',
      measures: [percBar1, percBar2],
    },
  ];

  return {
    staves,
    bracketGroups: [
      {
        id: 'col-strings',
        label: 'Strings',
        kind: 'bracket',
        staffIds: ['staff-vln', 'staff-vcl'],
      },
      {
        id: 'grand-pno',
        label: 'Piano',
        kind: 'brace',
        staffIds: ['staff-pno-rh', 'staff-pno-lh'],
      },
    ],
    totalQuarters: rat(8),
    keySignature: 1,
    notationId: 'sagittal-13lim',
    notationRoot: 'C',
  };
}

describe('bravuraMetrics', () => {
  it('exposes Bravura SMuFL proportions, dynamic glyphs, and Sagittal bounding boxes', async () => {
    expect(BRAVURA_ENGRAVING_DEFAULTS.staffLineThickness).toBe(0.13);
    expect(SMUFL_DYNAMIC_GLYPHS.mf).toBe('\uE52D');
    expect(SAGITTAL_GLYPH_BBOXES['\uE303'].width).toBeGreaterThan(0);
    expect(SAGITTAL_GLYPH_BBOXES['\uE34D'].width).toBeGreaterThan(0);
    expect(getAccidentalBBox('\uE321').upper).toBeGreaterThan(1);
    await expect(ensureBravuraLoaded()).resolves.toBeUndefined();
  });

  it('packs colliding adjacent Sagittal accidentals into separate columns while sharing column 0 for distant lines', () => {
    const packed = packAccidentalColumns(
      [
        { id: 'top', staffLine: 5, glyph: '\uE321' },
        { id: 'adj', staffLine: 4.5, glyph: '\uE303' },
        { id: 'far', staffLine: 1, glyph: '\uE340' },
      ],
      10
    );

    const top = packed.byId.get('top');
    const adj = packed.byId.get('adj');
    const far = packed.byId.get('far');

    expect(top?.column).toBe(0);
    expect(adj?.column).toBe(1);
    expect(far?.column).toBe(0);
    expect(adj?.xShiftPx ?? 0).toBeGreaterThan(top?.xShiftPx ?? 0);
    expect(packed.totalWidthPx).toBeGreaterThan((top?.widthPx ?? 0) + (adj?.widthPx ?? 0));
  });
});

describe('vexflowRenderer', () => {
  it('renders a multi-staff ScoreDocument with Sagittal glyphs, brackets, grand staff brace, ties, slurs, dynamics, and timeMap', () => {
    const container = document.createElement('div');
    const doc = makeRealisticScoreDocument();
    const layout = renderScoreToSvg(container, doc);

    expect(layout.svg).not.toBeNull();
    expect(layout.width).toBeGreaterThan(200);
    expect(layout.height).toBeGreaterThan(400);
    expect(layout.staves).toHaveLength(5);
    expect(layout.measures).toHaveLength(2);

    const svg = layout.svg;
    const textContents = Array.from(svg?.querySelectorAll('text') ?? []).map(
      (el) => el.textContent ?? ''
    );
    expect(textContents.some((txt) => txt.includes('\uE303'))).toBe(true);
    expect(textContents.some((txt) => txt.includes('\uE321'))).toBe(true);
    expect(textContents.some((txt) => txt.includes(SMUFL_DYNAMIC_GLYPHS.mp))).toBe(true);
    expect(textContents.some((txt) => txt.includes(SMUFL_DYNAMIC_GLYPHS.f))).toBe(true);

    const taggedNotes = svg?.querySelectorAll('[data-note-id]') ?? [];
    expect(taggedNotes.length).toBeGreaterThan(0);
    expect(svg?.querySelector('[data-note-id="vln-b1-v1-n1"]')?.getAttribute('data-track-id')).toBe(
      'track-vln'
    );
    expect(svg?.querySelector('[data-note-id="pno-rh-b1-c1-1"]')).not.toBeNull();

    expect(layout.noteAnchors.length).toBeGreaterThanOrEqual(10);

    // Time map monotonicity & round-trip accuracy
    const sampleQuarters = [0, 0.5, 2, 3.9, 4.5, 6, 8];
    let prevX = -Infinity;
    for (const q of sampleQuarters) {
      const x = quarterToScoreX(layout.timeMap, q);
      expect(x).toBeGreaterThanOrEqual(prevX);
      prevX = x;
      expect(scoreXToQuarter(layout.timeMap, x)).toBeCloseTo(q, 5);
    }

    // Clamping outside score bounds
    expect(scoreXToQuarter(layout.timeMap, -100)).toBe(0);
    expect(scoreXToQuarter(layout.timeMap, layout.width + 500)).toBe(8);
    expect(quarterToScoreX(layout.timeMap, -2)).toBe(layout.timeMap.minX);
    expect(quarterToScoreX(layout.timeMap, 99)).toBe(layout.timeMap.maxX);
  });

  it('handles empty ScoreDocument staves and measures without throwing', () => {
    const container = document.createElement('div');

    const emptyStavesDoc: ScoreDocument = {
      staves: [],
      bracketGroups: [],
      totalQuarters: RAT_ZERO,
      keySignature: 0,
      notationId: 'sagittal-13lim',
      notationRoot: 'C',
    };
    const res1 = renderScoreToSvg(container, emptyStavesDoc);
    expect(res1.measures).toHaveLength(0);
    expect(res1.noteAnchors).toHaveLength(0);
    expect(quarterToScoreX(res1.timeMap, 2)).toBe(0);
    expect(scoreXToQuarter(res1.timeMap, 50)).toBe(0);

    const emptyMeasuresDoc: ScoreDocument = {
      ...emptyStavesDoc,
      staves: [
        {
          id: 's1',
          trackId: 't1',
          label: 'Empty',
          clef: 'treble',
          measures: [],
        },
      ],
    };
    const res2 = renderScoreToSvg(container, emptyMeasuresDoc);
    expect(res2.measures).toHaveLength(0);
    expect(res2.staves).toHaveLength(0);
  });

  it('aligns beat-1 note X across percussion and pitched staves with key signatures', () => {
    const container = document.createElement('div');
    const doc: ScoreDocument = {
      staves: [
        {
          id: 'staff-pitched',
          trackId: 't-pitched',
          label: 'Violin',
          clef: 'treble',
          measures: [
            {
              measureIndex: 0,
              startQuarter: RAT_ZERO,
              timeSignature: { numerator: 4, denominator: 4 },
              keySignature: 3,
              voices: [
                {
                  voiceIndex: 0,
                  stemDirection: 'up',
                  items: [
                    makeNoteItem(
                      'p-n1',
                      rat(0),
                      rat(4),
                      { kind: 'whole', dots: 0 },
                      { letter: 'A', octave: 4 }
                    ),
                  ],
                },
              ],
            },
          ],
        },
        {
          id: 'staff-perc',
          trackId: 't-perc',
          label: 'Drums',
          clef: 'percussion',
          measures: [
            {
              measureIndex: 0,
              startQuarter: RAT_ZERO,
              timeSignature: { numerator: 4, denominator: 4 },
              keySignature: 3,
              voices: [
                {
                  voiceIndex: 0,
                  stemDirection: 'up',
                  items: [
                    makeNoteItem(
                      'd-n1',
                      rat(0),
                      rat(4),
                      { kind: 'whole', dots: 0 },
                      { letter: 'C', octave: 5 }
                    ),
                  ],
                },
              ],
            },
          ],
        },
      ],
      bracketGroups: [],
      totalQuarters: rat(4),
      keySignature: 3,
      notationId: 'sagittal-13lim',
      notationRoot: 'C',
    };

    const layout = renderScoreToSvg(container, doc);
    const pitchedAnchor = layout.noteAnchors.find((a) => a.noteId === 'p-n1');
    const percAnchor = layout.noteAnchors.find((a) => a.noteId === 'd-n1');

    expect(pitchedAnchor).toBeDefined();
    expect(percAnchor).toBeDefined();
    expect(percAnchor?.x).toBeCloseTo(pitchedAnchor?.x ?? -1, 1);
  });

  it('keeps rests inside staff lines for treble-8va, treble-8vb, bass-8vb, and alto clefs', () => {
    const container = document.createElement('div');
    const clefs = ['treble-8va', 'treble-8vb', 'bass-8vb', 'alto'] as const;
    const doc: ScoreDocument = {
      staves: clefs.map((clef, idx) => ({
        id: `staff-${clef}`,
        trackId: `t-${idx}`,
        label: clef,
        clef,
        measures: [
          {
            measureIndex: 0,
            startQuarter: RAT_ZERO,
            timeSignature: { numerator: 4, denominator: 4 },
            keySignature: 0,
            voices: [
              {
                voiceIndex: 0,
                stemDirection: 'auto',
                items: [
                  {
                    kind: 'rest',
                    id: `rest-${clef}`,
                    onset: rat(0),
                    duration: rat(1),
                    durationSpec: { kind: 'quarter', dots: 0 },
                  },
                  makeNoteItem(
                    `note-${clef}`,
                    rat(1),
                    rat(3),
                    { kind: 'half', dots: 1 },
                    { letter: 'C', octave: 4 }
                  ),
                ],
              },
            ],
          },
        ],
      })),
      bracketGroups: [],
      totalQuarters: rat(4),
      keySignature: 0,
      notationId: 'sagittal-13lim',
      notationRoot: 'C',
    };

    const layout = renderScoreToSvg(container, doc);
    const staveNoteGroups = Array.from(layout.svg?.querySelectorAll('g.vf-stavenote') ?? []);
    const restGroups = staveNoteGroups.filter((el) => !el.hasAttribute('data-note-id'));
    expect(restGroups).toHaveLength(4);

    for (let i = 0; i < clefs.length; i += 1) {
      const staffBounds = layout.staves[i];
      const textEl = restGroups[i].querySelector('text');
      const restY = Number(textEl?.getAttribute('y') ?? NaN);
      expect(Number.isFinite(restY)).toBe(true);
      expect(restY).toBeGreaterThanOrEqual(staffBounds.topLineY);
      expect(restY).toBeLessThanOrEqual(staffBounds.bottomLineY);
    }
  });

  it('beams eighth notes in 6/8 compound meter into two 3-eighth groups', () => {
    const container = document.createElement('div');
    const items: ScoreItem[] = [0, 1, 2, 3, 4, 5].map((i) =>
      makeNoteItem(
        `n-${i}`,
        rat(i, 2),
        rat(1, 2),
        { kind: 'eighth', dots: 0 },
        { letter: i % 2 === 0 ? 'G' : 'B', octave: 4 }
      )
    );
    const doc: ScoreDocument = {
      staves: [
        {
          id: 's1',
          trackId: 't1',
          label: 'Flute',
          clef: 'treble',
          measures: [
            {
              measureIndex: 0,
              startQuarter: RAT_ZERO,
              timeSignature: { numerator: 6, denominator: 8 },
              keySignature: 0,
              voices: [{ voiceIndex: 0, stemDirection: 'auto', items }],
            },
          ],
        },
      ],
      bracketGroups: [],
      totalQuarters: rat(3),
      keySignature: 0,
      notationId: 'sagittal-13lim',
      notationRoot: 'C',
    };

    const layout = renderScoreToSvg(container, doc);
    const beams = layout.svg?.querySelectorAll('.vf-beam') ?? [];
    expect(beams).toHaveLength(2);
  });

  it('renders both augmentation dots on double-dotted notes', () => {
    const container = document.createElement('div');
    const doc: ScoreDocument = {
      staves: [
        {
          id: 's1',
          trackId: 't1',
          label: 'Oboe',
          clef: 'treble',
          measures: [
            {
              measureIndex: 0,
              startQuarter: RAT_ZERO,
              timeSignature: { numerator: 4, denominator: 4 },
              keySignature: 0,
              voices: [
                {
                  voiceIndex: 0,
                  stemDirection: 'up',
                  items: [
                    makeNoteItem(
                      'dd-note',
                      rat(0),
                      rat(7, 4),
                      { kind: 'quarter', dots: 2 },
                      { letter: 'G', octave: 4 }
                    ),
                  ],
                },
              ],
            },
          ],
        },
      ],
      bracketGroups: [],
      totalQuarters: rat(4),
      keySignature: 0,
      notationId: 'sagittal-13lim',
      notationRoot: 'C',
    };

    const layout = renderScoreToSvg(container, doc);
    const noteEl = layout.svg?.querySelector('g.vf-stavenote[data-note-id="dd-note"]');
    const dotTexts = Array.from(noteEl?.querySelectorAll('text') ?? []).filter(
      (el) => el.textContent === '\uE1E7'
    );
    expect(dotTexts).toHaveLength(2);
  });

  it('preserves exact data-note-id to pitch mapping on stem-down chords', () => {
    const container = document.createElement('div');
    const doc: ScoreDocument = {
      staves: [
        {
          id: 's1',
          trackId: 't1',
          label: 'Piano',
          clef: 'treble',
          measures: [
            {
              measureIndex: 0,
              startQuarter: RAT_ZERO,
              timeSignature: { numerator: 4, denominator: 4 },
              keySignature: 0,
              voices: [
                {
                  voiceIndex: 0,
                  stemDirection: 'down',
                  items: [
                    {
                      kind: 'chord',
                      id: 'chord-1',
                      onset: rat(0),
                      duration: rat(4),
                      durationSpec: { kind: 'quarter', dots: 0 },
                      notes: [
                        makeNote('chord-c5', { letter: 'C', octave: 5 }),
                        makeNote('chord-e5', { letter: 'E', octave: 5 }),
                        makeNote('chord-g5', { letter: 'G', octave: 5 }),
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
      bracketGroups: [],
      totalQuarters: rat(4),
      keySignature: 0,
      notationId: 'sagittal-13lim',
      notationRoot: 'C',
    };

    const layout = renderScoreToSvg(container, doc);
    const headY = (id: string): number => {
      const head = layout.svg?.querySelector(`g.vf-notehead[data-note-id="${id}"]`);
      const text = head?.querySelector('text');
      return Number(text?.getAttribute('y') ?? NaN);
    };

    const yC5 = headY('chord-c5');
    const yE5 = headY('chord-e5');
    const yG5 = headY('chord-g5');

    expect(Number.isFinite(yC5)).toBe(true);
    expect(yC5).toBeGreaterThan(yE5);
    expect(yE5).toBeGreaterThan(yG5);
  });

  it('keeps cross-barline ties intact when voiceIndex shifts from 1 to 0', () => {
    const container = document.createElement('div');
    const doc: ScoreDocument = {
      staves: [
        {
          id: 's1',
          trackId: 't1',
          label: 'Strings',
          clef: 'treble',
          measures: [
            {
              measureIndex: 0,
              startQuarter: RAT_ZERO,
              timeSignature: { numerator: 4, denominator: 4 },
              keySignature: 0,
              voices: [
                {
                  voiceIndex: 0,
                  stemDirection: 'up',
                  items: [
                    makeNoteItem(
                      'b1-v0',
                      rat(0),
                      rat(4),
                      { kind: 'whole', dots: 0 },
                      { letter: 'G', octave: 5 }
                    ),
                  ],
                },
                {
                  voiceIndex: 1,
                  stemDirection: 'down',
                  items: [
                    makeNoteItem(
                      'b1-v1',
                      rat(0),
                      rat(4),
                      { kind: 'whole', dots: 0 },
                      { letter: 'C', octave: 4, sourceNoteId: 'tie-across-voices', tieStart: true }
                    ),
                  ],
                },
              ],
            },
            {
              measureIndex: 1,
              startQuarter: rat(4),
              timeSignature: { numerator: 4, denominator: 4 },
              keySignature: 0,
              voices: [
                {
                  voiceIndex: 0,
                  stemDirection: 'down',
                  items: [
                    makeNoteItem(
                      'b2-v0',
                      rat(4),
                      rat(4),
                      { kind: 'whole', dots: 0 },
                      { letter: 'C', octave: 4, sourceNoteId: 'tie-across-voices', tieStop: true }
                    ),
                  ],
                },
              ],
            },
          ],
        },
      ],
      bracketGroups: [],
      totalQuarters: rat(8),
      keySignature: 0,
      notationId: 'sagittal-13lim',
      notationRoot: 'C',
    };

    const layout = renderScoreToSvg(container, doc);
    const ties = layout.svg?.querySelectorAll('.vf-stavetie') ?? [];
    expect(ties).toHaveLength(2);
  });

  it('places mid-piece bass-clef key changes properly and isolates staffLineColor from inkColor', () => {
    const container = document.createElement('div');
    const doc: ScoreDocument = {
      staves: [
        {
          id: 's-bass',
          trackId: 't-bass',
          label: 'Bass',
          clef: 'bass',
          measures: [
            {
              measureIndex: 0,
              startQuarter: RAT_ZERO,
              timeSignature: { numerator: 4, denominator: 4 },
              keySignature: 0,
              voices: [
                {
                  voiceIndex: 0,
                  stemDirection: 'auto',
                  items: [
                    makeNoteItem(
                      'b1',
                      rat(0),
                      rat(4),
                      { kind: 'whole', dots: 0 },
                      { letter: 'C', octave: 3 }
                    ),
                  ],
                },
              ],
            },
            {
              measureIndex: 1,
              startQuarter: rat(4),
              timeSignature: { numerator: 4, denominator: 4 },
              keySignature: 1,
              voices: [
                {
                  voiceIndex: 0,
                  stemDirection: 'auto',
                  items: [
                    makeNoteItem(
                      'b2',
                      rat(4),
                      rat(4),
                      { kind: 'whole', dots: 0 },
                      { letter: 'G', octave: 3 }
                    ),
                  ],
                },
              ],
            },
          ],
        },
      ],
      bracketGroups: [],
      totalQuarters: rat(8),
      keySignature: 0,
      notationId: 'sagittal-13lim',
      notationRoot: 'C',
    };

    const layout = renderScoreToSvg(container, doc, {
      inkColor: '#112233',
      staffLineColor: '#aabbcc',
    });

    const keySigText = layout.svg?.querySelector('g.vf-keysignature text');
    const keySigY = Number(keySigText?.getAttribute('y') ?? NaN);
    // In bass clef, F# (1st sharp) sits on line 1 (10px lower than treble line 0); topLineY is line 0.
    const bassTopY = layout.staves[0]?.topLineY ?? 0;
    expect(keySigY).toBeGreaterThan(bassTopY + 5);

    const clefEl = layout.svg?.querySelector('g.vf-clef');
    expect(clefEl?.getAttribute('fill')).toBe('#112233');
    const barlineEl = layout.svg?.querySelector('g.vf-stavebarline');
    expect(barlineEl?.getAttribute('fill')).toBe('#112233');
    const staveEl = layout.svg?.querySelector('g.vf-stave');
    expect(staveEl?.getAttribute('stroke')).toBe('#aabbcc');
  });

  it('uses Vite BASE_URL and clears VexFlow text measurement cache in ensureBravuraLoaded', async () => {
    const clearSpy = vi.spyOn(VexElement, 'clearTextMeasurementCache');
    let capturedSource = '';
    const fakeFace = { status: 'loaded', family: 'Bravura', load: async () => fakeFace };
    class FakeFontFace {
      constructor(_family: string, source: string) {
        capturedSource = source;
      }
      load() {
        return Promise.resolve(fakeFace);
      }
    }
    const added: unknown[] = [];
    const fakeFonts = {
      [Symbol.iterator]: function* () {},
      add: (face: unknown) => added.push(face),
      ready: Promise.resolve(),
    };
    const prevFonts = Object.getOwnPropertyDescriptor(document, 'fonts');
    vi.stubGlobal('FontFace', FakeFontFace);
    Object.defineProperty(document, 'fonts', { value: fakeFonts, configurable: true });

    try {
      await ensureBravuraLoaded();
      expect(capturedSource).toContain('fonts/Bravura.woff2');
      expect(added).toHaveLength(1);
      expect(clearSpy).toHaveBeenCalled();
    } finally {
      if (prevFonts) {
        Object.defineProperty(document, 'fonts', prevFonts);
      } else {
        delete (document as { fonts?: unknown }).fonts;
      }
      vi.unstubAllGlobals();
      clearSpy.mockRestore();
    }
  });

  it('renders 8th-note triplets (3:2), quarter-note triplets (3:2), and quintuplets (5:4) as vf-tuplet groups', () => {
    const container = document.createElement('div');
    const eighthTripletSpec = {
      id: 't-8th',
      actual: 3,
      normal: 2,
      unitQuarters: rat(1, 2),
      bracketed: true,
    } as const;
    const quarterTripletSpec = {
      id: 't-quarter',
      actual: 3,
      normal: 2,
      unitQuarters: rat(1),
      bracketed: true,
    } as const;
    const quintupletSpec = {
      id: 't-quint',
      actual: 5,
      normal: 4,
      unitQuarters: rat(1, 4),
      bracketed: true,
    } as const;

    const doc: ScoreDocument = {
      staves: [
        {
          id: 's1',
          trackId: 't1',
          label: 'Lead',
          clef: 'treble',
          measures: [
            {
              measureIndex: 0,
              startQuarter: RAT_ZERO,
              timeSignature: { numerator: 4, denominator: 4 },
              keySignature: 0,
              voices: [
                {
                  voiceIndex: 0,
                  stemDirection: 'auto',
                  items: [
                    {
                      ...makeNoteItem('t1', rat(0), rat(1, 3), { kind: 'eighth', dots: 0 }),
                      tuplet: eighthTripletSpec,
                    },
                    {
                      ...makeNoteItem(
                        't2',
                        rat(1, 3),
                        rat(1, 3),
                        { kind: 'eighth', dots: 0 },
                        { letter: 'D' }
                      ),
                      tuplet: eighthTripletSpec,
                    },
                    {
                      ...makeNoteItem(
                        't3',
                        rat(2, 3),
                        rat(1, 3),
                        { kind: 'eighth', dots: 0 },
                        { letter: 'E' }
                      ),
                      tuplet: eighthTripletSpec,
                    },
                    ...Array.from({ length: 5 }, (_, i) => ({
                      ...makeNoteItem(
                        `q5-${i}`,
                        ratAdd(rat(1), rat(i, 5)),
                        rat(1, 5),
                        { kind: 'sixteenth', dots: 0 },
                        { letter: 'F' }
                      ),
                      tuplet: quintupletSpec,
                    })),
                    {
                      ...makeNoteItem(
                        'qt1',
                        rat(2),
                        rat(2, 3),
                        { kind: 'quarter', dots: 0 },
                        { letter: 'G' }
                      ),
                      tuplet: quarterTripletSpec,
                    },
                    {
                      ...makeNoteItem(
                        'qt2',
                        rat(8, 3),
                        rat(2, 3),
                        { kind: 'quarter', dots: 0 },
                        { letter: 'A' }
                      ),
                      tuplet: quarterTripletSpec,
                    },
                    {
                      ...makeNoteItem(
                        'qt3',
                        rat(10, 3),
                        rat(2, 3),
                        { kind: 'quarter', dots: 0 },
                        { letter: 'B' }
                      ),
                      tuplet: quarterTripletSpec,
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
      bracketGroups: [],
      totalQuarters: rat(4),
      keySignature: 0,
      notationId: 'sagittal-13lim',
      notationRoot: 'C',
    };

    const layout = renderScoreToSvg(container, doc, { inkColor: '#112233' });
    const tuplets = layout.svg?.querySelectorAll('g.vf-tuplet');
    expect(tuplets).toHaveLength(3);
    for (const el of tuplets ?? []) {
      expect(el.getAttribute('fill')).toBe('#112233');
    }
    expect(layout.noteAnchors).toHaveLength(11);
  });

  it('renders a measureRange chunk with viewBox scaling and outgoing/incoming cross-chunk ties', () => {
    const doc: ScoreDocument = {
      staves: [
        {
          id: 't1',
          trackId: 't1',
          label: 'Violin',
          clef: 'treble',
          measures: [
            {
              measureIndex: 0,
              startQuarter: rat(0),
              timeSignature: { numerator: 4, denominator: 4 },
              keySignature: 0,
              voices: [
                {
                  voiceIndex: 0,
                  stemDirection: 'auto',
                  items: [
                    makeNoteItem(
                      'n1',
                      rat(0),
                      rat(4),
                      { kind: 'whole', dots: 0 },
                      {
                        sourceNoteId: 'tied-1',
                        tieStart: true,
                      }
                    ),
                  ],
                },
              ],
            },
            {
              measureIndex: 1,
              startQuarter: rat(4),
              timeSignature: { numerator: 4, denominator: 4 },
              keySignature: 0,
              voices: [
                {
                  voiceIndex: 0,
                  stemDirection: 'auto',
                  items: [
                    makeNoteItem(
                      'n2',
                      rat(4),
                      rat(4),
                      { kind: 'whole', dots: 0 },
                      {
                        sourceNoteId: 'tied-1',
                        tieStop: true,
                      }
                    ),
                  ],
                },
              ],
            },
          ],
        },
      ],
      bracketGroups: [],
      totalQuarters: rat(8),
      keySignature: 0,
      notationId: 'sagittal-13lim',
      notationRoot: 'C',
    };

    const chunk0Host = document.createElement('div');
    const chunk0 = renderScoreToSvg(chunk0Host, doc, { measureRange: { start: 0, end: 1 } });
    expect(chunk0.measures).toHaveLength(1);
    expect(chunk0.measures[0].measureIndex).toBe(0);
    expect(chunk0.svg?.getAttribute('viewBox')).toBe(`0 0 ${chunk0.width} ${chunk0.height}`);
    expect(chunk0.svg?.querySelectorAll('g.vf-stavetie')).toHaveLength(1);

    const chunk1Host = document.createElement('div');
    const chunk1 = renderScoreToSvg(chunk1Host, doc, { measureRange: { start: 1, end: 2 } });
    expect(chunk1.measures).toHaveLength(1);
    expect(chunk1.measures[0].measureIndex).toBe(1);
    expect(chunk1.svg?.querySelectorAll('g.vf-stavetie')).toHaveLength(1);
  });

  it('avoids dynamic vs tuplet collisions via above-staff unbeamed tuplets and bottom skyline', () => {
    const quarterTriplet = {
      id: 'm0-v0-q',
      actual: 3,
      normal: 2,
      unitQuarters: rat(1),
      bracketed: true,
    };
    const eighthTriplet = {
      id: 'm0-v0-e',
      actual: 3,
      normal: 2,
      unitQuarters: rat(1, 2),
      bracketed: true,
    };
    const doc: ScoreDocument = {
      staves: [
        {
          id: 't1',
          trackId: 't1',
          label: 'Lead',
          clef: 'treble',
          measures: [
            {
              measureIndex: 0,
              startQuarter: rat(0),
              timeSignature: { numerator: 4, denominator: 4 },
              keySignature: 0,
              voices: [
                {
                  voiceIndex: 0,
                  stemDirection: 'auto',
                  items: [
                    // Unbeamed quarter triplet on high stem-down notes + mp dynamic
                    {
                      ...makeNoteItem(
                        'qt1',
                        rat(0),
                        rat(2, 3),
                        { kind: 'quarter', dots: 0 },
                        { letter: 'D', octave: 5, dynamic: 'mp' }
                      ),
                      tuplet: quarterTriplet,
                    },
                    {
                      ...makeNoteItem(
                        'qt2',
                        rat(2, 3),
                        rat(2, 3),
                        { kind: 'quarter', dots: 0 },
                        { letter: 'E', octave: 5 }
                      ),
                      tuplet: quarterTriplet,
                    },
                    {
                      ...makeNoteItem(
                        'qt3',
                        rat(4, 3),
                        rat(2, 3),
                        { kind: 'quarter', dots: 0 },
                        { letter: 'F', octave: 5 }
                      ),
                      tuplet: quarterTriplet,
                    },
                    // Beamed stem-down 8th triplet (bracket below) + f dynamic
                    {
                      ...makeNoteItem(
                        'et1',
                        rat(2),
                        rat(1, 3),
                        { kind: 'eighth', dots: 0 },
                        { letter: 'D', octave: 5, dynamic: 'f' }
                      ),
                      tuplet: eighthTriplet,
                    },
                    {
                      ...makeNoteItem(
                        'et2',
                        rat(7, 3),
                        rat(1, 3),
                        { kind: 'eighth', dots: 0 },
                        { letter: 'E', octave: 5 }
                      ),
                      tuplet: eighthTriplet,
                    },
                    {
                      ...makeNoteItem(
                        'et3',
                        rat(8, 3),
                        rat(1, 3),
                        { kind: 'eighth', dots: 0 },
                        { letter: 'F', octave: 5 }
                      ),
                      tuplet: eighthTriplet,
                    },
                    {
                      kind: 'rest' as const,
                      id: 'r1',
                      onset: rat(3),
                      duration: rat(1),
                      durationSpec: { kind: 'quarter' as const, dots: 0 as const },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
      bracketGroups: [],
      totalQuarters: rat(4),
      keySignature: 0,
      notationId: 'sagittal-13lim',
      notationRoot: 'C',
    };

    const host = document.createElement('div');
    const layout = renderScoreToSvg(host, doc, { showDynamics: true });
    const tuplets = [...(layout.svg?.querySelectorAll('g.vf-tuplet') ?? [])];
    expect(tuplets).toHaveLength(2);

    const staffTop = layout.staves[0].topLineY;
    const staffBottom = layout.staves[0].bottomLineY;

    // First tuplet (unbeamed quarter triplet) sits above the staff top line.
    const qtTextY = Number(tuplets[0].querySelector('text')?.getAttribute('y') ?? 0);
    expect(qtTextY).toBeLessThan(staffTop);

    // Second tuplet (beamed stem-down 8th triplet) sits below the staff, and its `f` dynamic
    // clears below the tuplet numeral with generous vertical margin.
    const etTextY = Number(tuplets[1].querySelector('text')?.getAttribute('y') ?? 0);
    expect(etTextY).toBeGreaterThan(staffBottom);

    const dynamicTexts = [...(layout.svg?.querySelectorAll('text') ?? [])].filter(
      (el) => el.textContent === SMUFL_DYNAMIC_GLYPHS.f
    );
    expect(dynamicTexts).toHaveLength(1);
    const fDynY = Number(dynamicTexts[0].getAttribute('y') ?? 0);
    expect(fDynY).toBeGreaterThan(etTextY + 12);
  });

  it('hides redundant leading/trailing padding rests in multi-voice measures', () => {
    const doc: ScoreDocument = {
      staves: [
        {
          id: 't1',
          trackId: 't1',
          label: 'Guitar',
          clef: 'treble',
          measures: [
            {
              measureIndex: 0,
              startQuarter: rat(0),
              timeSignature: { numerator: 4, denominator: 4 },
              keySignature: 0,
              voices: [
                {
                  // Upper voice enters on beat 4 only; leading half + quarter rests covered by Voice 1
                  voiceIndex: 0,
                  stemDirection: 'up',
                  items: [
                    {
                      kind: 'rest',
                      id: 'v0-r0',
                      onset: rat(0),
                      duration: rat(2),
                      durationSpec: { kind: 'half', dots: 0 },
                    },
                    {
                      kind: 'rest',
                      id: 'v0-r1',
                      onset: rat(2),
                      duration: rat(1),
                      durationSpec: { kind: 'quarter', dots: 0 },
                    },
                    makeNoteItem(
                      'v0-n0',
                      rat(3),
                      rat(1),
                      { kind: 'quarter', dots: 0 },
                      { letter: 'A', octave: 5 }
                    ),
                  ],
                },
                {
                  // Lower voice plays beats 1-3, trailing rest covered by Voice 0
                  voiceIndex: 1,
                  stemDirection: 'down',
                  items: [
                    makeNoteItem(
                      'v1-n0',
                      rat(0),
                      rat(2),
                      { kind: 'half', dots: 0 },
                      { letter: 'E', octave: 4 }
                    ),
                    makeNoteItem(
                      'v1-n1',
                      rat(2),
                      rat(1),
                      { kind: 'quarter', dots: 0 },
                      { letter: 'G', octave: 4 }
                    ),
                    {
                      kind: 'rest',
                      id: 'v1-r0',
                      onset: rat(3),
                      duration: rat(1),
                      durationSpec: { kind: 'quarter', dots: 0 },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
      bracketGroups: [],
      totalQuarters: rat(4),
      keySignature: 0,
      notationId: 'sagittal-13lim',
      notationRoot: 'C',
    };

    const host = document.createElement('div');
    const layout = renderScoreToSvg(host, doc);
    expect(layout.noteAnchors).toHaveLength(3);
    // All 3 padding rests (v0-r0, v0-r1, v1-r0) are covered by the other voice and hidden.
    const drawnStaveNotes = layout.svg?.querySelectorAll('g.vf-stavenote') ?? [];
    expect(drawnStaveNotes).toHaveLength(3);
  });

  it('formats tuning-system-ready pitch metadata and optional Sagittal comma tags', () => {
    expect(formatPitchDetail({ kind: 'edo', edo: 12, step: -2 })).toBeUndefined();
    expect(formatPitchDetail({ kind: 'cents', cents: -200 })).toBeUndefined();
    expect(formatPitchDetail({ kind: 'cents', cents: -188 })).toBe('+12.0c');
    expect(formatPitchDetail({ kind: 'monzo', monzo: { 2: -2, 5: 1 } })).toBe('5/4 · 386.3c');
    expect(formatPitchDetail({ kind: 'monzo', monzo: { 2: -2, 7: 1 } })).toBe('7/4 · 968.8c');
    expect(formatPitchDetail({ kind: 'monzo', monzo: {} })).toBe('1/1');
    expect(formatPitchDetail({ kind: 'edo', edo: 31, step: 10 })).toBe('31-EDO #10 · 387.1c');
    expect(formatPitchDetail({ kind: 'edo', edo: 31, step: 0 })).toBe('31-EDO #0');

    expect(formatSagittalCommaLabel('\uE303')).toBe('5C↓');
    expect(formatSagittalCommaLabel('\uE321')).toBe('♭7C↓');
    expect(formatSagittalCommaLabel('\uE319')).toBeUndefined();
    expect(formatSagittalCommaLabel('\uE260')).toBeUndefined();

    const anchor = {
      noteId: 'n1',
      sourceNoteId: 'n1',
      trackId: 't1',
      staffId: 's1',
      measureIndex: 0,
      beatInMeasure: 1,
      onsetQuarter: 0,
      durationQuarter: 1,
      x: 0,
      y: 0,
      label: 'E\uE3034',
      deltaCents: -21.5,
      commaLabel: '5C↓',
      pitchDetail: '5/4 · 386.3c',
    };
    expect(formatAnchorPitchMeta(anchor, false)).toBe('E\uE3034 (5/4 · 386.3c)');
    expect(formatAnchorPitchMeta(anchor, true)).toBe('E\uE3034 (5C↓ · 5/4 · 386.3c)');
  });

  it('configures VexFlow fonts, renders dynamic glyphs in HrifaDynSerif/HrifaDynSans/Bravura at 25.5pt, and keeps Sagittal in Bravura', () => {
    const doc = makeRealisticScoreDocument();
    const expectedCases = [
      {
        scoreStyle: 'serif',
        dynamicFont: 'HrifaDynSerif',
        musicFonts: ['HrifaMusicHouse', 'Bravura', 'IBM Plex Serif'],
        textFonts: ['IBM Plex Serif', 'HrifaMusicHouse', 'Bravura'],
      },
      {
        scoreStyle: 'sans',
        dynamicFont: 'HrifaDynSans',
        musicFonts: ['HrifaMusicHouse', 'Bravura', 'Jost'],
        textFonts: ['Jost', 'HrifaMusicHouse', 'Bravura'],
      },
      {
        scoreStyle: 'bravura',
        dynamicFont: 'Bravura',
        musicFonts: ['Bravura', 'IBM Plex Sans'],
        textFonts: ['IBM Plex Sans', 'Bravura'],
      },
    ] as const;

    for (const testCase of expectedCases) {
      const container = document.createElement('div');
      const layout = renderScoreToSvg(container, doc, { scoreStyle: testCase.scoreStyle });

      expect(VexFlow.getFonts()).toEqual(testCase.musicFonts);
      expect(VexFlow.getTextFonts()).toEqual(testCase.textFonts);

      const textEls = Array.from(layout.svg?.querySelectorAll('text') ?? []);
      const mpDyn = textEls.find((el) => el.textContent === SMUFL_DYNAMIC_GLYPHS.mp);
      const fDyn = textEls.find((el) => el.textContent === SMUFL_DYNAMIC_GLYPHS.f);
      expect(mpDyn?.getAttribute('font-family')).toBe(testCase.dynamicFont);
      expect(mpDyn?.getAttribute('font-size')).toBe('25.5pt');
      expect(fDyn?.getAttribute('font-family')).toBe(testCase.dynamicFont);
      expect(fDyn?.getAttribute('font-size')).toBe('25.5pt');

      const sagittalEl = textEls.find((el) => el.textContent === '\uE303');
      expect(sagittalEl?.getAttribute('font-family')).toBe('Bravura');
      expect(sagittalEl?.getAttribute('font-size')).toBe('30pt');
    }
  });
});
