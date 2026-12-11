#!/usr/bin/env node
/**
 * Builds `public/fonts/BravuraAccidentalsInline.woff` — a compact, lossless OpenType CFF webfont
 * containing ONLY the SMuFL standard and Sagittal accidental codepoints (`U+E260–E26F`,
 * `U+E300–E49F`) extracted from our OFL-licensed `public/fonts/BravuraText.woff`.
 *
 * Every glyph outline is scaled to natural 1:1 text size and vertically centered onto the Latin
 * cap-height midline (~355 / 1000 UPM) inside the font itself so flats, sharps, naturals, and
 * all upward/downward Sagittal accidentals sit on the exact same plane as `C`, `B`, `3`, `#`, `+`
 * across the entire app without any CSS vertical offset hacks.
 *
 * Usage (from `shell/`):
 *   node scripts/build-inline-accidentals-font.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHELL_ROOT = path.resolve(__dirname, '..');
const SOURCE_WOFF = path.join(SHELL_ROOT, 'public', 'fonts', 'BravuraText.woff');
const TARGET_WOFF = path.join(SHELL_ROOT, 'public', 'fonts', 'BravuraAccidentalsInline.woff');

const UPM = 1000;
const TARGET_CENTER_Y = 365;
const SAGITTAL_SCALE = 2.45;
const STANDARD_SCALE = 1.95;
const MAX_GLYPH_HEIGHT = 1050;
const SIDEBEARING = 75;

function isTargetCodepoint(cp) {
  return (cp >= 0xe260 && cp <= 0xe26f) || (cp >= 0xe300 && cp <= 0xe49f);
}

// ---------------------------------------------------------------------------
// 1. WOFF 1.0 reader
// ---------------------------------------------------------------------------

function readWoffTables(buf) {
  const sig = buf.toString('ascii', 0, 4);
  if (sig !== 'wOFF') {
    throw new Error(`Expected wOFF signature, got ${sig}`);
  }
  const numTables = buf.readUInt16BE(12);
  const tables = new Map();
  for (let i = 0; i < numTables; i += 1) {
    const off = 44 + i * 20;
    const tag = buf.toString('ascii', off, off + 4);
    const offset = buf.readUInt32BE(off + 4);
    const compLen = buf.readUInt32BE(off + 8);
    const origLen = buf.readUInt32BE(off + 12);
    const raw = buf.subarray(offset, offset + compLen);
    tables.set(tag, compLen < origLen ? zlib.inflateSync(raw) : Buffer.from(raw));
  }
  return tables;
}

function readCmapFormat12(cmap) {
  const nSub = cmap.readUInt16BE(2);
  const map = new Map();
  for (let i = 0; i < nSub; i += 1) {
    const subOff = cmap.readUInt32BE(8 + i * 8);
    if (cmap.readUInt16BE(subOff) !== 12) {
      continue;
    }
    const nGroups = cmap.readUInt32BE(subOff + 12);
    for (let g = 0; g < nGroups; g += 1) {
      const start = cmap.readUInt32BE(subOff + 16 + g * 12);
      const end = cmap.readUInt32BE(subOff + 20 + g * 12);
      const startGid = cmap.readUInt32BE(subOff + 24 + g * 12);
      for (let cp = start; cp <= end; cp += 1) {
        if (isTargetCodepoint(cp)) {
          map.set(cp, startGid + (cp - start));
        }
      }
    }
    break;
  }
  return map;
}

// ---------------------------------------------------------------------------
// 2. CFF Type 2 charstring reader -> exact absolute cubic path commands
// ---------------------------------------------------------------------------

function readCffIndex(buf, pos) {
  const count = buf.readUInt16BE(pos);
  pos += 2;
  if (count === 0) {
    return { items: [], end: pos };
  }
  const offSize = buf[pos++];
  const readOff = (p) => {
    let v = 0;
    for (let k = 0; k < offSize; k += 1) {
      v = (v << 8) | buf[p + k];
    }
    return v;
  };
  const offsets = [];
  for (let i = 0; i <= count; i += 1) {
    offsets.push(readOff(pos + i * offSize));
  }
  const dataStart = pos + (count + 1) * offSize - 1;
  const items = [];
  for (let i = 0; i < count; i += 1) {
    items.push(buf.subarray(dataStart + offsets[i], dataStart + offsets[i + 1]));
  }
  return { items, end: dataStart + offsets[count] };
}

function parseDict(buf) {
  const entries = new Map();
  let st = [];
  for (let i = 0; i < buf.length;) {
    const b0 = buf[i++];
    if (b0 >= 32 && b0 <= 246) {
      st.push(b0 - 139);
    } else if (b0 >= 247 && b0 <= 250) {
      st.push((b0 - 247) * 256 + buf[i++] + 108);
    } else if (b0 >= 251 && b0 <= 254) {
      st.push(-(b0 - 251) * 256 - buf[i++] - 108);
    } else if (b0 === 28) {
      st.push(buf.readInt16BE(i));
      i += 2;
    } else if (b0 === 29) {
      st.push(buf.readInt32BE(i));
      i += 4;
    } else if (b0 === 30) {
      while (i < buf.length) {
        const nb = buf[i++];
        if (nb >> 4 === 0xf || (nb & 0xf) === 0xf) {
          break;
        }
      }
      st.push(0);
    } else {
      const op = b0 === 12 ? 1200 + buf[i++] : b0;
      entries.set(op, st);
      st = [];
    }
  }
  return entries;
}

function parseType2Charstring(cs) {
  /** @type {Array<{ op: 'M' | 'L'; x: number; y: number } | { op: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }>} */
  const cmds = [];
  let x = 0;
  let y = 0;
  let st = [];
  let firstOp = true;

  const moveTo = (nx, ny) => {
    x = nx;
    y = ny;
    cmds.push({ op: 'M', x, y });
  };
  const lineTo = (nx, ny) => {
    x = nx;
    y = ny;
    cmds.push({ op: 'L', x, y });
  };
  const curveTo = (dx1, dy1, dx2, dy2, dx3, dy3) => {
    const x1 = x + dx1;
    const y1 = y + dy1;
    const x2 = x1 + dx2;
    const y2 = y1 + dy2;
    const x3 = x2 + dx3;
    const y3 = y2 + dy3;
    x = x3;
    y = y3;
    cmds.push({ op: 'C', x1, y1, x2, y2, x: x3, y: y3 });
  };

  for (let i = 0; i < cs.length;) {
    const b = cs[i++];
    if (b >= 32 && b <= 246) {
      st.push(b - 139);
    } else if (b >= 247 && b <= 250) {
      st.push((b - 247) * 256 + cs[i++] + 108);
    } else if (b >= 251 && b <= 254) {
      st.push(-(b - 251) * 256 - cs[i++] - 108);
    } else if (b === 28) {
      st.push(cs.readInt16BE(i));
      i += 2;
    } else if (b === 255) {
      st.push(cs.readInt32BE(i) / 65536);
      i += 4;
    } else if (b === 21) {
      // rmoveto
      if (firstOp && st.length > 2) {
        st.shift();
      }
      firstOp = false;
      moveTo(x + st[0], y + st[1]);
      st = [];
    } else if (b === 22) {
      // hmoveto
      if (firstOp && st.length > 1) {
        st.shift();
      }
      firstOp = false;
      moveTo(x + st[0], y);
      st = [];
    } else if (b === 4) {
      // vmoveto
      if (firstOp && st.length > 1) {
        st.shift();
      }
      firstOp = false;
      moveTo(x, y + st[0]);
      st = [];
    } else if (b === 5) {
      // rlineto
      for (let k = 0; k + 1 < st.length; k += 2) {
        lineTo(x + st[k], y + st[k + 1]);
      }
      st = [];
    } else if (b === 6) {
      // hlineto
      let horiz = true;
      for (const d of st) {
        if (horiz) {
          lineTo(x + d, y);
        } else {
          lineTo(x, y + d);
        }
        horiz = !horiz;
      }
      st = [];
    } else if (b === 7) {
      // vlineto
      let horiz = false;
      for (const d of st) {
        if (horiz) {
          lineTo(x + d, y);
        } else {
          lineTo(x, y + d);
        }
        horiz = !horiz;
      }
      st = [];
    } else if (b === 8) {
      // rrcurveto
      for (let k = 0; k + 5 < st.length; k += 6) {
        curveTo(st[k], st[k + 1], st[k + 2], st[k + 3], st[k + 4], st[k + 5]);
      }
      st = [];
    } else if (b === 24) {
      // rcurveline
      let k = 0;
      for (; k + 5 < st.length - 2; k += 6) {
        curveTo(st[k], st[k + 1], st[k + 2], st[k + 3], st[k + 4], st[k + 5]);
      }
      lineTo(x + st[st.length - 2], y + st[st.length - 1]);
      st = [];
    } else if (b === 25) {
      // rlinecurve
      let k = 0;
      for (; k + 1 < st.length - 6; k += 2) {
        lineTo(x + st[k], y + st[k + 1]);
      }
      const n = st.length;
      curveTo(st[n - 6], st[n - 5], st[n - 4], st[n - 3], st[n - 2], st[n - 1]);
      st = [];
    } else if (b === 26) {
      // vvcurveto
      let k = 0;
      let dx1 = 0;
      if (st.length % 4 === 1) {
        dx1 = st[0];
        k = 1;
      }
      for (; k + 3 < st.length; k += 4) {
        curveTo(dx1, st[k], st[k + 1], st[k + 2], 0, st[k + 3]);
        dx1 = 0;
      }
      st = [];
    } else if (b === 27) {
      // hhcurveto
      let k = 0;
      let dy1 = 0;
      if (st.length % 4 === 1) {
        dy1 = st[0];
        k = 1;
      }
      for (; k + 3 < st.length; k += 4) {
        curveTo(st[k], dy1, st[k + 1], st[k + 2], st[k + 3], 0);
        dy1 = 0;
      }
      st = [];
    } else if (b === 30) {
      // vhcurveto
      let k = 0;
      let vert = true;
      while (k + 3 < st.length) {
        const last = k + 5 === st.length;
        if (vert) {
          curveTo(0, st[k], st[k + 1], st[k + 2], st[k + 3], last ? st[k + 4] : 0);
        } else {
          curveTo(st[k], 0, st[k + 1], st[k + 2], last ? st[k + 4] : 0, st[k + 3]);
        }
        k += last ? 5 : 4;
        vert = !vert;
      }
      st = [];
    } else if (b === 31) {
      // hvcurveto
      let k = 0;
      let vert = false;
      while (k + 3 < st.length) {
        const last = k + 5 === st.length;
        if (vert) {
          curveTo(0, st[k], st[k + 1], st[k + 2], st[k + 3], last ? st[k + 4] : 0);
        } else {
          curveTo(st[k], 0, st[k + 1], st[k + 2], last ? st[k + 4] : 0, st[k + 3]);
        }
        k += last ? 5 : 4;
        vert = !vert;
      }
      st = [];
    } else if (b === 14) {
      // endchar
      break;
    } else {
      throw new Error(`Unsupported Type 2 charstring operator: ${b}`);
    }
  }
  return cmds;
}

function measureCommands(cmds) {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  const touch = (x, y) => {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  };
  for (const cmd of cmds) {
    if (cmd.op === 'C') {
      touch(cmd.x1, cmd.y1);
      touch(cmd.x2, cmd.y2);
      touch(cmd.x, cmd.y);
    } else {
      touch(cmd.x, cmd.y);
    }
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  }
  return { minX, maxX, minY, maxY };
}

function transformGlyph(cp, cmds) {
  const rawBounds = measureCommands(cmds);
  const rawHeight = rawBounds.maxY - rawBounds.minY;
  const isStandard = cp >= 0xe260 && cp <= 0xe26f;
  const baseScale = isStandard ? STANDARD_SCALE : SAGITTAL_SCALE;
  const scale = rawHeight > 0 ? Math.min(baseScale, MAX_GLYPH_HEIGHT / rawHeight) : baseScale;
  const scaledMinX = rawBounds.minX * scale;
  const scaledMaxX = rawBounds.maxX * scale;
  const scaledMinY = rawBounds.minY * scale;
  const scaledMaxY = rawBounds.maxY * scale;

  const dx = SIDEBEARING - scaledMinX;
  // Standard flat/double-flat have tall ascenders above the belly; rest the belly squarely on
  // the text baseline (~0) instead of pulling the loop below the baseline.
  const isFlatAscender = cp === 0xe260 || cp === 0xe264;
  const dy = isFlatAscender ? -scaledMinY : TARGET_CENTER_Y - (scaledMinY + scaledMaxY) / 2;

  const tx = (v) => Math.round(v * scale + dx);
  const ty = (v) => Math.round(v * scale + dy);

  const outCmds = cmds.map((cmd) => {
    if (cmd.op === 'C') {
      return {
        op: 'C',
        x1: tx(cmd.x1),
        y1: ty(cmd.y1),
        x2: tx(cmd.x2),
        y2: ty(cmd.y2),
        x: tx(cmd.x),
        y: ty(cmd.y),
      };
    }
    return { op: cmd.op, x: tx(cmd.x), y: ty(cmd.y) };
  });

  const bounds = measureCommands(outCmds);
  const width = Math.max(200, Math.round(scaledMaxX - scaledMinX + SIDEBEARING * 2));
  const lsb = Math.round(bounds.minX);
  return { cmds: outCmds, bounds, width, lsb };
}

// ---------------------------------------------------------------------------
// 3. CFF Type 2 charstring & CFF table encoder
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
    throw new Error(`CFF integer out of int16 range: ${n}`);
  }
}

function encodeDictInt(val, out) {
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
      out.push(21); // rmoveto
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
      out.push(5); // rlineto
      cx = cmd.x;
      cy = cmd.y;
    } else {
      encodeCffInt(cmd.x1 - cx, out);
      encodeCffInt(cmd.y1 - cy, out);
      encodeCffInt(cmd.x2 - cmd.x1, out);
      encodeCffInt(cmd.y2 - cmd.y1, out);
      encodeCffInt(cmd.x - cmd.x2, out);
      encodeCffInt(cmd.y - cmd.y2, out);
      out.push(8); // rrcurveto
      cx = cmd.x;
      cy = cmd.y;
    }
  }
  out.push(14); // endchar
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

function buildCffTable(glyphs, globalBounds) {
  const fontName = 'BravuraAccidentalsInline';
  const header = Buffer.from([1, 0, 4, 4]);
  const nameIndex = buildCffIndex([Buffer.from(fontName, 'ascii')]);

  // Custom SID strings start at 391: notice, fullName, familyName, then glyph names (gid 1..N-1).
  const customStrings = [
    'Bravura Accidentals Inline (OFL, derived from BravuraText)',
    'Bravura Accidentals Inline',
    'Bravura Accidentals Inline',
    ...glyphs.slice(1).map((g) => `uni${g.cp.toString(16).toUpperCase()}`),
  ];
  const stringIndex = buildCffIndex(customStrings.map((s) => Buffer.from(s, 'ascii')));
  const gsubrIndex = buildCffIndex([]);

  // Charset format 2: single range covering SIDs 394..(394 + numNonNotdef - 1).
  const nonNotdefCount = glyphs.length - 1;
  const charset = Buffer.alloc(5);
  charset[0] = 2; // format 2
  charset.writeUInt16BE(394, 1);
  charset.writeUInt16BE(nonNotdefCount - 1, 3);

  const charStringsIndex = buildCffIndex(glyphs.map((g) => g.charstring));

  // Private DICT: defaultWidthX = 0 (op 20), nominalWidthX = 0 (op 21).
  const privBytes = [];
  encodeDictInt(0, privBytes);
  privBytes.push(20);
  encodeDictInt(0, privBytes);
  privBytes.push(21);
  const privateDict = Buffer.from(privBytes);

  const buildTopDict = (charsetOff, charStringsOff, privateOff) => {
    const d = [];
    encodeDictInt(391, d);
    d.push(1); // Notice
    encodeDictInt(392, d);
    d.push(2); // FullName
    encodeDictInt(393, d);
    d.push(3); // FamilyName
    encodeDictInt(globalBounds.minX, d);
    encodeDictInt(globalBounds.minY, d);
    encodeDictInt(globalBounds.maxX, d);
    encodeDictInt(globalBounds.maxY, d);
    d.push(5); // FontBBox
    encodeDictInt32Fixed(charsetOff, d);
    d.push(15); // charset
    encodeDictInt32Fixed(charStringsOff, d);
    d.push(17); // CharStrings
    encodeDictInt32Fixed(privateDict.length, d);
    encodeDictInt32Fixed(privateOff, d);
    d.push(18); // Private
    return Buffer.from(d);
  };

  // Fixed-size int32 offsets make Top DICT length invariant on first pass!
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

// ---------------------------------------------------------------------------
// 4. SFNT tables (`head`, `hhea`, `maxp`, `OS/2`, `hmtx`, `cmap`, `name`, `post`)
// ---------------------------------------------------------------------------

function buildCmapTable(glyphs) {
  // Build contiguous segments of (cp, gid) for Format 4 & Format 12.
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

  // Format 4 subtable (BMP)
  const segCount = segments.length + 1; // + sentinel 0xFFFF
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
    const delta = (seg.startGid - seg.start) & 0xffff;
    f4.writeUInt16BE(delta, pDelta);
    f4.writeUInt16BE(0, pOffset);
    pEnd += 2;
    pStart += 2;
    pDelta += 2;
    pOffset += 2;
  }
  // Sentinel segment
  f4.writeUInt16BE(0xffff, pEnd);
  f4.writeUInt16BE(0xffff, pStart);
  f4.writeUInt16BE(1, pDelta);
  f4.writeUInt16BE(0, pOffset);

  // Format 12 subtable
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

  // Encoding records: (0,3)->f4, (0,4)->f12, (3,1)->f4, (3,10)->f12
  const headerLen = 4 + 4 * 8;
  const f4Off = headerLen;
  const f12Off = f4Off + f4.length;
  const hdr = Buffer.alloc(headerLen);
  hdr.writeUInt16BE(0, 0);
  hdr.writeUInt16BE(4, 2);
  const records = [
    [0, 3, f4Off],
    [0, 4, f12Off],
    [3, 1, f4Off],
    [3, 10, f12Off],
  ];
  records.forEach(([pid, eid, off], idx) => {
    const p = 4 + idx * 8;
    hdr.writeUInt16BE(pid, p);
    hdr.writeUInt16BE(eid, p + 2);
    hdr.writeUInt32BE(off, p + 4);
  });
  return Buffer.concat([hdr, f4, f12]);
}

function buildHeadTable(bounds) {
  const b = Buffer.alloc(54);
  b.writeUInt32BE(0x00010000, 0); // major/minor
  b.writeUInt32BE(0x00010000, 4); // fontRevision 1.0
  b.writeUInt32BE(0, 8); // checkSumAdjustment (filled later)
  b.writeUInt32BE(0x5f0f3cf5, 12); // magicNumber
  b.writeUInt16BE(0x000b, 16); // flags
  b.writeUInt16BE(UPM, 18); // unitsPerEm
  b.writeInt16BE(bounds.minX, 36);
  b.writeInt16BE(bounds.minY, 38);
  b.writeInt16BE(bounds.maxX, 40);
  b.writeInt16BE(bounds.maxY, 42);
  b.writeUInt16BE(0, 44); // macStyle
  b.writeUInt16BE(8, 46); // lowestRecPPEM
  b.writeInt16BE(2, 48); // fontDirectionHint
  b.writeInt16BE(0, 50); // indexToLocFormat
  b.writeInt16BE(0, 52); // glyphDataFormat
  return b;
}

function buildHheaTable(glyphs) {
  const b = Buffer.alloc(36);
  const maxWidth = glyphs.reduce((m, g) => Math.max(m, g.width), 0);
  const minLsb = glyphs.reduce((m, g) => Math.min(m, g.lsb), 0);
  const minRsb = glyphs.reduce((m, g) => Math.min(m, g.width - g.bounds.maxX), 0);
  const maxXExtent = glyphs.reduce((m, g) => Math.max(m, g.bounds.maxX), 0);
  b.writeUInt32BE(0x00010000, 0);
  b.writeInt16BE(960, 4); // ascender
  b.writeInt16BE(-220, 6); // descender
  b.writeInt16BE(0, 8); // lineGap
  b.writeUInt16BE(maxWidth, 10);
  b.writeInt16BE(minLsb, 12);
  b.writeInt16BE(minRsb, 14);
  b.writeInt16BE(maxXExtent, 16);
  b.writeInt16BE(1, 18); // caretSlopeRise
  b.writeInt16BE(0, 20); // caretSlopeRun
  b.writeUInt16BE(glyphs.length, 34); // numberOfHMetrics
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
  b.writeUInt32BE(0x00005000, 0); // CFF version 0.5
  b.writeUInt16BE(numGlyphs, 4);
  return b;
}

function buildOs2Table(glyphs) {
  const b = Buffer.alloc(96);
  const avgWidth = Math.round(glyphs.reduce((s, g) => s + g.width, 0) / glyphs.length);
  b.writeUInt16BE(4, 0); // version 4
  b.writeInt16BE(avgWidth, 2);
  b.writeUInt16BE(400, 4); // usWeightClass (Regular)
  b.writeUInt16BE(5, 6); // usWidthClass (Medium)
  b.writeUInt16BE(0, 8); // fsType (Installable)
  b.writeInt16BE(650, 10); // ySubscriptXSize
  b.writeInt16BE(600, 12); // ySubscriptYSize
  b.writeInt16BE(0, 14);
  b.writeInt16BE(75, 16);
  b.writeInt16BE(650, 18); // ySuperscriptXSize
  b.writeInt16BE(600, 20); // ySuperscriptYSize
  b.writeInt16BE(0, 22);
  b.writeInt16BE(350, 24);
  b.writeInt16BE(50, 26); // yStrikeoutSize
  b.writeInt16BE(300, 28); // yStrikeoutPosition
  b.writeUInt32BE(0, 42); // ulUnicodeRange1
  b.writeUInt32BE(1 << (60 - 32), 46); // ulUnicodeRange2: Private Use Area (bit 60)
  b.write('HRFA', 58, 4, 'ascii'); // achVendID
  b.writeUInt16BE(0x00c0, 62); // fsSelection: REGULAR | USE_TYPO_METRICS
  b.writeUInt16BE(0xe260, 64); // usFirstCharIndex
  b.writeUInt16BE(0xe49f, 66); // usLastCharIndex
  b.writeInt16BE(900, 68); // sTypoAscender
  b.writeInt16BE(-220, 70); // sTypoDescender
  b.writeInt16BE(0, 72); // sTypoLineGap
  b.writeUInt16BE(980, 74); // usWinAscent
  b.writeUInt16BE(220, 76); // usWinDescent
  b.writeUInt32BE(1, 78); // ulCodePageRange1 (Latin 1)
  b.writeInt16BE(500, 86); // sxHeight
  b.writeInt16BE(700, 88); // sCapHeight
  b.writeUInt16BE(0, 90); // usDefaultChar
  b.writeUInt16BE(0x0020, 92); // usBreakChar
  b.writeUInt16BE(1, 94); // usMaxContext
  return b;
}

function encodeUtf16Be(str) {
  const b = Buffer.alloc(str.length * 2);
  for (let i = 0; i < str.length; i += 1) {
    b.writeUInt16BE(str.charCodeAt(i), i * 2);
  }
  return b;
}

function buildNameTable() {
  const entries = [
    [0, 'Derived from BravuraText (SIL Open Font License 1.1, Steinberg Media Technologies GmbH)'],
    [1, 'Bravura Accidentals Inline'],
    [2, 'Regular'],
    [3, 'Hrifa:BravuraAccidentalsInline:1.0'],
    [4, 'Bravura Accidentals Inline'],
    [5, 'Version 1.000'],
    [6, 'BravuraAccidentalsInline'],
    [13, 'SIL Open Font License 1.1'],
  ];
  const encoded = entries.map(([id, text]) => ({ id, buf: encodeUtf16Be(text) }));
  const headerLen = 6 + encoded.length * 12;
  const totalStringLen = encoded.reduce((s, e) => s + e.buf.length, 0);
  const out = Buffer.alloc(headerLen + totalStringLen);
  out.writeUInt16BE(0, 0); // format 0
  out.writeUInt16BE(encoded.length, 2);
  out.writeUInt16BE(headerLen, 4);
  let strOff = 0;
  encoded.forEach((e, idx) => {
    const p = 6 + idx * 12;
    out.writeUInt16BE(3, p); // Windows
    out.writeUInt16BE(1, p + 2); // Unicode BMP
    out.writeUInt16BE(0x0409, p + 4); // en-US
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
  b.writeUInt32BE(0x00030000, 0); // version 3.0 (no glyph names in post for CFF)
  b.writeInt16BE(-100, 8); // underlinePosition
  b.writeInt16BE(50, 10); // underlineThickness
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

  // Compute SFNT header + table checksums for head.checkSumAdjustment.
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
  // Per WOFF 1.0 / OpenType spec, head's directory checksum is computed with checkSumAdjustment=0.
  headEntry.data.writeUInt32BE(checkSumAdjustment, 8);

  const woffDirLen = 44 + numTables * 20;
  let woffOff = woffDirLen;
  const woffDir = Buffer.alloc(numTables * 20);
  const woffPayloads = [];

  entries.forEach((entry, idx) => {
    const compressed = zlib.deflateSync(entry.data, { level: 9 });
    const useCompressed = compressed.length < entry.data.length;
    const payload = useCompressed ? compressed : entry.data;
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
  woffHeader.write('OTTO', 4, 4, 'ascii'); // flavor: OpenType CFF
  woffHeader.writeUInt32BE(woffOff, 8); // total WOFF length
  woffHeader.writeUInt16BE(numTables, 12);
  woffHeader.writeUInt16BE(0, 14); // reserved
  woffHeader.writeUInt32BE(sfntOff, 16); // totalSfntSize
  woffHeader.writeUInt16BE(1, 20); // majorVersion
  woffHeader.writeUInt16BE(0, 22); // minorVersion

  return Buffer.concat([woffHeader, woffDir, ...woffPayloads]);
}

// ---------------------------------------------------------------------------
// 5. Main pipeline
// ---------------------------------------------------------------------------

function main() {
  const srcBuf = fs.readFileSync(SOURCE_WOFF);
  const srcTables = readWoffTables(srcBuf);
  const cpToGid = readCmapFormat12(srcTables.get('cmap'));
  const sortedCps = [...cpToGid.keys()].sort((a, b) => a - b);
  if (sortedCps.length === 0) {
    throw new Error('No accidental codepoints found in BravuraText.woff');
  }

  const cff = srcTables.get('CFF ');
  const nameIdx = readCffIndex(cff, cff[2]);
  const topDictIdx = readCffIndex(cff, nameIdx.end);
  const topDict = parseDict(topDictIdx.items[0]);
  const csOff = topDict.get(17)?.[0];
  if (typeof csOff !== 'number') {
    throw new Error('Missing CharStrings offset in BravuraText CFF Top DICT');
  }
  const csIdx = readCffIndex(cff, csOff);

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

  for (const cp of sortedCps) {
    const srcGid = cpToGid.get(cp);
    const rawCmds = parseType2Charstring(csIdx.items[srcGid]);
    const transformed = transformGlyph(cp, rawCmds);
    const charstring = encodeCharstring(transformed.cmds, transformed.width);
    glyphs.push({
      cp,
      width: transformed.width,
      lsb: transformed.lsb,
      bounds: transformed.bounds,
      charstring,
    });
    globalBounds.minX = Math.min(globalBounds.minX, transformed.bounds.minX);
    globalBounds.maxX = Math.max(globalBounds.maxX, transformed.bounds.maxX);
    globalBounds.minY = Math.min(globalBounds.minY, transformed.bounds.minY);
    globalBounds.maxY = Math.max(globalBounds.maxY, transformed.bounds.maxY);
  }

  const outTables = new Map();
  outTables.set('CFF ', buildCffTable(glyphs, globalBounds));
  outTables.set('OS/2', buildOs2Table(glyphs));
  outTables.set('cmap', buildCmapTable(glyphs));
  outTables.set('head', buildHeadTable(globalBounds));
  outTables.set('hhea', buildHheaTable(glyphs));
  outTables.set('hmtx', buildHmtxTable(glyphs));
  outTables.set('maxp', buildMaxpTable(glyphs.length));
  outTables.set('name', buildNameTable());
  outTables.set('post', buildPostTable());

  const woffBuf = buildWoff1(outTables);
  fs.writeFileSync(TARGET_WOFF, woffBuf);

  console.log(
    `Built ${path.relative(SHELL_ROOT, TARGET_WOFF)} (${woffBuf.length} bytes, ${sortedCps.length} glyphs, bbox=[${globalBounds.minX}, ${globalBounds.minY}, ${globalBounds.maxX}, ${globalBounds.maxY}])`
  );
  for (const sampleCp of [0xe260, 0xe261, 0xe262, 0xe302, 0xe303, 0xe318, 0xe319, 0xe321]) {
    const g = glyphs.find((entry) => entry.cp === sampleCp);
    if (g) {
      console.log(
        `  U+${sampleCp.toString(16).toUpperCase()}: width=${g.width}, x=[${g.bounds.minX}..${g.bounds.maxX}], y=[${g.bounds.minY}..${g.bounds.maxY}]`
      );
    }
  }
}

main();
