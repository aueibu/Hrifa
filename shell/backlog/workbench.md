# Workbench Backlog (`[workbench]`)

Actionable items for `src/pages/composition-workbench/`, `src/lib/notation/`, and workbench audio/scene modules. Grouped by subsystem. Delete items when they ship.

---

## 1. Score & Microtonal Notation
- [feature] **Dorico-style note gate lengths & per-note Piano Roll articulation markers** — Separate playback gate length from notated duration and draw Eclectic-style articulation markers (staccato, tenuto, accent, slur) directly on Piano Roll notes to drive both playback and Score engraving (replaces heuristic duration inference). *(2026-12-09)*
- [feature] **Expression (CC11) & continuous dynamic swells** — Separate intra-note CC11 expression contours from attack velocity so hairpins and dynamic swells reflect real expression lanes. *(2026-12-09)*
- [feature] **Per-object color overrides** — Share custom per-object colors between Arranger clips and Score object boundary rails (replacing the deterministic multi-hue fallback for overlapping objects). *(2026-12-09)*
- [feature] **MusicXML / MIDI / PDF score export** — Export directly from the pure `src/lib/notation/` `ScoreDocument` IR (and evaluate optional Verovio/MEI wrapped-page rendering). *(2026-12-09)*
- [feature] **Full top + bottom 2D skylines in Score** — Extend `vexflowModifiers.ts`'s bottom skyline to also pack above-staff tuplets, slurs, and high ledger lines. *(2026-12-09)*

---

## 2. Arranger & Timeline
- [feature] **Arranger snap-to-events ("Bitwig Events")** — Extend the Arranger grid menu (`W-181`) with optional snap-to-events against neighboring clip boundaries. *(2026-11-30 / 2026-11-24)*
- [feature] **Arranger Pencil & Paint clip-drawing tools** — `W-172` added Marquee and Knife; add Pencil/Paint mouse-down → drag → mouse-up clip creation (decide blank datablock vs. linked object behavior). *(2026-12-03)*
- [polish] **Arranger header double-click rename** — Collection bands and Track headers in the Arranger cannot be renamed inline (rename exists only in Outliner & Properties). *(2026-11-26)*
- [feature] **Split notes / interference pattern across tracks** — Split a note or interference pattern over a selection of tracks so each lane can be shaped independently. *(2026-12-03)*
- [feature] **Quantized transport jumps while playing** — Optional launch quantization (off / beat / bar) so clicking the ruler or typing a position during playback jumps cleanly on the next beat/bar in `RollingScheduler`. *(2026-12-02)*
- [feature] **Position parsing across meter changes** — Make `transportPosition.ts` (`W-143`) carry bar.beat across mixed meters once meter changes exist. *(2026-12-02)*
- [feature] **Edge-drag modifier to move content with edge** — Modifier key on Arranger edge drag to slide content with the edge ("option A") instead of trimming/revealing. *(2026-11-24)*
- [feature] **Markers, meta track, curve meta tracks & sectionwide modifiers** — Whole-scene / span-scoped modifiers, cue markers, curve meta tracks, and D4 meta-clip arranger lane for per-section EDO, key snap, tonality shift, and rhythm structure. *(2026-11-24 / 2026-11-27)*
- [polish] **O2b Arranger leftovers** — Escape to cancel a drag; linked vertical scroll between Arranger and Outliner; revisit 8 rem name-column width and playhead color (Blender blue vs. node red); Arranger Play vs. Global Play; shared row `onClick` a11y warning. *(2026-11-24)*
- [idea] **Microtonal species counterpoint inputter & Macro-Arc "Shape" Strip** — Compositional workflow sketches (see Obsidian `[[Hrifa - Microtonal Species Counterpoint and Macro-Arc Strip]]`). *(2026-11-16)*

---

## 3. Note & Rhythm Editors
- [bug] **EDO field commits on every keystroke** — `CompositionSettingsPanel` applies EDO while typing ("12" passes through "1"), resetting a hand-edited project pitch set; commit on blur/Enter or confirm reset. *(2026-11-13)*
- [polish] **Polyrhythm meter two-color grids** — Differentiate `P` vs. `Q` subdivisions with two subtle colors in `ratioGridSourceFor` (`rhythmRollModel.ts`). *(2026-11-27)*
- [decision] **Rhythm blocks vs. Notes + drum mapping & per-lane metadata** — Producers (`Interference`, `Fractioning`, `Pair Composition`) do not emit `metadata.rhythmLanes`, and Arranger plays all rhythm hits on one sound; decide whether to invest in rhythm as an arrangeable clip with per-lane audio or add a "Rhythm to Notes with drum mapping" workflow. *(2026-12-03 / 2026-12-04)*
- [feature] **Tuplet grids (`5t` quintuplet, `7t` septuplet)** — Extend the Piano Roll grid menu beyond `3t` (`W-125`) with `1/2 5t` and `1/2 7t`. *(2026-12-01)*
- [feature] **Combined multi-object Piano Roll overlay** — Select multiple objects/clips and view them overlaid in one time-vs-pitch roll colored per object (Bitwig multi-clip editing). *(2026-11-24)*
- [feature] **Unified roll with multiple clips on one timeline** — Draw multiple clips on one DAW-style Piano Roll timeline synced with Arranger/Canvas clip regions. *(2026-11-14)*
- [feature] **Blender-style linked notes (`linkId`) & explicit chord grouping** — Explicit note-link / group affordance and multi-row coincidence instances sharing one underlying `linkId`, plus multi-pitch chord items as a real feature. *(2026-11-13 / 2026-11-27)*
- [feature] **Map / convert a MIDI clip to a new tuning system on the fly** — Import `.mid` or remap an existing pitch collection from one scale/tuning (e.g., 7-note Phrygian) onto another (e.g., 7 distinct harmonics). *(2026-11-15)*
- [feature] **Bitwig note-editor deep cuts** — (1) Loop/clip-range header strip with draggable start/end/body handles and dimmed notes outside loop; (2) Continuous microtonal fine-pitch drag in cents; (3) Snap toggles (relative offset, events, key lock) + live modifier hints & value tooltips; (4) Expose `noteClipActions` in right-click menu with hotkeys (quantize, legato, transpose, reverse, duplicate, nudge, 50%/200%); (5) Quantize options (amount, start/end, length, humanize, shuffle, custom grid); (6) Relative multi-note velocity drag, random spread, curve repeat, audition on drag; (7) Per-state focus/standby selection look + pitch labels inside notes; (8) Additional parameter lanes under velocity (cents/pitch, pan, timbre, chance); (9) Optional `Alt+drag` Pencil/Paint swap; (10) Click-vertical-drag sensitivity on B.B.T fields; (11) Arrow keys on `time` selection & ghost notes on lane time move. *(2026-11-12)*
- [feature] **Chord input follow-ups** — Warn/shift when placed chord voices fall outside 0..12700 midicents; pinned-chord highlight & `aria-pressed`; scale-override preset select consistency; Chord label strip above roll; chord selection-mode edge cases (`ChordNoteHit` id keying, stale `panelShown`, stronger Insert test); non-12-EDO chord naming; augmented 6th / pc-set / `(I+bVI)` chords; optional hover audition; voicing exploration on a selection; Euclidean rhythm insertion via anchored picker; picker size-class rendering & close-button unification. *(2026-11-13 / 2026-11-18)*
- [debt] **Bring Melodicization & Mixer onto unified roll/lane conventions** — Opt-in migration to detached scroll, grid density, cursors, velocity lane, selection model, and clip-type registry. *(2026-11-12)*

---

## 4. Audio, Mixer, Synths & DSP
- [feature] **Receives menu on Return tracks** — Pre/Post fader send toggles shipped in `W-180`; add a Receives inspector/menu on Return tracks showing incoming sends from source tracks. *(2026-11-30 / 2026-12-03)*
- [feature] **Dual-Resonator Coupled Acoustic Synth + `SYNTH_REGISTRY` (D15)** — Chromaphone 3 / Rippler-inspired dual-resonator synth (`Parallel`, `Serial`, `Bidirectional Coupling`, Mallet + Noise/Bow/Breath exciters, JI/EDO or Fixed Hz) paired with `SYNTH_REGISTRY` (declaring each synth param once to generate validator, defaults, UI, and parity tests, with `fm` as second consumer) and multi-section DeviceChain/Properties UI design. *(2026-11-29 / 2026-11-30)*
- [feature] **Device/FX Browser, Synth/FX Preset Saving, Macros & Return/Master Automation Lanes** — Searchable browser with preview audition, user-saved JSON presets for synths/FX/chains, pinned favorite params & track macros, "Automate param" wiring to Curve lanes, and collapsible Return/Master automation lanes pinned at bottom of Arranger. *(2026-11-29 / 2026-11-30)*
- [feature] **Csound Insert FX & Visual DSP Grid / Modular Patcher** — Extend `@csound/browser` host to stereo audio-in insert FX and/or build a Bitwig Grid–style visual modular synth patcher. *(2026-11-29)*
- [decision] **Rolling scheduler wake-from-sleep stall policy** — After a >1 s `audioNow` jump (`d908c4e`), decide whether wake-from-sleep should resume where it froze or jump ahead; investigate cold-start jump cause. *(2026-11-30)*
- [bug] **Csound offline timing & 256-message queue cap** — `csoundHost.ts:127` uses async `inputMessage` relative to `rawCtx.currentTime` and silently drops >256 messages queued before ready. *(2026-11-30)*
- [debt] **Reproducible Airwindows golden harness** — Commit the C++ `processDoubleReplacing` harness + Airwindows commit hash and expand `airwindows_golden.json` to 3+ parameter sets per effect on the next VM session. *(2026-11-30)*
- [decision] **Mixer, MIDI FX & automation placement** — Revisit real-time MIDI FX vs. object modifiers and clip-bound / scene-wide / driver-linked automation against `old/DESIGN.channels.md`. *(2026-11-24 / 2026-11-29)*

---

## 5. Objects, Modifiers, Nodes & Desk
- [polish] **Desk background theming tokens** — `DeskView.module.css` uses `--panel-slot` (`#525150`) and `--panel-body` (`#5d5c5b`), reading noticeably lighter than `--panel` / `--surface`; verify intended contrast. *(2026-12-03)*
- [bug] **Searchable Preset select second commit** — Switching between two `preset` tracks with different instruments triggers a second commit in Mantine `Select`. *(2026-12-02)*
- [feature] **Data-block `Shift+Space` preview (`fixes-2` M4 leftover)** — `W-126` kept `Shift+Space` (no header button); extend it cleanly to data-blocks. *(2026-12-01)*
- [feature] **Scale cage, quick modifiers & non-destructive realization masks** — Add a Scale cage, one-click transforms (add octave/interval above, double every note, 3-part division), and non-destructive per-item selection/realization masks over stable item IDs (instead of baking via `Apply`). *(2026-11-23 / 2026-11-24)*
- [feature] **Per-data-block node editor & derivation graph** — Multi-input derivations (snapshot + recipe, pin-and-flag Rebuild, op registry, family-tree view; `arcs/workbench/PROPOSAL.derivation-graph.md`); resolve conflict between live timeline realizations vs. pinned desk blocks. *(2026-11-21 / 2026-11-27)*
- [feature] **Full U9 Data tab & recoverable deleted data-blocks** — Show a data-block's own properties inline in Properties Data tab (with scenarios); decide whether deleted ancestors stay session-undo-only or get a "Recently deleted" tray until Purge. *(2026-11-23 / 2026-11-26)*
- [feature] **O3-i modifier follow-ups** — Align Melodicization node with modifier pulse; replace test-only `pitchClassMembers` (`pitchMath.ts:14`) with production `pitchClassMidicents`; tune Harmonize voicing/spread/arpeggio; expose existing note operators as modifiers; unify Snap tolerance. *(2026-11-24)*
- [feature] **O2a Outliner & Properties follow-ups** — Outliner keyboard roving focus (`aria-activedescendant`, scroll into view, Left/Right collapse/expand, Delete confirm focus); skip no-op undo when time field parses identically; Delete Hierarchy command; scene delete/rename/duplicate; desk family filter; "Scene" workspace; show register span & negative start in Properties; review `L2` leftovers (`Used by N` count vs. rows, auto sub-lane gap insertion, child lane collision, past-parent connector, duplicate `useScenePlayback` evaluators, `id="users-table"`, `lengthText` meter parsing). *(2026-11-24 / 2026-11-25)*
- [debt] **O1 / O0 / B2 data-block & desk leftovers** — Integer-only `ceilDivide` (`evaluateScene.ts:297`); guard `2^53` numerators before `addRational`; expand `PLACEMENT_MEMORY` (>32 objects); silence multi-collection "listed twice" warning & match Blender mute visibility; decide scene length for cut children; route `removeDataBlock` through `deleteBlockFromProject`; corrupt-block partial desk load warning; `registerConversion('notes' -> 'pitch-classes')`; wire B2 reinterpret `onPick(row.conversion)` & per-user Unlink; rename "Nodes" tab to "Node properties". *(2026-11-24)*
- [feature] **Ready line adoption in remaining modules** — Replace `"Connect ..."` placeholders in Arithmetic, Householder, Melodicization, Mixer, Rhythm Edit, and Scale Evolution with `ReadyLine` (`arcs/workbench/READY-LINE.md`); fix stale `"shown bold"` JSDoc at `ReadyLine.tsx:53`. *(2026-11-18 / 2026-11-30)*
- [feature] **DAW playback & view-state model (unmount hidden module views)** — Lift previews into page-level playback engine and per-instance view state into a session store so hidden module hosts can unmount cleanly (`keepMounted` removed). *(2026-11-18)*

---

## 6. Workbench Stage, Performance & Code Hygiene
- [perf] **Arranger & Outliner per-row selection redraw guards** — Today a selection click redraws the whole panel (~140–172 ms dev); target ~5 ms/panel in dev (~50 ms total click) with per-row counters like Mixer M4d. *(2026-12-01)*
- [perf] **Ref-drive `MistStage` & `MixerNode` per-frame state (`AUDITFIXES-7`)** — Remove remaining `FOUNDATION-2` React-state-per-frame exceptions (`position`, `playhead`/`elapsed`) via DOM/ref updates & `PlayheadSource`. *(2026-11-30)*
- [feature] **Parked One-Stage M7 (pinning & workspace polish)** — Pin module instances into their own docker, narrow-footer screenset overflow, Reset workspace, template library (`old/SCENARIOS.M7.md`), and multi-instance panels (`multiple` flag); also lift chord session out of `NotesEditor` so Piano Roll is its own module. *(2026-11-14 / 2026-11-18)*
- [feature] **Blender Stage & Inspector enhancements (`RESEARCH.blender.md` §8–11)** — Docker Swap/Join, Maximize & Focus, top workspace tabs, Blender section folding gestures (Ctrl-click accordion, drag across headers, grip reorder), inspector Pin, Ctrl-F display filter, per-section presets, Adjust Last Operation, Sync Visible / Preview Range. *(2026-11-23)*
- [polish] **Leading-edge bar cue → bars vs. knobs rule** — `ScrubNumber` rising needle (`c8b50819`) and `--scrub-fill-edge` (`bcede186`) shipped; decide when horizontal scrub bars should switch to knobs (thin slice). *(2026-11-30)*
- [debt] **Saved-desk compatibility tests (governance M8)** — Commit stored block fixtures per type + demo desks to test `acceptsDataBlocks`, `createBlank`, and `modifierDefs()` once data-block models settle. *(2026-11-30)*
- [debt] **`packet.metadata` & `RecordBlock` strict typing** — Type and validate known `packet.metadata` keys (e.g. `rhythmLanes`) and `RecordBlock` (`model.ts:83`, `registry.ts:53`). *(2026-11-30)*
- [debt] **Naming & hygiene nits** — Rename older `compositionWorkspace.ts` (canvas selection) to avoid clash with Stage workspaces; optional `operation` → `operator` IndexedDB rename; remove stale `classes.stripFrame` in `DurationStrip.tsx`, stale `dataBlockTypes.ts:20` comment, and unused `OverlapResult.created/removed`; investigate rare pre-commit `redrawGuard.page.test.tsx` flake; tighten `noteKeyboard`/`overlap` speed tests and quadratic `resolveSamePitchOverlaps` case (`n=4000`); `NotesEditor` `selectionRef` render assignment; `pointerInside` alt-tab Escape edge case; touch-point release & rotate provenance growth; stabilize flaky full-suite load tests (`deskStorage`, `chordKeys`, `stack`, `notesPanel`); decide PianoRoll culling below 128 rows (`PianoRoll.tsx:1456`). *(2026-11-12 to 2026-12-09)*
