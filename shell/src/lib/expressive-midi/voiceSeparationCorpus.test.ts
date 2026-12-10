import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import sample from './fixtures/chorale-voices.sample.json';
import {
  NOTE_CLASSES,
  agreement,
  classifyPieces,
  formatReport,
  scoreCorpus,
  scoreFixture,
  type FixtureNote,
  type VoiceFixture,
} from './voiceScore';

const FULL_PATH = fileURLToPath(
  new URL('../../../../research/expressive-midi/out/chorale-voices.full.json', import.meta.url)
);

function checkCorpus(title: string, fixtures: readonly VoiceFixture[]): void {
  const base = scoreCorpus(fixtures, false);
  const divisi = scoreCorpus(fixtures, true);
  const totalNotes = fixtures.reduce((s, f) => s + f.notes.length, 0);
  expect(base.classified).toBe(totalNotes);
  expect(divisi.classified).toBe(totalNotes);
  for (const score of [base, divisi]) {
    const a = agreement(score.overall.correct, score.overall.total);
    expect(Number.isFinite(a)).toBe(true);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(1);
    const classSum = NOTE_CLASSES.reduce((s, c) => s + score.overall.classes[c], 0);
    expect(classSum).toBe(score.overall.total);
  }
  // eslint-disable-next-line no-console
  console.log(formatReport(title, base, divisi));
}

describe('voice splitter on the sample chorales', () => {
  const fixtures = sample as unknown as VoiceFixture[];

  it('parses the fixtures', () => {
    expect(fixtures.length).toBe(10);
    for (const f of fixtures) {
      expect(f.notes.length).toBeGreaterThan(0);
      expect(f.measureGrid.length).toBeGreaterThan(0);
    }
  });

  it('runs every fixture without throwing and classifies every note once', () => {
    for (const f of fixtures) {
      for (const divisi of [false, true]) {
        const results = scoreFixture(f, divisi);
        expect(results.length).toBe(f.notes.length);
        expect(new Set(results.map((r) => r.noteId)).size).toBe(f.notes.length);
      }
    }
  });

  it('reports agreement', () => {
    checkCorpus('sample (5 chorales)', fixtures);
  });

  // Ratchet (expressive-midi M2d, EXPRESSIVEMIDI-4): the splitter places 825 of the 868 sample
  // notes in the expected voice (32 more are unisonSame, 11 wrongVoice). A splitter change may
  // raise this, never lower it; raise the floor when it improves.
  it('keeps at least 825 of 868 sample notes in the expected voice', () => {
    const score = scoreCorpus(fixtures, false);
    expect(score.overall.total).toBe(868);
    expect(score.overall.correct).toBeGreaterThanOrEqual(825);
  });
});

const q = (num: number, den = 1) => ({ num, den });
const note = (
  id: string,
  part: 'S' | 'A',
  midi: number,
  onset: number,
  duration: number
): FixtureNote => ({
  id,
  part,
  midi,
  onset: q(onset),
  duration: q(duration),
  expectedVoice: part === 'S' ? 0 : 1,
});
const twoBars = (notes: FixtureNote[]): VoiceFixture => ({
  pieceId: 'hand',
  staff: 'treble',
  keyFifths: 0,
  measureGrid: [0, 1].map((i) => ({
    measureIndex: i,
    startQuarter: q(i * 4),
    endQuarter: q(i * 4 + 4),
    timeSignature: { numerator: 4, denominator: 4 },
  })),
  notes,
});
const byId = (f: VoiceFixture) => new Map(scoreFixture(f, false).map((r) => [r.noteId, r]));

describe('note classifier', () => {
  it('correct: different rhythms keep S above A, no crossing', () => {
    const r = byId(
      twoBars([
        note('s0', 'S', 72, 0, 1),
        note('s1', 'S', 74, 1, 1),
        note('s2', 'S', 72, 2, 1),
        note('s3', 'S', 71, 3, 1),
        note('a0', 'A', 64, 0, 2),
        note('a1', 'A', 62, 2, 2),
      ])
    );
    for (const id of ['s0', 's1', 's2', 's3', 'a0', 'a1']) {
      expect(r.get(id)?.cls).toBe('correct');
      expect(r.get(id)?.crossing).toBe(false);
    }
  });

  it('chordMerged: S and A with the same onset and duration', () => {
    const r = byId(twoBars([note('s0', 'S', 72, 0, 4), note('a0', 'A', 64, 0, 4)]));
    expect(r.get('s0')?.cls).toBe('chordMerged');
    expect(r.get('a0')?.cls).toBe('chordMerged');
  });

  it('crossing: alto above soprano at the note onset', () => {
    const r = byId(
      twoBars([
        note('s0', 'S', 60, 0, 1),
        note('s1', 'S', 60, 1, 1),
        note('s2', 'S', 60, 2, 2),
        note('a0', 'A', 67, 0, 4),
      ])
    );
    for (const id of ['s0', 's1', 's2', 'a0']) {
      expect(r.get(id)?.crossing).toBe(true);
    }
  });

  it('unisonSame: wrong voice, but the other part has the same pitch, onset and duration', () => {
    // Same pitch and rhythm in both parts at the start; S then rises, A then falls. Whichever
    // note lands in the other voice is counted as unisonSame, never as wrongVoice.
    const r = byId(
      twoBars([
        note('s0', 'S', 66, 0, 1),
        note('a0', 'A', 66, 0, 1),
        note('s1', 'S', 72, 1, 3),
        note('a1', 'A', 60, 1, 1),
        note('a2', 'A', 60, 2, 2),
      ])
    );
    const classes = [r.get('s0')?.cls, r.get('a0')?.cls];
    expect(classes.every((c) => c === 'unisonSame' || c === 'correct' || c === 'chordMerged')).toBe(
      true
    );
    expect(classes).not.toContain('wrongVoice');
  });

  it('classifyPieces covers every outcome', () => {
    const at = (voice: number, mixed = false) => ({ voice, mixed });
    expect(classifyPieces(undefined, 0)).toBe('missing');
    expect(classifyPieces([at(0)], 0)).toBe('correct');
    expect(classifyPieces([at(0), at(0)], 0)).toBe('correct');
    expect(classifyPieces([at(1)], 0)).toBe('wrongVoice');
    expect(classifyPieces([at(0, true)], 0)).toBe('chordMerged');
    // split across a barline: pieces in different voices
    expect(classifyPieces([at(0), at(1)], 0)).toBe('split');
    // both pieces in the same wrong voice is wrongVoice, not split
    expect(classifyPieces([at(1), at(1)], 0)).toBe('wrongVoice');
  });
});

describe.skipIf(!existsSync(FULL_PATH))('voice splitter on the full corpus', () => {
  it('reports agreement', { timeout: 900_000 }, () => {
    const fixtures = JSON.parse(readFileSync(FULL_PATH, 'utf8')) as VoiceFixture[];
    checkCorpus('full corpus', fixtures);
  });
});
