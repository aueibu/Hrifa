#!/usr/bin/env node
/**
 * Builds Hrifa's three custom SIL-OFL Score House Style CFF WOFF 1.0 webfonts:
 *   1. `public/fonts/BravuraHouseGlyphs.woff`  — SMuFL noteheads (U+E0A2–E0A4) + Boulez straight
 *      flags 8th–128th (U+E240–E249) in SMuFL 1000 UPM (1 sp = 250 UPM, y=0 center/stem tip).
 *   2. `public/fonts/BravuraHouseDynSerif.woff` — Precomposed SMuFL dynamics (p, m, f, r, s, z,
 *      pp, ppp, mp, mf, pf, ff, fff, fp, fz, sf, sfz, rf, rfz) from SIL-OFL IBM Plex Serif BoldItalic.
 *   3. `public/fonts/BravuraHouseDynSans.woff`  — Precomposed SMuFL dynamics derived from SIL-OFL
 *      Jost SemiBoldItalic with 180°-mirrored hooked `f` descender & widened crossbar.
 *
 * Locked visual spec (approved 2026-12-12 in Design Hub #35 & #36):
 *   - Music: notehead=100%/whole=95%/round=70%/full=10%/side/bravura,
 *            flag=1.20sp×0.50sp@14° (gap 0.25sp), beam=0.50sp.
 *   - Serif dynamics: IBM Plex Serif BoldItalic, 15° slant, 100% descender/hook,
 *                     widened f crossbar (0.82sp), per-pair kerning (track=2), 115% width.
 *   - Sans dynamics:  Jost SemiBoldItalic, 15° slant, 100% hooked f descender,
 *                     widened f crossbar (0.87sp), per-pair kerning (track=6), 100% width.
 *
 * Usage (from `shell/`):
 *   node scripts/build-house-style-fonts.mjs [--fonts-dir "C:/Windows/Fonts"]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHELL_ROOT = path.resolve(__dirname, '..');
const PUBLIC_FONTS = path.join(SHELL_ROOT, 'public', 'fonts');

const fontsDirArgIdx = process.argv.indexOf('--fonts-dir');
const SOURCE_FONTS_DIR =
  fontsDirArgIdx >= 0 && process.argv[fontsDirArgIdx + 1]
    ? process.argv[fontsDirArgIdx + 1]
    : 'C:/Windows/Fonts';

const UPM = 1000;
const SMUFL_SP = 250; // SMuFL standard: 4 staff spaces = 1000 UPM -> 1 sp = 250 UPM
// Bravura.woff2 `dynamicP` body height in 1000 UPM (matches 0.955 sp at 25.5 pt / 34 px).
const SMUFL_DYN_BODY_UPM = 281;

// ---------------------------------------------------------------------------
// 1. Minimal TrueType (`glyf`/`loca`/`hmtx`/`cmap`) parser for SIL-OFL sources
// ---------------------------------------------------------------------------

function parseTtfGlyphs(ttfPath, chars) {
  if (!fs.existsSync(ttfPath)) {
    const file = path.basename(ttfPath);
    throw new Error(
      `Missing SIL-OFL source font "${file}" at ${ttfPath}.\n` +
        `Pass --fonts-dir <dir> pointing to a directory containing IBMPlexSerif-BoldItalic.ttf and Jost-SemiBoldItalic.ttf.\n` +
        `(Prebuilt .woff assets are already committed in public/fonts/.)`
    );
  }
  const buf = fs.readFileSync(ttfPath);
  const numTables = buf.readUInt16BE(4);
  const tables = new Map();
  for (let i = 0; i < numTables; i += 1) {
    const off = 12 + i * 16;
    tables.set(buf.toString('ascii', off, off + 4), {
      offset: buf.readUInt32BE(off + 8),
      length: buf.readUInt32BE(off + 12),
    });
  }

  const head = tables.get('head');
  const upm = buf.readUInt16BE(head.offset + 18);
  const indexToLocFormat = buf.readInt16BE(head.offset + 50);
  const hhea = tables.get('hhea');
  const numHMetrics = buf.readUInt16BE(hhea.offset + 34);
  const hmtx = tables.get('hmtx');
  const loca = tables.get('loca');
  const glyf = tables.get('glyf');
  const cmap = tables.get('cmap');

  const nSub = buf.readUInt16BE(cmap.offset + 2);
  let fmt4 = 0;
  for (let i = 0; i < nSub; i += 1) {
    const subOff = cmap.offset + buf.readUInt32BE(cmap.offset + 4 + i * 8 + 4);
    if (buf.readUInt16BE(subOff) === 4) {
      fmt4 = subOff;
      break;
    }
  }
  if (!fmt4) {
    throw new Error(`No cmap format 4 subtable in ${ttfPath}`);
  }

  const segCount = buf.readUInt16BE(fmt4 + 6) / 2;
  const endOff = fmt4 + 14;
  const startOff = endOff + segCount * 2 + 2;
  const deltaOff = startOff + segCount * 2;
  const rangeOff = deltaOff + segCount * 2;

  function charToGid(cp) {
    for (let i = 0; i < segCount; i += 1) {
      const end = buf.readUInt16BE(endOff + i * 2);
      const start = buf.readUInt16BE(startOff + i * 2);
      if (cp >= start && cp <= end) {
        const ro = buf.readUInt16BE(rangeOff + i * 2);
        if (ro === 0) {
          return (cp + buf.readInt16BE(deltaOff + i * 2)) & 0xffff;
        }
        const ptr = rangeOff + i * 2 + ro + (cp - start) * 2;
        const g = buf.readUInt16BE(ptr);
        return g ? (g + buf.readInt16BE(deltaOff + i * 2)) & 0xffff : 0;
      }
    }
    return 0;
  }

  function readGlyph(gid) {
    const gStart =
      indexToLocFormat === 0
        ? buf.readUInt16BE(loca.offset + gid * 2) * 2
        : buf.readUInt32BE(loca.offset + gid * 4);
    const gEnd =
      indexToLocFormat === 0
        ? buf.readUInt16BE(loca.offset + (gid + 1) * 2) * 2
        : buf.readUInt32BE(loca.offset + (gid + 1) * 4);
    const advIdx = Math.min(gid, numHMetrics - 1);
    const adv = buf.readUInt16BE(hmtx.offset + advIdx * 4);
    if (gEnd <= gStart) {
      return { adv, contours: [] };
    }
    const base = glyf.offset + gStart;
    const nCont = buf.readInt16BE(base);
    if (nCont <= 0) {
      return { adv, contours: [] };
    }
    const endPts = [];
    for (let i = 0; i < nCont; i += 1) {
      endPts.push(buf.readUInt16BE(base + 10 + i * 2));
    }
    const nPts = endPts[endPts.length - 1] + 1;
    const instrLen = buf.readUInt16BE(base + 10 + nCont * 2);
    let p = base + 12 + nCont * 2 + instrLen;

    const flags = [];
    while (flags.length < nPts) {
      const fl = buf[p++];
      flags.push(fl);
      if (fl & 8) {
        const rep = buf[p++];
        for (let r = 0; r < rep; r += 1) {
          flags.push(fl);
        }
      }
    }

    const xs = [];
    let cx = 0;
    for (let i = 0; i < nPts; i += 1) {
      const fl = flags[i];
      if (fl & 2) {
        const d = buf[p++];
        cx += fl & 16 ? d : -d;
      } else if (!(fl & 16)) {
        cx += buf.readInt16BE(p);
        p += 2;
      }
      xs.push(cx);
    }

    const ys = [];
    let cy = 0;
    for (let i = 0; i < nPts; i += 1) {
      const fl = flags[i];
      if (fl & 4) {
        const d = buf[p++];
        cy += fl & 32 ? d : -d;
      } else if (!(fl & 32)) {
        cy += buf.readInt16BE(p);
        p += 2;
      }
      ys.push(cy);
    }

    const contours = [];
    let start = 0;
    for (const end of endPts) {
      const pts = [];
      for (let i = start; i <= end; i += 1) {
        pts.push({ x: xs[i], y: ys[i], on: Boolean(flags[i] & 1) });
      }
      contours.push(pts);
      start = end + 1;
    }
    return { adv, contours };
  }

  const glyphs = {};
  for (const ch of chars) {
    glyphs[ch] = readGlyph(charToGid(ch.charCodeAt(0)));
  }
  return { upm, glyphs };
}

// ---------------------------------------------------------------------------
// 2. Contour / Bezier utilities (lossless quadratic -> cubic, CFF winding)
// ---------------------------------------------------------------------------

/** Returns 2× the signed polygon area of a TrueType contour in Y-up coordinates (>0 = CCW, <0 = CW). */
function contourSignedArea2(pts) {
  let area2 = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area2 += a.x * b.y - b.x * a.y;
  }
  return area2;
}

/**
 * Converts TrueType quadratic contours (Y-up) into exact cubic CFF path commands (Y-up),
 * automatically normalizing winding to OpenType CFF convention (CCW outer / CW hole, net area > 0).
 * This handles both standard TrueType CW-outer fonts (IBM Plex Serif) and CCW-outer TTFs (Jost).
 */
function ttContoursToCubicCmds(contours, orientation = 'auto') {
  const netArea2 = contours.reduce((sum, pts) => sum + contourSignedArea2(pts), 0);
  const reverseWinding =
    orientation === 'reverse' ? true : orientation === 'keep' ? false : netArea2 < 0;
  const cmds = [];
  for (const rawPts of contours) {
    if (rawPts.length === 0) {
      continue;
    }
    const pts = reverseWinding ? [...rawPts].reverse() : rawPts;
    const n = pts.length;
    const startIdx = pts.findIndex((pt) => pt.on);
    let sx;
    let sy;
    let seq;
    if (startIdx >= 0) {
      sx = pts[startIdx].x;
      sy = pts[startIdx].y;
      seq = [];
      for (let i = 1; i <= n; i += 1) {
        seq.push(pts[(startIdx + i) % n]);
      }
    } else {
      const last = pts[n - 1];
      const first = pts[0];
      sx = (last.x + first.x) / 2;
      sy = (last.y + first.y) / 2;
      seq = [...pts, { x: sx, y: sy, on: true }];
    }

    let cx = sx;
    let cy = sy;
    cmds.push({ op: 'M', x: sx, y: sy });

    const quadToCubic = (qx, qy, ex, ey) => {
      const x1 = cx + (2 / 3) * (qx - cx);
      const y1 = cy + (2 / 3) * (qy - cy);
      const x2 = ex + (2 / 3) * (qx - ex);
      const y2 = ey + (2 / 3) * (qy - ey);
      cmds.push({ op: 'C', x1, y1, x2, y2, x: ex, y: ey });
      cx = ex;
      cy = ey;
    };

    let i = 0;
    while (i < seq.length) {
      const cur = seq[i];
      if (cur.on) {
        cmds.push({ op: 'L', x: cur.x, y: cur.y });
        cx = cur.x;
        cy = cur.y;
        i += 1;
      } else {
        const next = seq[i + 1];
        if (next && next.on) {
          quadToCubic(cur.x, cur.y, next.x, next.y);
          i += 2;
        } else if (next) {
          quadToCubic(cur.x, cur.y, (cur.x + next.x) / 2, (cur.y + next.y) / 2);
          i += 1;
        } else {
          quadToCubic(cur.x, cur.y, sx, sy);
          i += 1;
        }
      }
    }
  }
  return cmds;
}

function roundCmdsAndBounds(cmds) {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  const track = (x, y) => {
    if (x < minX) {
      minX = x;
    }
    if (x > maxX) {
      maxX = x;
    }
    if (y < minY) {
      minY = y;
    }
    if (y > maxY) {
      maxY = y;
    }
  };
  const out = cmds.map((c) => {
    if (c.op === 'M' || c.op === 'L') {
      const x = Math.round(c.x);
      const y = Math.round(c.y);
      track(x, y);
      return { op: c.op, x, y };
    }
    const x1 = Math.round(c.x1);
    const y1 = Math.round(c.y1);
    const x2 = Math.round(c.x2);
    const y2 = Math.round(c.y2);
    const x = Math.round(c.x);
    const y = Math.round(c.y);
    track(x1, y1);
    track(x2, y2);
    track(x, y);
    return { op: 'C', x1, y1, x2, y2, x, y };
  });
  if (!Number.isFinite(minX)) {
    return { cmds: out, bounds: { minX: 0, maxX: 0, minY: 0, maxY: 0 } };
  }
  return { cmds: out, bounds: { minX, maxX, minY, maxY } };
}

function transformCubicCmds(cmds, fn) {
  return cmds.map((c) => {
    if (c.op === 'M' || c.op === 'L') {
      const [x, y] = fn(c.x, c.y);
      return { op: c.op, x, y };
    }
    const [x1, y1] = fn(c.x1, c.y1);
    const [x2, y2] = fn(c.x2, c.y2);
    const [x, y] = fn(c.x, c.y);
    return { op: 'C', x1, y1, x2, y2, x, y };
  });
}

// ---------------------------------------------------------------------------
// 3. CFF + OpenType SFNT + WOFF 1.0 serializer (reused from build-inline-accidentals-font.mjs)
// ---------------------------------------------------------------------------

function encodeCffInt(val, out) {
  const n = Math.round(val);
  if (n >= -107 && n <= 107) {
    out.push(n + 139);
  } else if (n >= 108 && n <= 1131) {
    const v = n - 108;
    out.push(247 + (v >> 8), v & 0xff);
  } else if (n >= -1131 && n <= -108) {
    const v = -n - 108;
    out.push(251 + (v >> 8), v & 0xff);
  } else if (n >= -32768 && n <= 32767) {
    out.push(28, (n >> 8) & 0xff, n & 0xff);
  } else {
    out.push(29, (n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
  }
}

function encodeDictInt(val, out) {
  encodeCffInt(val, out);
}

function encodeDictInt32Fixed(val, out) {
  const n = Math.round(val);
  out.push(29, (n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
}

function encodeCharstring(cmds, advanceWidth) {
  const out = [];
  encodeCffInt(advanceWidth, out);
  let cx = 0;
  let cy = 0;
  for (const cmd of cmds) {
    if (cmd.op === 'M') {
      encodeCffInt(cmd.x - cx, out);
      encodeCffInt(cmd.y - cy, out);
      out.push(21);
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.op === 'L') {
      const dx = cmd.x - cx;
      const dy = cmd.y - cy;
      if (dx === 0 && dy === 0) {
        continue;
      }
      encodeCffInt(dx, out);
      encodeCffInt(dy, out);
      out.push(5);
      cx = cmd.x;
      cy = cmd.y;
    } else {
      encodeCffInt(cmd.x1 - cx, out);
      encodeCffInt(cmd.y1 - cy, out);
      encodeCffInt(cmd.x2 - cmd.x1, out);
      encodeCffInt(cmd.y2 - cmd.y1, out);
      encodeCffInt(cmd.x - cmd.x2, out);
      encodeCffInt(cmd.y - cmd.y2, out);
      out.push(8);
      cx = cmd.x;
      cy = cmd.y;
    }
  }
  out.push(14);
  return Buffer.from(out);
}

function buildCffIndex(items) {
  if (items.length === 0) {
    return Buffer.from([0, 0]);
  }
  const totalData = items.reduce((sum, b) => sum + b.length, 0);
  const maxOff = totalData + 1;
  const offSize = maxOff <= 0xff ? 1 : maxOff <= 0xffff ? 2 : maxOff <= 0xffffff ? 3 : 4;
  const headerLen = 3 + (items.length + 1) * offSize;
  const out = Buffer.alloc(headerLen + totalData);
  out.writeUInt16BE(items.length, 0);
  out[2] = offSize;
  let off = 1;
  const writeOff = (idx, val) => {
    const p = 3 + idx * offSize;
    for (let k = offSize - 1; k >= 0; k -= 1) {
      out[p + (offSize - 1 - k)] = (val >>> (k * 8)) & 0xff;
    }
  };
  writeOff(0, off);
  let dataPos = headerLen;
  for (let i = 0; i < items.length; i += 1) {
    items[i].copy(out, dataPos);
    dataPos += items[i].length;
    off += items[i].length;
    writeOff(i + 1, off);
  }
  return out;
}

function buildCffTable(meta, glyphs, globalBounds) {
  const header = Buffer.from([1, 0, 4, 4]);
  const nameIndex = buildCffIndex([Buffer.from(meta.psName, 'ascii')]);
  const customStrings = [
    meta.notice,
    meta.fullName,
    meta.familyName,
    ...glyphs.slice(1).map((g) => `uni${g.cp.toString(16).toUpperCase()}`),
  ];
  const stringIndex = buildCffIndex(customStrings.map((s) => Buffer.from(s, 'ascii')));
  const gsubrIndex = buildCffIndex([]);

  const nonNotdefCount = glyphs.length - 1;
  const charset = Buffer.alloc(5);
  charset[0] = 2;
  charset.writeUInt16BE(394, 1);
  charset.writeUInt16BE(nonNotdefCount - 1, 3);

  const charStringsIndex = buildCffIndex(glyphs.map((g) => g.charstring));
  const privBytes = [];
  encodeDictInt(0, privBytes);
  privBytes.push(20);
  encodeDictInt(0, privBytes);
  privBytes.push(21);
  const privateDict = Buffer.from(privBytes);

  const buildTopDict = (charsetOff, charStringsOff, privateOff) => {
    const d = [];
    encodeDictInt(391, d);
    d.push(1);
    encodeDictInt(392, d);
    d.push(2);
    encodeDictInt(393, d);
    d.push(3);
    encodeDictInt(globalBounds.minX, d);
    encodeDictInt(globalBounds.minY, d);
    encodeDictInt(globalBounds.maxX, d);
    encodeDictInt(globalBounds.maxY, d);
    d.push(5);
    encodeDictInt32Fixed(charsetOff, d);
    d.push(15);
    encodeDictInt32Fixed(charStringsOff, d);
    d.push(17);
    encodeDictInt32Fixed(privateDict.length, d);
    encodeDictInt32Fixed(privateOff, d);
    d.push(18);
    return Buffer.from(d);
  };

  const placeholderTopDictIndex = buildCffIndex([buildTopDict(0, 0, 0)]);
  const prefixLen =
    header.length +
    nameIndex.length +
    placeholderTopDictIndex.length +
    stringIndex.length +
    gsubrIndex.length;
  const charsetOff = prefixLen;
  const charStringsOff = charsetOff + charset.length;
  const privateOff = charStringsOff + charStringsIndex.length;
  const topDictIndex = buildCffIndex([buildTopDict(charsetOff, charStringsOff, privateOff)]);

  return Buffer.concat([
    header,
    nameIndex,
    topDictIndex,
    stringIndex,
    gsubrIndex,
    charset,
    charStringsIndex,
    privateDict,
  ]);
}

function buildCmapTable(glyphs) {
  const entries = glyphs.slice(1).map((g, idx) => ({ cp: g.cp, gid: idx + 1 }));
  const segments = [];
  for (const e of entries) {
    const prev = segments[segments.length - 1];
    if (prev && e.cp === prev.end + 1 && e.gid === prev.startGid + (e.cp - prev.start)) {
      prev.end = e.cp;
    } else {
      segments.push({ start: e.cp, end: e.cp, startGid: e.gid });
    }
  }

  const segCount = segments.length + 1;
  const segCountX2 = segCount * 2;
  let searchRange = 2;
  let entrySelector = 0;
  while (searchRange * 2 <= segCountX2) {
    searchRange *= 2;
    entrySelector += 1;
  }
  const rangeShift = segCountX2 - searchRange;
  const f4Len = 16 + segCount * 8;
  const f4 = Buffer.alloc(f4Len);
  f4.writeUInt16BE(4, 0);
  f4.writeUInt16BE(f4Len, 2);
  f4.writeUInt16BE(0, 4);
  f4.writeUInt16BE(segCountX2, 6);
  f4.writeUInt16BE(searchRange, 8);
  f4.writeUInt16BE(entrySelector, 10);
  f4.writeUInt16BE(rangeShift, 12);

  let pEnd = 14;
  let pStart = 16 + segCount * 2;
  let pDelta = pStart + segCount * 2;
  let pOffset = pDelta + segCount * 2;
  for (const seg of segments) {
    f4.writeUInt16BE(seg.end, pEnd);
    f4.writeUInt16BE(seg.start, pStart);
    f4.writeUInt16BE((seg.startGid - seg.start) & 0xffff, pDelta);
    f4.writeUInt16BE(0, pOffset);
    pEnd += 2;
    pStart += 2;
    pDelta += 2;
    pOffset += 2;
  }
  f4.writeUInt16BE(0xffff, pEnd);
  f4.writeUInt16BE(0xffff, pStart);
  f4.writeUInt16BE(1, pDelta);
  f4.writeUInt16BE(0, pOffset);

  const f12Len = 16 + segments.length * 12;
  const f12 = Buffer.alloc(f12Len);
  f12.writeUInt16BE(12, 0);
  f12.writeUInt16BE(0, 2);
  f12.writeUInt32BE(f12Len, 4);
  f12.writeUInt32BE(0, 8);
  f12.writeUInt32BE(segments.length, 12);
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const base = 16 + i * 12;
    f12.writeUInt32BE(seg.start, base);
    f12.writeUInt32BE(seg.end, base + 4);
    f12.writeUInt32BE(seg.startGid, base + 8);
  }

  const headerLen = 4 + 4 * 8;
  const f4Off = headerLen;
  const f12Off = f4Off + f4.length;
  const hdr = Buffer.alloc(headerLen);
  hdr.writeUInt16BE(0, 0);
  hdr.writeUInt16BE(4, 2);
  [
    [0, 3, f4Off],
    [0, 4, f12Off],
    [3, 1, f4Off],
    [3, 10, f12Off],
  ].forEach(([pid, eid, off], idx) => {
    const p = 4 + idx * 8;
    hdr.writeUInt16BE(pid, p);
    hdr.writeUInt16BE(eid, p + 2);
    hdr.writeUInt32BE(off, p + 4);
  });
  return Buffer.concat([hdr, f4, f12]);
}

function buildHeadTable(bounds) {
  const b = Buffer.alloc(54);
  b.writeUInt32BE(0x00010000, 0);
  b.writeUInt32BE(0x00010000, 4);
  b.writeUInt32BE(0, 8);
  b.writeUInt32BE(0x5f0f3cf5, 12);
  b.writeUInt16BE(0x000b, 16);
  b.writeUInt16BE(UPM, 18);
  b.writeInt16BE(bounds.minX, 36);
  b.writeInt16BE(bounds.minY, 38);
  b.writeInt16BE(bounds.maxX, 40);
  b.writeInt16BE(bounds.maxY, 42);
  b.writeUInt16BE(0, 44);
  b.writeUInt16BE(8, 46);
  b.writeInt16BE(2, 48);
  b.writeInt16BE(0, 50);
  b.writeInt16BE(0, 52);
  return b;
}

function buildHheaTable(glyphs, ascender, descender) {
  const b = Buffer.alloc(36);
  const maxWidth = glyphs.reduce((m, g) => Math.max(m, g.width), 0);
  const minLsb = glyphs.reduce((m, g) => Math.min(m, g.lsb), 0);
  const minRsb = glyphs.reduce((m, g) => Math.min(m, g.width - g.bounds.maxX), 0);
  const maxXExtent = glyphs.reduce((m, g) => Math.max(m, g.bounds.maxX), 0);
  b.writeUInt32BE(0x00010000, 0);
  b.writeInt16BE(ascender, 4);
  b.writeInt16BE(descender, 6);
  b.writeInt16BE(0, 8);
  b.writeUInt16BE(maxWidth, 10);
  b.writeInt16BE(minLsb, 12);
  b.writeInt16BE(minRsb, 14);
  b.writeInt16BE(maxXExtent, 16);
  b.writeInt16BE(1, 18);
  b.writeInt16BE(0, 20);
  b.writeUInt16BE(glyphs.length, 34);
  return b;
}

function buildHmtxTable(glyphs) {
  const b = Buffer.alloc(glyphs.length * 4);
  glyphs.forEach((g, idx) => {
    b.writeUInt16BE(g.width, idx * 4);
    b.writeInt16BE(g.lsb, idx * 4 + 2);
  });
  return b;
}

function buildMaxpTable(numGlyphs) {
  const b = Buffer.alloc(6);
  b.writeUInt32BE(0x00005000, 0);
  b.writeUInt16BE(numGlyphs, 4);
  return b;
}

function buildOs2Table(glyphs, ascender, descender) {
  const b = Buffer.alloc(96);
  const avgWidth = Math.round(glyphs.reduce((s, g) => s + g.width, 0) / glyphs.length);
  const nonZero = glyphs.slice(1);
  const firstCp = nonZero.reduce((m, g) => Math.min(m, g.cp), 0xffff);
  const lastCp = nonZero.reduce((m, g) => Math.max(m, g.cp), 0);
  b.writeUInt16BE(4, 0);
  b.writeInt16BE(avgWidth, 2);
  b.writeUInt16BE(400, 4);
  b.writeUInt16BE(5, 6);
  b.writeUInt16BE(0, 8);
  b.writeInt16BE(650, 10);
  b.writeInt16BE(600, 12);
  b.writeInt16BE(0, 14);
  b.writeInt16BE(75, 16);
  b.writeInt16BE(650, 18);
  b.writeInt16BE(600, 20);
  b.writeInt16BE(0, 22);
  b.writeInt16BE(350, 24);
  b.writeInt16BE(50, 26);
  b.writeInt16BE(300, 28);
  b.writeUInt32BE(0, 42);
  b.writeUInt32BE(1 << (60 - 32), 46); // Private Use Area
  b.write('HRFA', 58, 4, 'ascii');
  b.writeUInt16BE(0x00c0, 62);
  b.writeUInt16BE(firstCp, 64);
  b.writeUInt16BE(lastCp, 66);
  b.writeInt16BE(ascender, 68);
  b.writeInt16BE(descender, 70);
  b.writeInt16BE(0, 72);
  b.writeUInt16BE(Math.max(0, ascender), 74);
  b.writeUInt16BE(Math.max(0, -descender), 76);
  b.writeUInt32BE(1, 78);
  b.writeInt16BE(500, 86);
  b.writeInt16BE(700, 88);
  b.writeUInt16BE(0, 90);
  b.writeUInt16BE(0x0020, 92);
  b.writeUInt16BE(1, 94);
  return b;
}

function encodeUtf16Be(str) {
  const b = Buffer.alloc(str.length * 2);
  for (let i = 0; i < str.length; i += 1) {
    b.writeUInt16BE(str.charCodeAt(i), i * 2);
  }
  return b;
}

function buildNameTable(meta) {
  const entries = [
    [0, meta.notice],
    [1, meta.familyName],
    [2, 'Regular'],
    [3, `Hrifa:${meta.psName}:1.0`],
    [4, meta.fullName],
    [5, 'Version 1.000'],
    [6, meta.psName],
    [13, 'SIL Open Font License 1.1'],
  ];
  const encoded = entries.map(([id, text]) => ({ id, buf: encodeUtf16Be(text) }));
  const headerLen = 6 + encoded.length * 12;
  const totalStringLen = encoded.reduce((s, e) => s + e.buf.length, 0);
  const out = Buffer.alloc(headerLen + totalStringLen);
  out.writeUInt16BE(0, 0);
  out.writeUInt16BE(encoded.length, 2);
  out.writeUInt16BE(headerLen, 4);
  let strOff = 0;
  encoded.forEach((e, idx) => {
    const p = 6 + idx * 12;
    out.writeUInt16BE(3, p);
    out.writeUInt16BE(1, p + 2);
    out.writeUInt16BE(0x0409, p + 4);
    out.writeUInt16BE(e.id, p + 6);
    out.writeUInt16BE(e.buf.length, p + 8);
    out.writeUInt16BE(strOff, p + 10);
    e.buf.copy(out, headerLen + strOff);
    strOff += e.buf.length;
  });
  return out;
}

function buildPostTable() {
  const b = Buffer.alloc(32);
  b.writeUInt32BE(0x00030000, 0);
  b.writeInt16BE(-100, 8);
  b.writeInt16BE(50, 10);
  return b;
}

function sfntChecksum(buf) {
  let sum = 0;
  const padLen = Math.ceil(buf.length / 4) * 4;
  for (let i = 0; i < padLen; i += 4) {
    const b0 = i < buf.length ? buf[i] : 0;
    const b1 = i + 1 < buf.length ? buf[i + 1] : 0;
    const b2 = i + 2 < buf.length ? buf[i + 2] : 0;
    const b3 = i + 3 < buf.length ? buf[i + 3] : 0;
    const word = ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
    sum = (sum + word) >>> 0;
  }
  return sum >>> 0;
}

function pad4(buf) {
  const rem = buf.length % 4;
  return rem === 0 ? buf : Buffer.concat([buf, Buffer.alloc(4 - rem)]);
}

function buildWoff1(tableMap) {
  const tags = [...tableMap.keys()].sort();
  const numTables = tags.length;
  let searchRange = 16;
  let entrySelector = 0;
  while (searchRange * 2 <= numTables * 16) {
    searchRange *= 2;
    entrySelector += 1;
  }
  const rangeShift = numTables * 16 - searchRange;
  const sfntDirLen = 12 + numTables * 16;
  const sfntHeader = Buffer.alloc(sfntDirLen);
  sfntHeader.write('OTTO', 0, 4, 'ascii');
  sfntHeader.writeUInt16BE(numTables, 4);
  sfntHeader.writeUInt16BE(searchRange, 6);
  sfntHeader.writeUInt16BE(entrySelector, 8);
  sfntHeader.writeUInt16BE(rangeShift, 10);

  let sfntOff = sfntDirLen;
  let totalSfntSum = 0;
  const entries = tags.map((tag, idx) => {
    const data = tableMap.get(tag);
    const cs = sfntChecksum(data);
    const p = 12 + idx * 16;
    sfntHeader.write(tag, p, 4, 'ascii');
    sfntHeader.writeUInt32BE(cs, p + 4);
    sfntHeader.writeUInt32BE(sfntOff, p + 8);
    sfntHeader.writeUInt32BE(data.length, p + 12);
    sfntOff += pad4(data).length;
    totalSfntSum = (totalSfntSum + cs) >>> 0;
    return { tag, data, checksum: cs };
  });

  totalSfntSum = (totalSfntSum + sfntChecksum(sfntHeader)) >>> 0;
  const checkSumAdjustment = (0xb1b0afba - totalSfntSum) >>> 0;
  const headEntry = entries.find((e) => e.tag === 'head');
  headEntry.data.writeUInt32BE(checkSumAdjustment, 8);

  const woffDirLen = 44 + numTables * 20;
  let woffOff = woffDirLen;
  const woffDir = Buffer.alloc(numTables * 20);
  const woffPayloads = [];
  entries.forEach((entry, idx) => {
    const compressed = zlib.deflateSync(entry.data, { level: 9 });
    const payload = compressed.length < entry.data.length ? compressed : entry.data;
    const padded = pad4(payload);
    const p = idx * 20;
    woffDir.write(entry.tag, p, 4, 'ascii');
    woffDir.writeUInt32BE(woffOff, p + 4);
    woffDir.writeUInt32BE(payload.length, p + 8);
    woffDir.writeUInt32BE(entry.data.length, p + 12);
    woffDir.writeUInt32BE(entry.checksum, p + 16);
    woffPayloads.push(padded);
    woffOff += padded.length;
  });

  const woffHeader = Buffer.alloc(44);
  woffHeader.write('wOFF', 0, 4, 'ascii');
  woffHeader.write('OTTO', 4, 4, 'ascii');
  woffHeader.writeUInt32BE(woffOff, 8);
  woffHeader.writeUInt16BE(numTables, 12);
  woffHeader.writeUInt16BE(0, 14);
  woffHeader.writeUInt32BE(sfntOff, 16);
  woffHeader.writeUInt16BE(1, 20);
  woffHeader.writeUInt16BE(0, 22);
  return Buffer.concat([woffHeader, woffDir, ...woffPayloads]);
}

function serializeCffWoff(meta, glyphSpecs, ascender, descender) {
  const sorted = [...glyphSpecs].sort((a, b) => a.cp - b.cp);
  const glyphs = [
    {
      cp: 0,
      width: 500,
      lsb: 0,
      bounds: { minX: 0, maxX: 0, minY: 0, maxY: 0 },
      charstring: encodeCharstring([], 500),
    },
  ];
  const globalBounds = {
    minX: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
  };

  for (const spec of sorted) {
    const { cmds, bounds } = roundCmdsAndBounds(spec.cmds);
    const width = Math.max(1, Math.round(spec.width));
    const lsb = Math.round(bounds.minX);
    glyphs.push({
      cp: spec.cp,
      width,
      lsb,
      bounds,
      charstring: encodeCharstring(cmds, width),
    });
    globalBounds.minX = Math.min(globalBounds.minX, bounds.minX);
    globalBounds.maxX = Math.max(globalBounds.maxX, bounds.maxX);
    globalBounds.minY = Math.min(globalBounds.minY, bounds.minY);
    globalBounds.maxY = Math.max(globalBounds.maxY, bounds.maxY);
  }

  const outTables = new Map();
  outTables.set('CFF ', buildCffTable(meta, glyphs, globalBounds));
  outTables.set('OS/2', buildOs2Table(glyphs, ascender, descender));
  outTables.set('cmap', buildCmapTable(glyphs));
  outTables.set('head', buildHeadTable(globalBounds));
  outTables.set('hhea', buildHheaTable(glyphs, ascender, descender));
  outTables.set('hmtx', buildHmtxTable(glyphs));
  outTables.set('maxp', buildMaxpTable(glyphs.length));
  outTables.set('name', buildNameTable(meta));
  outTables.set('post', buildPostTable());

  return { buf: buildWoff1(outTables), glyphs, globalBounds };
}

// ---------------------------------------------------------------------------
// 4. Font 1: `BravuraHouseGlyphs.woff` (SMuFL Noteheads + Boulez Straight Flags)
// ---------------------------------------------------------------------------

/**
 * Generates SMuFL notehead & Boulez flag cubic commands in Font Y-up (1 sp = 250 UPM).
 * Matches locked spec: notehead=100%/whole=95%/round=70%/full=10%/side/bravura,
 * flag=1.20sp×0.50sp@14° (gap 0.25sp).
 */
function buildMusicGlyphSpecs() {
  const S = SMUFL_SP / 200; // 1.25: converts 200-UPM/sp mock geometry -> 250-UPM/sp SMuFL
  const t = 0.7; // 70% uprightness
  const full = 0.1; // 10% shoulder fullness
  const lerp = (a, b) => a + (b - a) * t;

  // Convert centered-SVG (x, yDown) in 200-UPM/sp to SMuFL Font Y-up (250-UPM/sp) with horizontal scaleX.
  const toFont = (x, yDown, scaleX = 1) => [x * scaleX * S, -yDown * S];

  function buildMorphedBlackOrHalfOuter(isHalf, scaleX) {
    const b = isHalf
      ? [
          78, 100, 210, 100, 236, -7, 236, -34, 236, -74, 203, -100, 157, -100, 38, -100, 0, -8, 0,
          34, 0, 76, 34, 100,
        ]
      : [
          78, 100, 149, 100, 236, 34, 236, -34, 236, -74, 204, -100, 158, -100, 70, -100, 0, -35, 0,
          34, 0, 75, 34, 100,
        ];
    const r = [
      112, 100, 180.4, 100, 236, 53, 236, -5, 236, -63, 192.4, -100, 124, -100, 55.6, -100, 0, -53,
      0, 5, 0, 63, 43.6, 100,
    ];
    const p = b.map((v, i) => lerp(v, r[i]));
    p[2] += (232 - p[2]) * (full * 0.85);
    p[5] += (92 - p[5]) * (full * 0.85);
    p[14] += (4 - p[14]) * (full * 0.85);
    p[17] += (-92 - p[17]) * (full * 0.85);

    // Outer loop in Font Y-up: (78,-100)->(236,+34)->(158,+100)->(0,-34) is CCW (solid).
    const pt = (ix, iy) => toFont(p[ix], p[iy], scaleX);
    const [mX, mY] = pt(0, 1);
    const seg = (i1, i2, i3, i4, i5, i6) => {
      const [x1, y1] = pt(i1, i2);
      const [x2, y2] = pt(i3, i4);
      const [x, y] = pt(i5, i6);
      return { op: 'C', x1, y1, x2, y2, x, y };
    };
    return [
      { op: 'M', x: mX, y: mY },
      seg(2, 3, 4, 5, 6, 7),
      seg(8, 9, 10, 11, 12, 13),
      seg(14, 15, 16, 17, 18, 19),
      seg(20, 21, 22, 23, 0, 1),
    ];
  }

  function buildRealHalfInner(scaleX) {
    // Side-weighted rotation of real Bravura noteheadHalf inner contour (-14° * t).
    const rad = (-14 * t * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const sx = (1 - 0.02 * t) * (1 + full * 0.04);
    const sy = (1 - 0.07 * t) * (1 + full * 0.06);
    const cx = 118;
    const tr = (x, yDown) => {
      const dx = (x - cx) * sx;
      const dy = yDown * sy;
      return toFont(cx + dx * cos - dy * sin, dx * sin + dy * cos, scaleX);
    };
    // Real Bravura half inner contour in Font Y-up is CW (hole, opposite of outer CCW).
    const c = (a, b, d, e, g, h) => {
      const [x1, y1] = tr(a, b);
      const [x2, y2] = tr(d, e);
      const [x, y] = tr(g, h);
      return { op: 'C', x1, y1, x2, y2, x, y };
    };
    const [mx, my] = tr(138, 37);
    return [
      { op: 'M', x: mx, y: my },
      c(102, 61, 78, 70, 60, 70),
      c(43, 70, 34, 61, 28, 51),
      c(26, 46, 23, 41, 23, 35),
      c(23, 18, 41, -4, 96, -36),
      c(136, -59, 161, -67, 177, -67),
      c(192, -67, 201, -60, 206, -50),
      c(209, -46, 211, -41, 211, -35),
      c(211, -19, 194, 0, 138, 37),
    ];
  }

  function buildWholeNotehead(scaleX) {
    const pW = [
      173, -100, 66, -100, 0, -56, 0, -2, 0, 52, 46, 100, 165, 100, 296, 100, 338, 54, 338, -2, 338,
      -58, 247, -100,
    ];
    pW[2] += (28 - pW[2]) * (full * 0.6);
    pW[5] += (-86 - pW[5]) * (full * 0.6);
    pW[9] += (86 - pW[9]) * (full * 0.6);
    pW[10] += (22 - pW[10]) * (full * 0.6);
    pW[14] += (316 - pW[14]) * (full * 0.6);
    pW[17] += (86 - pW[17]) * (full * 0.6);
    pW[21] += (-86 - pW[21]) * (full * 0.6);
    pW[22] += (310 - pW[22]) * (full * 0.6);

    const pt = (ix, iy) => toFont(pW[ix], pW[iy], scaleX);
    const [mx, my] = pt(0, 1);
    const seg = (i1, i2, i3, i4, i5, i6) => {
      const [x1, y1] = pt(i1, i2);
      const [x2, y2] = pt(i3, i4);
      const [x, y] = pt(i5, i6);
      return { op: 'C', x1, y1, x2, y2, x, y };
    };
    const outer = [
      { op: 'M', x: mx, y: my },
      seg(2, 3, 4, 5, 6, 7),
      seg(8, 9, 10, 11, 12, 13),
      seg(14, 15, 16, 17, 18, 19),
      seg(20, 21, 22, 23, 0, 1),
    ];

    const wRad = (-14 * t * Math.PI) / 180;
    const wc = Math.cos(wRad);
    const ws = Math.sin(wRad);
    const wtr = (x, yDown) => {
      const dx = x - 169;
      return toFont(169 + dx * wc - yDown * ws, dx * ws + yDown * wc, scaleX);
    };
    const wcSeg = (a, b, d, e, g, h) => {
      const [x1, y1] = wtr(a, b);
      const [x2, y2] = wtr(d, e);
      const [x, y] = wtr(g, h);
      return { op: 'C', x1, y1, x2, y2, x, y };
    };
    const [imx, imy] = wtr(89, -50);
    const inner = [
      { op: 'M', x: imx, y: imy },
      wcSeg(98, -78, 127, -82, 152, -82),
      wcSeg(207, -82, 251, -23, 251, 25),
      wcSeg(251, 30, 250, 35, 250, 40),
      wcSeg(246, 60, 234, 74, 214, 78),
      wcSeg(206, 81, 198, 82, 190, 82),
      wcSeg(182, 82, 176, 81, 169, 78),
      wcSeg(155, 74, 142, 67, 131, 58),
      wcSeg(125, 52, 119, 46, 114, 40),
      wcSeg(98, 22, 86, -6, 86, -31),
      wcSeg(86, -38, 87, -44, 89, -50),
    ];
    return [...outer, ...inner];
  }

  /**
   * Boulez straight flags in Font Y-up (1 sp = 250 UPM):
   * - Up-stem flags: top-left at (0, 0) (`yMax = 0`), bars drop downward into `-Y`.
   * - Down-stem flags: bottom-left at (0, 0) (`yMin = 0`), bars rise upward into `+Y`.
   * VexFlow `StaveNote.getFlagPosition()` aligns `actualBoundingBoxAscent`/`Descent` cleanly
   * onto the stem tip so the stem terminates 2px inside our 5px-thick flag with zero gap!
   */
  function buildBoulezFlagCmds(count, isUp) {
    const len = 1.2 * SMUFL_SP; // 300 UPM (1.20 sp)
    const thick = 0.5 * SMUFL_SP; // 125 UPM (0.50 sp)
    const gap = 0.25 * SMUFL_SP; // 62.5 UPM (0.25 sp)
    const slope = Math.tan((14 * Math.PI) / 180) * len; // 74.8 UPM (14°, 1:4 slope)
    const cmds = [];
    for (let i = 0; i < count; i += 1) {
      if (isUp) {
        const yTop = -i * (thick + gap);
        const yBot = yTop - thick;
        // CCW in Font Y-up: top-left -> bottom-left -> bottom-right -> top-right -> top-left
        cmds.push(
          { op: 'M', x: 0, y: yTop },
          { op: 'L', x: 0, y: yBot },
          { op: 'L', x: len, y: yBot - slope },
          { op: 'L', x: len, y: yTop - slope },
          { op: 'L', x: 0, y: yTop }
        );
      } else {
        const yBot = i * (thick + gap);
        const yTop = yBot + thick;
        cmds.push(
          { op: 'M', x: 0, y: yTop },
          { op: 'L', x: 0, y: yBot },
          { op: 'L', x: len, y: yBot + slope },
          { op: 'L', x: len, y: yTop + slope },
          { op: 'L', x: 0, y: yTop }
        );
      }
    }
    return cmds;
  }

  const blackW = Math.round(236 * 1.0 * S); // 295 UPM (1.18 sp)
  const wholeW = Math.round(338 * 0.95 * S); // 401 UPM (1.605 sp)
  const flagW = Math.round(1.2 * SMUFL_SP); // 300 UPM (1.20 sp)

  const specs = [
    { cp: 0xe0a2, width: wholeW, cmds: buildWholeNotehead(0.95) },
    {
      cp: 0xe0a3,
      width: blackW,
      cmds: [...buildMorphedBlackOrHalfOuter(true, 1.0), ...buildRealHalfInner(1.0)],
    },
    { cp: 0xe0a4, width: blackW, cmds: buildMorphedBlackOrHalfOuter(false, 1.0) },
  ];

  const flagMap = [
    [0xe240, 1, true],
    [0xe241, 1, false],
    [0xe242, 2, true],
    [0xe243, 2, false],
    [0xe244, 3, true],
    [0xe245, 3, false],
    [0xe246, 4, true],
    [0xe247, 4, false],
    [0xe248, 5, true],
    [0xe249, 5, false],
  ];
  for (const [cp, count, isUp] of flagMap) {
    specs.push({ cp, width: flagW, cmds: buildBoulezFlagCmds(count, isUp) });
  }

  return specs;
}

// ---------------------------------------------------------------------------
// 5. Fonts 2 & 3: Precomposed SMuFL Dynamic Fonts (`HrifaDynSerif`, `HrifaDynSans`)
// ---------------------------------------------------------------------------

const SMUFL_DYNAMICS = [
  [0xe520, 'p'],
  [0xe521, 'm'],
  [0xe522, 'f'],
  [0xe523, 'r'],
  [0xe524, 's'],
  [0xe525, 'z'],
  [0xe52a, 'ppp'],
  [0xe52b, 'pp'],
  [0xe52c, 'mp'],
  [0xe52d, 'mf'],
  [0xe52e, 'pf'],
  [0xe52f, 'ff'],
  [0xe530, 'fff'],
  [0xe534, 'fp'],
  [0xe535, 'fz'],
  [0xe536, 'sf'],
  [0xe539, 'sfz'],
  [0xe53c, 'rf'],
  [0xe53d, 'rfz'],
];

function buildPlexDynSpecs() {
  const ttfPath = path.join(SOURCE_FONTS_DIR, 'IBMPlexSerif-BoldItalic.ttf');
  const parsed = parseTtfGlyphs(ttfPath, ['p', 'm', 'f', 'r', 's', 'z']);

  // Locked Serif House dynamics spec:
  // slant=15°, f-desc=100%, track=2, w=115% (slant-compensated), widened f crossbar (+54/-62 UPM).
  const widthScale = 1.15;
  const targetTan = Math.tan((15 * Math.PI) / 180);
  const nativeTan = 0.25; // IBMPlexSerif-BoldItalic native stem slope
  // In Font Y-up: x' = scale * (widthScale * x + deltaSkewYUp * y).
  // Native slant has x = nativeTan * y -> after widthScale: widthScale * nativeTan * y.
  // Adding deltaSkewYUp * y yields targetTan * y => deltaSkewYUp = targetTan - nativeTan * widthScale.
  const deltaSkewYUp = targetTan - nativeTan * widthScale;
  const scale = SMUFL_DYN_BODY_UPM / 536; // 281 / 536 = 0.5243 -> exact 1:1 match with Bravura.woff2
  const trackUpm = 2 * 10;

  const PLEX_PAIR_KERN = {
    pp: -24,
    mp: -24,
    mf: 10,
    pf: 12,
    ff: 84,
    fp: 24,
    sf: 22,
    rf: 20,
    fz: 20,
  };

  function plexLetterContours(ch) {
    const raw = parsed.glyphs[ch].contours;
    if (ch === 'p') {
      const pDrop = 78; // 100% extension along exact 0.24 stem slope
      const slope = 0.24;
      return raw.map((c, ci) =>
        c.map((pt) =>
          ci === 0 && pt.y <= -50
            ? { x: pt.x - slope * pDrop, y: pt.y - pDrop, on: pt.on }
            : { x: pt.x, y: pt.y, on: pt.on }
        )
      );
    }
    if (ch === 'f') {
      const fDrop = 88;
      const fLift = 88;
      const slope = 0.25;
      return raw.map((c) =>
        c.map((pt) => {
          if (pt.y <= -20) {
            return { x: pt.x - slope * fDrop, y: pt.y - fDrop, on: pt.on };
          }
          if (pt.y >= 550) {
            return { x: pt.x + slope * fLift, y: pt.y + fLift, on: pt.on };
          }
          if (pt.y >= 450 && pt.y <= 535) {
            if (pt.x <= 95) {
              return { x: pt.x - 54, y: pt.y, on: pt.on };
            }
            if (pt.x >= 360) {
              return { x: pt.x + 62, y: pt.y, on: pt.on };
            }
          }
          return { x: pt.x, y: pt.y, on: pt.on };
        })
      );
    }
    return raw;
  }

  return SMUFL_DYNAMICS.map(([cp, text]) => {
    const isTripleP = text.length >= 3 && /^p+$/.test(text);
    let cursorX = 0;
    const cmds = [];
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      const prev = i > 0 ? text[i - 1] : '';
      const pair = prev + ch;
      if (i > 0) {
        cursorX += trackUpm + (PLEX_PAIR_KERN[pair] || 0) + (isTripleP ? -4 : 0);
      }
      const letterCmds = ttContoursToCubicCmds(plexLetterContours(ch));
      const offsetX = cursorX;
      const placed = transformCubicCmds(letterCmds, (x, y) => [
        ((x + offsetX) * widthScale + deltaSkewYUp * y) * scale,
        y * scale,
      ]);
      cmds.push(...placed);
      cursorX += parsed.glyphs[ch].adv;
    }
    return { cp, width: Math.round(cursorX * widthScale * scale), cmds };
  });
}

/** Splits a cubic Bezier segment at `t in (0, 1)` via De Casteljau into `[left, right]`. */
function splitCubicSegment(seg, t) {
  const lerp = (a, b) => a + (b - a) * t;
  const q0x = lerp(seg.x0, seg.x1);
  const q0y = lerp(seg.y0, seg.y1);
  const q1x = lerp(seg.x1, seg.x2);
  const q1y = lerp(seg.y1, seg.y2);
  const q2x = lerp(seg.x2, seg.x);
  const q2y = lerp(seg.y2, seg.y);
  const r0x = lerp(q0x, q1x);
  const r0y = lerp(q0y, q1y);
  const r1x = lerp(q1x, q2x);
  const r1y = lerp(q1y, q2y);
  const sx = lerp(r0x, r1x);
  const sy = lerp(r0y, r1y);
  return [
    { op: 'C', x0: seg.x0, y0: seg.y0, x1: q0x, y1: q0y, x2: r0x, y2: r0y, x: sx, y: sy },
    { op: 'C', x0: sx, y0: sy, x1: r1x, y1: r1y, x2: q2x, y2: q2y, x: seg.x, y: seg.y },
  ];
}

/**
 * Analytically unions a 4-vertex slanted stem parallelogram with a CCW curved contour crossing its
 * right edge (used for Jost `p` and `r`, whose source TTF stores overlapping stem + bowl/arm
 * contours that cause even-odd XOR cutouts in CFF rasterizers like Windows DirectWrite).
 */
function mergeJostStemAndRightCurve(stemContour, curveContour) {
  const sortedY = [...stemContour].sort((a, b) => b.y - a.y);
  const topPair = sortedY.slice(0, 2).sort((a, b) => a.x - b.x);
  const botPair = sortedY.slice(2, 4).sort((a, b) => a.x - b.x);
  const topLeft = topPair[0];
  const topRight = topPair[1];
  const botLeft = botPair[0];
  const botRight = botPair[1];
  const slopeR = (topRight.x - botRight.x) / (topRight.y - botRight.y);
  const signedRightDist = (x, y) => x - (botRight.x + slopeR * (y - botRight.y));

  const rawCmds = ttContoursToCubicCmds([curveContour]);
  const segs = [];
  let cx = 0;
  let cy = 0;
  for (const c of rawCmds) {
    if (c.op === 'M') {
      cx = c.x;
      cy = c.y;
    } else if (c.op === 'L') {
      if (c.x !== cx || c.y !== cy) {
        segs.push({ op: 'L', x0: cx, y0: cy, x: c.x, y: c.y });
      }
      cx = c.x;
      cy = c.y;
    } else {
      segs.push({
        op: 'C',
        x0: cx,
        y0: cy,
        x1: c.x1,
        y1: c.y1,
        x2: c.x2,
        y2: c.y2,
        x: c.x,
        y: c.y,
      });
      cx = c.x;
      cy = c.y;
    }
  }

  const evalSeg = (seg, t) => {
    if (seg.op === 'L') {
      return [seg.x0 + (seg.x - seg.x0) * t, seg.y0 + (seg.y - seg.y0) * t];
    }
    const m = 1 - t;
    return [
      m * m * m * seg.x0 + 3 * m * m * t * seg.x1 + 3 * m * t * t * seg.x2 + t * t * t * seg.x,
      m * m * m * seg.y0 + 3 * m * m * t * seg.y1 + 3 * m * t * t * seg.y2 + t * t * t * seg.y,
    ];
  };

  let enterHit = null;
  let exitHit = null;
  for (let idx = 0; idx < segs.length; idx += 1) {
    const seg = segs[idx];
    const f0 = signedRightDist(seg.x0, seg.y0);
    const f1 = signedRightDist(seg.x, seg.y);
    if ((f0 <= 0 && f1 > 0) || (f0 >= 0 && f1 < 0)) {
      let lo = 0;
      let hi = 1;
      for (let k = 0; k < 32; k += 1) {
        const mid = (lo + hi) / 2;
        const [mx, my] = evalSeg(seg, mid);
        if (f0 <= 0 === signedRightDist(mx, my) <= 0) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      const t = (lo + hi) / 2;
      if (f0 <= 0) {
        enterHit = { idx, t };
      } else {
        exitHit = { idx, t };
      }
    }
  }

  if (!enterHit || !exitHit) {
    return ttContoursToCubicCmds([stemContour, curveContour]);
  }

  const splitAt = (seg, t) => {
    if (seg.op === 'L') {
      const [mx, my] = evalSeg(seg, t);
      return [
        { op: 'L', x0: seg.x0, y0: seg.y0, x: mx, y: my },
        { op: 'L', x0: mx, y0: my, x: seg.x, y: seg.y },
      ];
    }
    return splitCubicSegment(seg, t);
  };

  const rightSegs = [];
  const [, enterTail] = splitAt(segs[enterHit.idx], enterHit.t);
  const [exitHead] = splitAt(segs[exitHit.idx], exitHit.t);
  rightSegs.push(enterTail);
  for (let i = (enterHit.idx + 1) % segs.length; i !== exitHit.idx; i = (i + 1) % segs.length) {
    rightSegs.push(segs[i]);
  }
  rightSegs.push(exitHead);

  const out = [
    { op: 'M', x: topRight.x, y: topRight.y },
    { op: 'L', x: topLeft.x, y: topLeft.y },
    { op: 'L', x: botLeft.x, y: botLeft.y },
    { op: 'L', x: botRight.x, y: botRight.y },
    { op: 'L', x: enterTail.x0, y: enterTail.y0 },
  ];
  for (const s of rightSegs) {
    if (s.op === 'L') {
      out.push({ op: 'L', x: s.x, y: s.y });
    } else {
      out.push({ op: 'C', x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2, x: s.x, y: s.y });
    }
  }
  out.push({ op: 'L', x: topRight.x, y: topRight.y });
  return out;
}

function buildJostDynSpecs() {
  const ttfPath = path.join(SOURCE_FONTS_DIR, 'Jost-SemiBoldItalic.ttf');
  const parsed = parseTtfGlyphs(ttfPath, ['p', 'm', 'f', 'r', 's', 'z']);

  // Locked Sans Serif House dynamics spec:
  // Jost SemiBoldItalic (600), 15° slant, 100% 180°-mirrored hook f, widened f crossbar (-44/+50),
  // per-pair kerning (track=6), 100% width, zero-overlap CFF contours for p/f/r.
  const targetTan = Math.tan((15 * Math.PI) / 180);
  const nativeTan = 0.171;
  const deltaSkewYUp = targetTan - nativeTan;
  const scale = SMUFL_DYN_BODY_UPM / 472; // 281 / 472 = 0.5953 -> exact 1:1 match with Bravura.woff2
  const trackUpm = 6 * 10;

  const JOST_PAIR_KERN = {
    pp: -52,
    mp: -30,
    mf: 24,
    pf: 10,
    ff: 44,
    fp: 14,
    sf: 22,
    rf: 20,
    fz: 18,
  };

  const pDescY = Math.min(...parsed.glyphs.p.contours.flat().map((pt) => pt.y));

  function buildJostFContours() {
    const fConts = parsed.glyphs.f.contours;
    const crossbarRaw = fConts[0].length <= fConts[1].length ? fConts[0] : fConts[1];
    const stemRaw = fConts[0].length > fConts[1].length ? fConts[0] : fConts[1];

    const widenedBar = crossbarRaw.map((pt) => ({
      x: pt.x < 120 ? pt.x - 44 : pt.x > 280 ? pt.x + 50 : pt.x,
      y: pt.y,
      on: pt.on,
    }));
    const barSortedY = [...widenedBar].sort((a, b) => b.y - a.y);
    const barTopPair = barSortedY.slice(0, 2).sort((a, b) => a.x - b.x);
    const barBotPair = barSortedY.slice(2, 4).sort((a, b) => a.x - b.x);
    const barTL = barTopPair[0];
    const barTR = barTopPair[1];
    const barBL = barBotPair[0];
    const barBR = barBotPair[1];
    const yBarTop = barTL.y;
    const yBarBot = barBL.y;

    const baseIdxs = [];
    stemRaw.forEach((pt, idx) => {
      if (pt.on && Math.abs(pt.y) <= 2) {
        baseIdxs.push(idx);
      }
    });
    baseIdxs.sort((a, b) => stemRaw[a].x - stemRaw[b].x);
    const iL = baseIdxs[0];
    const iR = baseIdxs[baseIdxs.length - 1];
    const n = stemRaw.length;
    const topLeftPt = stemRaw[(iL - 1 + n) % n];
    const topRightPt = stemRaw[(iR + 1) % n];
    const baseLeftPt = stemRaw[iL];
    const baseRightPt = stemRaw[iR];

    const descDepth = Math.abs(pDescY || 220);
    const slopeL = (topLeftPt.x - baseLeftPt.x) / topLeftPt.y;
    const slopeR = (topRightPt.x - baseRightPt.x) / topRightPt.y;
    const slopeMid = (slopeL + slopeR) / 2;
    const xCenter0 = (baseLeftPt.x + baseRightPt.x) / 2;

    const topArch = [];
    for (let idx = iR + 1; ; idx = (idx + 1) % n) {
      topArch.push(stemRaw[idx]);
      if (idx === (iL - 1 + n) % n) {
        break;
      }
    }

    const yMidTop = (topLeftPt.y + topRightPt.y) / 2;
    const yPeakTop = Math.max(...topArch.map((pt) => pt.y));
    const archH = yPeakTop - yMidTop;
    const hScale = Math.min(1, descDepth / (archH * 1.02));
    const yMidBot = -descDepth + archH * hScale;
    const xCenterTop = xCenter0 + slopeMid * yMidTop;
    const xCenterBot = xCenter0 + slopeMid * yMidBot;

    const botArch = topArch.map((pt) => {
      const dy = pt.y - yMidTop;
      const dx = pt.x - (xCenterTop + slopeMid * dy);
      const newY = yMidBot - dy * hScale;
      const newX = xCenterBot + slopeMid * (newY - yMidBot) - dx;
      return { x: newX, y: newY, on: pt.on };
    });

    // Analytically splice the widened crossbar into the left & right stem edges as ONE single
    // zero-overlap CCW contour (preventing even-odd XOR cutouts in Windows DirectWrite CFF).
    const xStemL = (y) => baseLeftPt.x + slopeL * y;
    const xStemR = (y) => baseRightPt.x + slopeR * y;
    const mergedF = [
      ...topArch,
      { x: xStemL(yBarTop), y: yBarTop, on: true },
      { x: barTL.x, y: yBarTop, on: true },
      { x: barBL.x, y: yBarBot, on: true },
      { x: xStemL(yBarBot), y: yBarBot, on: true },
      ...botArch,
      { x: xStemR(yBarBot), y: yBarBot, on: true },
      { x: barBR.x, y: yBarBot, on: true },
      { x: barTR.x, y: yBarTop, on: true },
      { x: xStemR(yBarTop), y: yBarTop, on: true },
    ];
    return [mergedF];
  }

  function jostLetterCubicCmds(ch) {
    if (ch === 'f') {
      return ttContoursToCubicCmds(buildJostFContours());
    }
    if (ch === 'p') {
      const [stem, outerBowl, innerHole] = parsed.glyphs.p.contours;
      return [
        ...mergeJostStemAndRightCurve(stem, outerBowl),
        ...ttContoursToCubicCmds([innerHole], 'keep'),
      ];
    }
    if (ch === 'r') {
      const [stem, arm] = parsed.glyphs.r.contours;
      return mergeJostStemAndRightCurve(stem, arm);
    }
    return ttContoursToCubicCmds(parsed.glyphs[ch].contours);
  }

  return SMUFL_DYNAMICS.map(([cp, text]) => {
    const isTripleP = text.length >= 3 && /^p+$/.test(text);
    let cursorX = 0;
    const cmds = [];
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      const prev = i > 0 ? text[i - 1] : '';
      const pair = prev + ch;
      if (i > 0) {
        cursorX += trackUpm + (JOST_PAIR_KERN[pair] || 0) + (isTripleP ? -4 : 0);
      }
      const letterCmds = jostLetterCubicCmds(ch);
      const offsetX = cursorX;
      const placed = transformCubicCmds(letterCmds, (x, y) => [
        (x + offsetX + deltaSkewYUp * y) * scale,
        y * scale,
      ]);
      cmds.push(...placed);
      cursorX += parsed.glyphs[ch].adv;
    }
    return { cp, width: Math.round(cursorX * scale), cmds };
  });
}

// ---------------------------------------------------------------------------
// 6. Main build entry
// ---------------------------------------------------------------------------

function writeFont(filename, meta, specs, ascender, descender) {
  const { buf, glyphs, globalBounds } = serializeCffWoff(meta, specs, ascender, descender);
  const outPath = path.join(PUBLIC_FONTS, filename);
  fs.writeFileSync(outPath, buf);
  const rel = path.relative(SHELL_ROOT, outPath);
  const { minX, minY, maxX, maxY } = globalBounds;
  console.log(
    `Built ${rel} (${buf.length} bytes, ${glyphs.length - 1} glyphs, bbox=[${minX}, ${minY}, ${maxX}, ${maxY}])`
  );
}

function main() {
  writeFont(
    'BravuraHouseGlyphs.woff',
    {
      psName: 'HrifaMusicHouse',
      familyName: 'HrifaMusicHouse',
      fullName: 'Hrifa Music House (Noteheads & Boulez Flags)',
      notice: 'Derived from Bravura (SIL Open Font License 1.1, Steinberg Media Technologies GmbH)',
    },
    buildMusicGlyphSpecs(),
    1000,
    -1000
  );

  writeFont(
    'BravuraHouseDynSerif.woff',
    {
      psName: 'HrifaDynSerif',
      familyName: 'HrifaDynSerif',
      fullName: 'Hrifa House Dynamics Serif',
      notice: 'Derived from IBM Plex Serif (SIL Open Font License 1.1, IBM Corp.)',
    },
    buildPlexDynSpecs(),
    600,
    -250
  );

  writeFont(
    'BravuraHouseDynSans.woff',
    {
      psName: 'HrifaDynSans',
      familyName: 'HrifaDynSans',
      fullName: 'Hrifa House Dynamics Sans',
      notice: 'Derived from Jost (SIL Open Font License 1.1, The Jost Project Authors)',
    },
    buildJostDynSpecs(),
    600,
    -250
  );
}

main();
