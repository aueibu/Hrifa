import { describe, expect, it } from 'vitest';
import {
  NATURAL_GLYPH,
  SAGITTAL_SHARP_GLYPH,
  type ScoreNoteItem,
  type ScoreRestItem,
} from '../../../lib/notation';
import { edoPitch, monzoPitch, pitchFromMidicents } from '../../../lib/pitch-output/pitch';
import { DATA_BLOCK_SCHEMA_VERSION, type StoredDataBlock } from '../dataBlocks/registry';
import { packet } from '../model';
import { rational } from '../musicalTime';
import {
  collectionBlock,
  modifierOf,
  notesBlock,
  objectBlock,
  returnTrackBlock,
  sceneBlock,
  trackBlock,
} from './sceneTestHelpers';
import { buildScoreDocument } from './scoreAdapter';
import { setTrackClef } from './trackOps';

function ok<T extends { ok: boolean; blocks?: unknown; error?: string }>(res: T) {
  if (!res.ok) {
    throw new Error(res.error);
  }
  return res as Extract<T, { ok: true }>;
}

describe('scoreAdapter', () => {
  it('adapts Collection hierarchy into brackets and automatically excludes return tracks', () => {
    const blocks = [
      notesBlock('vn-notes', [
        { at: 0, pitches: [7200] },
        { at: 1, pitches: [7400] },
      ]),
      notesBlock('vc-notes', [
        { at: 0, pitches: [4800] },
        { at: 1, pitches: [5000] },
      ]),
      notesBlock('ret-notes', [{ at: 0, pitches: [6000] }]),
      trackBlock('violin', false, 'Violin'),
      trackBlock('cello', false, 'Cello'),
      returnTrackBlock('reverb', 'Reverb'),
      objectBlock('vn-clip', { primaryDataRef: { id: 'vn-notes' }, trackRef: { id: 'violin' } }),
      objectBlock('vc-clip', { primaryDataRef: { id: 'vc-notes' }, trackRef: { id: 'cello' } }),
      objectBlock('ret-clip', { primaryDataRef: { id: 'ret-notes' }, trackRef: { id: 'reverb' } }),
      collectionBlock('strings', ['violin', 'cello'], {}, 'Strings'),
      collectionBlock('root', ['strings', 'reverb']),
      sceneBlock('scene', 'root'),
    ];

    const doc = buildScoreDocument({
      blocks,
      sceneId: 'scene',
      scope: 'full',
      sourceMode: 'realized',
    });

    expect(doc.staves.map((s) => s.trackId)).toEqual(['violin', 'cello']);
    expect(doc.staves.map((s) => s.label)).toEqual(['Violin', 'Cello']);
    expect(doc.bracketGroups).toEqual([
      {
        id: 'strings',
        label: 'Strings',
        kind: 'bracket',
        staffIds: ['violin', 'cello'],
      },
    ]);
  });

  it('distinguishes Realized (modifiers + loop) from Raw data-block items', () => {
    const blocks = [
      notesBlock('melody', [
        { at: 0, pitches: [6000] },
        { at: 1, pitches: [6400] },
      ]),
      trackBlock('lead', false, 'Lead'),
      objectBlock('clip', {
        primaryDataRef: { id: 'melody' },
        trackRef: { id: 'lead' },
        duration: 8,
        mapping: 'loop',
        modifiers: [modifierOf('m1', 'transpose', {}, { unit: 'edo', edo: 12, steps: 12 })],
      }),
      collectionBlock('root', ['lead']),
      sceneBlock('scene', 'root'),
    ];

    const realized = buildScoreDocument({
      blocks,
      sceneId: 'scene',
      scope: 'clip',
      focusedObjectId: 'clip',
      sourceMode: 'realized',
    });

    const raw = buildScoreDocument({
      blocks,
      sceneId: 'scene',
      scope: 'clip',
      focusedObjectId: 'clip',
      sourceMode: 'raw',
    });

    // Realized: 2 bars (8 quarters looped) transposed +12 semitones -> octave 5
    expect(realized.staves[0].measures).toHaveLength(2);
    const realizedNotes = realized.staves[0].measures.flatMap((m) =>
      m.voices[0].items.filter((i): i is ScoreNoteItem => i.kind === 'note')
    );
    expect(realizedNotes.length).toBeGreaterThanOrEqual(4);
    expect(realizedNotes[0].note.octave).toBe(5);

    // Raw: 1 bar (original unlooped notes) untransposed -> octave 4
    expect(raw.staves[0].measures).toHaveLength(1);
    const rawNotes = raw.staves[0].measures[0].voices[0].items.filter(
      (i): i is ScoreNoteItem => i.kind === 'note'
    );
    expect(rawNotes).toHaveLength(2);
    expect(rawNotes[0].note.octave).toBe(4);
  });

  it('Scenario S3: separates overlapping objects into stems-up Voice 1 and stems-down Voice 2', () => {
    const blocks = [
      notesBlock('high', [
        { at: 0, pitches: [7200], length: 2 },
        { at: 2, pitches: [7600], length: 2 },
      ]),
      notesBlock('low', [
        { at: 0, pitches: [5500], length: 2 },
        { at: 2, pitches: [5900], length: 2 },
      ]),
      trackBlock('piano', false, 'Piano'),
      objectBlock('obj-a', {
        primaryDataRef: { id: 'high' },
        trackRef: { id: 'piano' },
        start: 0,
        duration: 8,
        mapping: 'loop',
      }),
      objectBlock('obj-b', {
        primaryDataRef: { id: 'low' },
        trackRef: { id: 'piano' },
        start: 0,
        duration: 4,
        mapping: 'one-shot',
      }),
      collectionBlock('root', ['piano']),
      sceneBlock('scene', 'root'),
    ];
    const singleStaffBlocks = ok(setTrackClef(blocks, 'piano', 'treble')).blocks;

    const doc = buildScoreDocument({
      blocks: singleStaffBlocks,
      sceneId: 'scene',
      scope: 'full',
      sourceMode: 'realized',
    });

    expect(doc.staves).toHaveLength(1);
    const [bar1, bar2] = doc.staves[0].measures;
    expect(bar1.voices).toHaveLength(2);
    expect(bar1.voices[0].stemDirection).toBe('up');
    expect(bar1.voices[1].stemDirection).toBe('down');
    expect(bar2.voices).toHaveLength(1);
    expect(bar2.voices[0].stemDirection).toBe('auto');
  });

  it('Scenario S4: infers clefs (treble, alto, bass, grand, percussion) and honors overrides', () => {
    const drumTrack: StoredDataBlock = {
      ...trackBlock('drums', false, 'Drums'),
      payload: {
        kind: 'record',
        data: {
          mute: false,
          synthPatch: { kind: 'preset', instrumentId: 'sound.drum' },
        },
      },
    };
    const blocks: StoredDataBlock[] = [
      notesBlock('high-notes', [
        { at: 0, pitches: [7200] },
        { at: 1, pitches: [8400] },
      ]),
      notesBlock('mid-notes', [
        { at: 0, pitches: [4800] },
        { at: 1, pitches: [6700] },
      ]),
      notesBlock('low-notes', [
        { at: 0, pitches: [3600] },
        { at: 1, pitches: [5500] },
      ]),
      notesBlock('wide-notes', [
        { at: 0, pitches: [4800] },
        { at: 1, pitches: [7900] },
      ]),
      notesBlock('drum-notes', [{ at: 0, pitches: [6000] }]),
      trackBlock('flute', false, 'Flute'),
      trackBlock('viola', false, 'Viola'),
      trackBlock('bass', false, 'Bass'),
      trackBlock('piano', false, 'Piano'),
      drumTrack,
      objectBlock('o1', { primaryDataRef: { id: 'high-notes' }, trackRef: { id: 'flute' } }),
      objectBlock('o2', { primaryDataRef: { id: 'mid-notes' }, trackRef: { id: 'viola' } }),
      objectBlock('o3', { primaryDataRef: { id: 'low-notes' }, trackRef: { id: 'bass' } }),
      objectBlock('o4', { primaryDataRef: { id: 'wide-notes' }, trackRef: { id: 'piano' } }),
      objectBlock('o5', { primaryDataRef: { id: 'drum-notes' }, trackRef: { id: 'drums' } }),
      collectionBlock('root', ['flute', 'viola', 'bass', 'piano', 'drums']),
      sceneBlock('scene', 'root'),
    ];

    const autoDoc = buildScoreDocument({
      blocks,
      sceneId: 'scene',
      scope: 'full',
      sourceMode: 'realized',
    });

    expect(autoDoc.staves.map((s) => `${s.id}:${s.clef}`)).toEqual([
      'flute:treble',
      'viola:alto',
      'bass:bass',
      'piano:upper:treble',
      'piano:lower:bass',
      'drums:percussion',
    ]);
    expect(autoDoc.bracketGroups).toContainEqual({
      id: 'piano:brace',
      label: 'Piano',
      kind: 'brace',
      staffIds: ['piano:upper', 'piano:lower'],
    });

    const overriddenBlocks = ok(setTrackClef(blocks, 'bass', 'tenor')).blocks;
    const overriddenDoc = buildScoreDocument({
      blocks: overriddenBlocks,
      sceneId: 'scene',
      scope: 'custom',
      customTrackIds: ['bass'],
      sourceMode: 'realized',
    });
    expect(overriddenDoc.staves).toHaveLength(1);
    expect(overriddenDoc.staves[0].clef).toBe('tenor');
  });

  it('Scenario S5: resolves auto Key Signature and applies Sagittal 13-limit bar memory', () => {
    const blocks = [
      notesBlock('s5', [
        { at: 0, pitches: [edoPitch(12, 6)] }, // F#4 (in G major key sig)
        { at: 1, pitches: [monzoPitch({ '2': -2, '5': 1 })] }, // 5/4 E4 (Sagittal comma-down)
        { at: 2, pitches: [monzoPitch({ '2': -2, '7': 1 })] }, // 7/4 B4 (Sagittal septimal-flat)
        { at: 3, pitches: [edoPitch(12, 5)] }, // F4 natural (cancelled by natural sign)
      ]),
      trackBlock('solo', false, 'Solo'),
      objectBlock('clip', { primaryDataRef: { id: 's5' }, trackRef: { id: 'solo' } }),
      collectionBlock('root', ['solo']),
      sceneBlock('scene', 'root'),
    ];

    // G major 12-EDO pitch set: {G, A, B, C, D, E, F#} -> [7, 9, 11, 0, 2, 4, 6]
    const doc = buildScoreDocument({
      blocks,
      sceneId: 'scene',
      scope: 'full',
      sourceMode: 'realized',
      pitchSet: { edo: 12, pcs: [7, 9, 11, 0, 2, 4, 6] },
      options: {
        notationId: 'sagittal-13lim',
        notationRoot: 'C',
        keySignature: 'auto',
      },
    });

    expect(doc.keySignature).toBe(1);
    const items = doc.staves[0].measures[0].voices[0].items.filter(
      (i): i is ScoreNoteItem => i.kind === 'note'
    );
    expect(items).toHaveLength(4);
    expect(items[0].note.letter).toBe('F');
    expect(items[0].note.printedAccidental).toBeNull();
    expect(items[1].note.letter).toBe('E');
    expect(items[1].note.printedAccidental).toBe('\uE303');
    expect(items[2].note.letter).toBe('B');
    expect(items[2].note.printedAccidental).toBe('\uE321');
    expect(items[3].note.letter).toBe('F');
    expect(items[3].note.printedAccidental).toBe(NATURAL_GLYPH);

    // Ensure standard sharp glyph import stays used if needed or check non-12-EDO falls back to 0
    const non12 = buildScoreDocument({
      blocks,
      sceneId: 'scene',
      scope: 'full',
      sourceMode: 'realized',
      pitchSet: { edo: 19, pcs: [0, 3, 6, 8, 11, 14, 17] },
      options: { keySignature: 'auto', notationId: 'sagittal-13lim' },
    });
    expect(non12.keySignature).toBe(0);
    const non12Items = non12.staves[0].measures[0].voices[0].items.filter(
      (i): i is ScoreNoteItem => i.kind === 'note'
    );
    expect(non12Items[0].note.printedAccidental).toBe(SAGITTAL_SHARP_GLYPH);
  });

  it('realizes unplaced Library Objects in scope clip even when sceneId is null', () => {
    const blocks: StoredDataBlock[] = [
      notesBlock('lib-notes', [
        { at: 0, pitches: [6000] },
        { at: 1, pitches: [6400] },
      ]),
      objectBlock('lib-obj', {
        primaryDataRef: { id: 'lib-notes' },
        trackRef: null,
        parentRef: null,
        duration: 8,
        mapping: 'loop',
        modifiers: [modifierOf('m1', 'transpose', {}, { unit: 'edo', edo: 12, steps: 12 })],
      }),
    ];

    const doc = buildScoreDocument({
      blocks,
      sceneId: null,
      scope: 'clip',
      focusedObjectId: 'lib-obj',
      sourceMode: 'realized',
    });

    expect(doc.staves).toHaveLength(1);
    expect(doc.staves[0].id).toBe('lib-obj');
    expect(doc.staves[0].measures).toHaveLength(2);
    const notes = doc.staves[0].measures.flatMap((m) =>
      m.voices[0].items.filter((i): i is ScoreNoteItem => i.kind === 'note')
    );
    expect(notes.length).toBeGreaterThanOrEqual(4);
    expect(notes[0].note.octave).toBe(5);
  });

  it('Scenario S8: snaps durations (19/20, 9/20, 11/10 q), emits overlap slurs, and honors staccatoShorthand', () => {
    const s8Notes: StoredDataBlock = {
      schemaVersion: DATA_BLOCK_SCHEMA_VERSION,
      id: 's8-notes',
      typeId: 'notes',
      name: 'S8 Notes',
      createdAt: '2026-11-24T00:00:00Z',
      payload: {
        kind: 'packet',
        packet: packet(
          'events',
          'note',
          [
            {
              id: 'n1',
              value: {
                onset: { quarterNotes: rational(0, 1) },
                interOnset: { quarterNotes: rational(1, 1) },
                duration: { quarterNotes: rational(19, 20) },
                pitches: [pitchFromMidicents(6000)],
                velocity: 0.7,
              },
              provenance: [],
            },
            {
              id: 'n2',
              value: {
                onset: { quarterNotes: rational(1, 1) },
                interOnset: { quarterNotes: rational(1, 1) },
                duration: { quarterNotes: rational(9, 20) },
                pitches: [pitchFromMidicents(6200)],
                velocity: 0.7,
              },
              provenance: [],
            },
            {
              id: 'n3',
              value: {
                onset: { quarterNotes: rational(2, 1) },
                interOnset: { quarterNotes: rational(1, 1) },
                duration: { quarterNotes: rational(11, 10) },
                pitches: [pitchFromMidicents(6400)],
                velocity: 0.7,
              },
              provenance: [],
            },
            {
              id: 'n4',
              value: {
                onset: { quarterNotes: rational(3, 1) },
                interOnset: { quarterNotes: rational(1, 1) },
                duration: { quarterNotes: rational(1, 1) },
                pitches: [pitchFromMidicents(6500)],
                velocity: 0.7,
              },
              provenance: [],
            },
          ],
          [],
          undefined,
          {
            frame: {
              topology: 'linear',
              unit: 'quarterNote',
              extent: 4,
              origin: 0,
              musicalExtent: { quarterNotes: rational(4, 1) },
              musicalOrigin: { quarterNotes: rational(0, 1) },
            },
          }
        ),
      },
    };

    const blocks: StoredDataBlock[] = [
      s8Notes,
      trackBlock('lead', false, 'Lead'),
      objectBlock('clip', { primaryDataRef: { id: 's8-notes' }, trackRef: { id: 'lead' } }),
      collectionBlock('root', ['lead']),
      sceneBlock('scene', 'root'),
    ];

    const defaultDoc = buildScoreDocument({
      blocks,
      sceneId: 'scene',
      scope: 'full',
      sourceMode: 'realized',
    });

    const defaultItems = defaultDoc.staves[0].measures[0].voices[0].items;
    const n1 = defaultItems[0] as ScoreNoteItem;
    const n2 = defaultItems[1] as ScoreNoteItem;
    const r2 = defaultItems[2] as ScoreRestItem;
    const n3 = defaultItems[3] as ScoreNoteItem;
    const n4 = defaultItems[4] as ScoreNoteItem;

    expect(n1.durationSpec).toEqual({ kind: 'quarter', dots: 0 });
    expect(n2.kind).toBe('note');
    expect(n2.durationSpec).toEqual({ kind: 'eighth', dots: 0 });
    expect(n2.note.articulations).toEqual([]);
    expect(r2.kind).toBe('rest');
    expect(r2.durationSpec).toEqual({ kind: 'eighth', dots: 0 });
    expect(n3.durationSpec).toEqual({ kind: 'quarter', dots: 0 });
    expect(n3.note.slurStart).toBe(true);
    expect(n4.note.slurStop).toBe(true);

    const staccatoDoc = buildScoreDocument({
      blocks,
      sceneId: 'scene',
      scope: 'full',
      sourceMode: 'realized',
      options: { staccatoShorthand: true },
    });

    const staccatoItems = staccatoDoc.staves[0].measures[0].voices[0].items;
    const sn2 = staccatoItems[1] as ScoreNoteItem;
    expect(sn2.kind).toBe('note');
    expect(sn2.durationSpec).toEqual({ kind: 'quarter', dots: 0 });
    expect(sn2.note.articulations).toContain('staccato');
  });
});
