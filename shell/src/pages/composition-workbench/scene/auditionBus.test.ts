import { describe, expect, it } from 'vitest';
import { rat, type ScoreDocument } from '../../../lib/notation';
import { pitchFromMidicents } from '../../../lib/pitch-output/pitch';
import { DEFAULT_AUDITION_VELOCITY } from '../audio/liveAudition';
import { PREVIEW_BUS_ID } from '../audio/types';
import { packet } from '../model';
import { musicalDuration, musicalPosition } from '../musicalTime';
import {
  findScoreNoteAudition,
  resolveAuditionBusId,
  selectClickAuditionTarget,
} from './auditionBus';
import {
  collectionBlock,
  notesBlock,
  objectBlock,
  sceneBlock,
  trackBlock,
} from './sceneTestHelpers';

function noteItem(id: string, midicents: number, velocity?: number) {
  return {
    id,
    value: {
      onset: musicalPosition(0),
      interOnset: musicalDuration(1),
      duration: musicalDuration(1),
      pitches: [pitchFromMidicents(midicents)],
      ...(velocity === undefined ? {} : { velocity }),
    },
    label: id,
    provenance: [],
  };
}

describe('resolveAuditionBusId', () => {
  const blocks = [
    notesBlock('melody', [{ at: 0, pitches: [6000], length: 1 }]),
    notesBlock('unplaced', [{ at: 0, pitches: [6200], length: 1 }]),
    trackBlock('tr-1', false, 'Track 1'),
    trackBlock('tr-2', false, 'Track 2'),
    objectBlock('obj-1', { primaryDataRef: { id: 'melody' }, trackRef: { id: 'tr-1' } }),
    objectBlock('obj-2', { primaryDataRef: { id: 'melody' }, trackRef: { id: 'tr-2' } }),
    objectBlock('obj-alias', { sourceObjectRef: { id: 'obj-1' }, trackRef: { id: 'tr-2' } }),
    collectionBlock('root', ['tr-1', 'tr-2']),
    sceneBlock('scene-1', 'root'),
  ];

  it('prefers the selected Object track when selectedId references the data-block', () => {
    expect(resolveAuditionBusId(blocks, 'scene-1', 'obj-2', 'melody')).toBe('tr-2');
    expect(resolveAuditionBusId(blocks, 'scene-1', 'obj-alias', 'melody')).toBe('tr-2');
  });

  it('uses the selected Track when selectedId is a Track owning an Object for dataBlockId', () => {
    expect(resolveAuditionBusId(blocks, 'scene-1', 'tr-2', 'melody')).toBe('tr-2');
  });

  it('falls back to the first placed Object track in scene order when selection is unrelated or null', () => {
    expect(resolveAuditionBusId(blocks, 'scene-1', null, 'melody')).toBe('tr-1');
    expect(resolveAuditionBusId(blocks, 'scene-1', 'other-block', 'melody')).toBe('tr-1');
  });

  it('falls back to PREVIEW_BUS_ID when scene is null or data-block is unplaced', () => {
    expect(resolveAuditionBusId(blocks, null, 'obj-1', 'melody')).toBe(PREVIEW_BUS_ID);
    expect(resolveAuditionBusId(blocks, 'scene-1', 'obj-1', 'unplaced')).toBe(PREVIEW_BUS_ID);
  });

  it('resolves selected Track or Object track when dataBlockId is null (e.g. Chords preview)', () => {
    expect(resolveAuditionBusId(blocks, 'scene-1', 'tr-2', null)).toBe('tr-2');
    expect(resolveAuditionBusId(blocks, 'scene-1', 'obj-2', null)).toBe('tr-2');
    expect(resolveAuditionBusId(blocks, 'scene-1', 'obj-alias', null)).toBe('tr-2');
    expect(resolveAuditionBusId(blocks, 'scene-1', null, null)).toBe(PREVIEW_BUS_ID);
  });
});

describe('selectClickAuditionTarget', () => {
  const notePacket = packet('events', 'note', [
    noteItem('n1', 6000, 0.7),
    noteItem('n2', 6400),
    noteItem('n3', 6700, 0.9),
  ]);

  it('auditions single-note clicks including re-clicks and defaults missing velocity to 0.8', () => {
    expect(selectClickAuditionTarget(notePacket, [], ['n1'])).toEqual({
      pitches: [pitchFromMidicents(6000)],
      velocity: 0.7,
    });
    expect(selectClickAuditionTarget(notePacket, ['n1'], ['n1'])).toEqual({
      pitches: [pitchFromMidicents(6000)],
      velocity: 0.7,
    });
    expect(selectClickAuditionTarget(notePacket, ['n1'], ['n2'])).toEqual({
      pitches: [pitchFromMidicents(6400)],
      velocity: DEFAULT_AUDITION_VELOCITY,
    });
  });

  it('auditions only the newly added note on single Shift/Ctrl-click toggle-add', () => {
    expect(selectClickAuditionTarget(notePacket, ['n1'], ['n1', 'n2'])).toEqual({
      pitches: [pitchFromMidicents(6400)],
      velocity: DEFAULT_AUDITION_VELOCITY,
    });
  });

  it('returns null for empty deselection, Shift/Ctrl-click deselect down to 1, multi-note marquee, or non-additive changes', () => {
    expect(selectClickAuditionTarget(notePacket, ['n1'], [])).toBeNull();
    expect(selectClickAuditionTarget(notePacket, ['n1', 'n2'], ['n1'])).toBeNull();
    expect(selectClickAuditionTarget(notePacket, ['n1', 'n2'], ['n3'])).toEqual({
      pitches: [pitchFromMidicents(6700)],
      velocity: 0.9,
    });
    expect(selectClickAuditionTarget(notePacket, [], ['n1', 'n2'])).toBeNull();
    expect(selectClickAuditionTarget(notePacket, ['n1', 'n2'], ['n1', 'n3'])).toBeNull();
    expect(selectClickAuditionTarget(notePacket, ['n1', 'n2'], ['n1', 'n2'])).toBeNull();
  });
});

describe('findScoreNoteAudition', () => {
  const doc: ScoreDocument = {
    staves: [
      {
        id: 'tr-1',
        trackId: 'tr-1',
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
                  {
                    kind: 'note',
                    id: 'item-1',
                    onset: rat(0),
                    duration: rat(1),
                    durationSpec: { kind: 'quarter', dots: 0 },
                    note: {
                      id: 'note-1',
                      sourceNoteId: 'src-1',
                      letter: 'C',
                      octave: 4,
                      printedAccidental: null,
                      deltaCents: 0,
                      edo12Alteration: 0,
                      tieStart: false,
                      tieStop: false,
                      articulations: [],
                      slurStart: false,
                      slurStop: false,
                      pitch: pitchFromMidicents(6000),
                      onset: rat(0),
                      duration: rat(1),
                    },
                  },
                  {
                    kind: 'chord',
                    id: 'item-2',
                    onset: rat(1),
                    duration: rat(1),
                    durationSpec: { kind: 'quarter', dots: 0 },
                    notes: [
                      {
                        id: 'chord-a',
                        sourceNoteId: 'src-2',
                        letter: 'E',
                        octave: 4,
                        printedAccidental: null,
                        deltaCents: 0,
                        edo12Alteration: 0,
                        tieStart: false,
                        tieStop: false,
                        articulations: [],
                        slurStart: false,
                        slurStop: false,
                        pitch: pitchFromMidicents(6400),
                        onset: rat(1),
                        duration: rat(1),
                      },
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

  it('finds single and chord notes in ScoreDocument and returns null for missing ids', () => {
    expect(findScoreNoteAudition(doc, 'note-1')).toEqual({
      pitch: pitchFromMidicents(6000),
      velocity: DEFAULT_AUDITION_VELOCITY,
    });
    expect(findScoreNoteAudition(doc, 'chord-a')).toEqual({
      pitch: pitchFromMidicents(6400),
      velocity: DEFAULT_AUDITION_VELOCITY,
    });
    expect(findScoreNoteAudition(doc, 'missing')).toBeNull();
  });
});
