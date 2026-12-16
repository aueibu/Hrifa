import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, rem } from '@mantine/core';
import {
  DENSITY_MODES,
  densityCanvasFont,
  densityFontPx,
  isDensityMode,
  TYPE_DENSITY_SCALES,
} from './density';
import { defaultThemeTokens } from './tokens';
import { theme } from './index';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));

describe('theme boundaries', () => {
  it('keeps unowned foundation values on Mantine defaults and owns compact scale', () => {
    expect(theme.shadows).toEqual(DEFAULT_THEME.shadows);
    expect(theme.breakpoints).toEqual(DEFAULT_THEME.breakpoints);
    expect(theme.defaultRadius).toBe('xs');
    expect(theme.spacing).toEqual({
      xs: rem(4),
      sm: rem(6),
      md: rem(8),
      lg: rem(12),
      xl: rem(16),
    });
    expect(theme.radius).toEqual({
      xs: rem(2),
      sm: rem(3),
      md: rem(4),
      lg: rem(6),
      xl: rem(8),
    });
  });

  it('keeps the approved neutral foundation as the source baseline', () => {
    expect(defaultThemeTokens).toEqual({
      white: '#faf9f7',
      black: '#181716',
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
      dark: [
        '#ecebea',
        '#dedddc',
        '#bfbebd',
        '#abaaa9',
        '#959493',
        '#4c4b4a',
        '#474645',
        '#31302f',
        '#232221',
        '#161514',
      ],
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
      primaryShade: { light: 6, dark: 6 },
      primaryRamp: {
        core: '#1f7080',
        contrast: 90,
        curve: 'even',
        endpointChroma: 100,
      },
      markerHues: {
        red: 25,
        orange: 52,
        yellow: 100,
        lime: 125,
        green: 150,
        teal: 178,
        cyan: 205,
        blue: 250,
        indigo: 275,
        violet: 300,
        grape: 325,
        pink: 350,
      },
      markerRamp: {
        fraction: 100,
        cap: 0.16,
        endBoost: 0,
        curve: 'even',
      },
    });
  });

  it('exposes the 3-tier typography density scales (daw, general, reader)', () => {
    expect(TYPE_DENSITY_SCALES.daw.page).toBe('0.9375rem');
    expect(TYPE_DENSITY_SCALES.daw.body).toBe('0.8125rem');
    expect(TYPE_DENSITY_SCALES.daw.control).toBe('0.8125rem');
    expect(TYPE_DENSITY_SCALES.daw.caption).toBe('0.75rem');
    expect(TYPE_DENSITY_SCALES.daw.rowHeight).toBe('1.375rem');
    expect(TYPE_DENSITY_SCALES.daw.stripHeight).toBe('1.625rem');
    expect(TYPE_DENSITY_SCALES.general.body).toBe('1rem');
    expect(TYPE_DENSITY_SCALES.reader.body).toBe('1.125rem');
    expect(TYPE_DENSITY_SCALES.reader.page).toBe('2rem');
  });

  it('resolves exact SVG pixel sizes and Canvas font strings from TYPE_DENSITY_SCALES', () => {
    expect(DENSITY_MODES).toEqual(['daw', 'general', 'reader']);
    expect(isDensityMode('daw')).toBe(true);
    expect(isDensityMode('general')).toBe(true);
    expect(isDensityMode('reader')).toBe(true);
    expect(isDensityMode('compact')).toBe(false);

    expect(densityFontPx('daw', 'page')).toBe(15);
    expect(densityFontPx('daw', 'body')).toBe(13);
    expect(densityFontPx('daw', 'control')).toBe(13);
    expect(densityFontPx('daw', 'caption')).toBe(12);
    expect(densityFontPx('general', 'page')).toBe(24);
    expect(densityFontPx('general', 'body')).toBe(16);
    expect(densityFontPx('general', 'caption')).toBe(12);
    expect(densityFontPx('reader', 'page')).toBe(32);
    expect(densityFontPx('reader', 'body')).toBe(18);
    expect(densityFontPx('reader', 'caption')).toBe(13);

    expect(densityCanvasFont('daw', 'caption')).toBe('400 12px "DM Mono", monospace');
    expect(densityCanvasFont('daw', 'body', 'sans', 500)).toBe(
      '500 13px "IBM Plex Sans", sans-serif'
    );
    expect(densityCanvasFont('general', 'secondary', 'mono')).toBe('400 14px "DM Mono", monospace');
  });

  it('keeps density.css in 1:1 parity with TYPE_DENSITY_SCALES', () => {
    const css = readFileSync(path.join(THIS_DIR, 'density.css'), 'utf8');
    const propMap = [
      ['page', '--type-page'],
      ['section', '--type-section'],
      ['sub', '--type-sub'],
      ['body', '--type-body'],
      ['control', '--type-control'],
      ['secondary', '--type-secondary'],
      ['caption', '--type-caption'],
      ['lineHeightBody', '--line-height-body'],
      ['rowHeight', '--density-row-height'],
      ['stripHeight', '--density-strip-height'],
      ['badgeHeight', '--density-badge-height'],
      ['cardPadY', '--density-card-pad-y'],
      ['cardPadX', '--density-card-pad-x'],
      ['gap', '--density-gap'],
    ] as const;

    for (const mode of DENSITY_MODES) {
      const blockRe = new RegExp(`\\[data-density='${mode}'\\]\\s*\\{([^}]+)\\}`);
      const match = css.match(blockRe);
      expect(match).not.toBeNull();
      const body = match![1];
      const scale = TYPE_DENSITY_SCALES[mode];
      for (const [key, cssVar] of propMap) {
        expect(body).toContain(`${cssVar}: ${scale[key]};`);
      }
    }
  });

  it('never sets font-size on :root or html in density.css or global.css (preserves 1rem = 16px)', () => {
    for (const file of ['density.css', 'global.css']) {
      const root = postcss.parse(readFileSync(path.join(THIS_DIR, file), 'utf8'));
      root.walkRules((rule) => {
        const targetsRoot = rule.selectors.some((sel) => {
          const s = sel.trim();
          if (s.includes(':not(:root)')) {
            return false;
          }
          return (
            s === ':root' ||
            s.startsWith(':root[') ||
            s === 'html' ||
            s.startsWith('html[') ||
            s.startsWith('[data-density')
          );
        });
        if (!targetsRoot) {
          return;
        }
        rule.walkDecls('font-size', (decl) => {
          throw new Error(
            `${file}: selector "${rule.selector}" sets font-size: ${decl.value} on :root/html, corrupting 1rem globally`
          );
        });
      });
    }
  });
});
