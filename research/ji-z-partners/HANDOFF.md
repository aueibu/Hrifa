# Handoff: JI Z-pair search (current state, 2026-12-22)

Start here. This file says where the project stands and what comes next; the detail is in the files it links. Update it in place when the state changes.

**Branch:** `claude/nice-galileo-w46zqz` = `main` at `a85015c7` (2026-12-19) + everything from `zpairs-k9-s6` (last commit `d7ccb0ca`, 2026-11-29), merged 2026-12-22. Not on `main` yet. `zpairs-k9-s6` and `ratio-rhythm-lib` are fully contained in it.

## Read order

1. This file.
2. `HANDOFF_2026-11-27.md`: the math, search internals, file map, VM map, the human's binding rules (section 9) and sanity-check numbers. Its section 6 (open directions) is partly done; see "Since that handoff" below. Where it names `ratio-rhythm-lib` as the working branch, use the branch above.
3. `shell/arcs/ratio-rhythm/PROGRESS.md`: the log, newest at the top.
4. `S64_TWOROW_PROOF.md`: two-row theorems A-D. `CLASSIFICATION.md`: construction kind of every proven family.
5. `paper/searching-for-z-related-sets_rev95.md`: snapshot of the paper (the live Claude Doc is the master).

`HANDOFF_2026-11-21_zgen.md` is the old version of this file (zgen era), kept for its run commands and 6-8 note placement counts. Its "next step" and "known gaps" are superseded.

## Where it stands

A Z-pair is two JI pitch sets with the same multiset of intervals, neither a transposition or mirror of the other. For each note count there are finitely many shapes; every pair is a placement of one.

| Notes | Shapes of dimension 2 and up | 1-D shapes |
| --- | --- | --- |
| 6 | proven complete: 1 | none separate |
| 7 | proven complete: 1 | proven complete: 5 |
| 8 | proven complete: 4 | not enumerated |
| 9 | dimension 3 and up proven complete: 2; **2-D open: 9 known, a lower bound** | not enumerated |

"Proven" means by exhaustive computer search, so it rests on the search code being correct.

**Open problem:** settle the 2-D 9-note list. The full search (`typeflats-rs 9 --min-dim 2`) was stopped at 2% after 20 h on 48 cores, with about 41 days and $1,200 forecast. It is resumable from the VM disk. That forecast predates `--f2-rat`.

## Since that handoff (2026-11-28/29)

- **No new 9-note 2-D shape** from the exhaustive two-row search (span up to 24), the factor-pair search (`facpair-rs`, waves 1-5) or a 507-type sample. The two-row theorems cover coupled pairs at every span and several splits, not every two-row case.
- **`--f2-rat` (v3) prunes the exact search harder.** 7 notes: about 2.5x fewer nodes, same single shape. 8 notes: stopped at a 300 s cap with 1,211 of 3,044 frontier flats done. 9 notes: only a 180 s benchmark. **No complete 8- or 9-note run has used it.**
- **100-flat random pilot at 9 notes** (before `--f2-rat`): stopped at 240 s with 9 flats finished, so it gives only a lower bound on cost (at least 133 h on 48 cores).

Checked again 2026-12-22 in a cloud container (2 threads per run, both at once): `typeflats-rs 7 --min-dim 2 --fast --canon2 --dedup-min-dim 5` completes with 1 maximal class, 2,156,588 nodes, 46 s; with `--f2-rat`, the same class, 853,152 nodes, 28 s.

## Next steps

1. **Complete the 8-note 2-D search with `--f2-rat`** (script `tables/shapes9/k8d2_f2rat.sh`, check with `tables/shapes9/cmp8_f2rat.py`; given to the human to start on the VM 2026-12-22). It must return exactly the 4 known shapes (91, 94, s1, c3). This validates the pruning on a harder case and gives a real speedup. Baseline: 805 s on 64 threads.
2. **Re-forecast 9 notes:** rerun a random frontier sample with `--f2-rat`, long enough for most sampled flats to finish.
3. **Cheaper alternative, proposed 2026-12-22 (`LITERATURE_PASS_2026-12-22.md`): 1-D sweep + lift.** Every known 2-D shape has a line image of span <= 23, and a 9-note line search to span ~60 takes minutes. Gives a lower bound covering all shapes with a line image up to that span, compact ones included. Validate on 7 and 8 notes first.
4. **Then the human decides:** pay for the full run, prune further, or publish the 9 shapes as a lower bound.

Smaller leftovers (paper catch-up, factor line on the shapes page): `shell/backlog/research-and-explorers.md`, section 2.

## Running things

- The VM is reachable only from the human's PC. PROGRESS records it as stopped on 2026-11-29; that has not been rechecked.
- State cost and runtime, and ask, before any multi-hour VM run. No compute on the human's PC. All other rules: `HANDOFF_2026-11-27.md` section 9.
