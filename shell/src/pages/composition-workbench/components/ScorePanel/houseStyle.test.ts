import { Element as VexElement, VexFlow } from 'vexflow/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SCORE_HOUSE_STYLE,
  SCORE_DYNAMIC_BODY_SP,
  SCORE_ENGRAVING_ROLE_TARGETS,
  SCORE_HOUSE_STYLE_OPTIONS,
  getScoreHouseTypography,
  isScoreHouseStyle,
  scoreDynamicFontSizePt,
  scoreFontSizePx,
} from './houseStyle';
import {
  HOUSE_MUSIC_UNICODE_RANGE,
  ensureHouseStyleLoaded,
  isHouseStyleLoaded,
  resetHouseStyleFontCacheForTest,
} from './houseStyleFonts';

interface RecordedFontFaceCall {
  readonly family: string;
  readonly source: string;
  readonly descriptors: FontFaceDescriptors | undefined;
}

describe('houseStyle contract', () => {
  it('validates ScoreHouseStyle values, default, and selector options', () => {
    expect(DEFAULT_SCORE_HOUSE_STYLE).toBe('serif');
    expect(SCORE_HOUSE_STYLE_OPTIONS).toEqual([
      { value: 'serif', label: 'Serif' },
      { value: 'sans', label: 'Sans' },
      { value: 'bravura', label: 'Bravura' },
    ]);
    expect(isScoreHouseStyle('serif')).toBe(true);
    expect(isScoreHouseStyle('sans')).toBe(true);
    expect(isScoreHouseStyle('bravura')).toBe(true);
    expect(isScoreHouseStyle('petaluma')).toBe(false);
    expect(isScoreHouseStyle(null)).toBe(false);
    expect(isScoreHouseStyle(123)).toBe(false);
  });

  it('exposes exact typography stacks, weights, italic tracking, and optical ratios', () => {
    const serif = getScoreHouseTypography('serif');
    expect(serif.musicFonts).toEqual(['HrifaMusicHouse', 'Bravura', 'IBM Plex Serif']);
    expect(serif.textFonts).toEqual(['IBM Plex Serif', 'HrifaMusicHouse', 'Bravura']);
    expect(serif.dynamicFontFamily).toBe('HrifaDynSerif');
    expect(serif.textFamilyCss).toBe("'IBM Plex Serif', Georgia, serif");
    expect(serif.textWeight).toBe(450);
    expect(serif.boldWeight).toBe(600);
    expect(serif.italicTrackingEm).toBe(0.06);

    const sans = getScoreHouseTypography('sans');
    expect(sans.musicFonts).toEqual(['HrifaMusicHouse', 'Bravura', 'Jost']);
    expect(sans.textFonts).toEqual(['Jost', 'HrifaMusicHouse', 'Bravura']);
    expect(sans.dynamicFontFamily).toBe('HrifaDynSans');
    expect(sans.textFamilyCss).toBe("'Jost', sans-serif");
    expect(sans.textWeight).toBe(400);
    expect(sans.boldWeight).toBe(600);
    expect(sans.italicTrackingEm).toBe(0);

    const bravura = getScoreHouseTypography('bravura');
    expect(bravura.musicFonts).toEqual(['Bravura', 'IBM Plex Sans']);
    expect(bravura.textFonts).toEqual(['IBM Plex Sans', 'Bravura']);
    expect(bravura.dynamicFontFamily).toBe('Bravura');
    expect(bravura.textFamilyCss).toBe('var(--mantine-font-family)');
    expect(bravura.textWeight).toBe(400);
    expect(bravura.boldWeight).toBe(600);
    expect(bravura.italicTrackingEm).toBe(0);
  });

  it('computes sp-calibrated Engraving text sizes and uniform 25.5pt dynamic scale', () => {
    expect(SCORE_DYNAMIC_BODY_SP).toBe(0.955);
    expect(scoreDynamicFontSizePt(10)).toBe(25.5);
    expect(scoreDynamicFontSizePt(8)).toBe(20.4);
    expect(scoreDynamicFontSizePt(0)).toBe(2.55);

    const exprSerif = scoreFontSizePx('expr', 'serif', 10);
    const exprSans = scoreFontSizePx('expr', 'sans', 10);
    const exprBravura = scoreFontSizePx('expr', 'bravura', 10);

    // Sans (`Jost`, xHeightRatio 0.46) must scale larger than Serif (`IBM Plex Serif`, 0.52)
    // to equalize the 0.94 sp optical x-height.
    expect(exprSerif).toBe(18.08);
    expect(exprSans).toBe(20.43);
    expect(exprBravura).toBe(18.22);
    expect(exprSans).toBeGreaterThan(exprSerif);

    // Cap-height role (`tempo`, 1.12 sp)
    expect(SCORE_ENGRAVING_ROLE_TARGETS.tempo).toEqual({ sp: 1.12, basis: 'cap' });
    expect(scoreFontSizePx('tempo', 'serif', 10)).toBe(16.05);
    expect(scoreFontSizePx('tempo', 'sans', 10)).toBe(16);
    expect(scoreFontSizePx('chordRoot', 'serif', 10)).toBe(20.34);
  });
});

describe('houseStyleFonts', () => {
  const hasGlobalDocument = typeof document !== 'undefined';
  const prevFontsDescriptor = hasGlobalDocument
    ? Object.getOwnPropertyDescriptor(document, 'fonts')
    : undefined;

  beforeEach(() => {
    resetHouseStyleFontCacheForTest();
  });

  afterEach(() => {
    if (hasGlobalDocument) {
      if (prevFontsDescriptor) {
        Object.defineProperty(document, 'fonts', prevFontsDescriptor);
      } else {
        delete (document as { fonts?: unknown }).fonts;
      }
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetHouseStyleFontCacheForTest();
  });

  function installMockBrowserFonts(shouldRejectFile?: string) {
    const calls: RecordedFontFaceCall[] = [];
    const addedFaces: unknown[] = [];

    class MockFontFace {
      readonly family: string;
      readonly source: string;
      readonly descriptors: FontFaceDescriptors | undefined;
      status = 'unloaded';

      constructor(family: string, source: string, descriptors?: FontFaceDescriptors) {
        this.family = family;
        this.source = source;
        this.descriptors = descriptors;
        calls.push({ family, source, descriptors });
      }

      async load() {
        if (shouldRejectFile && this.source.includes(shouldRejectFile)) {
          throw new Error(`Simulated load failure for ${shouldRejectFile}`);
        }
        this.status = 'loaded';
        return this;
      }
    }

    const fakeFonts = {
      [Symbol.iterator]: function* () {
        yield* addedFaces;
      },
      add: (face: unknown) => {
        addedFaces.push(face);
      },
      ready: Promise.resolve(),
    };

    vi.stubGlobal('FontFace', MockFontFace);
    if (hasGlobalDocument) {
      Object.defineProperty(document, 'fonts', { value: fakeFonts, configurable: true });
    } else {
      vi.stubGlobal('document', { fonts: fakeFonts });
    }
    return { calls, addedFaces };
  }

  it('acts as a safe no-op in jsdom/Node when FontFace is unavailable', async () => {
    expect(isHouseStyleLoaded('serif')).toBe(true);
    expect(isHouseStyleLoaded('sans')).toBe(true);
    expect(isHouseStyleLoaded('bravura')).toBe(true);
    await expect(ensureHouseStyleLoaded('serif')).resolves.toBeUndefined();
    expect(VexFlow.getFonts()).toEqual(['HrifaMusicHouse', 'Bravura', 'IBM Plex Serif']);
  });

  it('loads Bravura + serif faces with unicodeRange overlay, clears cache, and deduplicates across switches', async () => {
    const { calls, addedFaces } = installMockBrowserFonts();
    const clearSpy = vi.spyOn(VexElement, 'clearTextMeasurementCache');

    expect(isHouseStyleLoaded('serif')).toBe(false);
    await ensureHouseStyleLoaded('serif');
    expect(isHouseStyleLoaded('serif')).toBe(true);
    expect(clearSpy).toHaveBeenCalledTimes(2);

    // Bravura + 5 serif faces = 6 FontFace loads
    expect(calls).toHaveLength(6);
    expect(addedFaces).toHaveLength(6);

    const musicOverlay = calls.find((c) => c.family === 'HrifaMusicHouse');
    expect(musicOverlay?.source).toContain("fonts/BravuraHouseGlyphs.woff') format('woff')");
    expect(musicOverlay?.descriptors).toEqual({
      style: 'normal',
      weight: '400',
      unicodeRange: HOUSE_MUSIC_UNICODE_RANGE,
    });
    expect(HOUSE_MUSIC_UNICODE_RANGE).toBe('U+E0A2-E0A4, U+E240-E249');

    const dynSerif = calls.find((c) => c.family === 'HrifaDynSerif');
    expect(dynSerif?.source).toContain("fonts/BravuraHouseDynSerif.woff') format('woff')");

    const plexFaces = calls.filter((c) => c.family === 'IBM Plex Serif');
    expect(plexFaces).toHaveLength(3);
    expect(plexFaces.map((c) => [c.descriptors?.style, c.descriptors?.weight])).toEqual([
      ['normal', '450'],
      ['italic', '450'],
      ['normal', '600'],
    ]);
    expect(plexFaces.every((c) => c.source.includes("format('woff2')"))).toBe(true);

    // Switch to 'sans': Bravura and HrifaMusicHouse are deduplicated, only 4 new faces load.
    expect(isHouseStyleLoaded('sans')).toBe(false);
    await ensureHouseStyleLoaded('sans');
    expect(isHouseStyleLoaded('sans')).toBe(true);
    expect(calls).toHaveLength(10);
    expect(clearSpy).toHaveBeenCalledTimes(3);

    const sansNewCalls = calls.slice(6);
    expect(sansNewCalls.map((c) => c.family)).toEqual(['HrifaDynSans', 'Jost', 'Jost', 'Jost']);
    expect(sansNewCalls[0].source).toContain("fonts/BravuraHouseDynSans.woff') format('woff')");
    const sansTextDescriptors = sansNewCalls
      .slice(1)
      .map((c) => [c.descriptors?.style, c.descriptors?.weight]);
    expect(sansTextDescriptors).toEqual([
      ['normal', '400'],
      ['italic', '400'],
      ['normal', '600'],
    ]);

    // Switch back to 'serif': zero additional loads, VexFlow stacks updated cleanly.
    await ensureHouseStyleLoaded('serif');
    expect(calls).toHaveLength(10);
    expect(clearSpy).toHaveBeenCalledTimes(3);
    expect(VexFlow.getFonts()).toEqual(['HrifaMusicHouse', 'Bravura', 'IBM Plex Serif']);
    expect(VexFlow.getTextFonts()).toEqual(['IBM Plex Serif', 'HrifaMusicHouse', 'Bravura']);
  });

  it('loads zero House Style overlay faces for bravura style', async () => {
    const { calls } = installMockBrowserFonts();
    await ensureHouseStyleLoaded('bravura');
    expect(isHouseStyleLoaded('bravura')).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].family).toBe('Bravura');
    expect(calls[0].source).toContain('fonts/Bravura.woff2');
    expect(VexFlow.getFonts()).toEqual(['Bravura', 'IBM Plex Sans']);
    expect(VexFlow.getTextFonts()).toEqual(['IBM Plex Sans', 'Bravura']);
  });

  it('swallows per-face load failures gracefully without hanging', async () => {
    installMockBrowserFonts('BravuraHouseDynSerif.woff');
    await expect(ensureHouseStyleLoaded('serif')).resolves.toBeUndefined();
    expect(isHouseStyleLoaded('serif')).toBe(true);
  });
});
