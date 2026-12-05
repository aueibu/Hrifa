import type { MantineColorsTuple } from '@mantine/core';
import {
  defaultMarkerHues,
  defaultMarkerRamp,
  hexToLinearRgb,
  linearContrast,
  type MarkerColorName,
  type MarkerHues,
  type MarkerRamp,
} from './markers';

export type ColorShade = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type PrimaryRampCurve = 'even' | 'soft' | 'dramatic';

export interface PrimaryRamp {
  core: string;
  contrast: number;
  curve: PrimaryRampCurve;
  endpointChroma: number;
}

export interface ThemeTokens {
  white: string;
  black: string;
  gray: MantineColorsTuple;
  dark: MantineColorsTuple;
  primary: MantineColorsTuple;
  primaryShade: { light: ColorShade; dark: ColorShade };
  primaryRamp: PrimaryRamp;
  markerHues: MarkerHues;
  markerRamp: MarkerRamp;
}

type StoredThemeTokens = Omit<ThemeTokens, 'primaryRamp' | 'markerHues' | 'markerRamp'> & {
  primaryRamp?: PrimaryRamp;
  markerHues?: MarkerHues;
  markerRamp?: MarkerRamp;
};

export const themeTokensStorageKey = 'shell.theme-tokens.v1';

/** Public neutral-scale labels, ordered lightest to darkest. */
export const neutralScaleSteps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900] as const;

export type StudioMarkHue =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'cyan'
  | 'blue'
  | 'violet'
  | 'pink';

export const STUDIO_MARK_HUES: readonly StudioMarkHue[] = [
  'red',
  'orange',
  'yellow',
  'green',
  'cyan',
  'blue',
  'violet',
  'pink',
];

/**
 * Single source of truth for studio domain marks (`--mark-<hue>`), tuned to sit on a uniform
 * contrast-balanced matte plane on Warm Graphite (dark) and Warm Alabaster (light) — replacing
 * Radix Step-11 pastel/neon marks while leaving `--rx-<hue>-<step>` intact for scientific tiles.
 */
export const STUDIO_MARKS: Record<'light' | 'dark', Record<StudioMarkHue, string>> = {
  light: {
    red: '#b03430',
    orange: '#ad4e18',
    yellow: '#8a6a12',
    green: '#21704d',
    cyan: '#176d7c',
    blue: '#2f5ea8',
    violet: '#6448a6',
    pink: '#9e3e6e',
  },
  dark: {
    red: '#ff8e8c',
    orange: '#ff9a4d',
    yellow: '#edd43b',
    green: '#42d484',
    cyan: '#2cd4e0',
    blue: '#7cb5ff',
    violet: '#bc9eff',
    pink: '#ff88c2',
  },
};

/**
 * High-chroma Bitwig-inspired 12-hue Piano Roll scale-degree fills in dark mode (`--roll-degree-*`).
 * Decoupled from `STUDIO_MARKS.dark` (which must clear 4.5:1 as small text on `#434241` panels) so
 * full-velocity note blocks stay vivid and jewel-like instead of chalky, while holding >= 5.5:1
 * against dark note labels (`tokens.black` `#181716`).
 */
export const ROLL_DEGREE_COLORS_DARK: Record<MarkerColorName, string> = {
  red: '#eb6870',
  pink: '#e660a6',
  grape: '#c573ce',
  violet: '#a386e0',
  indigo: '#858ae0',
  blue: '#5c9ee0',
  cyan: '#42bfc9',
  teal: '#38c494',
  green: '#6cc768',
  lime: '#b5d455',
  yellow: '#e0d455',
  orange: '#e88c4f',
};

/** High-contrast text paired with `--tint-<hue>-bg` (7:1+ in both schemes). */
export const STUDIO_TINT_TEXT: Record<'light' | 'dark', Record<StudioMarkHue, string>> = {
  light: {
    red: '#5e1412',
    orange: '#592308',
    yellow: '#473405',
    green: '#0d3b26',
    cyan: '#0c3942',
    blue: '#152e59',
    violet: '#301d5e',
    pink: '#541937',
  },
  dark: {
    red: '#ffd6d4',
    orange: '#ffe0c7',
    yellow: '#f7ecc4',
    green: '#cff2e0',
    cyan: '#d4f3f8',
    blue: '#dce8fc',
    violet: '#e8dffc',
    pink: '#fad9ea',
  },
};

export type TrackPaletteHue =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'lime'
  | 'green'
  | 'cyan'
  | 'blue'
  | 'violet'
  | 'pink'
  | 'brown'
  | 'slate';

export type TrackPaletteStep = 'deep' | 'studio' | 'soft';

export const TRACK_PALETTE_HUES: readonly TrackPaletteHue[] = [
  'red',
  'orange',
  'yellow',
  'lime',
  'green',
  'cyan',
  'blue',
  'violet',
  'pink',
  'brown',
  'slate',
];

export const TRACK_PALETTE_STEPS: readonly TrackPaletteStep[] = ['deep', 'studio', 'soft'];

/**
 * Radix-style 3-step matte track palette (11 hues including `brown` and `slate` neutrals × Deep /
 * Studio / Soft = 33 swatches + Neutral). `light.studio` aligns directly with `STUDIO_MARKS.light`
 * for the 8 core hues (`dark.studio` sits slightly deeper for solid filled tabs while `STUDIO_MARKS.dark`
 * is lifted for strokes/labels on `#434241`). Every swatch's `trackPaletteInk` holds WCAG >= 4.5:1.
 */
export const TRACK_PALETTE: Record<
  'light' | 'dark',
  Record<TrackPaletteStep, Record<TrackPaletteHue, string>>
> = {
  light: {
    deep: {
      red: '#8c2421',
      orange: '#8f3f12',
      yellow: '#6b510b',
      lime: '#496314',
      green: '#175438',
      cyan: '#10515c',
      blue: '#224682',
      violet: '#4b3382',
      pink: '#782b52',
      brown: '#5c3c28',
      slate: '#45474a',
    },
    studio: {
      red: '#b03430',
      orange: '#ad4e18',
      yellow: '#8a6a12',
      lime: '#56751b',
      green: '#21704d',
      cyan: '#176d7c',
      blue: '#2f5ea8',
      violet: '#6448a6',
      pink: '#9e3e6e',
      brown: '#754e34',
      slate: '#5c5e61',
    },
    soft: {
      red: '#e07a76',
      orange: '#e38f59',
      yellow: '#cfa93e',
      lime: '#98ba4e',
      green: '#58b388',
      cyan: '#4eb0c2',
      blue: '#729ee0',
      violet: '#ab94e3',
      pink: '#d47ca8',
      brown: '#bd9475',
      slate: '#a6a8ab',
    },
  },
  dark: {
    deep: {
      red: '#bf444a',
      orange: '#b5521d',
      yellow: '#947015',
      lime: '#597a1c',
      green: '#227a4d',
      cyan: '#1b7685',
      blue: '#3b6ab8',
      violet: '#7859c9',
      pink: '#b84280',
      brown: '#916345',
      slate: '#686c73',
    },
    studio: {
      red: '#e85b63',
      orange: '#f07c2e',
      yellow: '#e0b424',
      lime: '#94cc33',
      green: '#38c77a',
      cyan: '#2ec4d1',
      blue: '#5ca0f0',
      violet: '#a67cf0',
      pink: '#eb63ab',
      brown: '#c48554',
      slate: '#94989e',
    },
    soft: {
      red: '#f29499',
      orange: '#f5ad78',
      yellow: '#edd272',
      lime: '#bce077',
      green: '#7de0ad',
      cyan: '#78dce6',
      blue: '#96c2f5',
      violet: '#c6aaf7',
      pink: '#f299c7',
      brown: '#d9ab86',
      slate: '#bdbec2',
    },
  },
};

/**
 * Picks the higher-contrast ink (`#ffffff` vs `#161514`) using WCAG relative-luminance contrast so
 * all 66 track swatches (33 light + 33 dark) hold >= 4.5:1 AA contrast on clip headers and Mixer
 * footer tabs (never putting white text on bright orange or sky blue).
 */
export function trackPaletteInk(hex: string): string {
  const bg = hexToLinearRgb(hex);
  const lightRatio = linearContrast(hexToLinearRgb('#ffffff'), bg);
  const darkRatio = linearContrast(hexToLinearRgb('#161514'), bg);
  return lightRatio >= darkRatio ? '#ffffff' : '#161514';
}

/** Chosen shell neutral foundation, while retaining Mantine's stock role behavior. */
/*
 * One subtle warm-neutral family (Warm Alabaster light / Warm Graphite dark), lightest to darkest
 * in each ramp (3-5pt R-B spread, never manila-yellow or blue-obsidian):
 *   light  gray-0 page · 40% gray-0/white panel · white body/raised · gray-1 slot/header
 *          gray-2 well/inset · gray-3 seam/border · gray-4 control border · gray-5 subtle text
 *          gray-6 muted text · gray-7 neutral icons · black main text
 *   dark   dark-9 well (--seam mixes 55% black / dark-9) · dark-8 page · dark-7 panel · dark-6 slot
 *          dark-5 body/hover · dark-4 control border · dark-3 subtle text · dark-2 muted text
 *          dark-1 neutral icons · dark-0 main text
 */
export const defaultThemeTokens: ThemeTokens = {
  white: '#faf9f7',
  black: '#181716',
  // Warm Alabaster light ramp (subtle 3-5pt warmth matching Warm Graphite).
  gray: [
    '#ecebe8',
    '#e2e1dd',
    '#d4d2cd',
    '#b6b4ae',
    '#8a8882',
    '#686661',
    '#504e4a',
    '#3c3b38',
    '#292826',
    '#181716',
  ],
  // Bitwig Subtle Warm dark ramp (L=+19, R-B=+2: well #22 -> surface #31 -> panel #43 -> slot #52 -> body #5d).
  dark: [
    '#f6f5f4',
    '#dedddc',
    '#c5c4c3',
    '#b0b0ae',
    '#959493',
    '#5d5c5b',
    '#525150',
    '#434241',
    '#313130',
    '#222221',
  ],
  // Studio Petrol interactive UI accent: step 6 (#1f7080, Lc -83.4 / 5.69:1) for solid fills,
  // step 5 (#2c96a6) for crisp borders, focus rings, and tinted active chips (5.54:1 on --panel-slot).
  primary: [
    '#dff6fa',
    '#b6e6ee',
    '#89d1de',
    '#5db9ca',
    '#3da5b6',
    '#2c96a6',
    '#1f7080',
    '#195a67',
    '#13444e',
    '#0d2e35',
  ],
  // The same step in both schemes: white text holds 5.69:1 (APCA Lc -83.4) in both light and dark.
  primaryShade: { light: 6, dark: 6 },
  primaryRamp: {
    core: '#1f7080',
    contrast: 90,
    curve: 'even',
    endpointChroma: 100,
  },
  markerHues: defaultMarkerHues,
  markerRamp: defaultMarkerRamp,
};

function isPrimaryRamp(value: unknown): value is PrimaryRamp {
  return (
    typeof value === 'object' &&
    value !== null &&
    'core' in value &&
    typeof value.core === 'string' &&
    'contrast' in value &&
    typeof value.contrast === 'number' &&
    'curve' in value &&
    (value.curve === 'even' || value.curve === 'soft' || value.curve === 'dramatic') &&
    'endpointChroma' in value &&
    typeof value.endpointChroma === 'number'
  );
}

function isMarkerHues(value: unknown): value is MarkerHues {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.entries(defaultMarkerHues).every(
      ([name]) => name in value && typeof value[name as keyof typeof value] === 'number'
    )
  );
}

function isMarkerRamp(value: unknown): value is MarkerRamp {
  return (
    typeof value === 'object' &&
    value !== null &&
    'fraction' in value &&
    typeof value.fraction === 'number' &&
    'cap' in value &&
    typeof value.cap === 'number' &&
    (!('endBoost' in value) || typeof value.endBoost === 'number') &&
    'curve' in value &&
    (value.curve === 'even' || value.curve === 'soft' || value.curve === 'dramatic')
  );
}

export function isThemeTokens(value: unknown): value is StoredThemeTokens {
  const isColorShade = (shade: unknown): shade is ColorShade =>
    typeof shade === 'number' && Number.isInteger(shade) && shade >= 0 && shade <= 9;
  return (
    typeof value === 'object' &&
    value !== null &&
    'white' in value &&
    typeof value.white === 'string' &&
    'black' in value &&
    typeof value.black === 'string' &&
    'gray' in value &&
    Array.isArray(value.gray) &&
    value.gray.length === 10 &&
    value.gray.every((color) => typeof color === 'string') &&
    'dark' in value &&
    Array.isArray(value.dark) &&
    value.dark.length === 10 &&
    value.dark.every((color) => typeof color === 'string') &&
    'primary' in value &&
    Array.isArray(value.primary) &&
    value.primary.length === 10 &&
    value.primary.every((color) => typeof color === 'string') &&
    'primaryShade' in value &&
    typeof value.primaryShade === 'object' &&
    value.primaryShade !== null &&
    'light' in value.primaryShade &&
    isColorShade(value.primaryShade.light) &&
    'dark' in value.primaryShade &&
    isColorShade(value.primaryShade.dark) &&
    (!('primaryRamp' in value) || isPrimaryRamp(value.primaryRamp)) &&
    (!('markerHues' in value) || isMarkerHues(value.markerHues)) &&
    (!('markerRamp' in value) || isMarkerRamp(value.markerRamp))
  );
}

export function normalizeThemeTokens(tokens: StoredThemeTokens): ThemeTokens {
  return {
    ...tokens,
    primaryRamp: tokens.primaryRamp ?? {
      core: tokens.primary[6],
      contrast: 90,
      curve: 'even',
      endpointChroma: 100,
    },
    markerHues: tokens.markerHues ?? defaultMarkerHues,
    markerRamp: { ...defaultMarkerRamp, ...tokens.markerRamp },
  };
}

export function loadThemeTokens(): ThemeTokens {
  try {
    const saved = localStorage.getItem(themeTokensStorageKey);
    if (saved) {
      const parsed: unknown = JSON.parse(saved);
      if (isThemeTokens(parsed)) {
        return normalizeThemeTokens(parsed);
      }
    }
  } catch {
    // The source baseline remains available when storage is unavailable or malformed.
  }
  return defaultThemeTokens;
}
