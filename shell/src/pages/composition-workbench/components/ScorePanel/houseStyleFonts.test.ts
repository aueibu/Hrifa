import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';

const PUBLIC_FONTS_DIR = path.resolve(process.cwd(), 'public', 'fonts');

interface GlyphGeometry {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  /** Signed polygon area (Y-up, >0 = CCW outer, <0 = CW hole) for each contour. */
  readonly contourAreas: readonly number[];
  readonly netArea: number;
  /** Count of interior grid points with winding >= 2 or < 0 (overlapping/inverted CFF contours). */
  readonly overlapSampleCount: number;
}

interface WoffSummary {
  readonly signature: string;
  readonly flavor: string;
  readonly upm: number;
  readonly bbox: {
    readonly minX: number;
    readonly minY: number;
    readonly maxX: number;
    readonly maxY: number;
  };
  readonly codepointsFmt4: ReadonlyMap<number, number>;
  readonly codepointsFmt12: ReadonlyMap<number, number>;
  readonly advanceWidthByCp: ReadonlyMap<number, number>;
  readonly geometryByCp: ReadonlyMap<number, GlyphGeometry>;
}

function readCffIndex(buf: Buffer, offset: number): { items: Buffer[]; nextOffset: number } {
  const count = buf.readUInt16BE(offset);
  if (count === 0) {
    return { items: [], nextOffset: offset + 2 };
  }
  const offSize = buf[offset + 2];
  const readOff = (p: number): number => {
    let v = 0;
    for (let i = 0; i < offSize; i += 1) {
      v = v * 256 + buf[p + i];
    }
    return v;
  };
  const offsets: number[] = [];
  for (let i = 0; i <= count; i += 1) {
    offsets.push(readOff(offset + 3 + i * offSize));
  }
  const dataStart = offset + 3 + (count + 1) * offSize - 1;
  const items: Buffer[] = [];
  for (let i = 0; i < count; i += 1) {
    items.push(buf.subarray(dataStart + offsets[i], dataStart + offsets[i + 1]));
  }
  return { items, nextOffset: dataStart + offsets[count] };
}

function parseTopDictCharStringsOffset(topDict: Buffer): number {
  const stack: number[] = [];
  let i = 0;
  while (i < topDict.length) {
    const b0 = topDict[i];
    if (b0 === 28) {
      stack.push(topDict.readInt16BE(i + 1));
      i += 3;
    } else if (b0 === 29) {
      stack.push(topDict.readInt32BE(i + 1));
      i += 5;
    } else if (b0 >= 32 && b0 <= 246) {
      stack.push(b0 - 139);
      i += 1;
    } else if (b0 >= 247 && b0 <= 250) {
      stack.push((b0 - 247) * 256 + topDict[i + 1] + 108);
      i += 2;
    } else if (b0 >= 251 && b0 <= 254) {
      stack.push(-(b0 - 251) * 256 - topDict[i + 1] - 108);
      i += 2;
    } else if (b0 === 12) {
      stack.length = 0;
      i += 2;
    } else {
      if (b0 === 17) {
        return stack[stack.length - 1] ?? -1;
      }
      stack.length = 0;
      i += 1;
    }
  }
  return -1;
}

function decodeType2CharString(cs: Buffer): GlyphGeometry {
  const stack: number[] = [];
  const contours: { x: number; y: number }[][] = [];
  let current: { x: number; y: number }[] | null = null;
  let cx = 0;
  let cy = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let hasWidthConsumed = false;

  const trackPt = (x: number, y: number) => {
    if (x < minX) {
      minX = x;
    }
    if (y < minY) {
      minY = y;
    }
    if (x > maxX) {
      maxX = x;
    }
    if (y > maxY) {
      maxY = y;
    }
  };

  const sampleCubic = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x3: number,
    y3: number
  ) => {
    const steps = 8;
    for (let s = 1; s <= steps; s += 1) {
      const t = s / steps;
      const mt = 1 - t;
      const px = mt * mt * mt * x0 + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3;
      const py = mt * mt * mt * y0 + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3;
      current?.push({ x: px, y: py });
      trackPt(px, py);
    }
  };

  let i = 0;
  while (i < cs.length) {
    const b0 = cs[i];
    if (b0 === 28) {
      stack.push(cs.readInt16BE(i + 1));
      i += 3;
      continue;
    }
    if (b0 === 255) {
      stack.push(cs.readInt32BE(i + 1) / 65536);
      i += 5;
      continue;
    }
    if (b0 >= 32 && b0 <= 246) {
      stack.push(b0 - 139);
      i += 1;
      continue;
    }
    if (b0 >= 247 && b0 <= 250) {
      stack.push((b0 - 247) * 256 + cs[i + 1] + 108);
      i += 2;
      continue;
    }
    if (b0 >= 251 && b0 <= 254) {
      stack.push(-(b0 - 251) * 256 - cs[i + 1] - 108);
      i += 2;
      continue;
    }
    i += 1;

    if (b0 === 21 || b0 === 22 || b0 === 4) {
      const expected = b0 === 21 ? 2 : 1;
      if (!hasWidthConsumed && stack.length > expected) {
        stack.shift();
      }
      hasWidthConsumed = true;
      if (b0 === 21) {
        cx += stack[0];
        cy += stack[1];
      } else if (b0 === 22) {
        cx += stack[0];
      } else {
        cy += stack[0];
      }
      current = [{ x: cx, y: cy }];
      contours.push(current);
      trackPt(cx, cy);
      stack.length = 0;
    } else if (b0 === 5) {
      for (let k = 0; k + 1 < stack.length; k += 2) {
        cx += stack[k];
        cy += stack[k + 1];
        current?.push({ x: cx, y: cy });
        trackPt(cx, cy);
      }
      stack.length = 0;
    } else if (b0 === 6 || b0 === 7) {
      let horiz = b0 === 6;
      for (const v of stack) {
        if (horiz) {
          cx += v;
        } else {
          cy += v;
        }
        current?.push({ x: cx, y: cy });
        trackPt(cx, cy);
        horiz = !horiz;
      }
      stack.length = 0;
    } else if (b0 === 8) {
      for (let k = 0; k + 5 < stack.length; k += 6) {
        const x0 = cx;
        const y0 = cy;
        const x1 = x0 + stack[k];
        const y1 = y0 + stack[k + 1];
        const x2 = x1 + stack[k + 2];
        const y2 = y1 + stack[k + 3];
        const x3 = x2 + stack[k + 4];
        const y3 = y2 + stack[k + 5];
        sampleCubic(x0, y0, x1, y1, x2, y2, x3, y3);
        cx = x3;
        cy = y3;
      }
      stack.length = 0;
    } else if (b0 === 14) {
      break;
    } else {
      stack.length = 0;
    }
  }

  const contourAreas = contours.map((pts) => {
    let area2 = 0;
    for (let k = 0; k < pts.length; k += 1) {
      const a = pts[k];
      const b = pts[(k + 1) % pts.length];
      area2 += a.x * b.y - b.x * a.y;
    }
    return area2 / 2;
  });
  const netArea = contourAreas.reduce((sum, a) => sum + a, 0);
  const safeMinX = Number.isFinite(minX) ? minX : 0;
  const safeMinY = Number.isFinite(minY) ? minY : 0;
  const safeMaxX = Number.isFinite(maxX) ? maxX : 0;
  const safeMaxY = Number.isFinite(maxY) ? maxY : 0;

  let overlapSampleCount = 0;
  for (let py = safeMinY + 6; py <= safeMaxY - 6; py += 16) {
    for (let px = safeMinX + 6; px <= safeMaxX - 6; px += 16) {
      let winding = 0;
      for (const pts of contours) {
        for (let k = 0; k < pts.length; k += 1) {
          const a = pts[k];
          const b = pts[(k + 1) % pts.length];
          if (a.y <= py) {
            if (b.y > py && (b.x - a.x) * (py - a.y) - (px - a.x) * (b.y - a.y) > 0) {
              winding += 1;
            }
          } else if (b.y <= py && (b.x - a.x) * (py - a.y) - (px - a.x) * (b.y - a.y) < 0) {
            winding -= 1;
          }
        }
      }
      if (winding >= 2 || winding < 0) {
        overlapSampleCount += 1;
      }
    }
  }

  return {
    minX: safeMinX,
    minY: safeMinY,
    maxX: safeMaxX,
    maxY: safeMaxY,
    contourAreas,
    netArea,
    overlapSampleCount,
  };
}

function parseWoff1Summary(filePath: string): WoffSummary {
  const buf = fs.readFileSync(filePath);
  const signature = buf.toString('ascii', 0, 4);
  const flavor = buf.toString('ascii', 4, 8);
  const numTables = buf.readUInt16BE(12);
  const tables = new Map<string, Buffer>();
  for (let i = 0; i < numTables; i += 1) {
    const off = 44 + i * 20;
    const tag = buf.toString('ascii', off, off + 4);
    const offset = buf.readUInt32BE(off + 4);
    const compLen = buf.readUInt32BE(off + 8);
    const origLen = buf.readUInt32BE(off + 12);
    const raw = buf.subarray(offset, offset + compLen);
    tables.set(tag, compLen < origLen ? zlib.inflateSync(raw) : Buffer.from(raw));
  }

  const head = tables.get('head');
  const hhea = tables.get('hhea');
  const hmtx = tables.get('hmtx');
  const cmap = tables.get('cmap');
  const cff = tables.get('CFF ');
  if (!head || !hhea || !hmtx || !cmap || !cff) {
    throw new Error(`Missing required SFNT tables in ${filePath}`);
  }

  const upm = head.readUInt16BE(18);
  const bbox = {
    minX: head.readInt16BE(36),
    minY: head.readInt16BE(38),
    maxX: head.readInt16BE(40),
    maxY: head.readInt16BE(42),
  };

  const numHMetrics = hhea.readUInt16BE(34);
  const nSub = cmap.readUInt16BE(2);
  const codepointsFmt4 = new Map<number, number>();
  const codepointsFmt12 = new Map<number, number>();

  for (let i = 0; i < nSub; i += 1) {
    const subOff = cmap.readUInt32BE(8 + i * 8);
    const fmt = cmap.readUInt16BE(subOff);
    if (fmt === 4 && codepointsFmt4.size === 0) {
      const segCount = cmap.readUInt16BE(subOff + 6) / 2;
      const endOff = subOff + 14;
      const startOff = endOff + segCount * 2 + 2;
      const deltaOff = startOff + segCount * 2;
      const rangeOff = deltaOff + segCount * 2;
      for (let s = 0; s < segCount; s += 1) {
        const end = cmap.readUInt16BE(endOff + s * 2);
        const start = cmap.readUInt16BE(startOff + s * 2);
        if (start === 0xffff && end === 0xffff) {
          continue;
        }
        const delta = cmap.readInt16BE(deltaOff + s * 2);
        const ro = cmap.readUInt16BE(rangeOff + s * 2);
        for (let cp = start; cp <= end; cp += 1) {
          const gid =
            ro === 0
              ? (cp + delta) & 0xffff
              : (cmap.readUInt16BE(rangeOff + s * 2 + ro + (cp - start) * 2) + delta) & 0xffff;
          if (gid > 0) {
            codepointsFmt4.set(cp, gid);
          }
        }
      }
    } else if (fmt === 12 && codepointsFmt12.size === 0) {
      const nGroups = cmap.readUInt32BE(subOff + 12);
      for (let g = 0; g < nGroups; g += 1) {
        const start = cmap.readUInt32BE(subOff + 16 + g * 12);
        const end = cmap.readUInt32BE(subOff + 20 + g * 12);
        const startGid = cmap.readUInt32BE(subOff + 24 + g * 12);
        for (let cp = start; cp <= end; cp += 1) {
          codepointsFmt12.set(cp, startGid + (cp - start));
        }
      }
    }
  }

  const hdrSize = cff[2];
  const nameIdx = readCffIndex(cff, hdrSize);
  const topDictIdx = readCffIndex(cff, nameIdx.nextOffset);
  const csOffset = parseTopDictCharStringsOffset(topDictIdx.items[0]);
  if (csOffset < 0) {
    throw new Error(`Missing CharStrings offset in CFF table of ${filePath}`);
  }
  const charStrings = readCffIndex(cff, csOffset).items;

  const advanceWidthByCp = new Map<number, number>();
  const geometryByCp = new Map<number, GlyphGeometry>();
  for (const [cp, gid] of codepointsFmt12) {
    const idx = Math.min(gid, numHMetrics - 1);
    advanceWidthByCp.set(cp, hmtx.readUInt16BE(idx * 4));
    geometryByCp.set(cp, decodeType2CharString(charStrings[gid]));
  }

  return {
    signature,
    flavor,
    upm,
    bbox,
    codepointsFmt4,
    codepointsFmt12,
    advanceWidthByCp,
    geometryByCp,
  };
}

describe('House Style bundled font assets (M1)', () => {
  it('verifies BravuraHouseGlyphs.woff noteheads, Boulez flags, Y-origins, and CFF winding', () => {
    const summary = parseWoff1Summary(path.join(PUBLIC_FONTS_DIR, 'BravuraHouseGlyphs.woff'));
    expect(summary.signature).toBe('wOFF');
    expect(summary.flavor).toBe('OTTO');
    expect(summary.upm).toBe(1000);

    const upFlagCps = [0xe240, 0xe242, 0xe244, 0xe246, 0xe248];
    const downFlagCps = [0xe241, 0xe243, 0xe245, 0xe247, 0xe249];
    const expectedCps = [0xe0a2, 0xe0a3, 0xe0a4, ...upFlagCps, ...downFlagCps];

    expect(summary.codepointsFmt4.size).toBe(expectedCps.length);
    expect(summary.codepointsFmt12.size).toBe(expectedCps.length);
    for (const cp of expectedCps) {
      expect(summary.codepointsFmt4.get(cp)).toBe(summary.codepointsFmt12.get(cp));
      const geom = summary.geometryByCp.get(cp);
      expect(geom).toBeDefined();
      expect(geom!.netArea).toBeGreaterThan(0);
    }

    // Hollow noteheads must have 1 CCW outer contour (>0) and 1 CW hole contour (<0).
    for (const hollowCp of [0xe0a2, 0xe0a3]) {
      const areas = summary.geometryByCp.get(hollowCp)!.contourAreas;
      expect(areas).toHaveLength(2);
      expect(areas.some((a) => a > 0)).toBe(true);
      expect(areas.some((a) => a < 0)).toBe(true);
    }

    // SMuFL 1 sp = 250 UPM: black/half 1.18 sp (295), whole 95% (401), all 10 flags 1.20 sp (300).
    expect(summary.advanceWidthByCp.get(0xe0a4)).toBe(295);
    expect(summary.advanceWidthByCp.get(0xe0a3)).toBe(295);
    expect(summary.advanceWidthByCp.get(0xe0a2)).toBe(401);
    for (const cp of [...upFlagCps, ...downFlagCps]) {
      expect(summary.advanceWidthByCp.get(cp)).toBe(300);
    }

    // VexFlow StaveNote.getFlagPosition() expects up-flags anchored at yMax=0 and down-flags at yMin=0.
    for (const cp of upFlagCps) {
      const g = summary.geometryByCp.get(cp)!;
      expect(g.maxY).toBe(0);
      expect(g.minY).toBeLessThan(-100);
    }
    for (const cp of downFlagCps) {
      const g = summary.geometryByCp.get(cp)!;
      expect(g.minY).toBe(0);
      expect(g.maxY).toBeGreaterThan(100);
    }
  });

  it('verifies BravuraHouseDynSerif.woff and BravuraHouseDynSans.woff SMuFL coverage and CFF winding', () => {
    const expectedDynCps = [
      0xe520, 0xe521, 0xe522, 0xe523, 0xe524, 0xe525, 0xe52a, 0xe52b, 0xe52c, 0xe52d, 0xe52e,
      0xe52f, 0xe530, 0xe534, 0xe535, 0xe536, 0xe539, 0xe53c, 0xe53d,
    ];

    for (const filename of ['BravuraHouseDynSerif.woff', 'BravuraHouseDynSans.woff']) {
      const summary = parseWoff1Summary(path.join(PUBLIC_FONTS_DIR, filename));
      expect(summary.signature).toBe('wOFF');
      expect(summary.flavor).toBe('OTTO');
      expect(summary.upm).toBe(1000);
      expect(summary.codepointsFmt4.size).toBe(expectedDynCps.length);
      expect(summary.codepointsFmt12.size).toBe(expectedDynCps.length);

      for (const cp of expectedDynCps) {
        expect(summary.codepointsFmt4.get(cp)).toBe(summary.codepointsFmt12.get(cp));
        expect(summary.advanceWidthByCp.get(cp)).toBeGreaterThan(100);
        // OpenType CFF convention: every glyph must have CCW outer contours and zero overlaps
        // (overlapping contours cause even-odd XOR cutouts in Windows DirectWrite).
        const geom = summary.geometryByCp.get(cp)!;
        expect(geom.netArea).toBeGreaterThan(0);
        expect(geom.overlapSampleCount).toBe(0);
      }

      // Every single-letter dynamic (p, m, f, r, s, z) must have exactly 1 CCW outer contour.
      for (const singleCp of [0xe520, 0xe521, 0xe522, 0xe523, 0xe524, 0xe525]) {
        const posContours = summary.geometryByCp.get(singleCp)!.contourAreas.filter((a) => a > 0);
        expect(posContours).toHaveLength(1);
      }

      // Dynamic `p` (U+E520) must have 1 CCW outer contour (>0) and 1 CW bowl counter (<0).
      const pAreas = summary.geometryByCp.get(0xe520)!.contourAreas;
      expect(pAreas).toHaveLength(2);
      expect(pAreas.some((a) => a > 0)).toBe(true);
      expect(pAreas.some((a) => a < 0)).toBe(true);

      // Total f height matches SMuFL Bravura dynamic scale (~600 UPM -> ~2.05 sp at 25.5 pt).
      expect(summary.bbox.minY).toBeLessThan(-120);
      expect(summary.bbox.maxY).toBeGreaterThan(420);
    }
  });

  it('bundles valid SIL-OFL IBM Plex Serif and Jost WOFF2 text fonts with license files', () => {
    const woff2Files = [
      'IBMPlexSerif-Text.woff2',
      'IBMPlexSerif-TextItalic.woff2',
      'IBMPlexSerif-SemiBold.woff2',
      'Jost-Regular.woff2',
      'Jost-Italic.woff2',
      'Jost-SemiBold.woff2',
    ];
    for (const file of woff2Files) {
      const buf = fs.readFileSync(path.join(PUBLIC_FONTS_DIR, file));
      expect(buf.toString('ascii', 0, 4)).toBe('wOF2');
      expect(buf.length).toBeGreaterThan(5000);
    }

    for (const license of ['IBM-Plex-Serif-OFL.txt', 'Jost-OFL.txt']) {
      const text = fs.readFileSync(path.join(PUBLIC_FONTS_DIR, license), 'utf8');
      expect(text).toContain('SIL OPEN FONT LICENSE');
    }
  });
});
