import { describe, expect, it } from 'vitest';
import {
  boxesOverlap,
  chevronBox,
  layoutLabels,
  leaderEnds,
  type LabelItem,
  type LabelOptions,
} from './labelLayout';

const SIZE = 300;
const C = SIZE / 2;
const PAD = 44;
const polar = (cents: number, r: number) => {
  const a = (cents / 1200) * 2 * Math.PI - Math.PI / 2;
  return { x: C + r * Math.cos(a), y: C + r * Math.sin(a) };
};
const opts = (obstacles: LabelOptions['obstacles'] = []): LabelOptions => ({
  cx: C,
  cy: C,
  laneStep: 22,
  lanes: 3,
  advance: 6.6,
  subAdvance: 5.4,
  lineH: 12,
  subH: 10,
  subDy: 10,
  pad: 5.5,
  obstacles,
  bounds: { x0: -PAD, y0: -PAD, x1: SIZE + PAD, y1: SIZE + PAD },
});

const TWO_PI = 2 * Math.PI;
const normAngle = (a: number) => {
  const r = ((a % TWO_PI) + TWO_PI) % TWO_PI;
  return r >= TWO_PI ? 0 : r;
};
const angleOf = (x: number, y: number, cx: number, cy: number) =>
  normAngle(Math.atan2(y - cy, x - cx));
const arcDist = (from: number, to: number) => normAngle(to - from);
const circDist = (a: number, b: number) => {
  const d = arcDist(a, b);
  return d <= Math.PI ? d : TWO_PI - d;
};
const signedDelta = (from: number, to: number) => {
  const d = normAngle(to - from);
  return d > Math.PI ? d - TWO_PI : d;
};

/** Verify that every pair of distinct-angle items preserves its circular angular order around (cx, cy). */
function expectAngularOrder(
  items: readonly LabelItem[],
  out: ReturnType<typeof layoutLabels>,
  cx: number,
  cy: number
) {
  const nat = items.map((it) => angleOf(it.x, it.y, cx, cy));
  const placed = out.map((p) => angleOf(p.x, p.y, cx, cy));
  const deltas = nat.map((a, i) => signedDelta(a, placed[i]));

  // Pairwise order & non-crossing check (covers 2+ distinct angles, including antipodes)
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (circDist(nat[i], nat[j]) <= 1e-4) {
        continue;
      }
      expect(arcDist(nat[i], nat[j]) + deltas[j] - deltas[i]).toBeGreaterThan(0);
      expect(arcDist(nat[j], nat[i]) + deltas[i] - deltas[j]).toBeGreaterThan(0);
    }
  }

  // Independent cyclic monotonic sequence check for 3+ distinct angles
  const reps: number[] = [];
  const sorted = items.map((_, i) => i).sort((a, b) => nat[a] - nat[b]);
  for (const idx of sorted) {
    if (reps.every((r) => circDist(nat[r], nat[idx]) > 1e-4)) {
      reps.push(idx);
    }
  }
  const rel = reps.length >= 3 ? reps.map((idx) => normAngle(placed[idx] - placed[reps[0]])) : [];
  expect(rel.every((v, k) => k === 0 || v > rel[k - 1])).toBe(true);
}

/** Place the labels with the root (index `root`) first and its chevron as an obstacle, as the ring does. */
function run(
  cents: number[],
  texts: string[],
  root: number,
  sub = false,
  o?: Partial<LabelOptions>
) {
  const order = cents.map((_, i) => i).sort((a, b) => (a === root ? -1 : b === root ? 1 : a - b));
  const dot = polar(cents[root], 104);
  const chev = chevronBox(C, C, dot.x, dot.y, 8);
  const items: LabelItem[] = order.map((i) => ({
    ...polar(cents[i], 134),
    text: texts[i],
    sub: sub ? '+12.3' : undefined,
  }));
  const out = layoutLabels(items, { ...opts([chev]), ...o });
  return { items, out, chev };
}

function expectClean(
  out: ReturnType<typeof layoutLabels>,
  chev: ReturnType<typeof chevronBox>,
  pad = PAD
) {
  out.forEach((p, i) => {
    expect(p.crowded).toBe(false);
    expect(boxesOverlap(p.box, chev)).toBe(false);
    for (let j = i + 1; j < out.length; j++) {
      expect(boxesOverlap(p.box, out[j].box)).toBe(false);
    }
    expect(p.box.x - p.box.w / 2).toBeGreaterThanOrEqual(-pad);
    expect(p.box.x + p.box.w / 2).toBeLessThanOrEqual(SIZE + pad);
  });
}

describe('label layout round a ring', () => {
  it('a sparse field keeps every label on its natural spot, with no leaders', () => {
    const { items, out } = run([0, 300, 600, 900], ['1/1', '6/5', '7/5', '5/3'], 0);
    expectAngularOrder(items, out, C, C);
    // the root's own label may step out for its chevron, the others stay put
    expect(out.slice(1).every((p) => p.lane === 0 && !p.leader && p.scale === 1)).toBe(true);
  });

  it('31-EDO (31 labels): no two label boxes overlap and none touches the root chevron, for any root', () => {
    const cents = Array.from({ length: 31 }, (_, i) => (i * 1200) / 31);
    const texts = cents.map((_, i) => `${String(i).padStart(2, '0')}c31`);
    for (const root of [0, 1, 8, 15, 22, 30]) {
      const { items, out, chev } = run(cents, texts, root);
      expectClean(out, chev);
      expectAngularOrder(items, out, C, C);
    }
  });

  it('19-EDO with a second (offset) line on every label is also clean', () => {
    const cents = Array.from({ length: 19 }, (_, i) => (i * 1200) / 19);
    const texts = cents.map((_, i) => `${i}c31`);
    const { items, out, chev } = run(cents, texts, 0, true);
    expectClean(out, chev);
    expectAngularOrder(items, out, C, C);
  });

  it('JI with 5/4 and 81/64 close together: the one of them moves off its natural spot and gets a leader', () => {
    const cents = [0, 203.9, 386.3, 407.8, 498.0, 701.96, 884.4, 1088.3];
    const texts = ['1/1', '9/8', '5/4', '81/64', '4/3', '3/2', '5/3', '15/8'];
    const { items, out, chev } = run(cents, texts, 0);
    expectClean(out, chev);
    expectAngularOrder(items, out, C, C);
    // after the root, items 2 and 3 are 5/4 and 81/64, 14 px apart on the ring
    expect(out[2].leader || out[3].leader).toBe(true);
  });

  it('tight JI cluster (5/4, 81/64, 32/25) stays clean and preserves strict angular order', () => {
    const cents = [0, 203.9, 386.3, 407.8, 427.4, 498.0, 701.96, 884.4, 1088.3];
    const texts = ['1/1', '9/8', '5/4', '81/64', '32/25', '4/3', '3/2', '5/3', '15/8'];
    for (const root of [0, 2, 3]) {
      const { items, out, chev } = run(cents, texts, root);
      expectClean(out, chev);
      expectAngularOrder(items, out, C, C);
    }
    // With 4 lanes (as PitchRing uses), even placing the mode root right on 32/25 stays clean.
    const densePad = PAD + 44;
    for (const root of [0, 2, 3, 4]) {
      const { items, out, chev } = run(cents, texts, root, false, {
        lanes: 4,
        bounds: { x0: -densePad, y0: -densePad, x1: SIZE + densePad, y1: SIZE + densePad },
      });
      expectClean(out, chev, densePad);
      expectAngularOrder(items, out, C, C);
    }
  });

  it('harmonics 16..31 (tight ratios near top of octave) stay clean and preserve angular order', () => {
    const ratios = Array.from({ length: 16 }, (_, k) => 16 + k);
    const cents = ratios.map((n) => 1200 * Math.log2(n / 16));
    const texts = ratios.map((n) => (n === 16 ? '1/1' : `${n}/16`));
    for (const root of [0, 8, 13, 14, 15]) {
      const { items, out, chev } = run(cents, texts, root);
      expectClean(out, chev);
      expectAngularOrder(items, out, C, C);
    }
  });

  it('dense 24-note JI with long ratios stays clean and preserves angular order', () => {
    const rawJi24: [string, number][] = [
      ['1/1', 1],
      ['256/243', 256 / 243],
      ['16/15', 16 / 15],
      ['10/9', 10 / 9],
      ['9/8', 9 / 8],
      ['2187/2048', 2187 / 2048],
      ['32/27', 32 / 27],
      ['6/5', 6 / 5],
      ['5/4', 5 / 4],
      ['81/64', 81 / 64],
      ['32/25', 32 / 25],
      ['4/3', 4 / 3],
      ['27/20', 27 / 20],
      ['45/32', 45 / 32],
      ['729/512', 729 / 512],
      ['3/2', 3 / 2],
      ['128/81', 128 / 81],
      ['8/5', 8 / 5],
      ['5/3', 5 / 3],
      ['27/16', 27 / 16],
      ['16/9', 16 / 9],
      ['9/5', 9 / 5],
      ['15/8', 15 / 8],
      ['243/128', 243 / 128],
    ];
    const ji24 = rawJi24.sort((a, b) => a[1] - b[1]);
    const cents = ji24.map(([, r]) => 1200 * Math.log2(r));
    const texts = ji24.map(([s]) => s);
    const densePad = PAD + 44;
    const { items, out, chev } = run(cents, texts, 0, false, {
      lanes: 4,
      bounds: { x0: -densePad, y0: -densePad, x1: SIZE + densePad, y1: SIZE + densePad },
    });
    expectClean(out, chev, densePad);
    expectAngularOrder(items, out, C, C);
  });

  it('41-EDO and 31-note JI with 4 dense lanes stay clean and preserve angular order', () => {
    const densePad = PAD + 44;
    const denseOpts: Partial<LabelOptions> = {
      lanes: 4,
      bounds: { x0: -densePad, y0: -densePad, x1: SIZE + densePad, y1: SIZE + densePad },
    };
    const cents41 = Array.from({ length: 41 }, (_, i) => (i * 1200) / 41);
    const texts41 = cents41.map((_, i) => `${i}\\41`);
    const edo41 = run(cents41, texts41, 0, false, denseOpts);
    expectClean(edo41.out, edo41.chev, densePad);
    expectAngularOrder(edo41.items, edo41.out, C, C);

    const cents31 = Array.from({ length: 31 }, (_, i) => (i * 1200) / 31);
    const texts31 = cents31.map((_, i) => `${i + 1}/31`);
    const ji31 = run(cents31, texts31, 0, false, denseOpts);
    expectClean(ji31.out, ji31.chev, densePad);
    expectAngularOrder(ji31.items, ji31.out, C, C);
  });

  it('two adjacent notes never cross rays even when space is tight', () => {
    const items: LabelItem[] = [
      { ...polar(0, 134), text: '1/1' },
      { ...polar(15, 134), text: '2187/2048' },
    ];
    const out = layoutLabels(items, opts());
    expectAngularOrder(items, out, C, C);
    expect(boxesOverlap(out[0].box, out[1].box)).toBe(false);
  });

  it('crowded fallback still preserves angular order across distinct-angle items', () => {
    const cents = Array.from({ length: 12 }, (_, i) => i * 10);
    const items: LabelItem[] = cents.map((c, i) => ({
      ...polar(c, 134),
      text: `N${i}/16`,
    }));
    const out = layoutLabels(items, { ...opts(), lanes: 1 });
    expect(out.some((p) => p.crowded)).toBe(true);
    expectAngularOrder(items, out, C, C);
  });

  it('the root label clears a chevron placed right on its natural spot', () => {
    const dot = polar(0, 104);
    const chev = chevronBox(C, C, dot.x, dot.y, 8);
    const [p] = layoutLabels([{ ...polar(0, 134), text: '1/1' }], opts([chev]));
    expect(boxesOverlap(p.box, chev)).toBe(false);
  });

  it('shrinks before overlapping when no lane fits, and flags it as crowded only as a last resort', () => {
    const items: LabelItem[] = Array.from({ length: 6 }, () => ({
      ...polar(0, 134),
      text: '81/64',
    }));
    const out = layoutLabels(items, { ...opts(), lanes: 2 });
    expect(out.some((p) => p.scale < 1)).toBe(true);
    expect(out.some((p) => p.crowded)).toBe(true);
  });

  it('leader ends start off the dot and stop short of the label, along the line between them', () => {
    const e = leaderEnds(0, 0, 30, 40);
    expect(Math.hypot(e.x1, e.y1)).toBeCloseTo(7);
    expect(Math.hypot(e.x2 - 30, e.y2 - 40)).toBeCloseTo(7);
    expect(e.x1 / e.y1).toBeCloseTo(0.75);
  });
});
