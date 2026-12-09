# ARC: Expressive MIDI, score data and baselines (`expressive-midi`)

Status: **APPROVED 2026-12-09** (human: "yes add row and approve arc and begin"; `WORKFLOW.md` rule 16). Folder name `expressive-midi` confirmed by the human 2026-12-09 ("expressive midi is fine"); M1 covers the Bach chorales only, as a proof ("chorales for now as a proof - others later").

## Goal

Start Hrifa's own expressive-MIDI line (per-note dynamics, CC1, timing and length shaping, later small trained models) from public-domain score data. This arc delivers the ground floor only: a music21 pipeline that turns the Bach chorales into one table row per note with our own documented feature list; a corpus score for the existing engraving voice splitter (`src/lib/notation/voiceSeparation.ts`); and a rule-based expression baseline the human judges by ear. Why: every later model (Stage 2 onward in `HANDOFF.md`) needs this table as input and must beat this baseline to earn a place. The arc ends with the human choosing the next arc from a written proposal.

## Parameters

- Owned paths: `arcs/expressive-midi/`, `src/lib/expressive-midi/` (this arc: corpus test and fixtures only); outside `shell/`: `../research/expressive-midi/` (`arc.mjs` reads paths relative to `shell/`; Python, its tests, `FEATURES.md`, manifest, small committed samples).
- Shared paths it may touch: `package.json` (rule 16 setup: `check:expressive-midi` only), `DECISIONS.md` and `BACKLOG.md` (own rows; findings about the voice splitter go to `BACKLOG.md` tagged `[workbench]`).
- Splitter edits (human 2026-12-09: "why would we not improve the splitter while we are here so we can retest and confirm?"): `src/lib/notation/voiceSeparation.ts`, `src/lib/notation/voiceSeparation.test.ts` and at most one new helper file in `src/lib/notation/` for M2c, each under a lock. Locked 2026-12-09 after the workbench score-notation arc closed (`330c6dcb`, archived `50ffbe29`), so `src/lib/notation/` has no active owner; the `EXPRESSIVEMIDI-2` row records the change. The rest of the notation library stays import-only (workbench arc). Import by file, never through its barrel file.
- Check command: `corepack yarn check:expressive-midi`, added at setup under the `package.json` lock: `npm run typecheck && npm run check:boundaries && oxfmt -c oxfmt.config.mjs --check --no-error-on-unmatched-pattern "src/lib/expressive-midi/**/*.{ts,tsx}" && oxlint -c oxlint.config.mjs --no-error-on-unmatched-pattern src/lib/expressive-midi && stylelint "src/lib/expressive-midi/**/*.css" --cache --allow-empty-input && vitest run --passWithNoTests src/lib/expressive-midi`. The Python side is not in the gate; its named pytest files run in the PC virtual environment (Compute) and their pass/fail counts are logged in `PROGRESS.md`.
- Concurrency: same checkout/branch; milestone commits via `node scripts/arc.mjs commit expressive-midi -m "..." --agent <tool>`; `DECISIONS.md` prefix `EXPRESSIVEMIDI`, registered by `EXPRESSIVEMIDI-1` (M1) and in the prefix registry.
- **Compute:** this arc's Python (installs, table builds, pytest) runs on the human's PC (human 2026-12-09: "we can run on my pc for now") in a gitignored virtual environment, `research/expressive-midi/.venv`, with at most 6 worker processes so the PC stays usable. Why: the whole arc is about 10 to 15 minutes of compute (full table build about 2 to 4 minutes), too small to pay for VM start, copying and per-run connection time. If music21 or numpy will not install on the PC's Python 3.15, stop and ask (VM fallback, `_Ideas/Cloud VM handoff.md`). Later stages (performance data, training) go back to the VM.
- **Data and licenses:** every row carries its source file and a license note. Composer public domain does not make an encoding or recording free: C0 records the music21 corpus license terms for the chorales. Non-commercial or unclear sources are never committed. Full tables stay in the gitignored `research/expressive-midi/out/`; the repo holds the code, `FEATURES.md`, a manifest and small samples (human 2026-12-09: samples plus manifest; size set at M1).
- **Eclectic:** the plain (unencrypted) `.onnx` files from the installed Eclectic app can be used for reference and training (human 2026-12-09, `HANDOFF.md`, "Background"). This arc trains nothing, so here they are background only.
- **Exact time:** onsets and durations are exact quarter-note fractions (music21 `Fraction`), written as `num/den`; fixtures for the TS side use `NotationRational` (`src/lib/notation/types.ts`).
- **Audio:** agents never play sound. The human listens to exported `.mid` files in their own player.
- American spelling and plain words in all files and output.

## Preconditions

- `Check command` exists and is green before M1 (`typecheck`, `check:boundaries`, `vitest run --passWithNoTests`, stylelint `--allow-empty-input`, `oxfmt`/`oxlint` `--no-error-on-unmatched-pattern`). If `tsc --noEmit` is red only from files outside owned + locked paths (the workbench arc has uncommitted notation edits), stop and report (`WORKFLOW.md` rule 14).
- music21 is installed in `research/expressive-midi/.venv` on the PC (C0).

## Non-goals

- No UI, page, route or Workbench panel change; no edit to other arcs' paths except the splitter files named in Parameters (M2c).
- No new npm dependency (ONNX runtime in the browser is a later arc's decision).
- No model training, no performance (audio) datasets, no audio extraction: Stages 2 to 5 in `HANDOFF.md` are later arcs.

## Milestones

Keep each milestone small enough for one builder run; collapse finished milestones to 1 line before committing.

Checkbox rule (`GOVERNANCE-8`, `GOVERNANCE-13`): tick `[x]` only when `PROGRESS.md` logs the gate command + counts AND `node scripts/gate-receipt.mjs check:expressive-midi --arc expressive-midi` has written a passing `RECEIPTS.md` staged with the tick (or human approval quoted for manual boxes).

### C0: Context scan

- Read `shell/ARCHITECTURE.md` (by heading), `DECISIONS.md` (grep only: `W-1`, `W-176`, `W-177`, prefix registry), `BACKLOG.md`, `node scripts/arc.mjs status`, and `arcs/LOCKS.md` (delegate to `scout`). Confirm the exact `Pitch` shape for 12-EDO notes (`src/lib/pitch-output/pitch.ts`, `EdoPitch`) and the `MeasureSpan` shape the voice splitter takes. On the PC: create the virtual environment, install music21, list the chorale files in its corpus, record the corpus license terms.
- Acceptance:
  - [ ] `PROGRESS.md` records C0 scan results (arcs, locks, relevant decisions/backlog, cross-page importers, `Pitch`/`MeasureSpan` shapes, Python and music21 versions, corpus license)
- Human checkpoint after: no (yes if the corpus license is unclear)
- Checkpoint decisions:
  - 2026-12-09, license unclear (no rights or encoder line in any of the 414 Bach files; only `music21/corpus/license.txt`). Human: "choice 1". The repo holds notes-only samples of about 5 chorales (part, measure, onset, duration, MIDI pitch, fermata; re-derived by our code, no encoder files or layout). Full tables stay in gitignored `research/expressive-midi/out/`. Nothing is shipped as a model before the license is checked again.

### M1: Corpus note table

- DONE 2026-12-09 (no box ticked: the gate receipt comes at arc end), `EXPRESSIVEMIDI-1`, `ae9753c6`: 333 four-part chorales, 77,395 rows, pytest 5 passed, reviewer PASS. Checkpoint decisions: four-part only, 18 skipped ("yes thats fine"); committed sample stays 5 chorales ("5 is fine, start M2").

### M2: Voice splitter corpus score

- Scope: `research/expressive-midi/export_voice_fixtures.py` (+ its pytest); `src/lib/expressive-midi/fixtures/chorale-voices.sample.json`; `src/lib/expressive-midi/voiceSeparationCorpus.test.ts`.
- Fixtures: per chorale and staff, the notes as `NotationNoteInput` (velocity 0.8), the measure grid, the key, and the expected part per note id (upper part = voice 0).
- The test runs `separateMeasureVoices` on every fixture and computes per-staff agreement (share of notes placed in their expected voice); voice crossings counted separately.
- Acceptance:
  - [ ] `corepack yarn vitest src/lib/expressive-midi/voiceSeparationCorpus.test.ts` passes: fixtures parse, every fixture runs without throwing, agreement is computed and printed
  - [ ] Agreement figure and the five worst measures (chorale, bar, staff) logged in `PROGRESS.md`; failures filed in `BACKLOG.md` as `[workbench]` items
  - [ ] Human decision recorded: report only, or a ratchet assert (agreement must not drop below the M2 figure)
- Human checkpoint after: yes

### M2b: Splitter fix scenarios (behavior first, rule 7)

- Scope: `arcs/expressive-midi/SCENARIOS.splitter.md` (orchestrator), from a dump of real chorale bars (today's output per bar) and a count of wrong-voice causes across the full corpus.
- Two problems, each with real bars where the choices differ: (1) same-rhythm notes from one clip become one chord (53.9% of notes): two stems, one chord, or two stems only when the lines move separately in the bar; (2) wrong-voice notes (6.7%), e.g. from sorting voices by mean pitch bar by bar instead of following each line from note to note.
- Acceptance:
  - [ ] Human confirms the target output for each scenario bar; quoted under `Checkpoint decisions`; `EXPRESSIVEMIDI-2` row (splitter behavior; affects workbench Score panel)
- Human checkpoint after: yes
- Checkpoint decisions:
  - 2026-12-09, human: "D pls" (two lines for the whole clip when it has separate lines anywhere; chords otherwise). Only for clips with at most two notes sounding at once (orchestrator detail). Contract: `SCENARIOS.splitter.md`, "D, precisely"; `EXPRESSIVEMIDI-2`.

### M2c: Splitter fix and retest

- Scope: `src/lib/notation/voiceSeparation.ts` (+ one helper file if the 40 KiB cap requires), `src/lib/notation/voiceSeparation.test.ts` (a test per M2b scenario bar); ratchet in `voiceSeparationCorpus.test.ts`.
- Acceptance:
  - [ ] `corepack yarn vitest src/lib/notation/voiceSeparation.test.ts` and `src/lib/expressive-midi/voiceSeparationCorpus.test.ts` pass; every M2b scenario bar gives the confirmed output
  - [ ] Full-corpus figures before/after logged in `PROGRESS.md`: correct outside chords never below 85.1%, wrong-voice share lower than 6.7%
  - [ ] The human looks at the M2b bars in the Score panel (thin slice, `UI-RULES.md`) before review and commit
- Human checkpoint after: yes

### M3a: Rule baseline scenarios (behavior first, rule 7)

- Scope: `arcs/expressive-midi/SCENARIOS.rules.md` (orchestrator).
- One chorale phrase, every note in a table: written values, then each proposed rule's output (velocity, CC1, onset shift in ms, length in %) at off, low and high strength, choosing examples where rules give different results. Candidate rules (prior art: KTH Director Musices): phrase arch to the fermata, high-loud, final slowdown at the fermata, duration contrast, leap emphasis. Open for the human: which rules, CC1 or velocity or both, tempo, MIDI layout (one track per part), instrument program.
- Acceptance:
  - [ ] Human confirms the rule list, strengths and output format; quoted under `Checkpoint decisions`
- Human checkpoint after: yes

### M3b: Rule baseline build

- Scope: `research/expressive-midi/rules.py`, `research/expressive-midi/tests/test_rules.py`, `research/expressive-midi/render_midi.py`; `.mid` output in the gitignored `research/expressive-midi/out/`, a few small examples committed for listening.
- Acceptance:
  - [ ] `pytest research/expressive-midi/tests/test_rules.py` passes in the virtual environment, asserting every number in `SCENARIOS.rules.md`
  - [ ] For 3 chorales chosen by the human: a deadpan `.mid` and a rules `.mid`
- Human checkpoint after: yes (the human listens and compares; agents never play audio)

### M4: Next-arc proposal

- Scope: `arcs/expressive-midi/PROPOSAL.next-arc.md` (orchestrator): run models in the browser (ONNX runtime) or compute offline and ship curves only, with an example where they differ; first instrument family for performance data; dataset license table (URMP, Bach10, PHENICX-Anechoic, MusicNet, MAESTRO/ASAP, own takes; plus a Humdrum `**kern` score row, added by the human 2026-12-09: KernScores, Craig Sapp's GitHub sets, Essen, Josquin Research Project, for voice separation within a staff, phrase ends and written dynamics, with each file's rights read from its `!!!YEM`/`!!!YEC` header lines).
- Acceptance:
  - [ ] Human choices quoted under `Checkpoint decisions`; arc gate run once via `node scripts/gate-receipt.mjs check:expressive-midi --arc expressive-midi` with the human's explicit yes (`GOVERNANCE-14`)
- Human checkpoint after: yes

## Stop-and-ask conditions

- A criterion fails after 2 builder attempts.
- A change is needed outside scope, owned/locked paths, or `ARCHITECTURE.md` contracts (in `src/lib/notation/`, only the M2c splitter files may change).
- A needed shared path is locked by another arc in `arcs/LOCKS.md`.
- Any unspecified look, sound, or musical taste decision.
- A corpus file's license is unclear, or a source is non-commercial.
- A PC run would take longer than about 10 minutes, or any step would need the VM (billable).

## Budget

Max 2 builder attempts per milestone; then stop and report. Builder caps (cost rule 7): M1, M2, M3b each 100k tokens / 50 calls; C0 to `scout`; M3a and M4 are orchestrator documents. Builders get the virtual-environment pytest command for their named test file in the brief.
