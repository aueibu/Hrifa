export type DensityMode = 'daw' | 'general' | 'reader';

export type TypeRole = 'page' | 'section' | 'sub' | 'body' | 'control' | 'secondary' | 'caption';

export const DENSITY_MODES: readonly DensityMode[] = ['daw', 'general', 'reader'] as const;

export function isDensityMode(value: unknown): value is DensityMode {
  return value === 'daw' || value === 'general' || value === 'reader';
}

export interface DensityScale {
  page: string;
  section: string;
  sub: string;
  body: string;
  control: string;
  secondary: string;
  caption: string;
  lineHeightBody: string;
  rowHeight: string;
  stripHeight: string;
  badgeHeight: string;
  cardPadY: string;
  cardPadX: string;
  gap: string;
}

/**
 * Single source of truth for the 3-tier semantic typography & density system shared across
 * Hrifa shell, Music Tools Hub, Hrifa Design Hub, Music-KB, and future Comma surfaces.
 * Mirrored in `density.css` under `[data-density="daw" | "general" | "reader"]`.
 *
 * `daw` mirrors the live Composition Workbench (`foundation.ts`, `semantic.ts`, `global.css`,
 * `src/ui/tokens.ts`): 15px page (`h1`), 13px primary (`md` — body, headings, every interactive
 * control), 12px micro (`sm` — secondary & caption floor), 1.3 line-height, 22px controls/rows,
 * 26px strips, 18px badges, 6×8px panel padding, 8px gap.
 */
export const TYPE_DENSITY_SCALES: Record<DensityMode, DensityScale> = {
  daw: {
    page: '0.9375rem',
    section: '0.8125rem',
    sub: '0.8125rem',
    body: '0.8125rem',
    control: '0.8125rem',
    secondary: '0.75rem',
    caption: '0.75rem',
    lineHeightBody: '1.3',
    rowHeight: '1.375rem',
    stripHeight: '1.625rem',
    badgeHeight: '1.125rem',
    cardPadY: '6px',
    cardPadX: '8px',
    gap: '8px',
  },
  general: {
    page: '1.5rem',
    section: '1.25rem',
    sub: '1.125rem',
    body: '1rem',
    control: '0.875rem',
    secondary: '0.875rem',
    caption: '0.75rem',
    lineHeightBody: '1.5',
    rowHeight: '2rem',
    stripHeight: '2.75rem',
    badgeHeight: '1.5rem',
    cardPadY: '16px',
    cardPadX: '18px',
    gap: '14px',
  },
  reader: {
    page: '2rem',
    section: '1.5rem',
    sub: '1.25rem',
    body: '1.125rem',
    control: '0.875rem',
    secondary: '0.875rem',
    caption: '0.8125rem',
    lineHeightBody: '1.65',
    rowHeight: '2rem',
    stripHeight: '2.75rem',
    badgeHeight: '1.5rem',
    cardPadY: '18px',
    cardPadX: '20px',
    gap: '16px',
  },
};

const CANVAS_FONT_FAMILIES = {
  sans: '"IBM Plex Sans", sans-serif',
  mono: '"DM Mono", monospace',
} as const;

/**
 * Resolves a semantic typography role in a declared density scale to an exact CSS pixel number
 * (defaulting to a 16px root) for SVG `<text fontSize={...}>` and JS geometry calculations.
 */
export function densityFontPx(density: DensityMode, role: TypeRole, rootPx = 16): number {
  const raw = TYPE_DENSITY_SCALES[density][role];
  if (raw.endsWith('rem')) {
    return Number.parseFloat(raw) * rootPx;
  }
  if (raw.endsWith('px')) {
    return Number.parseFloat(raw);
  }
  throw new Error(`Unsupported density font size unit for ${density}.${role}: ${raw}`);
}

/**
 * Builds a Canvas 2D `ctx.font` string from a declared density scale and semantic typography role
 * so canvas labels stay mechanically locked to `TYPE_DENSITY_SCALES`.
 */
export function densityCanvasFont(
  density: DensityMode,
  role: TypeRole,
  family: keyof typeof CANVAS_FONT_FAMILIES = 'mono',
  weight: 400 | 500 = 400,
  rootPx = 16
): string {
  const px = densityFontPx(density, role, rootPx);
  return `${weight} ${px}px ${CANVAS_FONT_FAMILIES[family]}`;
}
