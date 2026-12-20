/**
 * Onfinthes — Number Square, Plato's Means & Closed World Tracker.
 * Pure zero-DOM deterministic module.
 */

import { nearRatios } from '../harmonic-field/nearRatios';
import {
  A3_HZ,
  computeWorkingNumbers,
  createCell,
  expandCellPartials,
  formatChordRatioLabel,
  octaveReduceValue,
  parseRatioString,
  simplifyFraction,
  valueToCents,
  voicePartialsClash,
} from './spectralCore';
import {
  WORLD_SIZE_CAP,
  type ActiveTrioSelection,
  type Cell,
  type ExpandedPartial,
  type Fraction,
  type MeanBridge,
  type MeanCellResult,
  type NumberSquare,
  type Polarity,
  type SquareCoord,
  type SquareGrid,
  type SquareLine,
  type SquareMoveLine,
  type Voice,
  type WorldInfo,
} from './types';

export { WORLD_SIZE_CAP };

export function trioKey(arr: readonly number[]): string {
  return arr
    .slice()
    .sort((a, b) => a - b)
    .join(':');
}

/**
 * Extract all 8 lines of a 3x3 grid with their labels and coordinate lists.
 */
function extractLines(grid: SquareGrid): SquareLine[] {
  const defs: Array<{ id: string; label: string; coords: SquareCoord[] }> = [
    {
      id: 'row-0',
      label: 'Top row',
      coords: [
        [0, 0],
        [0, 1],
        [0, 2],
      ],
    },
    {
      id: 'row-1',
      label: 'Middle row',
      coords: [
        [1, 0],
        [1, 1],
        [1, 2],
      ],
    },
    {
      id: 'row-2',
      label: 'Bottom row',
      coords: [
        [2, 0],
        [2, 1],
        [2, 2],
      ],
    },
    {
      id: 'col-0',
      label: 'Left column',
      coords: [
        [0, 0],
        [1, 0],
        [2, 0],
      ],
    },
    {
      id: 'col-1',
      label: 'Center column',
      coords: [
        [0, 1],
        [1, 1],
        [2, 1],
      ],
    },
    {
      id: 'col-2',
      label: 'Right column',
      coords: [
        [0, 2],
        [1, 2],
        [2, 2],
      ],
    },
    {
      id: 'diag-main',
      label: 'Main diagonal',
      coords: [
        [0, 0],
        [1, 1],
        [2, 2],
      ],
    },
    {
      id: 'diag-anti',
      label: 'Anti-diagonal',
      coords: [
        [0, 2],
        [1, 1],
        [2, 0],
      ],
    },
  ];
  return defs.map((d) => {
    const nums = d.coords.map(([r, c]) => grid[r][c]);
    const valid = nums.every((n) => n > 0) && new Set(nums).size === 3;
    return { ...d, nums, sortedNums: nums.slice().sort((a, b) => a - b), valid };
  });
}

function makeMagicGrid(c: number, a: number, b: number): SquareGrid {
  return [
    [c - a, c + a + b, c - b],
    [c + a - b, c, c - a + b],
    [c + b, c - a - b, c + a],
  ];
}

function isDistinctPositiveGrid(grid: SquareGrid): boolean {
  const flat = grid.flat();
  return flat.every((n) => n > 0) && new Set(flat).size === 9;
}

function hasDistinctPositiveTopRow(c: number, a: number, b: number): boolean {
  const x = c - a;
  const y = c + a + b;
  const z = c - b;
  return x > 0 && y > 0 && z > 0 && x !== y && y !== z && x !== z;
}

function findEvenlySpacedSquare(
  center: number,
  d: number
): { grid: SquareGrid; freeVal: number; chordCoords: SquareCoord[] } | null {
  // (a) Main diagonal: a = d, b = center - u (1 <= u < 2 * center)
  for (let u = 1; u < 2 * center; u++) {
    const cand = makeMagicGrid(center, d, center - u);
    if (isDistinctPositiveGrid(cand)) {
      return {
        grid: cand,
        freeVal: u,
        chordCoords: [
          [0, 0],
          [1, 1],
          [2, 2],
        ],
      };
    }
  }
  // (b) Middle row: |a - b| = d
  for (let a = 1; a < center; a++) {
    for (const [ca, cb] of [
      [a, a + d],
      [a + d, a],
    ] as const) {
      const cand = makeMagicGrid(center, ca, cb);
      if (isDistinctPositiveGrid(cand)) {
        return {
          grid: cand,
          freeVal: center - cb,
          chordCoords: [
            [1, 0],
            [1, 1],
            [1, 2],
          ],
        };
      }
    }
  }
  // (c) Center column: a + b = d (1 <= a < d, b = d - a)
  for (let a = 1; a < d; a++) {
    const b = d - a;
    const cand = makeMagicGrid(center, a, b);
    if (isDistinctPositiveGrid(cand)) {
      return {
        grid: cand,
        freeVal: center - b,
        chordCoords: [
          [0, 1],
          [1, 1],
          [2, 1],
        ],
      };
    }
  }
  return null;
}

/**
 * Grow the forced 3x3 magic square from a trio of positive integers.
 */
export function growSquare(
  rawTrio: readonly number[],
  middleSlot = 2,
  polarity: Polarity = 'otonal'
): NumberSquare {
  let w = rawTrio.map((x) => Math.max(1, Math.round(Number(x) || 1)));
  let sum = (w[0] ?? 1) + (w[1] ?? 1) + (w[2] ?? 1);
  let scaleApplied = 1;
  if (sum % 3 !== 0) {
    w = w.map((x) => x * 3);
    sum *= 3;
    scaleApplied *= 3;
  }

  let sorted = w.slice().sort((a, b) => a - b);
  const isEvenlySpaced = sorted[1] - sorted[0] === sorted[2] - sorted[1];
  let grid: SquareGrid = [
    [sorted[0], sorted[1], sorted[2]],
    [sorted[0], sorted[1], sorted[2]],
    [sorted[0], sorted[1], sorted[2]],
  ];
  let chordCoords: SquareCoord[] = [
    [0, 0],
    [0, 1],
    [0, 2],
  ];
  let freeVal: number | null = null;
  let center = sum / 3;

  if (isEvenlySpaced) {
    // Try main diagonal, then middle row, then center column before doubling (keeps 3:4:5 doubling x2).
    let found = false;
    for (let dbl = 0; dbl < 6 && !found; dbl++) {
      center = (sorted[0] + sorted[1] + sorted[2]) / 3;
      const d = sorted[1] - sorted[0];
      const match = findEvenlySpacedSquare(center, d);
      if (match) {
        grid = match.grid;
        freeVal = match.freeVal;
        chordCoords = match.chordCoords;
        found = true;
      } else {
        sorted = sorted.map((x) => x * 2);
        w = w.map((x) => x * 2);
        sum *= 2;
        scaleApplied *= 2;
      }
    }
  } else {
    const mIdx = middleSlot === 0 || middleSlot === 1 || middleSlot === 2 ? middleSlot : 2;
    const y = sorted[mIdx];
    const rem = sorted.filter((_, idx) => idx !== mIdx);
    const x = rem[0];
    const z = rem[1];
    center = sum / 3;
    grid = [
      [x, y, z],
      [center + z - x, center, center + x - z],
      [2 * center - z, 2 * center - y, 2 * center - x],
    ];
    chordCoords = [
      [0, 0],
      [0, 1],
      [0, 2],
    ];
  }

  const lines = extractLines(grid);
  const chordSet = new Set(sorted);

  // Valid Square Moves: lines that are all-positive, 3 distinct numbers, sharing EXACTLY ONE tone with the chord.
  const moveLines: SquareMoveLine[] = lines
    .filter((ln) => {
      if (!ln.valid) {
        return false;
      }
      const shared = ln.nums.filter((n) => chordSet.has(n));
      return shared.length === 1;
    })
    .map((ln) => {
      const heldNum = ln.nums.find((n) => chordSet.has(n)) ?? ln.nums[0];
      const newNums = ln.nums.filter((n) => !chordSet.has(n));
      const replacedNums = sorted.filter((n) => n !== heldNum);
      return {
        ...ln,
        heldNum,
        newNums,
        replacedNums,
      };
    });

  // Candidate numbers in square NOT already in the chord (distinct positive integers, reading order)
  const candidates: number[] = [];
  const seenCand = new Set<number>();
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const val = grid[r][c];
      if (val > 0 && !chordSet.has(val) && !seenCand.has(val)) {
        seenCand.add(val);
        candidates.push(val);
      }
    }
  }

  const allPositive = grid.flat().every((n) => n > 0);
  const allEqualSums = lines.every((ln) => ln.nums[0] + ln.nums[1] + ln.nums[2] === sum);
  const resolvedSlot = middleSlot === 0 || middleSlot === 1 || middleSlot === 2 ? middleSlot : 2;

  return {
    grid,
    workingTrio: sorted,
    originalInput: rawTrio.slice(),
    scaleApplied,
    center,
    magicSum: sum,
    middleSlot: isEvenlySpaced ? -1 : resolvedSlot,
    isEvenlySpaced,
    freeVal,
    polarity,
    sumUnitLabel: polarity === 'utonal' ? 'equal wave-period total' : 'equal frequency total',
    chordCoords,
    chordSet,
    candidates,
    lines,
    moveLines,
    allPositive,
    allEqualSums,
  };
}

/**
 * For cells with >= 4 voices, choose which 3 voices enter the square (others hold).
 * Respects `cell.heldIndices` if user marked held voices leaving 3 free;
 * otherwise defaults to the 3-voice trio with the highest pairwise Plomp-Levelt partial roughness.
 */
export function selectActiveTrio(
  cell: Pick<Cell, 'voices' | 'heldIndices' | 'rootHz'> & Partial<Pick<Cell, 'timeOctaveShift'>>
): ActiveTrioSelection {
  const n = cell.voices.length;
  if (n <= 3) {
    return {
      activeIndices: cell.voices.map((_, i) => i),
      heldIndices: [],
    };
  }

  const heldSet = new Set(cell.heldIndices || []);
  const free: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!heldSet.has(i)) {
      free.push(i);
    }
  }
  if (free.length === 3) {
    return { activeIndices: free, heldIndices: [...heldSet].sort((a, b) => a - b) };
  }

  // Default: trio with highest pairwise Plomp-Levelt partial roughness
  const allPartials = expandCellPartials({
    rootHz: cell.rootHz || A3_HZ,
    timeOctaveShift: cell.timeOctaveShift || 0,
    voices: cell.voices,
  });
  const byVoice: ExpandedPartial[][] = cell.voices.map(() => []);
  for (const p of allPartials) {
    byVoice[p.voiceIdx]?.push(p);
  }
  let bestTrio = [0, 1, 2];
  let bestRough = -1;

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) {
        const r =
          voicePartialsClash(byVoice[i], byVoice[j]) +
          voicePartialsClash(byVoice[j], byVoice[k]) +
          voicePartialsClash(byVoice[i], byVoice[k]);
        if (r > bestRough) {
          bestRough = r;
          bestTrio = [i, j, k];
        }
      }
    }
  }
  const actSet = new Set(bestTrio);
  const autoHeld: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!actSet.has(i)) {
      autoHeld.push(i);
    }
  }
  return { activeIndices: bestTrio, heldIndices: autoHeld };
}

/* ============================================================================
 * PLATO'S MEANS (Exact Fractions: Arithmetic (p+q)/2 and Harmonic 2pq/(p+q))
 * ========================================================================== */

export function arithmeticMeanFrac(p: Fraction, q: Fraction): Fraction {
  return simplifyFraction(p.num * q.den + q.num * p.den, 2 * p.den * q.den);
}

export function harmonicMeanFrac(p: Fraction, q: Fraction): Fraction {
  return simplifyFraction(2 * p.num * q.num, p.num * q.den + q.num * p.den);
}

/**
 * Generate Plato's Mean moves for a trio of exact fractions
 * OR fill the 3rd note for a 2-voice interval.
 */
export function meanBridges(
  voiceFracs: readonly Fraction[],
  polarity: Polarity = 'otonal'
): MeanBridge[] {
  const results: MeanBridge[] = [];
  if (voiceFracs.length === 2) {
    const a = simplifyFraction(voiceFracs[0].num, voiceFracs[0].den);
    const b = simplifyFraction(voiceFracs[1].num, voiceFracs[1].den);
    const am = arithmeticMeanFrac(a, b);
    const hm = harmonicMeanFrac(a, b);
    results.push(
      { kind: 'arithmetic', label: 'Arithmetic Mean (fill 3rd)', mean: am, fracs: [a, am, b] },
      { kind: 'harmonic', label: 'Harmonic Mean (fill 3rd)', mean: hm, fracs: [a, hm, b] }
    );
    return results;
  }

  if (voiceFracs.length < 3) {
    return results;
  }
  const origWorking = computeWorkingNumbers(voiceFracs, polarity);
  const origWorld = worldOf(origWorking, polarity);
  const origNormSum = origWorld.magicSum;
  const origKey = trioKey(origWorking);
  const startSqKey = trioKey(growSquare(origWorking, 2, polarity).workingTrio);

  // For each pair of held voices (i, j), replace the remaining voice r with arithmetic & harmonic mean
  const pairs: Array<[number, number, number]> = [
    [0, 2, 1],
    [0, 1, 2],
    [1, 2, 0],
  ];
  const kinds = [
    ['arithmetic', arithmeticMeanFrac],
    ['harmonic', harmonicMeanFrac],
  ] as const;

  for (const [i, j, r] of pairs) {
    const p = simplifyFraction(voiceFracs[i].num, voiceFracs[i].den);
    const q = simplifyFraction(voiceFracs[j].num, voiceFracs[j].den);
    for (const [kind, fn] of kinds) {
      const m = fn(p, q);
      const nextFracs = voiceFracs.map((v, idx) =>
        idx === r ? m : simplifyFraction(v.num, v.den)
      );
      // Skip degenerate if mean equals an existing voice
      const vals = nextFracs.map((f) => `${f.num}/${f.den}`);
      if (new Set(vals).size < 3) {
        continue;
      }
      const nextWork = computeWorkingNumbers(nextFracs, polarity);
      const nextSum = nextWork.reduce((s, x) => s + x, 0);
      const nextNormSum = nextSum % 3 === 0 ? nextSum : nextSum * 3;
      const nextKey = trioKey(nextWork);
      const factor = origNormSum % nextSum === 0 ? origNormSum / nextSum : 0;
      const scaledKey = factor > 0 ? trioKey(nextWork.map((x) => x * factor)) : '';
      const stays = !origWorld.capped
        ? factor > 0 && scaledKey !== startSqKey && origWorld.members.has(scaledKey)
        : nextNormSum === origNormSum && nextKey !== origKey;
      results.push({
        kind,
        heldPair: [i, j],
        replacedIdx: r,
        mean: m,
        fracs: nextFracs,
        workingNumbers: nextWork,
        ratioLabel: formatChordRatioLabel(nextWork, polarity),
        world: stays ? 'stays' : 'leaves',
      });
    }
  }
  return results;
}

function voiceToScaledFrac(v: Pick<Voice, 'num' | 'den' | 'octave'>): Fraction {
  const oct = v.octave || 0;
  return oct >= 0
    ? simplifyFraction(v.num * 2 ** oct, v.den)
    : simplifyFraction(v.num, v.den * 2 ** -oct);
}

function reduceLargeMeanFrac(m: Fraction): { num: number; den: number; octave: number } {
  if (m.den <= 10000) {
    return { num: m.num, den: m.den, octave: 0 };
  }
  const mVal = m.num / m.den;
  let v = mVal;
  let octave = 0;
  while (v >= 2) {
    v /= 2;
    octave += 1;
  }
  while (v < 1) {
    v *= 2;
    octave -= 1;
  }
  const relCents = valueToCents(octaveReduceValue(mVal));
  if (Math.min(relCents, 1200 - relCents) <= 10) {
    const octAdj = relCents > 600 ? octave + 1 : octave;
    return { num: 1, den: 1, octave: octAdj };
  }
  const res = nearRatios(
    { m: null, c: relCents },
    { spanC: 30, oddCap: 63, order: 'tenney', max: 1 }
  );
  const hit = res.items[0];
  if (hit) {
    const parsed = parseRatioString(hit.text);
    return { num: parsed.num, den: parsed.den, octave };
  }
  const fallback = simplifyFraction(Math.round(v * 1000), 1000);
  return { num: fallback.num, den: fallback.den, octave };
}

/**
 * Build arithmetic & harmonic intermediate cells between matched voice pairs of Cell A and Cell B.
 */
export function meanCell(
  cellA: Cell,
  cellB: Cell,
  matchedPairs: ReadonlyArray<readonly [number, number]>
): MeanCellResult[] {
  const out: MeanCellResult[] = [];
  const kinds: ReadonlyArray<'arithmetic' | 'harmonic'> = ['arithmetic', 'harmonic'];
  const rootA = cellA.rootHz || A3_HZ;
  const rootB = cellB.rootHz || A3_HZ;
  const shiftA = cellA.timeOctaveShift || 0;
  const shiftB = cellB.timeOctaveShift || 0;
  const sameRootAndShift = rootA === rootB && shiftA === shiftB;
  const rootScale = sameRootAndShift
    ? { num: 1, den: 1 }
    : simplifyFraction(Math.round(rootB * 100), Math.round(rootA * 100));
  const dShift = shiftB - shiftA;

  for (const kind of kinds) {
    const fn = kind === 'arithmetic' ? arithmeticMeanFrac : harmonicMeanFrac;
    const voices = matchedPairs.map(([idxA, idxB]) => {
      const vA = cellA.voices[idxA];
      const vB = cellB.voices[idxB];
      const fA = voiceToScaledFrac(vA);
      let fB = voiceToScaledFrac(vB);
      if (!sameRootAndShift) {
        fB = simplifyFraction(fB.num * rootScale.num, fB.den * rootScale.den);
        if (dShift > 0) {
          fB = simplifyFraction(fB.num * 2 ** dShift, fB.den);
        } else if (dShift < 0) {
          fB = simplifyFraction(fB.num, fB.den * 2 ** -dShift);
        }
      }
      const m = reduceLargeMeanFrac(fn(fA, fB));
      return {
        num: m.num,
        den: m.den,
        octave: m.octave,
        spectrumId: vA.spectrumId,
        gain: (vA.gain + vB.gain) * 0.5,
      };
    });
    const prefix = kind === 'arithmetic' ? 'Arith' : 'Harm';
    out.push({
      kind,
      cell: createCell({
        name: `${prefix} Mean (${cellA.ratioSummary} ↔ ${cellB.ratioSummary})`,
        mode: cellA.mode,
        rootHz: cellA.rootHz,
        polarity: cellA.polarity,
        voices,
        pulse: cellA.pulse,
        pulseSource: `${kind} bridge`,
        timeOctaveShift: cellA.timeOctaveShift,
      }),
    });
  }
  return out;
}

/* ============================================================================
 * CLOSED WORLD TRACKER (Symmetric BFS across all Square Moves & central lines)
 * ========================================================================== */

const worldCache = new Map<string, WorldInfo>();

function evenTrioNeighbors(sorted: readonly number[], targetSum: number): number[][] {
  if (sorted[0] + sorted[1] + sorted[2] !== targetSum) {
    return [];
  }
  const c = targetSum / 3;
  const d = sorted[1] - sorted[0];
  const curSet = new Set(sorted);
  const seenParams = new Set<string>();
  const seenNeighbors = new Map<string, number[]>();

  const consider = (a: number, b: number) => {
    if (!hasDistinctPositiveTopRow(c, a, b)) {
      return;
    }
    const pKey = `${a},${b}`;
    if (seenParams.has(pKey)) {
      return;
    }
    seenParams.add(pKey);
    const lines = extractLines(makeMagicGrid(c, a, b));
    for (const ln of lines) {
      if (!ln.valid) {
        continue;
      }
      if (ln.nums.filter((n) => curSet.has(n)).length === 1) {
        const k = trioKey(ln.sortedNums);
        if (!seenNeighbors.has(k)) {
          seenNeighbors.set(k, ln.sortedNums);
        }
      }
    }
  };

  for (const sgn of [1, -1] as const) {
    const aDiag = sgn * d;
    const xDiag = c - aDiag;
    if (xDiag > 0) {
      for (let z = 1; z < targetSum - xDiag; z++) {
        consider(aDiag, c - z);
      }
    }

    const bAnti = sgn * d;
    const zAnti = c - bAnti;
    if (zAnti > 0) {
      for (let x = 1; x < targetSum - zAnti; x++) {
        consider(c - x, bAnti);
      }
    }

    const yCol = c + sgn * d;
    if (yCol > 0) {
      for (let x = 1; x < targetSum - yCol; x++) {
        consider(c - x, c - (targetSum - yCol - x));
      }
    }

    const diffRow = sgn * d;
    for (let x = 1; x < targetSum - 1; x++) {
      const z = x + diffRow;
      if (z > 0) {
        consider(c - x, c - z);
      }
    }
  }

  return [...seenNeighbors.values()];
}

export function worldOf(rawTrio: readonly number[], polarity: Polarity = 'otonal'): WorldInfo {
  const baseSq = growSquare(rawTrio, 2, polarity);
  const startW = baseSq.workingTrio;
  const targetSum = baseSq.magicSum;
  const startKey = `${polarity}|${targetSum}|${trioKey(startW)}`;
  const cached = worldCache.get(startKey);
  if (cached) {
    return cached;
  }

  const visited = new Set<string>([trioKey(startW)]);
  const queue: number[][] = [startW];
  let capped = false;

  while (queue.length > 0) {
    if (visited.size > WORLD_SIZE_CAP) {
      capped = true;
      break;
    }
    const cur = queue.shift();
    if (!cur) {
      continue;
    }
    const sorted = cur.slice().sort((a, b) => a - b);
    const isEven = sorted[1] - sorted[0] === sorted[2] - sorted[1];

    const neighbors: number[][] = isEven ? evenTrioNeighbors(sorted, targetSum) : [];
    if (!isEven) {
      for (const seat of [0, 1, 2] as const) {
        const sq = growSquare(cur, seat, polarity);
        if (sq.magicSum !== targetSum) {
          continue;
        }
        for (const ln of sq.moveLines) {
          neighbors.push(ln.sortedNums);
        }
      }
    }

    for (const nextNums of neighbors) {
      const k = trioKey(nextNums);
      if (!visited.has(k)) {
        visited.add(k);
        queue.push(nextNums);
        if (visited.size > WORLD_SIZE_CAP) {
          capped = true;
          break;
        }
      }
    }
    if (capped) {
      break;
    }
  }

  const canonicalMember = capped ? trioKey(startW) : [...visited].sort()[0];
  const result: WorldInfo = {
    id: `${polarity}|sum=${targetSum}|${canonicalMember}`,
    magicSum: targetSum,
    polarity,
    size: capped ? WORLD_SIZE_CAP : visited.size,
    capped,
    sizeLabel: capped ? 'over 2,000' : String(visited.size),
    members: visited,
  };
  worldCache.set(startKey, result);
  return result;
}
