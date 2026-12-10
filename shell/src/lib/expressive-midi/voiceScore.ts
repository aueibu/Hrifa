/**
 * Scores `separateMeasureVoices` against the expected Bach part of every note (expressive-midi M2).
 * Pure: no DOM, no React. Fixtures come from `research/expressive-midi/export_voice_fixtures.py`.
 */
import type { MeasureSpan } from '../notation/rhythmSpelling';
import {
  KEY_SIGNATURE_FIFTHS,
  type KeySignatureFifths,
  type NotationNoteInput,
  type NotationRational,
} from '../notation/types';
import { separateMeasureVoices } from '../notation/voiceSeparation';
import { pitchFromMidicents } from '../pitch-output/pitch';

export interface FixtureNote {
  readonly id: string;
  readonly part: string;
  readonly midi: number;
  readonly onset: NotationRational;
  readonly duration: NotationRational;
  readonly expectedVoice: number;
}

export interface VoiceFixture {
  readonly pieceId: string;
  readonly staff: string;
  readonly keyFifths: number;
  readonly measureGrid: readonly MeasureSpan[];
  readonly notes: readonly FixtureNote[];
}

export type NoteClass =
  | 'correct'
  | 'wrongVoice'
  | 'unisonSame'
  | 'chordMerged'
  | 'split'
  | 'missing';
export const NOTE_CLASSES: readonly NoteClass[] = [
  'correct',
  'wrongVoice',
  'unisonSame',
  'chordMerged',
  'split',
  'missing',
];

export interface NoteResult {
  readonly pieceId: string;
  readonly staff: string;
  readonly measureIndex: number;
  readonly noteId: string;
  readonly cls: NoteClass;
  readonly crossing: boolean;
}

function toFifths(value: number): KeySignatureFifths {
  const found = KEY_SIGNATURE_FIFTHS.find((f) => f === value);
  if (found === undefined) {
    throw new Error(`unsupported key fifths ${value}`);
  }
  return found;
}

/** Compares a/b with c/d exactly (positive denominators). */
function cmp(a: NotationRational, b: NotationRational): number {
  return a.num * b.den - b.num * a.den;
}

function sum(a: NotationRational, b: NotationRational): NotationRational {
  return { num: a.num * b.den + b.num * a.den, den: a.den * b.den };
}

function measureOf(grid: readonly MeasureSpan[], onset: NotationRational): number {
  for (const bar of grid) {
    if (cmp(onset, bar.startQuarter) >= 0 && cmp(onset, bar.endQuarter) < 0) {
      return bar.measureIndex;
    }
  }
  return grid.length > 0 ? grid[grid.length - 1].measureIndex : 0;
}

/** True when the other part on the staff sounds a pitch on the wrong side at this note's onset. */
function isCrossing(note: FixtureNote, notes: readonly FixtureNote[]): boolean {
  for (const other of notes) {
    if (other.expectedVoice === note.expectedVoice) {
      continue;
    }
    if (cmp(other.onset, note.onset) > 0) {
      continue;
    }
    if (cmp(sum(other.onset, other.duration), note.onset) <= 0) {
      continue;
    }
    const upper = note.expectedVoice === 0;
    if (upper ? other.midi > note.midi : other.midi < note.midi) {
      return true;
    }
  }
  return false;
}

/** True when another part has a note with the same pitch, onset and duration (a looks-the-same unison). */
export function hasTwin(note: FixtureNote, notes: readonly FixtureNote[]): boolean {
  return notes.some(
    (o) =>
      o.part !== note.part &&
      o.midi === note.midi &&
      cmp(o.onset, note.onset) === 0 &&
      cmp(o.duration, note.duration) === 0
  );
}

/** Where one piece of a source note landed: its voice, and whether its chord mixes two parts. */
export interface Piece {
  readonly voice: number;
  readonly mixed: boolean;
}

/** Class of one note from the pieces the splitter returned for it (`undefined` = never returned). */
export function classifyPieces(
  pieces: readonly Piece[] | undefined,
  expectedVoice: number
): NoteClass {
  if (!pieces || pieces.length === 0) {
    return 'missing';
  }
  if (pieces.some((p) => p.mixed)) {
    return 'chordMerged';
  }
  if (pieces.every((p) => p.voice === expectedVoice)) {
    return 'correct';
  }
  return new Set(pieces.map((p) => p.voice)).size > 1 ? 'split' : 'wrongVoice';
}

export function scoreFixture(fixture: VoiceFixture, divisi: boolean): readonly NoteResult[] {
  const inputs: NotationNoteInput[] = fixture.notes.map((n) => ({
    id: n.id,
    pitch: pitchFromMidicents(n.midi * 100),
    onset: n.onset,
    duration: n.duration,
    velocity: 0.8,
  }));
  const measures = separateMeasureVoices(
    inputs,
    fixture.measureGrid,
    toFifths(fixture.keyFifths),
    divisi ? { divisi: true } : undefined
  );
  const expected = new Map(fixture.notes.map((n) => [n.id, n]));
  const pieces = new Map<string, { voice: number; mixed: boolean }[]>();
  const add = (id: string, piece: Piece): void => {
    const list = pieces.get(id);
    if (list) {
      list.push(piece);
    } else {
      pieces.set(id, [piece]);
    }
  };
  for (const measure of measures) {
    for (const voice of measure.voices) {
      for (const item of voice.items) {
        if (item.kind === 'note') {
          add(item.note.sourceNoteId, { voice: voice.voiceIndex, mixed: false });
        } else if (item.kind === 'chord') {
          const parts = new Set(item.notes.map((n) => expected.get(n.sourceNoteId)?.part));
          const mixed = parts.size > 1;
          for (const n of item.notes) {
            add(n.sourceNoteId, { voice: voice.voiceIndex, mixed });
          }
        }
      }
    }
  }
  return fixture.notes.map((note) => {
    let cls = classifyPieces(pieces.get(note.id), note.expectedVoice);
    if (cls === 'wrongVoice' && hasTwin(note, fixture.notes)) {
      cls = 'unisonSame';
    }
    return {
      pieceId: fixture.pieceId,
      staff: fixture.staff,
      measureIndex: measureOf(fixture.measureGrid, note.onset),
      noteId: note.id,
      cls,
      crossing: isCrossing(note, fixture.notes),
    };
  });
}

export interface Tally {
  total: number;
  correct: number;
  nonCrossingTotal: number;
  nonCrossingCorrect: number;
  classes: Record<NoteClass, number>;
}

export function emptyTally(): Tally {
  return {
    total: 0,
    correct: 0,
    nonCrossingTotal: 0,
    nonCrossingCorrect: 0,
    classes: { correct: 0, wrongVoice: 0, unisonSame: 0, chordMerged: 0, split: 0, missing: 0 },
  };
}

export function addToTally(t: Tally, results: readonly NoteResult[]): void {
  for (const r of results) {
    t.total += 1;
    t.classes[r.cls] += 1;
    if (r.cls === 'correct') {
      t.correct += 1;
    }
    if (!r.crossing) {
      t.nonCrossingTotal += 1;
      if (r.cls === 'correct') {
        t.nonCrossingCorrect += 1;
      }
    }
  }
}

export function agreement(correct: number, total: number): number {
  return total === 0 ? 1 : correct / total;
}

export interface CorpusScore {
  readonly byStaff: ReadonlyMap<string, Tally>;
  readonly overall: Tally;
  readonly worstMeasures: readonly { key: string; wrong: number }[];
  readonly fixtureCount: number;
  readonly classified: number;
}

/** Runs every fixture and aggregates. `perFixture` is called with each fixture's results. */
export function scoreCorpus(fixtures: readonly VoiceFixture[], divisi: boolean): CorpusScore {
  const byStaff = new Map<string, Tally>();
  const overall = emptyTally();
  const wrongByMeasure = new Map<string, number>();
  let classified = 0;
  for (const fixture of fixtures) {
    const results = scoreFixture(fixture, divisi);
    classified += results.length;
    const staffTally = byStaff.get(fixture.staff) ?? emptyTally();
    byStaff.set(fixture.staff, staffTally);
    addToTally(staffTally, results);
    addToTally(overall, results);
    for (const r of results) {
      if (r.cls === 'correct') {
        continue;
      }
      const key = `${r.pieceId} bar ${r.measureIndex} ${r.staff}`;
      wrongByMeasure.set(key, (wrongByMeasure.get(key) ?? 0) + 1);
    }
  }
  const worstMeasures = [...wrongByMeasure.entries()]
    .map(([key, wrong]) => ({ key, wrong }))
    .sort((a, b) => b.wrong - a.wrong || a.key.localeCompare(b.key))
    .slice(0, 5);
  return { byStaff, overall, worstMeasures, fixtureCount: fixtures.length, classified };
}

const pct = (x: number): string => `${(x * 100).toFixed(2)}%`;

/** One compact table (under 40 lines) for console output. */
export function formatReport(title: string, base: CorpusScore, divisi: CorpusScore): string {
  const lines = [`== ${title}: ${base.fixtureCount} fixtures, ${base.overall.total} notes ==`];
  lines.push(
    'scope    | notes | agree  | divisi | nonCross | correct wrongV unisonS chordM split missing'
  );
  const row = (name: string, a: Tally, d: Tally): string =>
    [
      name.padEnd(8),
      String(a.total).padStart(5),
      pct(agreement(a.correct, a.total)).padStart(6),
      pct(agreement(d.correct, d.total)).padStart(6),
      pct(agreement(a.nonCrossingCorrect, a.nonCrossingTotal)).padStart(8),
      ...NOTE_CLASSES.map((c) => String(a.classes[c]).padStart(c === 'correct' ? 7 : 6)),
    ].join(' | ');
  for (const [staff, tally] of base.byStaff) {
    lines.push(row(staff, tally, divisi.byStaff.get(staff) ?? emptyTally()));
  }
  lines.push(row('overall', base.overall, divisi.overall));
  lines.push('worst measures (default options): piece bar staff, notes not correct');
  for (const w of base.worstMeasures) {
    lines.push(`  ${w.key}: ${w.wrong}`);
  }
  return lines.join('\n');
}
