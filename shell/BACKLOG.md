# BACKLOG

Unified actionable backlog for Hrifa (`shell/`). Reorganized **2026-12-10** into a two-layer system:
- **Obsidian (`Hrifa Inbox.md` & `03 Permanent/Hrifa/`):** Fast human capture, screenshots, and evergreen music-theory essays (indexed in Obsidian `Hrifa Ideas.md`).
- **Repo (`shell/BACKLOG.md` + `shell/backlog/*.md`):** Single source of truth for actionable bugs, polish, features, tech debt, and decisions.

## Hygiene rules (keep this clean)
1. **Delete on ship.** Never leave `(DONE ...)` entries behind; git history, `DECISIONS.md`, and `RECEIPTS.md` record shipped work.
2. **Keep entries tight.** One concise bullet (1–3 lines) per item. Long design specs live in `arcs/<name>/PROPOSAL.*.md` or Obsidian `03 Permanent/Hrifa/` and are linked from here.
3. **Sweep on arc close.** When archiving an arc (`node scripts/arc.mjs archive`), delete shipped items from its domain ledger and log any new leftovers.
4. **Lock rule.** Editing backlog files needs no lock. Pulling a `[shared]` item into an arc still requires locking the shared code paths it touches in `arcs/LOCKS.md`.

---

## Active & Paused Arcs

| Arc | State | Next Action | Pointer |
| --- | --- | --- | --- |
| `interval-placement` | Active (paused at M3) | Agree default workspace layout with human before M3 mock | `arcs/interval-placement/PROGRESS.md` |
| `ratio-rhythm` | Active (M1–M2 done, D1 VM search done) | M3 JI catalog & `/ratio-rhythm` UI page | `arcs/ratio-rhythm/PROGRESS.md` |
| `expressive-midi` | Next arc **approved 2026-12-09** | Strings (MusicNet/URMP/Bach10) CC1 swells + Piano (ASAP/MAESTRO) phrase curves → browser ONNX | `arcs/expressive-midi/PROPOSAL.next-arc.md` |
| `workbench` (`fixes-2` leftovers) | Paused 2026-12-02 | M1b WAV clip warning, M2 rhythm packet edit quirks, M3 scene playback status, M4 data-block Shift+Space, M5 `(stylized)` geometry labels | Fold into Wave 1 below (`backlog/workbench.md`) |

---

## Domain Ledgers

Read only the ledger for your workstream (each stays compact and subsystem-grouped):

- **[`backlog/workbench.md`](backlog/workbench.md)** — Score & Notation, Arranger & Timeline, Note & Rhythm Editors, Audio/Mixer/Synths/DSP, Objects/Modifiers/Desk, Performance & Code Hygiene.
- **[`backlog/harmonic-field-lab.md`](backlog/harmonic-field-lab.md)** — Quick-Win Bugs & Polish, Performance & Workbench Seams, Chords/Stash/Composites/Voicing, Modes/Keys/Ring Visualizers, Generators/Tuning Math/Scala Tools, Exploratory Ideas.
- **[`backlog/shared-and-platform.md`](backlog/shared-and-platform.md)** — Theme & Appearance, Piano Roll & Shared Components, Pitch Output & Perception Library, Dock Stage & Keyboard Focus, Governance/Hooks/Docs/References.
- **[`backlog/research-and-explorers.md`](backlog/research-and-explorers.md)** — Interval Placement, Ratio Rhythm, Expressive MIDI, Humdrum `**kern`, Derivation Graph / Crystal Chords, mdBook Monographs.

---

## Sequenced Action Plan (As of 2026-12-10)

### Wave 1 — Workbench Polish & Etude Arc 2 *(High daily-use payoff)*
Sweep the remaining `etude-fixes`, paused `fixes-2` leftovers, and Dec 3–9 Arranger/Score bugs in one tight arc:
- **Audio & Preview:** Instantaneous 0 ms / -0.3 dBFS (`0.9660509`) safety limiter + NaN/Inf sanitization; Note Editor & Score click-to-preview routed through track instrument & volume; Pre/Post fader toggle UI on sends (backend `preFader` already wired); WAV clip warning (`ExportWavModal.tsx`), scene playback status display, `(stylized)` acoustic geometry labels.
- **Arranger & Editors:** `Ctrl+L` loop length from time/note selection; Arranger grid selector + drag snapping obeying `gridLevel`; fix `RhythmRollEditor` time-tool click-off deselect; fix `NotesPropertiesPanel` `Start` scrunching loop length; fix `ArrangerRuler` bottom-clipped subdivision labels; fix `PropertiesObjectTab` `onError` silent revert; sticky Outliner Returns/Master; empty Arranger styling + Desk background token check; wire live green `sounding` dots on Workbench `PitchRing`.
- **Score Quick Fix:** Move Score object color bracket off notes (start/end bounding ticks or rail-only) + `ScoreSubsetPopover` uncheck/indeterminate polish.

### Wave 2 — Harmonic Field Lab Polish & `LabContext` Seams
- **Bug & UI Sweep:** `FieldPanel` root chevron placement/direction; `parseCustom` accepting `700 c`; Mode grid right-edge `ok/N` cutoff; `SketchRow` tile height cap on large chords; mini `KeyRing` root markers; `=`/`+` hotkey + Shelf subtitle carrying `tail`; Split-mode stash `source.subset.root`; `KeysPanel` 14×14 legend icons; `positional2` 15 s timeout bump; `PitchRing` label swap/overlap polish.
- **Structural Unblocker:** Split `LabContext` (slow field/subset/templates vs. live hover/pin/sounding) — removes hover lag, finishes the last `test-speed` win, and creates the `PitchContext / Preview / Emit` seams for Workbench integration.

### Wave 3 — Major Feature Tracks *(Independent — pick next big bet)*
- **A. Score Articulation & Expression:** Dorico-style playback vs. notation gate lengths, per-note Piano Roll articulation markers, CC11 expression swells, per-object colors, MusicXML/MIDI/PDF export, full 2D skylines. *(Pairs with Track B.)*
- **B. Expressive MIDI Next Arc** *(approved 2026-12-09)*: Performance data (Strings CC1 swells + Piano phrase curves) → browser ONNX model.
- **C. Synth & Preset Ecosystem:** `SYNTH_REGISTRY` (D15) + Dual-Resonator Coupled Acoustic Synth + Synth/FX Preset Saving & Browser + Return/Master Automation Lanes.
- **D. HFL ↔ Workbench Deep Integration:** Exact `monzo` (`W-44`) on notes, Active Subset snap-to-key masks in Piano Roll, Stash-filtered microtonal Chord Picker, shared Perception Library (`consonance` + `harmonic-field`).
- **E. Explorers, Theme Polish & Knowledge Base:** Resume `interval-placement` M3 mock; resume `ratio-rhythm` M3 + `/ratio-rhythm` page; Appearance tuner + `--mark-blue` audit + `FloatingPanel` chrome; in-app References page (`REFERENCES.md`); Theory mdBook.
