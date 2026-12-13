import { Element as VexElement } from 'vexflow/core';
import {
  configureVexFlowFonts,
  ensureBravuraLoaded,
  isBravuraLoaded,
  resetBravuraLoadedForTest,
} from './bravuraMetrics';
import type { ScoreHouseStyle } from './houseStyle';

export const HOUSE_MUSIC_UNICODE_RANGE = 'U+E0A2-E0A4, U+E240-E249';

interface HouseFontFaceSpec {
  readonly family: string;
  readonly file: string;
  readonly format: 'woff' | 'woff2';
  readonly descriptors: FontFaceDescriptors;
}

const HOUSE_MUSIC_OVERLAY_FACE: HouseFontFaceSpec = {
  family: 'HrifaMusicHouse',
  file: 'fonts/BravuraHouseGlyphs.woff',
  format: 'woff',
  descriptors: {
    style: 'normal',
    weight: '400',
    unicodeRange: HOUSE_MUSIC_UNICODE_RANGE,
  },
};

const HOUSE_STYLE_FACES: Readonly<Record<ScoreHouseStyle, readonly HouseFontFaceSpec[]>> = {
  serif: [
    HOUSE_MUSIC_OVERLAY_FACE,
    {
      family: 'HrifaDynSerif',
      file: 'fonts/BravuraHouseDynSerif.woff',
      format: 'woff',
      descriptors: { style: 'normal', weight: '400' },
    },
    {
      family: 'IBM Plex Serif',
      file: 'fonts/IBMPlexSerif-Text.woff2',
      format: 'woff2',
      descriptors: { style: 'normal', weight: '450' },
    },
    {
      family: 'IBM Plex Serif',
      file: 'fonts/IBMPlexSerif-TextItalic.woff2',
      format: 'woff2',
      descriptors: { style: 'italic', weight: '450' },
    },
    {
      family: 'IBM Plex Serif',
      file: 'fonts/IBMPlexSerif-SemiBold.woff2',
      format: 'woff2',
      descriptors: { style: 'normal', weight: '600' },
    },
  ],
  sans: [
    HOUSE_MUSIC_OVERLAY_FACE,
    {
      family: 'HrifaDynSans',
      file: 'fonts/BravuraHouseDynSans.woff',
      format: 'woff',
      descriptors: { style: 'normal', weight: '400' },
    },
    {
      family: 'Jost',
      file: 'fonts/Jost-Regular.woff2',
      format: 'woff2',
      descriptors: { style: 'normal', weight: '400' },
    },
    {
      family: 'Jost',
      file: 'fonts/Jost-Italic.woff2',
      format: 'woff2',
      descriptors: { style: 'italic', weight: '400' },
    },
    {
      family: 'Jost',
      file: 'fonts/Jost-SemiBold.woff2',
      format: 'woff2',
      descriptors: { style: 'normal', weight: '600' },
    },
  ],
  bravura: [],
};

const loadedFaceKeys = new Set<string>();
const inFlightFacePromises = new Map<string, Promise<boolean>>();

function isBrowserFontEnv(): boolean {
  return (
    typeof FontFace !== 'undefined' && typeof document !== 'undefined' && Boolean(document.fonts)
  );
}

function getBaseUrl(): string {
  const raw = import.meta.env?.BASE_URL ?? '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

function getFaceKey(spec: HouseFontFaceSpec): string {
  const style = spec.descriptors.style ?? 'normal';
  const weight = spec.descriptors.weight ?? '400';
  return `${spec.family}|${style}|${weight}|${spec.file}`;
}

/**
 * Returns `true` synchronously when `Bravura` and every required House Style face for `style`
 * are loaded (or in jsdom/Node where browser `FontFace` loading does not apply).
 */
export function isHouseStyleLoaded(style: ScoreHouseStyle): boolean {
  if (!isBrowserFontEnv()) {
    return true;
  }
  if (!isBravuraLoaded()) {
    return false;
  }
  return HOUSE_STYLE_FACES[style].every((spec) => loadedFaceKeys.has(getFaceKey(spec)));
}

/**
 * Configures VexFlow's music/text font stacks for `style`, ensures `Bravura` plus all House Style
 * overlay/dynamic/text `FontFace` assets are loaded, awaits `document.fonts.ready` when new faces
 * are added, and clears VexFlow's text measurement cache.
 */
export async function ensureHouseStyleLoaded(style: ScoreHouseStyle): Promise<void> {
  configureVexFlowFonts(style);

  if (!isBrowserFontEnv()) {
    return;
  }

  const bravuraWasLoaded = isBravuraLoaded();
  const bravuraPromise = ensureBravuraLoaded();
  const baseUrl = getBaseUrl();
  const faceSpecs = HOUSE_STYLE_FACES[style];
  const pendingPromises: Promise<boolean>[] = [];

  for (const spec of faceSpecs) {
    const key = getFaceKey(spec);
    if (loadedFaceKeys.has(key)) {
      continue;
    }

    let pending = inFlightFacePromises.get(key);
    if (!pending) {
      pending = (async () => {
        try {
          const url = `${baseUrl}${spec.file}`;
          const face = new FontFace(
            spec.family,
            `url('${url}') format('${spec.format}')`,
            spec.descriptors
          );
          const loaded = await face.load();
          document.fonts.add(loaded);
          loadedFaceKeys.add(key);
          return true;
        } catch {
          // Allow fallback fonts to render cleanly without hanging or retrying forever.
          loadedFaceKeys.add(key);
          return false;
        } finally {
          inFlightFacePromises.delete(key);
        }
      })();
      inFlightFacePromises.set(key, pending);
    }
    pendingPromises.push(pending);
  }

  const [, ...addedResults] = await Promise.all([bravuraPromise, ...pendingPromises]);
  const addedNewFaces = addedResults.some(Boolean);

  if (addedNewFaces) {
    await document.fonts.ready;
  }

  if (addedNewFaces || !bravuraWasLoaded || pendingPromises.length > 0) {
    VexElement.clearTextMeasurementCache();
  }
}

/** Clears cached House Style + Bravura font loading state for unit tests. */
export function resetHouseStyleFontCacheForTest(): void {
  loadedFaceKeys.clear();
  inFlightFacePromises.clear();
  resetBravuraLoadedForTest();
}
