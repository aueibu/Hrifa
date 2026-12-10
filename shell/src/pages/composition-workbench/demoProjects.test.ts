import { describe, expect, it, vi } from 'vitest';
import { pitchToMidicents } from '../../lib/pitch-output/pitch';
import { acceptsDataBlocks } from './dataBlock';
import './dataBlocks/types';
import { ORIGINAL_CHORALE_NOTES } from './demoOriginalChorales';
import { DEMO_PROJECTS } from './demoProjects';
import { isNoteItem } from './notesEdits';
import { evaluateScene } from './scene/evaluateScene';
import type { TrackData } from './scene/sceneTypes';
import { buildScoreDocument } from './scene/scoreAdapter';
import { syncSceneToAudioEngine } from './scene/useSceneAudioSync';

describe('demoProjects', () => {
  it('builds valid workbench project records accepted by the desk', () => {
    expect(DEMO_PROJECTS.length).toBeGreaterThan(0);
    for (const demo of DEMO_PROJECTS) {
      const record = demo.build(new Date('2026-11-28T12:00:00.000Z'));
      expect(record.desk).not.toBeNull();
      expect(acceptsDataBlocks(record.desk)).toBe(true);
      const noteBlocks = (record.desk ?? []).filter((b) => b.typeId === 'notes');
      expect(noteBlocks.length).toBeGreaterThan(0);
      for (const block of noteBlocks) {
        if (block.payload.kind === 'packet') {
          expect(block.payload.packet.items.length).toBeGreaterThan(0);
          expect(block.payload.packet.items.every(isNoteItem)).toBe(true);
        }
      }
    }
  });

  it('builds the Bach chorale demo and splits S/A into two voices', () => {
    const demo = DEMO_PROJECTS.find((d) => d.id === 'bach-chorale-bwv66-6');
    expect(demo).toBeDefined();
    const desk = demo!.build(new Date('2026-11-28T12:00:00.000Z')).desk!;
    const clefs = desk
      .filter((b) => b.typeId === 'track' && b.payload.kind === 'record')
      .map((b) => (b.payload.kind === 'record' ? (b.payload.data as TrackData).clef : null));
    expect(clefs).toEqual(['treble', 'bass']);
    const counts = desk
      .filter((b) => b.typeId === 'notes' && b.payload.kind === 'packet')
      .map((b) => (b.payload.kind === 'packet' ? b.payload.packet.items.length : 0));
    // Fixture merges tied notes: S 36 + A 42, T 44 + B 41.
    expect(counts).toEqual([78, 85]);

    const doc = buildScoreDocument({
      blocks: desk,
      sceneId: demo!.defaultSceneSession!.activeSceneId,
      scope: 'full',
      sourceMode: 'realized',
    });
    expect(doc.staves.map((s) => s.clef)).toEqual(['treble', 'bass']);
    const bar = doc.staves[0]!.measures[1]!;
    expect(bar.voices.length).toBe(2);
    const midis = (index: number) =>
      bar.voices[index]!.items.map((item) => {
        if (item.kind !== 'note') {
          throw new Error(`expected note items, got ${item.kind}`);
        }
        return Math.round(pitchToMidicents(item.note.pitch) / 100);
      });
    expect(midis(0)).toEqual([69, 71, 73, 76]);
    expect(midis(1)).toEqual([66, 64, 64, 64]);
  });

  it('builds the five original chorales with every note in a voice', () => {
    const expected = [
      ['original-chorale-1', -5],
      ['original-chorale-2', -2],
      ['original-chorale-3', -3],
      ['original-chorale-4', -4],
      ['original-chorale-5', 4],
    ] as const;
    const ids = DEMO_PROJECTS.map((d) => d.id);
    const after = ids.indexOf('bach-chorale-bwv66-6') + 1;
    expect(ids.slice(after, after + 5)).toEqual(expected.map((e) => e[0]));
    for (const [index, [id, fifths]] of expected.entries()) {
      const tuples = ORIGINAL_CHORALE_NOTES[index]!;
      const demo = DEMO_PROJECTS.find((d) => d.id === id)!;
      const record = demo.build(new Date('2026-11-28T12:00:00.000Z'));
      const desk = record.desk!;
      const clefs = desk
        .filter((b) => b.typeId === 'track' && b.payload.kind === 'record')
        .map((b) => (b.payload.kind === 'record' ? (b.payload.data as TrackData).clef : null));
      expect(clefs).toEqual(['treble', 'bass']);
      const counts = desk
        .filter((b) => b.typeId === 'notes' && b.payload.kind === 'packet')
        .map((b) => (b.payload.kind === 'packet' ? b.payload.packet.items.length : 0));
      expect(counts).toEqual([
        tuples.filter((n) => n[3] < 2).length,
        tuples.filter((n) => n[3] >= 2).length,
      ]);
      const settings = JSON.parse(Object.values(record.entries)[0] as string) as {
        keySignature: number;
        edo: number;
      };
      expect(settings.keySignature).toBe(fifths);
      expect(settings.edo).toBe(12);

      const doc = buildScoreDocument({
        blocks: desk,
        sceneId: demo.defaultSceneSession!.activeSceneId,
        scope: 'full',
        sourceMode: 'realized',
      });
      expect(doc.staves.map((s) => s.clef)).toEqual(['treble', 'bass']);
      doc.staves.forEach((staff, i) => {
        let inVoices = 0;
        for (const m of staff.measures) {
          for (const v of m.voices) {
            inVoices += v.items.filter((it) => it.kind === 'note').length;
          }
        }
        expect(inVoices).toBe(counts[i]);
      });
    }
  });

  it('evaluates and syncs the DAW Mix & FX Stress Demo scene cleanly', () => {
    const mixDemo = DEMO_PROJECTS.find((d) => d.id === 'daw-mix-fx-stress');
    expect(mixDemo).toBeDefined();
    const record = mixDemo!.build(new Date('2026-11-28T12:00:00.000Z'));
    const desk = record.desk!;
    const evalResult = evaluateScene(desk, mixDemo!.defaultSceneSession!.activeSceneId);
    expect(evalResult.warnings).toEqual([]);
    expect(evalResult.plan.events.length).toBeGreaterThan(20);

    const mockEngine = {
      setMasterGainDb: vi.fn(),
      setMasterMute: vi.fn(),
      configureGroupBus: vi.fn(),
      removeGroupBus: vi.fn(),
      configureChannel: vi.fn(),
      removeChannel: vi.fn(),
      setChannelInserts: vi.fn(),
      setGroupInserts: vi.fn(),
      setChannelParam: vi.fn(),
    };
    syncSceneToAudioEngine(mockEngine, desk, mixDemo!.defaultSceneSession!.activeSceneId);
    expect(mockEngine.configureChannel).toHaveBeenCalledTimes(4);
    expect(mockEngine.setChannelInserts).toHaveBeenCalledTimes(4);
  });
});
