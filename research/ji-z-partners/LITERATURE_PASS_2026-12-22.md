# Literature and method pass (2026-12-22)

Question (human): is there literature, or a change of method, that makes the 9-note 2-D shape search cheaper?

## Short answer

- **No paper does what we are doing.** The closest is Erickson & Jones (arXiv:2412.08997, 2024-26), which classifies 5-note homometric sets on cyclic groups Z_n by the same method as our universal types: fix a bijection between the two interval lists, solve the linear system, keep the non-empty solution sets. They solve k = 5 only. They call k = 6 impractical with their method (15! bijections), and their open Problem 5.1 asks for exactly what `typeflats-rs` needs: an a-priori test that a bijection gives nothing. Our 6- and 7-note classifications on the integers (and so in every JI lattice) look new.
- **The usable new idea is ours, not the literature's: sweep the line, then lift.** Every known 2-D shape of 6-9 notes has a 1-D image (a projection onto a line that is still a Z-pair) of span at most 23. A 1-D search of all 9-note sets up to a span L is cheap, and it finds every 2-D shape whose smallest line image fits in L, compact shapes (#37, #68) included, which the two-row and factor-pair searches do not cover.

## Smallest 1-D image of each known 2-D shape (`shape_minspan.py`)

| notes | shape: min span | repeated intervals in P |
| --- | --- | --- |
| 6 | type 1: 11 | 0 |
| 7 | type 19: 12 | 5 |
| 8 | 91: 14, 94: 13, s1: 15, c3: 13 | 5-10 |
| 9 | #37: 17, #68: 23, #69: 14, #70: 16, F35: 19, F54: 20, F80: 13, F56: 13, F57: 20 | 3-17 |

Projections searched: (x, y) -> a·x + b·y with |a|, |b| <= 60, so the spans are upper bounds on the true minimum.

## Proposed method: 1-D sweep + lift (lower bound with a clear coverage statement)

1. **Sweep.** For each span L up to L_max, every 9-note set containing 0 and L; group by interval multiset (partners share their span). Counts: up to span 40, C(40,8) = 77 M sets; 50: 537 M; 60: 2.6 G; 80: 29 G. At roughly 10 M sets/s per core this is minutes on the VM up to span about 60. Memory: group within each span, and split further by the largest few intervals, which partners also share. `enum3.py` already does this in Python for all sizes (used for 7 notes to span 20 and 8 notes to span 14); it needs a Rust version for k = 9 only.
2. **Explain.** Test each family against the known shapes (`type_image`: is the pair a linear image of a known shape?). Explained families are done.
3. **Lift the rest.** For an unexplained pair, find the largest type flats through it: run the flat search restricted to hyperplanes that contain the pair. That is tiny, because the pair fixes the matching up to its repeated intervals. Dimension 1 = a line-only shape (also wanted for the 9-note catalogue). Dimension 2 and not inside a known shape = **a new 2-D shape**.
4. **Validate on 7 and 8 notes first.** There the 2-D lists are proven: the sweep must lift to exactly type 19 (7 notes) and 91, 94, s1, c3 (8 notes), plus line shapes.

The result reads "every 2-D 9-note shape whose smallest line image has span <= L_max is one of ...". It becomes a proof if a bound on that span is proven. A finite bound exists in principle: a type flat is cut out by equations with at most four ±1 entries, so its integer points are bounded through Cramer's rule. But the crude (Hadamard) bound, about 2^14, is far too large to use. A sharper bound for 2-D flats is a theory question worth one pass.

## Other leads, ranked

1. **Collisions are forced from 7 notes on.** Bekir & Golomb (IEEE Trans. Inf. Theory 53, 2007) prove S. Piccard's theorem fails only at 6 points: two sets with the same intervals and all intervals distinct are congruent unless they have 6 points (Bloom 1977). Consistent with our shapes: type 1 has 0 repeated intervals; every 7-9-note shape has 3 or more. Every type flat with 7 or more notes lies in a hyperplane "interval i of P = interval j of P". This is a sound extra constraint for `typeflats-rs` (branch on which repeat comes first), untested; gain unknown. Check the theorem's exact hypotheses (integers vs reals) before relying on it.
2. **Duplicate elimination without a table.** McKay, "Isomorph-free exhaustive generation" (J. Algorithms 26, 1998): canonical augmentation visits each class once without storing seen classes. That removes the memory reason for `--dedup-min-dim 5`, so the dimension-3 and 4 duplicates (most of the work) could be cut. Measured at 8 notes: deduping from dimension 4 saved 17% of nodes. So expect a modest gain, not an order of magnitude.
3. **Spectral units** (Rosenblatt 1984; Amiot 2009, arXiv:0907.0857; Mandereau, Ghisi, Amiot, Andreatta & Agon, J. Math. Music 5, 2011): Q = P * u with u homometric to a point. On Z^n this is the factor law we already use (Rosenblatt & Seymour 1982); nothing new for the search.
4. **Not useful here:** turnpike reconstruction algorithms (Lemke-Werman 1988; Skiena-Smith-Lemke 1990/2003; Huang-Dokmanić 2021; a 2026 polynomial-time claim reported on MathWorld, unverified) reconstruct sets from one given interval list, which does not enumerate shapes. Covariogram and model-set work (Grimm & Baake 2008; planar lattice-convex sets, arXiv:1011.5530) builds pairs as S ⊕ T and S ⊕ (−T), our chord-sum construction.

## Sources

- W. Q. Erickson, N. B. Jones, Homometric subsets of Z_n with cardinality 5: classification and enumeration, arXiv:2412.08997.
- P. Methawisal, Unit actions on homometric five-point subsets of cyclic groups, arXiv:2608.11414.
- A. Bekir, S. Golomb, There are no further counterexamples to S. Piccard's theorem, IEEE Trans. Inf. Theory 53 (2007) 2864-2867. G. Bloom, A counterexample to a theorem of S. Piccard, JCTA 22 (1977).
- J. Rosenblatt, P. Seymour, The structure of homometric sets, SIAM J. Alg. Disc. Meth. 3 (1982). J. Rosenblatt, Phase retrieval, Comm. Math. Phys. 95 (1984).
- F. Jedrzejewski, T. Johnson, The structure of Z-related sets, arXiv:1304.6608; F. Jedrzejewski, Finding homometric multiplets, MCM 2024.
- B. McKay, Isomorph-free exhaustive generation, J. Algorithms 26 (1998).
- P. Lemke, S. Skiena, W. Smith, Reconstructing sets from interpoint distances (2003); M. Boutin, G. Kemper, arXiv:math/0304192 and math/0311004; S. Huang, I. Dokmanić, arXiv:1804.02465.
