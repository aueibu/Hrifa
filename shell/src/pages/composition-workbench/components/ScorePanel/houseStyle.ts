export type ScoreHouseStyle = 'serif' | 'sans' | 'bravura';

export const DEFAULT_SCORE_HOUSE_STYLE: ScoreHouseStyle = 'serif';

export const SCORE_HOUSE_STYLE_OPTIONS: readonly {
  readonly value: ScoreHouseStyle;
  readonly label: string;
}[] = [
  { value: 'serif', label: 'Serif' },
  { value: 'sans', label: 'Sans' },
  { value: 'bravura', label: 'Bravura' },
];

export function isScoreHouseStyle(value: unknown): value is ScoreHouseStyle {
  return value === 'serif' || value === 'sans' || value === 'bravura';
}

export type ScoreTextRole =
  | 'expr'
  | 'tempo'
  | 'lyric'
  | 'technique'
  | 'instrument'
  | 'barNum'
  | 'rehearsal'
  | 'chordRoot'
  | 'chordQual'
  | 'chordExt';

export interface ScoreTextRoleTarget {
  readonly sp: number;
  readonly basis: 'x' | 'cap';
}

export const SCORE_ENGRAVING_ROLE_TARGETS: Readonly<Record<ScoreTextRole, ScoreTextRoleTarget>> = {
  expr: { sp: 0.94, basis: 'x' },
  tempo: { sp: 1.12, basis: 'cap' },
  lyric: { sp: 0.9, basis: 'x' },
  technique: { sp: 0.88, basis: 'x' },
  instrument: { sp: 0.86, basis: 'x' },
  barNum: { sp: 0.72, basis: 'cap' },
  rehearsal: { sp: 1.44, basis: 'cap' },
  chordRoot: { sp: 1.42, basis: 'cap' },
  chordQual: { sp: 0.76, basis: 'x' },
  chordExt: { sp: 0.64, basis: 'cap' },
};

/** Body height target in staff spaces (`281/1000 UPM` at `25.5pt` = `34px` on `staffSpacePx = 10`). */
export const SCORE_DYNAMIC_BODY_SP = 0.955;

export interface ScoreHouseTypography {
  readonly style: ScoreHouseStyle;
  readonly musicFonts: readonly string[];
  readonly textFonts: readonly string[];
  readonly dynamicFontFamily: 'HrifaDynSerif' | 'HrifaDynSans' | 'Bravura';
  readonly textFamilyCss: string;
  readonly textWeight: number;
  readonly boldWeight: number;
  readonly italicTrackingEm: number;
  readonly xHeightRatio: number;
  readonly capHeightRatio: number;
}

const SCORE_HOUSE_TYPOGRAPHY: Readonly<Record<ScoreHouseStyle, ScoreHouseTypography>> = {
  serif: {
    style: 'serif',
    musicFonts: ['HrifaMusicHouse', 'Bravura', 'IBM Plex Serif'],
    textFonts: ['IBM Plex Serif', 'HrifaMusicHouse', 'Bravura'],
    dynamicFontFamily: 'HrifaDynSerif',
    textFamilyCss: "'IBM Plex Serif', Georgia, serif",
    textWeight: 450,
    boldWeight: 600,
    italicTrackingEm: 0.06,
    xHeightRatio: 0.52,
    capHeightRatio: 0.698,
  },
  sans: {
    style: 'sans',
    musicFonts: ['HrifaMusicHouse', 'Bravura', 'Jost'],
    textFonts: ['Jost', 'HrifaMusicHouse', 'Bravura'],
    dynamicFontFamily: 'HrifaDynSans',
    textFamilyCss: "'Jost', sans-serif",
    textWeight: 400,
    boldWeight: 600,
    italicTrackingEm: 0,
    xHeightRatio: 0.46,
    capHeightRatio: 0.7,
  },
  bravura: {
    style: 'bravura',
    musicFonts: ['Bravura', 'IBM Plex Sans'],
    textFonts: ['IBM Plex Sans', 'Bravura'],
    dynamicFontFamily: 'Bravura',
    textFamilyCss: 'var(--mantine-font-family)',
    textWeight: 400,
    boldWeight: 600,
    italicTrackingEm: 0,
    xHeightRatio: 0.516,
    capHeightRatio: 0.698,
  },
};

/** Returns the font stacks, weights, tracking, and optical ratios for a `ScoreHouseStyle`. */
export function getScoreHouseTypography(style: ScoreHouseStyle): ScoreHouseTypography {
  return SCORE_HOUSE_TYPOGRAPHY[style];
}

/**
 * Computes the optical pixel font size for `role` under `style` calibrated to `staffSpacePx`
 * so x-height and cap-height match Engraving proportions across Serif, Sans, and Bravura.
 */
export function scoreFontSizePx(
  role: ScoreTextRole,
  style: ScoreHouseStyle,
  staffSpacePx: number
): number {
  const target = SCORE_ENGRAVING_ROLE_TARGETS[role];
  const typography = getScoreHouseTypography(style);
  const ratio = target.basis === 'x' ? typography.xHeightRatio : typography.capHeightRatio;
  return Math.round(((target.sp * Math.max(1, staffSpacePx)) / ratio) * 100) / 100;
}

/** Returns the dynamic glyph font size in points (`25.5pt` at `staffSpacePx = 10`). */
export function scoreDynamicFontSizePt(staffSpacePx: number): number {
  return Math.round(Math.max(1, staffSpacePx) * 2.55 * 100) / 100;
}
