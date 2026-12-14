# ARC: Harmonic Field Lab Polish, Hover-Lag Split & Hygiene

## Goal
Ship the queued Harmonic Field Lab bug and visual polish fixes, eliminate hover and audio-tick lag by splitting live state out of the slow `LabContext` into a granular `LabLiveStore` (`useSyncExternalStore`), and clean up verified dead code, lint warnings, and stale docs. When done, every quick-win bug in the polish wave is fixed with covering tests, hovering or playing notes no longer re-renders slow tables and panels, and the lab stays fast, clean, and ready for the subsequent Workbench integration seams arc.

## Parameters
- Owned paths: `src/pages/harmonic-field-lab/`, `src/lib/harmonic-field/`, `arcs/harmonic-field-lab/`
- Shared paths it may touch: `src/components/PitchRing/` (M3 only — lock via `node scripts/arc.mjs lock` before editing; run consuming checks before commit)
- Check command: `corepack yarn check:hfl` (legacy `check:hfl` already exists in `package.json` per `WORKFLOW.md` rule 16)
- Concurrency: same checkout/branch; milestone commits via `node scripts/arc.mjs commit harmonic-field-lab -m "..." --agent antigravity` (auto-releases clean locks after exit 0); `DECISIONS.md` prefix `H` (legacy prefix stays; next ID `H-46`).
- Communication rule (human decision 2026-12-13): All conversation with the human in this arc MUST follow ASD-STE100 (Simplified Technical English). Approved plan: 2026-12-13.

## Preconditions
- `check:hfl` exists in `package.json` and is green before M1 (if `tsc --noEmit` is red only from files outside owned + locked paths, stop and report per `WORKFLOW.md` rule 14).
- `git config core.hooksPath` is set to `.githooks`.

## Non-goals
- Full Workbench integration seams (`PitchContext / Preview / Emit` contracts, moving `generateField`/`deriveBase`/shelf types, or porting Shelf/Voicing to Workbench) — saved for the next integration arc.
- Panel stacking (`Stack with` from unpinned panels), `"Make this note 1/1"`, or new musical features (voicing panel, timed shelf playback, 3D lattice).
- Changing `src/theme/` tokens or `src/pages/composition-workbench/` files (except checking Workbench consumers of `parseCustom` and `PitchRing`).

## Milestones
Collapse finished milestones to 1 line before committing. Tick `[x]` only with `old/PROGRESS.polish-and-live-split.md` counts and a passing `old/RECEIPTS.polish-and-live-split.md` (`GOVERNANCE-13`) or quoted human approval for manual boxes.

### C0: Context scan — done (2026-12-13, `old/DIGEST.polish-and-live-split.md` written; active locks: none; cross-page consumers logged in `old/PROGRESS.polish-and-live-split.md`)

### M1: Parsing, stash & test-hygiene fixes — done (2026-12-13; `customTokens` `"700 c"`, hotkey `tail` + Shelf subtitle, Sketch `fromSketch` root vs Chords card `t.mode`, `positional2` 30 s; reviewed by: antigravity Carbon PASS)

### M2: Visual & panel polish sweep — done (2026-12-13; `FieldPanel` inline chevron, `.modeLine`/`.modesBig` `3.25rem`, `.sketchNotes` `5.5rem` scroll, mini `KeyRing` chevron + 16×16 legend icons; reviewed by: antigravity Carbon PASS-WITH-HUMAN-CHECK; human approved 2026-12-13: "looks good")

### M3: Pitch Ring dense label layout — done (2026-12-13; strict circular order + 4 shift tiers in `labelLayout.ts`, `lanes: 4` & `RING_PAD + 44` in `PitchRing.tsx`; reviewed by: antigravity Carbon PASS-WITH-HUMAN-CHECK; human approved 2026-12-13: "everything looks great to me")

### M4a: `LabLiveStore` extraction — done (2026-12-13; `H-46`, `state/liveStore.ts` via `createStore`, `LabSlowContext` + `LabLiveContext` + granular `useIsNote*`/`useLive*` selectors, `pointerEpoch` reset, `useLabAudio` `getChord()` +48 B; reviewed by: antigravity Carbon PASS)

### M4b: Migrate hot consumers & redraw-guard verification — done (2026-12-13; all 41 production HFL components migrated off `useLab()` onto `useLabSlow()` + granular live selectors, `state/renderProbe.ts` + `HarmonicFieldLab.redrawGuard.test.tsx` exact 0-redraw assertions, `LabProvider.tsx` preview-clear & `Rail.tsx` `summaryOf` fixes; reviewed by: antigravity Carbon PASS-WITH-HUMAN-CHECK; human approved 2026-12-13: "wow. that is so much smoother")

### M5: Dead-code, lint & doc hygiene + arc close
- Scope: remove verified dead code (`ReachView` unreachable `data-outside` CSS, any confirmed unused exports in `persist.ts`/HFL, `HarmonicFieldLab.m8g` lint warnings, stale `"snapshot"` wording, `WORKBENCH-STEERING.md` line counts); replace `fromCharCode(97 + i)` step-size letters in `src/lib/harmonic-field/shape.ts` with prefix-free case pairs (`a`..`z` for 1–26, `Aa`..`Zz` for 27–702) + verify `RingStats` step-letter slot width; update `src/pages/harmonic-field-lab/ARCHITECTURE.md` and `old/DIGEST.polish-and-live-split.md`; delete shipped items from `backlog/harmonic-field-lab.md` and `BACKLOG.md`.
- Checkpoint decisions (2026-12-13): Human chose prefix-free case pairs (`a`..`z`, `Aa`..`Az`, `Ba`..`Bz`, ..., `Zz`) for step-size labels (4+ sizes) to replace tofu overflow past 26 step sizes.
- Acceptance:
  - [x] Explicit human permission obtained (2026-12-13: "looks good!"); `corepack yarn check:hfl` passed (`163` files, `2435` tests) and `node scripts/gate-receipt.mjs check:hfl --arc harmonic-field-lab` wrote passing `old/RECEIPTS.polish-and-live-split.md` (`7e7cc4920d37d8fb`)
- Human checkpoint after: yes (approved 2026-12-13)

## Stop-and-ask conditions
- A criterion fails after 2 builder attempts.
- A change is needed outside owned/locked paths or `ARCHITECTURE.md` contracts (or `useLabAudio.ts` would exceed +1 KiB in a commit).
- `src/components/PitchRing/` is locked by another arc in `arcs/LOCKS.md`.
- Any unspecified visual, layout, or musical taste decision.

## Budget
Max 2 builder attempts per milestone; then stop and report.
