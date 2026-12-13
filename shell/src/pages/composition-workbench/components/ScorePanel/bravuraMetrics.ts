import { Element as VexElement, VexFlow } from 'vexflow/core';
import type { DynamicMark } from '../../../../lib/notation';
import {
  DEFAULT_SCORE_HOUSE_STYLE,
  getScoreHouseTypography,
  type ScoreHouseStyle,
} from './houseStyle';

/**
 * SMuFL / MuseScore engraving proportions expressed in staff spaces (`sp`).
 */
export const BRAVURA_ENGRAVING_DEFAULTS = {
  staffLineThickness: 0.13,
  stemThickness: 0.12,
  beamThickness: 0.5,
  ledgerLineExtension: 0.4,
  barlineThickness: 0.16,
  accidentalPadding: 0.25,
  accidentalColumnGap: 0.22,
} as const;

/**
 * Bravura SMuFL code points for standard musical dynamic markings.
 */
export const SMUFL_DYNAMIC_GLYPHS: Readonly<Record<DynamicMark, string>> = {
  ppp: '\uE52A',
  pp: '\uE52B',
  p: '\uE520',
  mp: '\uE52C',
  mf: '\uE52D',
  f: '\uE522',
  ff: '\uE52F',
  fff: '\uE530',
};

/**
 * Glyph bounding box in staff spaces (`sp`) relative to the glyph origin (staff line/space).
 * `upper` is extent above origin (+up), `lower` is extent below origin (+down).
 */
export interface GlyphBBox {
  readonly width: number;
  readonly upper: number;
  readonly lower: number;
}

const DEFAULT_ACCIDENTAL_BBOX: GlyphBBox = {
  width: 1.05,
  upper: 1.75,
  lower: 1.75,
};

const VERTICAL_CLEARANCE_SP = 0.15;

/**
 * SMuFL glyph bounding boxes (in staff spaces `sp`) for standard accidentals (`\uE260`–`\uE264`)
 * and Spartan + Athenian Sagittal accidentals (`\uE300`–`\uE34D`), modeled after Bravura metadata.
 */
export const SAGITTAL_GLYPH_BBOXES: Readonly<Record<string, GlyphBBox>> = {
  // Standard SMuFL accidentals (U+E260..U+E264)
  '\uE260': { width: 0.9, upper: 1.75, lower: 0.7 }, // flat
  '\uE261': { width: 0.67, upper: 1.35, lower: 1.35 }, // natural
  '\uE262': { width: 1.0, upper: 1.4, lower: 1.4 }, // sharp
  '\uE263': { width: 1.0, upper: 0.5, lower: 0.5 }, // double sharp
  '\uE264': { width: 1.62, upper: 1.75, lower: 0.7 }, // double flat

  // Spartan Sagittal single-shaft arrows (U+E300..U+E30F)
  '\uE300': { width: 0.68, upper: 1.75, lower: 1.0 },
  '\uE301': { width: 0.68, upper: 1.0, lower: 1.75 },
  '\uE302': { width: 0.78, upper: 1.8, lower: 1.05 },
  '\uE303': { width: 0.78, upper: 1.05, lower: 1.8 },
  '\uE304': { width: 0.92, upper: 1.8, lower: 1.05 },
  '\uE305': { width: 0.92, upper: 1.05, lower: 1.8 },
  '\uE306': { width: 0.98, upper: 1.8, lower: 1.15 },
  '\uE307': { width: 0.98, upper: 1.15, lower: 1.8 },
  '\uE308': { width: 1.02, upper: 1.8, lower: 1.15 },
  '\uE309': { width: 1.02, upper: 1.15, lower: 1.8 },
  '\uE30A': { width: 1.04, upper: 1.8, lower: 1.2 },
  '\uE30B': { width: 1.04, upper: 1.2, lower: 1.8 },
  '\uE30C': { width: 1.08, upper: 1.8, lower: 1.2 },
  '\uE30D': { width: 1.08, upper: 1.2, lower: 1.8 },
  '\uE30E': { width: 1.1, upper: 1.8, lower: 1.2 },
  '\uE30F': { width: 1.1, upper: 1.2, lower: 1.8 },

  // Spartan Sagittal sharp/flat minus-comma (U+E310..U+E319)
  '\uE310': { width: 1.12, upper: 1.7, lower: 1.7 },
  '\uE311': { width: 1.12, upper: 1.7, lower: 1.7 },
  '\uE312': { width: 1.1, upper: 1.7, lower: 1.7 },
  '\uE313': { width: 1.1, upper: 1.7, lower: 1.7 },
  '\uE314': { width: 1.08, upper: 1.7, lower: 1.7 },
  '\uE315': { width: 1.08, upper: 1.7, lower: 1.7 },
  '\uE316': { width: 1.06, upper: 1.65, lower: 1.65 },
  '\uE317': { width: 1.06, upper: 1.65, lower: 1.65 },
  '\uE318': { width: 1.04, upper: 1.5, lower: 1.5 }, // Sagittal sharp
  '\uE319': { width: 1.04, upper: 1.5, lower: 1.5 }, // Sagittal flat

  // Spartan Sagittal sharp/flat plus-comma & double accidentals (U+E31A..U+E33F)
  '\uE31A': { width: 1.08, upper: 1.65, lower: 1.65 },
  '\uE31B': { width: 1.08, upper: 1.65, lower: 1.65 },
  '\uE31C': { width: 1.12, upper: 1.75, lower: 1.75 },
  '\uE31D': { width: 1.12, upper: 1.75, lower: 1.75 },
  '\uE31E': { width: 1.14, upper: 1.8, lower: 1.8 },
  '\uE31F': { width: 1.14, upper: 1.8, lower: 1.8 },
  '\uE320': { width: 1.18, upper: 1.85, lower: 1.85 },
  '\uE321': { width: 1.18, upper: 1.85, lower: 1.85 },
  '\uE322': { width: 1.22, upper: 1.85, lower: 1.85 },
  '\uE323': { width: 1.22, upper: 1.85, lower: 1.85 },
  '\uE324': { width: 1.24, upper: 1.85, lower: 1.85 },
  '\uE325': { width: 1.24, upper: 1.85, lower: 1.85 },
  '\uE326': { width: 1.26, upper: 1.85, lower: 1.85 },
  '\uE327': { width: 1.26, upper: 1.85, lower: 1.85 },
  '\uE328': { width: 1.28, upper: 1.85, lower: 1.85 },
  '\uE329': { width: 1.28, upper: 1.85, lower: 1.85 },
  '\uE32A': { width: 1.3, upper: 1.85, lower: 1.85 },
  '\uE32B': { width: 1.3, upper: 1.85, lower: 1.85 },
  '\uE32C': { width: 1.32, upper: 1.85, lower: 1.85 },
  '\uE32D': { width: 1.32, upper: 1.85, lower: 1.85 },
  '\uE32E': { width: 1.34, upper: 1.85, lower: 1.85 },
  '\uE32F': { width: 1.34, upper: 1.85, lower: 1.85 },
  '\uE330': { width: 1.36, upper: 1.85, lower: 1.85 },
  '\uE331': { width: 1.36, upper: 1.85, lower: 1.85 },
  '\uE332': { width: 1.38, upper: 1.85, lower: 1.85 },
  '\uE333': { width: 1.38, upper: 1.85, lower: 1.85 },
  '\uE334': { width: 1.4, upper: 1.85, lower: 1.85 },
  '\uE335': { width: 1.4, upper: 1.85, lower: 1.85 },
  '\uE336': { width: 1.4, upper: 1.85, lower: 1.85 },
  '\uE337': { width: 1.4, upper: 1.85, lower: 1.85 },
  '\uE338': { width: 1.42, upper: 1.85, lower: 1.85 },
  '\uE339': { width: 1.42, upper: 1.85, lower: 1.85 },
  '\uE33A': { width: 1.42, upper: 1.85, lower: 1.85 },
  '\uE33B': { width: 1.42, upper: 1.85, lower: 1.85 },
  '\uE33C': { width: 1.44, upper: 1.85, lower: 1.85 },
  '\uE33D': { width: 1.44, upper: 1.85, lower: 1.85 },
  '\uE33E': { width: 1.44, upper: 1.85, lower: 1.85 },
  '\uE33F': { width: 1.44, upper: 1.85, lower: 1.85 },

  // Athenian Sagittal glyphs (U+E340..U+E34D)
  '\uE340': { width: 0.85, upper: 1.75, lower: 1.1 },
  '\uE341': { width: 0.85, upper: 1.1, lower: 1.75 },
  '\uE342': { width: 0.9, upper: 1.75, lower: 1.1 },
  '\uE343': { width: 0.9, upper: 1.1, lower: 1.75 },
  '\uE344': { width: 0.96, upper: 1.8, lower: 1.15 },
  '\uE345': { width: 0.96, upper: 1.15, lower: 1.8 },
  '\uE346': { width: 1.02, upper: 1.8, lower: 1.2 },
  '\uE347': { width: 1.02, upper: 1.2, lower: 1.8 },
  '\uE348': { width: 1.06, upper: 1.8, lower: 1.2 },
  '\uE349': { width: 1.06, upper: 1.2, lower: 1.8 },
  '\uE34A': { width: 1.08, upper: 1.8, lower: 1.25 },
  '\uE34B': { width: 1.08, upper: 1.25, lower: 1.8 },
  '\uE34C': { width: 1.15, upper: 1.75, lower: 1.75 },
  '\uE34D': { width: 1.15, upper: 1.75, lower: 1.75 },
};

/** Returns the SMuFL bounding box (in staff spaces) for an accidental glyph. */
export function getAccidentalBBox(glyph: string): GlyphBBox {
  return SAGITTAL_GLYPH_BBOXES[glyph] ?? DEFAULT_ACCIDENTAL_BBOX;
}

export interface AccidentalPackInput {
  readonly id: string;
  readonly staffLine: number;
  readonly glyph: string;
}

export interface PackedAccidentalItem {
  readonly id: string;
  readonly staffLine: number;
  readonly glyph: string;
  readonly column: number;
  readonly xShiftPx: number;
  readonly widthPx: number;
}

export interface PackedAccidentalResult {
  readonly items: readonly PackedAccidentalItem[];
  readonly byId: ReadonlyMap<string, PackedAccidentalItem>;
  readonly totalWidthPx: number;
}

function intervalsOverlap(
  lineA: number,
  bboxA: GlyphBBox,
  lineB: number,
  bboxB: GlyphBBox
): boolean {
  const hiLine = lineA >= lineB ? lineA : lineB;
  const hiBox = lineA >= lineB ? bboxA : bboxB;
  const loLine = lineA >= lineB ? lineB : lineA;
  const loBox = lineA >= lineB ? bboxB : bboxA;
  return hiLine - hiBox.lower < loLine + loBox.upper + VERTICAL_CLEARANCE_SP;
}

/**
 * Packs chord/unison accidentals into collision-free right-to-left columns using SMuFL bboxes.
 * Column `0` sits closest to the notehead; higher columns shift further left (`xShiftPx`).
 */
export function packAccidentalColumns(
  items: readonly AccidentalPackInput[],
  staffSpacePx: number
): PackedAccidentalResult {
  if (items.length === 0) {
    return { items: [], byId: new Map(), totalWidthPx: 0 };
  }

  const sp = Math.max(1, staffSpacePx);
  const gapPx = BRAVURA_ENGRAVING_DEFAULTS.accidentalColumnGap * sp;
  const paddingPx = BRAVURA_ENGRAVING_DEFAULTS.accidentalPadding * sp;

  const sorted = items
    .map((item, originalIndex) => ({
      item,
      originalIndex,
      bbox: getAccidentalBBox(item.glyph),
    }))
    .sort((a, b) => b.item.staffLine - a.item.staffLine || a.originalIndex - b.originalIndex);

  const columns: {
    entries: { line: number; bbox: GlyphBBox }[];
    maxWidthPx: number;
  }[] = [];

  const assigned: {
    item: AccidentalPackInput;
    bbox: GlyphBBox;
    column: number;
    widthPx: number;
  }[] = [];

  for (const entry of sorted) {
    let targetCol = -1;
    for (let c = 0; c < columns.length; c += 1) {
      const collides = columns[c].entries.some((placed) =>
        intervalsOverlap(entry.item.staffLine, entry.bbox, placed.line, placed.bbox)
      );
      if (!collides) {
        targetCol = c;
        break;
      }
    }
    if (targetCol === -1) {
      targetCol = columns.length;
      columns.push({ entries: [], maxWidthPx: 0 });
    }
    const widthPx = entry.bbox.width * sp;
    columns[targetCol].entries.push({ line: entry.item.staffLine, bbox: entry.bbox });
    columns[targetCol].maxWidthPx = Math.max(columns[targetCol].maxWidthPx, widthPx);
    assigned.push({
      item: entry.item,
      bbox: entry.bbox,
      column: targetCol,
      widthPx,
    });
  }

  const columnOffsetsPx: number[] = [];
  let cursorPx = paddingPx;
  for (let c = 0; c < columns.length; c += 1) {
    columnOffsetsPx[c] = cursorPx;
    cursorPx += columns[c].maxWidthPx + (c + 1 < columns.length ? gapPx : 0);
  }

  const packedItems: PackedAccidentalItem[] = assigned.map((entry) => ({
    id: entry.item.id,
    staffLine: entry.item.staffLine,
    glyph: entry.item.glyph,
    column: entry.column,
    xShiftPx: columnOffsetsPx[entry.column],
    widthPx: entry.widthPx,
  }));

  const byId = new Map<string, PackedAccidentalItem>();
  for (const packed of packedItems) {
    byId.set(packed.id, packed);
  }

  return {
    items: packedItems,
    byId,
    totalWidthPx: cursorPx,
  };
}

let activeConfiguredStyle: ScoreHouseStyle | null = null;
let bravuraLoaded = false;
let bravuraLoadPromise: Promise<void> | null = null;

/**
 * Configures VexFlow's music/text font stacks for `style` only when the active style changes,
 * avoiding clearing `Metrics` on every render.
 */
export function configureVexFlowFonts(style: ScoreHouseStyle = DEFAULT_SCORE_HOUSE_STYLE): void {
  if (activeConfiguredStyle !== style) {
    const typography = getScoreHouseTypography(style);
    VexFlow.setFonts(...typography.musicFonts);
    VexFlow.setTextFonts(...typography.textFonts);
    activeConfiguredStyle = style;
  }
}

/** Resets cached Bravura/VexFlow font configuration state for unit tests. */
export function resetBravuraLoadedForTest(): void {
  activeConfiguredStyle = null;
  bravuraLoaded = false;
  bravuraLoadPromise = null;
}

/**
 * Returns `true` synchronously when Bravura is already loaded (or in jsdom/Node where browser
 * `FontFace` loading does not apply), avoiding redundant double-engraves on mount.
 */
export function isBravuraLoaded(): boolean {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) {
    return true;
  }
  if (bravuraLoaded) {
    return true;
  }
  for (const face of document.fonts) {
    if (face.family.replace(/['"]/g, '') === 'Bravura' && face.status === 'loaded') {
      bravuraLoaded = true;
      return true;
    }
  }
  return false;
}

/**
 * Configures VexFlow's music/text font stack (`Bravura`, `IBM Plex Sans`) and ensures
 * `/fonts/Bravura.woff2` is loaded in browser environments. Safe no-op in jsdom/Node.
 */
export function ensureBravuraLoaded(): Promise<void> {
  configureVexFlowFonts(activeConfiguredStyle ?? DEFAULT_SCORE_HOUSE_STYLE);

  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) {
    return Promise.resolve();
  }

  if (bravuraLoaded) {
    return Promise.resolve();
  }

  if (bravuraLoadPromise) {
    return bravuraLoadPromise;
  }

  bravuraLoadPromise = (async () => {
    try {
      for (const face of document.fonts) {
        if (face.family.replace(/['"]/g, '') === 'Bravura' && face.status === 'loaded') {
          bravuraLoaded = true;
          VexElement.clearTextMeasurementCache();
          return;
        }
      }
      const base = import.meta.env?.BASE_URL ?? '/';
      const fontUrl = `${base.endsWith('/') ? base : `${base}/`}fonts/Bravura.woff2`;
      const face = new FontFace('Bravura', `url('${fontUrl}') format('woff2')`, {
        style: 'normal',
        weight: '400',
      });
      const loaded = await face.load();
      document.fonts.add(loaded);
      await document.fonts.ready;
      bravuraLoaded = true;
      VexElement.clearTextMeasurementCache();
    } catch {
      // Fallback to CSS @font-face registration in src/theme/fonts.css if eager load fails.
      bravuraLoaded = true;
    }
  })();

  return bravuraLoadPromise;
}
