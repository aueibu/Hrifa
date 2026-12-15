/**
 * Onfinthes — Number Square, Plato's Means & Closed World Tracker.
 * Pure zero-DOM deterministic module.
 */

import {
  A3_HZ,
  computeWorkingNumbers,
  createCell,
  formatChordRatioLabel,
  pairToneClash,
  simplifyFraction,
} from './spectralCore';
import {
  WORLD_SIZE_CAP,
  type ActiveTrioSelection,
  type Cell,
  type Fraction,
  type MeanBridge,
  type MeanCellResult,
  type NumberSquare,
  type Polarity,
  type SquareCoord,
  type SquareGrid,
  type SquareLine,
  type SquareMoveLine,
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
      label: 'Left col',
      coords: [
        [0, 0],
        [1, 0],
        [2, 0],
      ],
    },
    {
      id: 'col-1',
      label: 'Center col',
      coords: [
        [0, 1],
        [1, 1],
        [2, 1],
      ],
    },
    {
      id: 'col-2',
      label: 'Right col',
      coords: [
        [0, 2],
        [1, 2],
        [2, 2],
      ],
    },
    {
      id: 'diag-main',
      label: 'Main diag',
      coords: [
        [0, 0],
        [1, 1],
        [2, 2],
      ],
    },
    {
      id: 'diag-anti',
      label: 'Anti diag',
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
  let chordCoords: SquareCoord[];
  let freeVal: number | null = null;
  let center = sum / 3;

  if (isEvenlySpaced) {
    // Place evenly spaced trio on main diagonal (0,0), (1,1), (2,2).
    // Find smallest free integer u = (0,2) giving 9 distinct positive integers; double trio if none exists (e.g. 3:4:5).
    let found = false;
    for (let dbl = 0; dbl < 6 && !found; dbl++) {
      center = (sorted[0] + sorted[1] + sorted[2]) / 3;
      const d = sorted[1] - sorted[0];
      for (let u = 1; u < 2 * center; u++) {
        const cand: SquareGrid = [
          [center - d, 2 * center + d - u, u],
          [u + d, center, 2 * center - u - d],
          [2 * center - u, u - d, center + d],
        ];
        const flat = cand.flat();
        if (flat.every((n) => n > 0) && new Set(flat).size === 9) {
          grid = cand;
          freeVal = u;
          found = true;
          break;
        }
      }
      if (!found) {
        sorted = sorted.map((x) => x * 2);
        w = w.map((x) => x * 2);
        sum *= 2;
        scaleApplied *= 2;
      }
    }
    chordCoords = [
      [0, 0],
      [1, 1],
      [2, 2],
    ];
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
 * otherwise defaults to the 3-voice trio with the highest pairwise Plomp-Levelt roughness.
 */
export function selectActiveTrio(
  cell: Pick<Cell, 'voices' | 'heldIndices' | 'rootHz'>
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

  // Default: trio with highest pairwise Plomp-Levelt roughness
  const rootHz = cell.rootHz || A3_HZ;
  const hz = cell.voices.map((v) => rootHz * v.value * 2 ** (v.octave || 0));
  let bestTrio = [0, 1, 2];
  let bestRough = -1;

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) {
        const r =
          pairToneClash(hz[i], hz[j]) + pairToneClash(hz[j], hz[k]) + pairToneClash(hz[i], hz[k]);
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
  const origSum = origWorking.reduce((s, x) => s + x, 0);
  const origNormSum = origSum % 3 === 0 ? origSum : origSum * 3;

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
      const nextKey = nextWork
        .slice()
        .sort((a, b) => a - b)
        .join(':');
      const origKey = origWorking
        .slice()
        .sort((a, b) => a - b)
        .join(':');
      const stays = nextNormSum === origNormSum && nextKey !== origKey;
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
  for (const kind of kinds) {
    const fn = kind === 'arithmetic' ? arithmeticMeanFrac : harmonicMeanFrac;
    const voices = matchedPairs.map(([idxA, idxB]) => {
      const vA = cellA.voices[idxA];
      const vB = cellB.voices[idxB];
      const fA =
        vA.octave >= 0
          ? simplifyFraction(vA.num * 2 ** vA.octave, vA.den)
          : simplifyFraction(vA.num, vA.den * 2 ** -vA.octave);
      const fB =
        vB.octave >= 0
          ? simplifyFraction(vB.num * 2 ** vB.octave, vB.den)
          : simplifyFraction(vB.num, vB.den * 2 ** -vB.octave);
      const m = fn(fA, fB);
      return {
        num: m.num,
        den: m.den,
        octave: 0,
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
      }),
    });
  }
  return out;
}

/* ============================================================================
 * CLOSED WORLD TRACKER (BFS over all Square Moves across all 3 middle seats)
 * Measured exact sizes: 4:5:6 = 11, 6:7:11 = 32, 4:5:7 = 121, 8:11:13 = 491.
 * ========================================================================== */

const worldCache = new Map<string, WorldInfo>();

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
  let isStartNode = true;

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
    if (isEven && !isStartNode) {
      continue;
    }
    isStartNode = false;
    const seats = isEven ? [2] : [0, 1, 2];

    for (const seat of seats) {
      const sq = growSquare(cur, seat, polarity);
      // Must stay at exact same working sum (evenly spaced doubling would leave)
      if (sq.magicSum !== targetSum) {
        continue;
      }
      for (const ln of sq.moveLines) {
        const k = trioKey(ln.sortedNums);
        if (!visited.has(k)) {
          visited.add(k);
          queue.push(ln.sortedNums);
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
