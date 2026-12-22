# Research & Explorers Backlog (`[interval-placement]`, `[ratio-rhythm]`, `[expressive-midi]`, Theory)

Actionable items for standalone music-theory explorers, research pipelines, and long-form documentation. Evergreen theory write-ups live in Obsidian `03 Permanent/Hrifa/` and are linked below. Delete items when they ship.

---

## 1. Interval Placement (`arcs/interval-placement`)
- [feature] **M3 Workspace mock & app integration** — Active arc paused at M3 (`arcs/interval-placement/PROGRESS.md`): agree default layout with human, build thin-slice mock on `DockStage` (`WorkspaceStore`), then port M1/M2c catalog & scoring into the live `/interval-placement` page (followed by M4–M6 hand-off contracts). *(2026-11-24)*
- [decision] **Pending M2c research follow-ups** — Human decisions waiting on the 20–24 interval-size catalog addendum, uncommitted `rhythm-crystal.html` tweaks, and whether to include `n = 5` / pitch-class Z-pairs in the findings index. *(2026-11-24)*
- [idea] **Harmonic Ring Affine Maps explorer** — Choose virtual fundamental $L$ with per-$L$ error readout and show ring-level `×u` vs. harmonic-number `h → a·h / h+b / c−h` transforms as harmonics, 12-EDO notes + cents, and $N$-pulse rhythms (full theory in Obsidian `[[Hrifa - Harmonic Ring Affine Maps]]`). *(2026-11-21)*

---

## 2. Ratio Rhythm (`arcs/ratio-rhythm`)
- [feature] **M3 JI level & catalog + `/ratio-rhythm` UI page (M4–M9)** — Active arc (`arcs/ratio-rhythm/PROGRESS.md`): M1–M2 pure TS core (136 tests) and VM `k = 7` universal-type search are done; next build M3 (`lattice.ts`, `jiContent.ts`, `jiPartners.ts`, `catalog.ts`) and the live `/ratio-rhythm` page (`Router.tsx` & `applets.ts`). *(2026-11-25)*
- [polish] **Shapes page: factor structure line on each card** — One line per card on the published shapes page (source `research/ji-z-partners/figs/z-pair-shapes.html`), fed by a new `structure` field in `tables/shapes9/shapes_catalog.json`, not hand-written. 9-note 2-D shapes are known (`arcs/ratio-rhythm/PROGRESS.md`, "Factor breakdown"); the 6-8-note shapes, 3 x 3 and #23 still need `factor_struct.py`. Wording: A·U, "second factor U", no tonal names. *(2026-11-27)*
- [docs] **Z-pair paper: catch up past rev 95** — "Nine notes" is in; still missing are the timeline phases for 2026-11-26/27 and the 2026-11-28/29 results (two-row proofs in `S64_TWOROW_PROOF.md`, factor-pair search, `--f2-rat`). Keep the caveat that the 2-D 9-note list is a lower bound. *(2026-11-27)*
- [feature] **Perceptual timing & psychoacoustic quantization metrics** — Add listener-perception measures not yet in `src/lib/ratio-rhythm/`: flam / thickening proximity thresholds, Weber local-IOI shift sensitivity, Desain & Honing categorical rhythm perception, and Povel & Essens Clock Model metrical weights (full framework in Obsidian `[[Hrifa - Ratio-to-Rhythm Canon and Perceptual Timing]]`). *(2026-11-19)*
- [decision] **D1 large-data storage & M1 reviewer nits** — Decide where large VM Z-relation result sets live (repo under size cap vs. Cloud Storage bucket); tidy minor M1 nits (`modeTable` > `2^53` drop, empty slot list `NaN`, ties-up grids list). *(2026-11-20)*

---

## 3. Expressive MIDI (`arcs/expressive-midi`)
- [feature] **Next Arc (Approved 2026-12-09): Real Performance Data → Browser ONNX Model** — Measure within-note CC1 loudness swells from Strings (MusicNet CC BY 4.0 + URMP/Bach10 locally) and phrase-level velocity/timing curves from Piano (ASAP aligned scores + MAESTRO, CC BY-NC-SA), compare against the `tuned` rule baseline, and ship browser-side ONNX inference (`arcs/expressive-midi/PROPOSAL.next-arc.md`). *(2026-12-09)*
- [debt] **Voice splitter part-aware crossing refinement** — 473 of 76,599 Bach chorale notes (0.6%) land in the wrong voice due to true voice crossings; optionally consume part/track metadata when present in a clip. *(2026-12-09)*

---

## 4. Corpus Import, Crystal Chords & Theory Publishing
- [feature] **TypeScript Humdrum `**kern` parser / importer** — Python `music21` corpus pipeline shipped in `research/expressive-midi/`; add an in-app `**kern` parser/importer for loading scores directly into Workbench or explorers. *(2026-11-24)*
- [feature] **Port `Crystal Chords` & Ring-Chord Modes into `shell/src/`** — Port the standalone HTML prototypes (`arcs/interval-placement/crystal/rhythm-crystal.html`, `ring-chord-modes.html`) into `src/lib/ring-chords/` generalized across non-12-EDO lattices and linked rhythm→re-root chord progressions (`arcs/workbench/PROPOSAL.derivation-graph.md`, Obsidian `[[Hrifa - Crystal Chords and Ring Re-Rooting]]`). *(2026-11-21)*
- [feature] **Theory mdBook Monograph** — Build an interactive mdBook (`conversation-to-mdbook`) covering Z-relations & JI, Rhythms & Ratios in Time, the 55 Trichords, and Sumset & Spectrum results (outline in Obsidian `[[Hrifa - Theory Monograph and mdBook Map]]`). *(2026-11-30)*
