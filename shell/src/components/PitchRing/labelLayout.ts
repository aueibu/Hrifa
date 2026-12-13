/**
 * Label placement round a ring: pure geometry, no React. Every label starts at its natural spot; one that would overlap
 * a label already placed, or an obstacle (the mode-root chevron), moves outward to the next lane, up to `lanes` lanes
 * (a thin leader line then joins it to its dot); one that fits in no lane is shrunk a little before it is allowed to
 * overlap. Boxes are estimated from the character count and a fixed monospace advance.
 */
export interface Box {
  /** Center. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LabelItem {
  /** Natural label position (lane 0). */
  x: number;
  y: number;
  /** The ratio text, and an optional second line under it (a cents offset). */
  text: string;
  sub?: string;
}

export interface LabelOptions {
  /** Ring center: lanes run outward along the ray from here through the natural position. */
  cx: number;
  cy: number;
  /** Radial distance between lanes, and how many lanes there are (lane 0 is the natural position). */
  laneStep: number;
  lanes: number;
  /** Advance of one character of the main text and of the sub line, at full size, and their line heights. */
  advance: number;
  subAdvance: number;
  lineH: number;
  subH: number;
  /** Where the sub line's center sits below the main line's center. */
  subDy: number;
  /** Areas that no label may cover, and the drawing area every label must stay inside. */
  obstacles: readonly Box[];
  bounds: { x0: number; y0: number; x1: number; y1: number };
  /** Breathing room added on every side of a label's box (about half the font size), so labels are never tight. */
  pad?: number;
  /** Smallest font scale tried before overlapping is accepted. */
  minScale?: number;
  /** Lanes step toward the center instead of away from it (labels inside a ring; the natural positions are then inside). Default: outward. */
  inward?: boolean;
}

export interface LabelPlace {
  /** Where to draw the text (its middle) and the first line's center. */
  x: number;
  y: number;
  lane: number;
  /** 1 at full size; smaller when the label was shrunk to fit. */
  scale: number;
  /** The label is not on its natural spot (another lane, or slid aside): draw a leader from the dot. */
  leader: boolean;
  /** Everything the label covers, at its scale. */
  box: Box;
  /** True when no lane and no shrink avoided every overlap (the last resort was used). */
  crowded: boolean;
}

const GAP = 1;
const TWO_PI = 2 * Math.PI;
/** Natural angles within this tolerance (rad) are treated as identical (e.g. stacked labels). */
const ANGLE_EPS = 1e-4;
const ORDER_EPS = 1e-6;
/** Sideways slides tried in each lane, in px along the ring, ordered from radial/small to wider shifts. */
const SHIFT_TIERS: readonly (readonly number[])[] = [
  [0],
  [6, -6, 12, -12],
  [18, -18, 24, -24],
  [30, -30],
];
const ALL_SHIFTS: readonly number[] = SHIFT_TIERS.flat();

const normAngle = (a: number): number => {
  const r = ((a % TWO_PI) + TWO_PI) % TWO_PI;
  return r >= TWO_PI ? 0 : r;
};

const angleOf = (x: number, y: number, cx: number, cy: number): number =>
  normAngle(Math.atan2(y - cy, x - cx));

/** Positive circular arc from `from` to `to` in [0, 2π). */
const arcDist = (from: number, to: number): number => normAngle(to - from);

/** Shortest circular distance between two angles in [0, π]. */
const circDist = (a: number, b: number): number => {
  const d = arcDist(a, b);
  return d <= Math.PI ? d : TWO_PI - d;
};

/** Signed shortest angular difference from `from` to `to` in (-π, π]. */
const signedDelta = (from: number, to: number): number => {
  const d = normAngle(to - from);
  return d > Math.PI ? d - TWO_PI : d;
};
export const boxesOverlap = (a: Box, b: Box, gap = 0): boolean =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap;

/** The box of one label at (x, y) at a font scale. */
export function labelBox(it: LabelItem, x: number, y: number, o: LabelOptions, scale: number): Box {
  const pad = (o.pad ?? 0) * 2;
  const w =
    Math.max(it.text.length * o.advance, (it.sub?.length ?? 0) * o.subAdvance) * scale + 2 + pad;
  if (it.sub === undefined) {
    return { x, y, w, h: o.lineH * scale + pad };
  }
  const top = y - (o.lineH * scale) / 2;
  const bottom = y + o.subDy * scale + (o.subH * scale) / 2;
  return { x, y: (top + bottom) / 2, w, h: bottom - top + pad };
}

/**
 * Place every label. The first item is placed first and so keeps its natural spot unless an obstacle forces it out
 * (callers put the root first). Returns one place per item, in the same order.
 */
export function layoutLabels(items: readonly LabelItem[], o: LabelOptions): LabelPlace[] {
  const placed: Box[] = [];
  const placedEntries: { idx: number; delta: number }[] = [];
  const natAngles = items.map((it) => angleOf(it.x, it.y, o.cx, o.cy));
  const natRadii = items.map((it) => Math.hypot(it.x - o.cx, it.y - o.cy));
  // Precompute each item's open angular interval between its immediate distinct natural neighbors.
  const windows = items.map((_, i) => {
    if (natRadii[i] <= ORDER_EPS) {
      return { hasDistinct: false, prevArc: TWO_PI, nextArc: TWO_PI };
    }
    const ai = natAngles[i];
    let prevArc = TWO_PI;
    let nextArc = TWO_PI;
    let hasDistinct = false;
    for (let j = 0; j < items.length; j++) {
      if (natRadii[j] <= ORDER_EPS || circDist(ai, natAngles[j]) <= ANGLE_EPS) {
        continue;
      }
      hasDistinct = true;
      const back = arcDist(natAngles[j], ai);
      const fwd = arcDist(ai, natAngles[j]);
      if (back < prevArc) {
        prevArc = back;
      }
      if (fwd < nextArc) {
        nextArc = fwd;
      }
    }
    return { hasDistinct, prevArc, nextArc };
  });

  const inside = (b: Box) =>
    b.x - b.w / 2 >= o.bounds.x0 &&
    b.x + b.w / 2 <= o.bounds.x1 &&
    b.y - b.h / 2 >= o.bounds.y0 &&
    b.y + b.h / 2 <= o.bounds.y1;
  const free = (b: Box) =>
    inside(b) &&
    !o.obstacles.some((ob) => boxesOverlap(b, ob)) &&
    !placed.some((p) => boxesOverlap(b, p, GAP));
  const minScale = o.minScale ?? 0.75;
  const scales = [1, 0.9, 0.8, minScale].filter((s, i, a) => s >= minScale && a.indexOf(s) === i);

  return items.map((it, i) => {
    const dx = it.x - o.cx;
    const dy = it.y - o.cy;
    const len = natRadii[i] || 1;
    const dir = o.inward ? -1 : 1;
    const win = windows[i];
    const ai = natAngles[i];
    // a lane is a distance along the ray (away from the center, or toward it when `inward`); a shift slides the label sideways along the ring (the leader follows)
    const at = (lane: number, shift = 0) => ({
      x: it.x + (dx / len) * dir * lane * o.laneStep - (dy / len) * shift,
      y: it.y + (dy / len) * dir * lane * o.laneStep + (dx / len) * shift,
    });

    const evalOrder = (p: { x: number; y: number }): number | null => {
      if (!win.hasDistinct) {
        return natRadii[i] <= ORDER_EPS ? 0 : signedDelta(ai, angleOf(p.x, p.y, o.cx, o.cy));
      }
      const px = p.x - o.cx;
      const py = p.y - o.cy;
      if (Math.hypot(px, py) <= ORDER_EPS) {
        return null;
      }
      // Do not cross the center to the opposite ray.
      const radialProj = (px * dx + py * dy) / len;
      if (radialProj <= ORDER_EPS) {
        return null;
      }
      const delta = signedDelta(ai, angleOf(p.x, p.y, o.cx, o.cy));
      if (delta <= -win.prevArc + ORDER_EPS || delta >= win.nextArc - ORDER_EPS) {
        return null;
      }
      for (const prev of placedEntries) {
        if (natRadii[prev.idx] <= ORDER_EPS || circDist(ai, natAngles[prev.idx]) <= ANGLE_EPS) {
          continue;
        }
        if (
          arcDist(natAngles[prev.idx], ai) + delta - prev.delta <= ORDER_EPS ||
          arcDist(ai, natAngles[prev.idx]) + prev.delta - delta <= ORDER_EPS
        ) {
          return null;
        }
      }
      return delta;
    };

    // prefer full size in radial/small-shift lanes before wider tangential shifts, and before shrinking
    for (const scale of scales) {
      for (const shifts of SHIFT_TIERS) {
        for (let lane = 0; lane < o.lanes; lane++) {
          for (const shift of shifts) {
            const p = at(lane, shift);
            const delta = evalOrder(p);
            if (delta === null) {
              continue;
            }
            const box = labelBox(it, p.x, p.y, o, scale);
            if (free(box)) {
              placed.push(box);
              placedEntries.push({ idx: i, delta });
              return { ...p, lane, scale, leader: lane > 0 || shift !== 0, box, crowded: false };
            }
          }
        }
      }
    }

    // nothing fits: the order-valid (lane, shift) that overlaps least (fewest boxes), smallest size
    let best: {
      lane: number;
      shift: number;
      p: { x: number; y: number };
      delta: number;
      box: Box;
      hits: number;
    } | null = null;
    const scale = scales[scales.length - 1];
    for (let lane = 0; lane < o.lanes; lane++) {
      for (const shift of ALL_SHIFTS) {
        const p = at(lane, shift);
        const delta = evalOrder(p);
        if (delta === null) {
          continue;
        }
        const box = labelBox(it, p.x, p.y, o, scale);
        const hits =
          placed.filter((q) => boxesOverlap(box, q, GAP)).length +
          o.obstacles.filter((q) => boxesOverlap(box, q)).length +
          (inside(box) ? 0 : 1);
        if (!best || hits < best.hits) {
          best = { lane, shift, p, delta, box, hits };
        }
      }
    }
    if (!best) {
      const p = at(0, 0);
      best = { lane: 0, shift: 0, p, delta: 0, box: labelBox(it, p.x, p.y, o, scale), hits: 1 };
    }
    placed.push(best.box);
    placedEntries.push({ idx: i, delta: best.delta });
    return {
      ...best.p,
      lane: best.lane,
      scale,
      leader: best.lane > 0 || best.shift !== 0,
      box: best.box,
      crowded: true,
    };
  });
}

/** A conservative box for the mode-root chevron outside a dot at (x, y) as seen from the center (cx, cy). */
/**
 * A square viewBox centered on the ring that just holds the ring (radius `minHalf`) and every placed box, plus `margin`.
 * Unused outer lanes cost no room, so the ring is drawn as large as the labels allow.
 */
export function fitView(
  cx: number,
  cy: number,
  minHalf: number,
  boxes: readonly Box[],
  margin = 4
): string {
  let half = minHalf;
  for (const b of boxes) {
    half = Math.max(half, Math.abs(b.x - cx) + b.w / 2, Math.abs(b.y - cy) + b.h / 2);
  }
  half += margin;
  return `${cx - half} ${cy - half} ${2 * half} ${2 * half}`;
}

export function chevronBox(
  cx: number,
  cy: number,
  x: number,
  y: number,
  gap: number,
  scale = 1
): Box {
  const a = Math.atan2(y - cy, x - cx);
  const mid = gap + 3.5 * scale;
  // the chevron is 6 long and 11 wide (times `scale`), tilted by the angle: its axis-aligned box
  const w = (Math.abs(Math.cos(a)) * 6 + Math.abs(Math.sin(a)) * 11) * scale + 1;
  const h = (Math.abs(Math.sin(a)) * 6 + Math.abs(Math.cos(a)) * 11) * scale + 1;
  return { x: x + mid * Math.cos(a), y: y + mid * Math.sin(a), w, h };
}

/** A leader line from a dot to its displaced label: starts `startGap` off the dot (a larger dot: a larger gap), ends 7 short of the text. */
export function leaderEnds(x: number, y: number, lx: number, ly: number, startGap = 7) {
  const d = Math.hypot(lx - x, ly - y) || 1;
  const ux = (lx - x) / d;
  const uy = (ly - y) / d;
  return { x1: x + ux * startGap, y1: y + uy * startGap, x2: lx - ux * 7, y2: ly - uy * 7 };
}
