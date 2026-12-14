/**
 * The chord shelf (M8a): stashed chords with the exact pitches heard and where they came from, plus the sketch row's
 * state (template, root degree, armed chord). Pure TypeScript: no React, no DOM, no storage.
 *
 * PITCH FRAME RULE: a chord's stored `pitches` are FIELD-ABSOLUTE, the field's own pitches above 1/1, identical
 * whether it was stashed in Parallel or Relative. Relative playback plays them as stored; Parallel playback divides them by the
 * chord's OWN root (`pitches[0]`, root first), so every chord starts on 1/1 (parallel major / minor), see `chordPitchesFor`.
 */
import type { GenSpec } from './generateField';
import { mulNotes } from './intervals';
import { samePitch, type PitchSet } from './library';
import { parsePattern, patternName } from './positional';
import type { Monzo, Note } from './types';

/** In-memory caps, equal to the load caps in shelfStore (what a session accepts, a reload keeps). */
export const MAX_CHORDS = 2000;
export const MAX_CHORD_PITCHES = 64;
export const MAX_SOURCE_PITCHES = 4096;
export const MAX_TEMPLATE_CHARS = 80;
export const MAX_DESCRIPTION = 300;
const DEFAULT_REF_HZ = 261.6255653005986;

/** Normalizes a shelf/preset display name to single-spaced text capped at 60 characters. */
export const cleanName = (name: string): string => name.replace(/\s+/g, ' ').trim().slice(0, 60);

/** Plain-text paragraph sanitizer for chord, preset, and folder descriptions; empty returns undefined. */
export function cleanDescription(v: unknown): string | undefined {
  if (typeof v !== 'string') {
    return undefined;
  }
  const t = v.replace(/\s+/g, ' ').trim().slice(0, MAX_DESCRIPTION).trim();
  return t === '' ? undefined : t;
}

/** The canonical text of a typed positional chord pattern, or null when invalid. */
export function canonicalPattern(text: string): string | null {
  const p = parsePattern(text);
  return p ? patternName(p) : null;
}

function isPrime(n: number): boolean {
  if (!Number.isSafeInteger(n) || n < 2) {
    return false;
  }
  for (let d = 2; d * d <= n; d++) {
    if (n % d === 0) {
      return false;
    }
  }
  return true;
}

function parsePlainMonzo(raw: unknown): Monzo | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }
  const mm = raw as Record<string, unknown>;
  const keys = Object.keys(mm);
  if (keys.length > 64) {
    return null;
  }
  const out: Monzo = {};
  for (const k of keys) {
    if (!/^[1-9]\d*$/.test(k) || !isPrime(Number(k))) {
      return null;
    }
    const v = mm[k];
    if (typeof v !== 'number' || !Number.isInteger(v) || Math.abs(v) > 10000) {
      return null;
    }
    if (v !== 0) {
      out[k] = v;
    }
  }
  return out;
}

/** One stored or stashed pitch made plain: finite cents, a monzo only when it is plain (else cents only). Null when unusable. */
export function sanitizePitch(raw: unknown): Note | null {
  const r = raw as { m?: unknown; c?: unknown } | null;
  if (
    typeof r !== 'object' ||
    r === null ||
    Array.isArray(r) ||
    typeof r.c !== 'number' ||
    !Number.isFinite(r.c) ||
    Math.abs(r.c) > 1e7
  ) {
    return null;
  }
  let m: Monzo | null = null;
  if (typeof r.m === 'object' && r.m !== null && !Array.isArray(r.m)) {
    const mm = r.m as Record<string, unknown>;
    const keys = Object.keys(mm);
    const ok =
      keys.length <= 64 &&
      keys.every((k) => /^[1-9]\d*$/.test(k) && isPrime(Number(k))) &&
      keys.every((k) => {
        const v = mm[k];
        return typeof v === 'number' && Number.isInteger(v) && v !== 0 && Math.abs(v) <= 10000;
      });
    m = ok ? { ...(r.m as Monzo) } : null;
  }
  return { m, c: r.c };
}

/**
 * A source made plain, as load does it: unusable pitches dropped, capped, a root that is not one of the pitches repaired
 * to none; null when no pitch is left (nothing to reload). Used for both a stash and a stored entry.
 */
export function normalizeSource(src: ShelfSource): ShelfSource | null {
  const pitches = src.subset.pitches
    .slice(0, MAX_SOURCE_PITCHES)
    .map(sanitizePitch)
    .filter((p): p is Note => p !== null);
  if (!pitches.length) {
    return null;
  }
  const rootRaw = src.subset.root ? sanitizePitch(src.subset.root) : null;
  const root = rootRaw && pitches.some((p) => samePitch(p, rootRaw)) ? rootRaw : null;
  return { gen: src.gen, subset: { pitches, root }, tab: src.tab };
}

export type Frame = 'parallel' | 'relative';

export interface ShelfSource {
  gen: GenSpec;
  /** The tab's subset as pitches, with its mode root as a pitch. */
  subset: PitchSet;
  /** The name of the tab the chord was stashed from. */
  tab: string;
}

export interface ShelfChord {
  id: string;
  name: string;
  /** The exact pitches heard, in the order played (root first), as monzo + cents above 1/1. */
  pitches: Note[];
  /** The template text the chord was made from (null for a free selection). */
  template: string | null;
  /** The root's degree in the source subset read from its mode root (0 = the mode root); null when unknown. */
  rootDeg: number | null;
  /**
   * M9: the positional step pattern ("2-2") the chord was made from, or null (a ratio template or a free selection, and every
   * chord stored before M9). `template` is then the display text ("2-2 on 4"). Additive and optional in storage.
   */
  pattern: string | null;
  /**
   * M8d: the positional tail line ("7 of 12-EDO · 400-300 c") the chord was stashed with, or null (not positional, and every chord
   * stored before M8d). Additive and optional in storage.
   */
  tail: string | null;
  /**
   * M5: an optional plain-text note (`cleanDescription`: one paragraph, at most 300 characters). Absent = none; written to
   * storage only when set.
   */
  description?: string;
  /** The chord finder's tolerance in cents when stashed. */
  tol: number;
  /** ISO date-time of the stash. */
  date: string;
  /** The reference frame when stashed: 1/1 in Hz and Parallel | Relative. */
  refHz: number;
  frame: Frame;
  /** The shelf chord this one was made from (its reloaded source tab), or null. Ids are never reused. */
  parent: string | null;
  source: ShelfSource | null;
}

export interface Sketch {
  /** The sketch row's template text; null until one is picked or armed. */
  template: string | null;
  /** The sketch row's root degree: 0 to N-1 in the active subset read from its mode root. */
  rootDeg: number;
  /** True when the template was armed from a chord chip (or a shelf chord), not typed by hand. */
  armed: boolean;
  /**
   * The armed chord's REALIZATION as a shape: the intervals above its own root (root first, 1/1) as the field it came from gives
   * them, errors included. Null for a hand-picked template (the field realizes it at the sketch root when asked). Runtime only.
   */
  shape: Note[] | null;
  /** The Sketch row's "Exact" switch: Play sketch and Stash use the template's true ratios instead of the realization. */
  exact: boolean;
  /**
   * M9: when set, the sketch chord is a POSITIONAL chord (pattern text, e.g. "2-2") at `rootDeg` of the active subset instead of
   * the ratio `template` (which stays as it was). Null = the ratio template. Runtime only.
   */
  positional: { pattern: string } | null;
}

export interface ShelfState {
  chords: ShelfChord[];
  /** Id counter (`c<N>`, never reused while the shelf lives). */
  next: number;
  /** Selected slot ids, in the order selected (runtime only). */
  selected: string[];
  sketch: Sketch;
  /** The slot the last stash made (runtime only). */
  lastStashed: string | null;
  /** The last reload: how many of the source subset's pitches the rebuilt field had (runtime only). */
  lastReload: { id: string; found: number; missing: number } | null;
  /** Set when an action was refused (a cap, an unbuildable source); cleared by the next shelf action. */
  refusal: { reason: string } | null;
}

export const emptySketch = (): Sketch => ({
  template: null,
  rootDeg: 0,
  armed: false,
  shape: null,
  exact: false,
  positional: null,
});

const sameShape = (a: readonly Note[] | null, b: readonly Note[] | null): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.length === b.length &&
    a.every((n, i) => Math.abs(n.c - b[i].c) < 1e-9));

const samePositional = (a: Sketch['positional'], b: Sketch['positional']): boolean =>
  a === b || (a !== null && b !== null && a.pattern === b.pattern);

export const emptyShelf = (): ShelfState => ({
  chords: [],
  next: 1,
  selected: [],
  sketch: emptySketch(),
  lastStashed: null,
  lastReload: null,
  refusal: null,
});

/** The pieces a stash adds (the id and the default name are made here). */
export interface StashInput {
  name?: string;
  pitches: Note[];
  template: string | null;
  rootDeg: number | null;
  /** M9: the positional pattern (optional: absent = null). */
  pattern?: string | null;
  /** M8d: the positional tail line (optional: absent = null). */
  tail?: string | null;
  /** M5: the description (optional; cleaned, empty = none). */
  description?: string;
  tol: number;
  date: string;
  refHz: number;
  frame: Frame;
  parent: string | null;
  source: ShelfSource | null;
}

const clonePitch = (p: Note): Note => ({ m: p.m ? { ...p.m } : null, c: p.c });

export const cloneSource = (s: ShelfSource): ShelfSource => ({
  gen: {
    ...s.gen,
    axes: s.gen.axes.map((a) => ({ ...a })),
    mask: s.gen.mask.slice(),
    ...(s.gen.notes ? { notes: s.gen.notes.slice() } : {}),
  },
  subset: {
    pitches: s.subset.pitches.map(clonePitch),
    root: s.subset.root ? clonePitch(s.subset.root) : null,
  },
  tab: s.tab,
});

/**
 * The pitches to play for a frame: Relative = as stored (field-absolute); Parallel = each divided by the chord's own root
 * (`pitches[0]`, root first, H-7), so the chord's root sits on 1/1 Hz whatever mode it was stashed from. Exact monzos are kept
 * (`mulNotes`); an irrational pitch keeps cents only.
 */
export function chordPitchesFor(chord: Pick<ShelfChord, 'pitches'>, frame: Frame): Note[] {
  const root = chord.pitches[0];
  return chord.pitches.map((p) =>
    frame === 'parallel' && root ? mulNotes(p, root, -1) : { m: p.m ? { ...p.m } : null, c: p.c }
  );
}

/** A positional tail line as stored: trimmed text of at most `MAX_TEMPLATE_CHARS` characters, else null. */
export const cleanTail = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() && v.length <= MAX_TEMPLATE_CHARS ? v.trim() : null;

/** The next free "Chord N" label. */
export function autoChordName(chords: readonly ShelfChord[]): string {
  const names = new Set(chords.map((c) => c.name));
  let n = chords.length + 1;
  while (names.has(`Chord ${n}`)) {
    n++;
  }
  return `Chord ${n}`;
}

/** `shelf.next` raised past every id in use (the counter never reuses an id). */
export function nextChordId(chords: readonly ShelfChord[], want = 1): number {
  let n = Math.max(1, want);
  for (const c of chords) {
    const k = /^c(\d+)$/.exec(c.id);
    if (k && Number(k[1]) >= n) {
      n = Number(k[1]) + 1;
    }
  }
  return n;
}

const refuse = (s: ShelfState, reason: string): ShelfState => ({ ...s, refusal: { reason } });

/** Add a chord at the end of the shelf; refused (state + reason) at the caps. */
export function stashChord(s: ShelfState, input: StashInput): ShelfState {
  if (!input.pitches.length) {
    return refuse(s, 'A chord needs at least one note.');
  }
  if (input.pitches.length > MAX_CHORD_PITCHES) {
    return refuse(s, `A chord holds at most ${MAX_CHORD_PITCHES} notes.`);
  }
  if (s.chords.length >= MAX_CHORDS) {
    return refuse(s, `The shelf is full (${MAX_CHORDS} chords).`);
  }
  if (input.source && input.source.subset.pitches.length > MAX_SOURCE_PITCHES) {
    return refuse(s, `A source subset holds at most ${MAX_SOURCE_PITCHES} pitches.`);
  }
  // the same sanitizing as load, so what a session holds is what a reload gives back
  const pitches = input.pitches.map(sanitizePitch);
  if (pitches.some((p) => p === null)) {
    return refuse(s, 'A chord note is not a usable pitch.');
  }
  const src = input.source ? normalizeSource(cloneSource(input.source)) : null;
  const template =
    input.template !== null && input.template.length <= MAX_TEMPLATE_CHARS ? input.template : null;
  const id = `c${s.next}`;
  const description = cleanDescription(input.description);
  const chord: ShelfChord = {
    id,
    name: (input.name && cleanName(input.name)) || autoChordName(s.chords),
    pitches: pitches as Note[],
    template,
    rootDeg: input.rootDeg,
    pattern: (input.pattern && canonicalPattern(input.pattern)) || null,
    tail: cleanTail(input.tail),
    ...(description ? { description } : {}),
    tol: input.tol,
    date: input.date,
    refHz: input.refHz,
    frame: input.frame,
    parent: input.parent,
    source: src,
  };
  return { ...s, chords: [...s.chords, chord], next: s.next + 1, lastStashed: id, refusal: null };
}

export type ShelfAction =
  | { type: 'shelf/rename'; id: string; name: string }
  /** M5: set a chord's description; empty text removes it. */
  | { type: 'shelf/describe'; id: string; description: string }
  | { type: 'shelf/move'; id: string; to: number }
  | { type: 'shelf/delete'; id: string }
  /** Plain: select only this slot (the only selected one again clears). Additive: toggle it in the selection. */
  | { type: 'shelf/select'; id: string; additive?: boolean }
  | { type: 'shelf/selectAll' }
  | { type: 'shelf/selectNone' }
  /** Delete every chord (selection cleared; `next` is kept so ids are never reused; lineage links dangle as designed). */
  | { type: 'shelf/clear' }
  /** Another window saved the shelf: take its chords (selection and sketch are kept where they still apply). */
  | { type: 'shelf/sync'; shelf: ShelfState }
  | {
      type: 'sketch/set';
      patch: Partial<Pick<Sketch, 'template' | 'rootDeg' | 'exact' | 'positional'>>;
    }
  /** Arm a positional chord (M9): the sketch uses the pattern at the root degree; the ratio template is left as it is. */
  | { type: 'sketch/armPositional'; pattern: string; rootDeg?: number; shape?: Note[] | null }
  /** Arm a template from a chord chip or a shelf chord with its shape; the root degree is left as it is unless given. */
  | { type: 'sketch/arm'; template: string; rootDeg?: number; shape?: Note[] | null }
  | { type: 'sketch/disarm' };

/** Actions of the pure slice (stash and reload need the tabs and library and are in labState.ts). */
export function shelfReduce(s: ShelfState, a: ShelfAction): ShelfState {
  switch (a.type) {
    case 'shelf/rename': {
      const name = cleanName(a.name);
      if (!name || !s.chords.some((c) => c.id === a.id && c.name !== name)) {
        return s;
      }
      return {
        ...s,
        chords: s.chords.map((c) => (c.id === a.id ? { ...c, name } : c)),
        refusal: null,
      };
    }
    case 'shelf/describe': {
      const description = cleanDescription(a.description);
      const cur = s.chords.find((c) => c.id === a.id);
      if (!cur || cur.description === description) {
        return s;
      }
      const next: ShelfChord = { ...cur };
      if (description) {
        next.description = description;
      } else {
        delete next.description;
      }
      return { ...s, chords: s.chords.map((c) => (c === cur ? next : c)), refusal: null };
    }
    case 'shelf/move': {
      const from = s.chords.findIndex((c) => c.id === a.id);
      if (from < 0 || !Number.isInteger(a.to)) {
        return s;
      }
      const to = Math.min(Math.max(a.to, 0), s.chords.length - 1);
      if (to === from) {
        return s;
      }
      const chords = s.chords.slice();
      const [c] = chords.splice(from, 1);
      chords.splice(to, 0, c);
      return { ...s, chords, refusal: null };
    }
    case 'shelf/delete': {
      if (!s.chords.some((c) => c.id === a.id)) {
        return s;
      }
      // lineage keeps pointing at the deleted id (ids are never reused); the UI shows an unknown parent as gone
      return {
        ...s,
        chords: s.chords.filter((c) => c.id !== a.id),
        selected: s.selected.filter((x) => x !== a.id),
        lastStashed: s.lastStashed === a.id ? null : s.lastStashed,
        lastReload: s.lastReload?.id === a.id ? null : s.lastReload,
        refusal: null,
      };
    }
    case 'shelf/select': {
      if (!s.chords.some((c) => c.id === a.id)) {
        return s;
      }
      const on = s.selected.includes(a.id);
      const selected = a.additive
        ? on
          ? s.selected.filter((x) => x !== a.id)
          : [...s.selected, a.id]
        : on && s.selected.length === 1
          ? []
          : [a.id];
      return { ...s, selected };
    }
    case 'shelf/selectAll':
      return s.selected.length === s.chords.length &&
        s.chords.every((c, i) => s.selected[i] === c.id)
        ? s
        : { ...s, selected: s.chords.map((c) => c.id) };
    case 'shelf/selectNone':
      return s.selected.length ? { ...s, selected: [] } : s;
    case 'shelf/clear':
      return s.chords.length
        ? { ...s, chords: [], selected: [], lastStashed: null, lastReload: null, refusal: null }
        : s;
    case 'shelf/sync': {
      const have = new Set(a.shelf.chords.map((c) => c.id));
      return {
        ...s,
        chords: a.shelf.chords,
        next: Math.max(s.next, a.shelf.next),
        selected: s.selected.filter((x) => have.has(x)),
        lastStashed: s.lastStashed && have.has(s.lastStashed) ? s.lastStashed : null,
        lastReload: s.lastReload && have.has(s.lastReload.id) ? s.lastReload : null,
        refusal: null,
      };
    }
    case 'sketch/set': {
      const sk = s.sketch;
      const template = a.patch.template === undefined ? sk.template : a.patch.template;
      const rootDeg =
        a.patch.rootDeg === undefined
          ? sk.rootDeg
          : Number.isInteger(a.patch.rootDeg) && a.patch.rootDeg >= 0
            ? a.patch.rootDeg
            : sk.rootDeg;
      // choosing a template by hand is no longer "armed from a chip"
      const changed = a.patch.template !== undefined && a.patch.template !== sk.template;
      const armed = changed ? false : sk.armed;
      const shape = changed ? null : sk.shape;
      const exact = a.patch.exact === undefined ? sk.exact : a.patch.exact;
      // choosing a ratio template by hand leaves positional mode; setting a pattern makes it positional (and not armed)
      const positional =
        a.patch.positional !== undefined
          ? a.patch.positional && canonicalPattern(a.patch.positional.pattern)
            ? { pattern: canonicalPattern(a.patch.positional.pattern) as string }
            : null
          : changed
            ? null
            : sk.positional;
      const posChanged = !samePositional(positional, sk.positional);
      const armed2 = posChanged ? false : armed;
      const shape2 = posChanged ? null : shape;
      return template === sk.template &&
        rootDeg === sk.rootDeg &&
        armed2 === sk.armed &&
        exact === sk.exact &&
        shape2 === sk.shape &&
        !posChanged
        ? s
        : { ...s, sketch: { template, rootDeg, armed: armed2, shape: shape2, exact, positional } };
    }
    case 'sketch/arm': {
      const rootDeg =
        a.rootDeg !== undefined && Number.isInteger(a.rootDeg) && a.rootDeg >= 0
          ? a.rootDeg
          : s.sketch.rootDeg;
      const sk = s.sketch;
      const shape = a.shape ?? null;
      return sk.positional === null &&
        sk.template === a.template &&
        sk.rootDeg === rootDeg &&
        sk.armed &&
        sameShape(sk.shape, shape)
        ? s
        : {
            ...s,
            sketch: { ...sk, template: a.template, rootDeg, armed: true, shape, positional: null },
          };
    }
    case 'sketch/armPositional': {
      const pattern = canonicalPattern(a.pattern);
      if (!pattern) {
        return s;
      }
      const sk = s.sketch;
      const rootDeg =
        a.rootDeg !== undefined && Number.isInteger(a.rootDeg) && a.rootDeg >= 0
          ? a.rootDeg
          : sk.rootDeg;
      const shape = a.shape ?? null;
      return sk.positional?.pattern === pattern &&
        sk.rootDeg === rootDeg &&
        sk.armed &&
        sameShape(sk.shape, shape)
        ? s
        : {
            ...s,
            sketch: { ...sk, rootDeg, armed: true, shape, positional: { pattern } },
          };
    }
    case 'sketch/disarm':
      return s.sketch.armed ? { ...s, sketch: { ...s.sketch, armed: false, shape: null } } : s;
  }
}

function parseStrictShelfPitch(raw: unknown): Note | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }
  const candidate = raw as { m?: unknown; c?: unknown };
  if (typeof candidate.c !== 'number' || !Number.isFinite(candidate.c)) {
    return null;
  }
  if (candidate.m === null || candidate.m === undefined) {
    return { m: null, c: candidate.c };
  }
  const monzo = parsePlainMonzo(candidate.m);
  return monzo ? { m: monzo, c: candidate.c } : null;
}

/**
 * Parses serialized `hrifa.harmonic-field-lab.chordshelf.v1` JSON defensively without ever throwing.
 * Entries with damaged or empty pitches, missing ids, or invalid monzos are skipped cleanly.
 */
export function parseChordShelfJson(raw: string | null): ShelfChord[] {
  if (!raw) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return [];
  }
  const envelope = parsed as { version?: unknown; chords?: unknown };
  if (envelope.version !== 1 || !Array.isArray(envelope.chords)) {
    return [];
  }
  const chords: ShelfChord[] = [];
  for (const entry of envelope.chords) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      continue;
    }
    if (chords.length >= MAX_CHORDS) {
      break;
    }
    const e = entry as Record<string, unknown>;
    if (typeof e.id !== 'string' || !e.id.trim()) {
      continue;
    }
    if (
      !Array.isArray(e.pitches) ||
      e.pitches.length === 0 ||
      e.pitches.length > MAX_CHORD_PITCHES
    ) {
      continue;
    }
    const pitches: Note[] = [];
    let validPitches = true;
    for (const p of e.pitches) {
      const parsedPitch = parseStrictShelfPitch(p);
      if (!parsedPitch) {
        validPitches = false;
        break;
      }
      pitches.push(parsedPitch);
    }
    if (!validPitches) {
      continue;
    }
    const num = (v: unknown, fallback: number, lo: number, hi: number, strictPositive = false) =>
      typeof v === 'number' && Number.isFinite(v) && (strictPositive ? v > lo : v >= lo) && v <= hi
        ? v
        : fallback;
    const description = cleanDescription(e.description);
    chords.push({
      id: e.id,
      name: (typeof e.name === 'string' && cleanName(e.name)) || 'Lab chord',
      pitches,
      template:
        typeof e.template === 'string' && e.template.length <= MAX_TEMPLATE_CHARS
          ? e.template
          : null,
      rootDeg:
        typeof e.rootDeg === 'number' &&
        Number.isInteger(e.rootDeg) &&
        e.rootDeg >= 0 &&
        e.rootDeg < 1e6
          ? e.rootDeg
          : null,
      pattern: typeof e.pattern === 'string' ? canonicalPattern(e.pattern) : null,
      tail: cleanTail(e.tail),
      ...(description ? { description } : {}),
      tol: num(e.tol, 18, 0, 1200),
      date: typeof e.date === 'string' ? e.date.slice(0, 40) : '',
      refHz: num(e.refHz, DEFAULT_REF_HZ, 0, 1e5, true),
      frame: e.frame === 'relative' ? 'relative' : 'parallel',
      parent: typeof e.parent === 'string' && /^c\d{1,9}$/.test(e.parent) ? e.parent : null,
      source: null,
    });
  }
  return chords;
}
