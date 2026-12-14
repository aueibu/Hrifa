/**
 * Core derived field/subset/mode state (`deriveBase`) and label helpers. Pure TypeScript (no React, no DOM).
 */
import { fmtRatio } from './intervals';
import { analyzeSubset, type SubsetAnalysis } from './shape';
import { rotateSubset } from './subset';
import type { Note, RelNote } from './types';

/** The repeat interval for the stats: the ratio when it is exact, then its size, e.g. `2/1 (1200.00 c)`; cents alone otherwise. */
export const periodText = (rep: Note): string =>
  rep.m ? `${fmtRatio(rep)} (${rep.c.toFixed(2)} c)` : `${rep.c.toFixed(2)} c`;

export type SubsetAnalysisT = SubsetAnalysis;

export interface BaseInput {
  field: Note[];
  rep: Note;
  sel: number[];
  mode: number;
}

export interface Base {
  field: Note[];
  rep: Note;
  repC: number;
  repText: string;
  /** Field ratio text, by index. */
  ratios: string[];
  /** Selected field indices, ascending. */
  idx: number[];
  selected: ReadonlySet<number>;
  /** The subset read from the mode root. */
  rel: RelNote[];
  /** Cents of the mode root above 1/1. */
  rootC: number;
  analysis: SubsetAnalysisT | null;
  mode: number;
}

/** A note's label: its ratio, or its cents (one decimal, e.g. "386.3 c") when it has none (EDO steps, cents generators). */
export const noteLabel = (n: Note): string => (n.m ? fmtRatio(n) : `${n.c.toFixed(1)} c`);

/** Derives the shared field, ratio labels, subset rotation, mode root cents, and subset analysis from a tab/field input. */
export function deriveBase(input: BaseInput): Base {
  const { field, rep, sel, mode } = input;
  const rel = rotateSubset(field, sel, mode, rep);
  const rootIdx = sel.length ? sel[mode % sel.length] : 0;
  return {
    field,
    rep,
    repC: rep.c,
    repText: noteLabel(rep),
    ratios: field.map(noteLabel),
    idx: sel,
    selected: new Set(sel),
    rel,
    rootC: sel.length ? (field[rootIdx]?.c ?? 0) : 0,
    analysis: analyzeSubset(rel, rep),
    mode,
  };
}
