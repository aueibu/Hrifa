# Shared & Platform Backlog (`[shared]`, `[stage]`, `[pitch-output]`)

Cross-cutting shell items: theme, shared UI components (`PianoRoll`, `DockStage`, `InspectorKit`), shared audio/pitch/perception libraries, governance, and docs. Any arc touching these paths takes a lock in `arcs/LOCKS.md`. Delete items when they ship.

---

## 1. Theme, Appearance & Shared UI Chrome
- [debt] **Audit & migrate legacy `--mark-blue` accent conflations** — Interactive/highlight strokes in `PianoRoll.module.css` (3), `affine-focus/` (26), and `raga-explorer/` (6) still grab `--mark-blue`; move them to `--accent-line` / `--accent*` so `--mark-blue` stays strictly categorical. *(2026-12-06)*
- [feature] **On-the-fly Appearance tuner in Light/Dark menu** — Add dark-surface presets (`Dark Graphite`, `Medium Graphite`, `Bitwig Pure Grey`, `Bitwig Subtle Warm`) + bounded Lightness (`0..24`) and Warmth (`0..10`) sliders in `ColorSchemeToggle.tsx` with dynamic APCA/WCAG accent/mark scaling, live CSS-var preview, and computed-style canvas reads (`hrifa-medium-graphite-mock.html`). *(2026-12-04)*
- [feature] **Shared `FloatingPanel` / `useFloatingPanel` studio glass chrome** — Extract `PitchRingRadar`'s draggable, corner-resizable FabFilter-glass window + click-hold-wheel title-bar opacity (`15%–100%`) with live badge and roll out to `SelectionQuickBar`, `ModifierPopover`, and `RadialRatioMenu`. *(2026-12-06)*
- [polish] **Simplify `ThemeEditor.page.tsx` & replace raw `white`/`black` CSS keywords** — Retire static hand-tuned contrast tables where the Dec 4–7 Warm Graphite / Radix tile roles cover them; replace raw `white`/`black` `color-mix` keywords in `PianoRoll.module.css`, `VelocityLane.module.css`, and `toolCursors.ts` if strict `THEMING.md` enforcement is wanted. *(2026-11-12 / 2026-11-16)*
- [polish] **Revisit scrubber feel (`Shift` & held wheel)** — Ask human what feels off in `W-139`/`W-140` (`SHIFT_FINE`, drag rates, notch step) before changing; remove unused `wheelDeltaToSteps` (`src/lib/core/wheelScaling.ts`). *(2026-12-02)*

---

## 2. Piano Roll & Shared Components
- [feature] **Piano Roll gutter tuning annotations** — Replace unlabeled dots/diamonds/squares (`PianoRollLayers.tsx` / `tuningRows.ts`) with numbered color-coded prime-limit pills matching HFL's legend, hide redundant markers on 12-EDO rows, and add an opt-in View toggle for cent offset from nearest 12-EDO pitch (`-14¢`, `+2¢`). *(2026-12-04)*
- [feature] **Non-12-EDO & non-EDO pitch umbrella + HFL ↔ Workbench integration** — Generalize pitch sets to cents + arbitrary/no period; carry exact ratio/monzo (`W-44`) on notes; active-subset snap-to-key masks and stash-filtered microtonal chord picker; chord-on-chord transposition; shared key-owner registry, `HeldVoices`, and `PianoRoll` header-lane API (`BACKLOG` integration plan 2026-11-18). *(2026-11-13 / 2026-11-18)*
- [feature] **Exact pointer position on Chords tool `onAnchorClick`** — Pass exact pointer time in `PianoRoll` `onAnchorClick` payload so coarse grids don't accidentally capture non-overlapping notes in the same bar. *(2026-11-13)*
- [feature] **Cross-panel Data Drops** — Shared drag-and-drop payload vocabulary (chord pitch classes, note sets, gesture curves, rhythm lists) with compatible drop-target highlights and previews. *(2026-11-14)*
- [bug] **`PianoRoll` `reveal` right-edge check in non-detached rolls** — Ignores keyboard width when not detached (no live impact today). *(2026-11-12)*

---

## 3. Audio, Pitch Output & Shared Perception Library
- [feature] **Unified Perception & Consonance library** — Consolidate `src/lib/consonance/` (H&K, Sethares, Stolzenburg, har18, incon) and `src/lib/harmonic-field/` (roughness, periodicity, Tenney lattice, harmonic entropy) into one shared library with `{refHz, cents[]}` input, unified validation tests against Bowling/JL12 datasets, and H&K option in HFL. *(2026-11-20)*
- [feature] **First real monzo note source (`W-44`) & remove Developer exact-pitch test** — Once notes carry `exact: { m, c }` (kept on time edits, dropped on pitch edits; emitted by HFL), delete `audio/exactPitchTest.ts` and its Developer menu item. *(2026-11-26)*
- [feature] **Live retune of a held Tone note (`PITCHOUTPUT-2`)** — Adapter-driven `noteOn`/`noteOff`/`updatePitch` with `voiceId` frequency map for adaptive JI (unpark when needed by a live-retuning feature). *(2026-11-26)*
- [feature] **PARKED: MPE / Web MIDI adapter & native MTS-ESP / MIDI 2.0 UMP bridge** — `MpeOutputAdapter` over `DynamicVoiceSlotAllocator` (also fixing midicents-only SoundFont path); native Electron/Tauri bridge for Surge XT/Vital/Serum stays parked until a target exists. *(2026-11-26)*
- [debt] **`AuditionPlayer` & `ToneAudioEngine` promotion + 6 remaining M5 shims** — Extract shared explorer audio (`interval-placement`, `raga-explorer`, `affine-focus`, `segment-tangent-construction`) into `src/lib/audio/AuditionPlayer` with limiter & `stopAll` (lowering `GOVERNANCE-3`); decide whether to promote `ToneAudioEngine.ts` to `src/lib/audio/`; migrate callers off the 6 remaining re-export shims in `composition-workbench/audio/` (`audioSchema`, `insertFxFactory`, `insertFxRegistry`, `instrumentRegistry`, `soundfontLibrary`, `soundfontSynth`) and delete them. *(2026-11-30)*
- [debt] **Audio capabilities map** — One-page map of playable paths (Tone/SpessaSynth/Worklets/Csound, buses, MIDI out, synth/filter params) vs. continuous Curve channels (`old/DESIGN.channels.md`). *(2026-11-24)*

---

## 4. Dock Stage & Keyboard Focus (`[stage]`, `[shared]`)
- [feature] **Drag a tab onto a splitter to insert a new docker** — Extend `DockStage` drop targets (`W-34`) to splitters between dockers. *(2026-11-18)*
- [feature] **Stage rows, "Send to" menu, Reset & Saved Named Workspaces** — Support nested rows/columns so top/bottom splits are user-configurable; add Reset to Workspace tab menu; saved REAPER-style named workspaces with save-as & per-preset reset. *(2026-11-14)*
- [feature] **Stage module polish & DockStage M3c review items** — Debounce layout saves during splitter drag (~200 ms); restore scroll position across module reparent; choose which column flexes and never hide Piano Roll; per-module non-closable flag; hidden-columns switcher; fix docker-menu focus loss after Collapse/New/Remove; remove tab menu button from inside `role="tablist"`; add Flexible/Fixed size, Move tab left/right, disable "Send to" on single docker, name prompt for "New docker..."; `onApi`/`apiRef` prop; memoise `minOf`; differentiate docker-menu vs. active-tab-menu arrows; unified module command channel & parent-chain selection model; shared time-to-pixel mapping. *(2026-11-14)*
- [decision] **PARKED: App-level keyboard focus & shortcut architecture** — Proper panel focus scopes, skip landmarks, command palette, and OS-verified browser shortcuts (`F6`, `Alt+digit`, `Alt+Left` clash on Linux/Windows; splitters currently last Tab stops). Deliberately parked for its own design arc. *(2026-11-14)*
- [debt] **Update `src/lib/stage/README.md` & add CDP browser smoke test** — Document v2 tree/workspace/solve modules; optionally commit headless Chrome hit-test/drag/Tab-order smoke script. *(2026-11-14 / 2026-11-18)*

---

## 5. Governance, Hooks, Docs & References
- [feature] **In-app References / Citations page** — Turn `shell/REFERENCES.md` (update with `consonance`, `ratio-rhythm`, VexFlow/Bravura, Airwindows, SpessaSynth, Csound, `expressive-midi`) into an in-app `/references` page or drawer with licenses and glossary links. *(2026-11-17)*
- [feature] **Workbench user manual (`shell/docs/`)** — Expand `shell/docs/` beyond `modifiers/` into `data-blocks/`, `processes/`, and `standards/` (potentially automated/tested like `docs.test.ts`). *(2026-11-30)*
- [debt] **Audit `.claude/hooks` & `.githooks`** — Review guard coverage and edge cases: `commit-msg` handling of `fixup!`/`squash!`/cherry-pick/rebase; `gate-receipt` record mode supporting `-- <paths>`; `check-boundaries.mjs` holes (raw `AudioContext` aliasing/destructuring, `Window['AudioContext']` type false positive, bracket `ctx['createGain']()`, cross-page index/top-file imports, dynamic `import()`). *(2026-11-30)*
- [debt] **Validator tightening (`GOVERNANCE-2`)** — Audit `KNOWN_UNCHECKED` fields in `src/lib/audio/parity/` (sampler `baseUrl`/`envelope`, missing insert FX param keys, `filterType` array coercion, insert FX ranges) with human storage decisions (refuse/clamp/migrate). *(2026-11-30)*
- [debt] **Optional mechanical ratchets & docs hygiene** — Font-weight ratchet (`GOVERNANCE-11` updated for `W-164` Medium `500` heading/active tokens); suppression-count ratchet; inline SVG 1:1 icon size check; `Slider` control rule; write missing `shell/ARCHITECTURE.md` "Recipes" (insert FX, synth kind, data-block type, modifier, shortcut) as each is next touched; review `WORKFLOW.md` cost item 7 (batch look reviews); optional `DECISIONS.md` index/split; British spelling sweep outside HFL (`instances.ts` `"memoised"`). *(2026-11-16 to 2026-11-30)*
