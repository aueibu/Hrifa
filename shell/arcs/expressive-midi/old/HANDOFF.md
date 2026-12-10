# HANDOFF: expressive-midi arc draft (2026-12-09)

For the next conversation, which starts this arc. This file replaces the chat that produced the draft.

## Read order

1. Root `CLAUDE.md`, `shell/CLAUDE.md`, `shell/WORKFLOW.md` (orchestrator rules).
2. `arcs/expressive-midi/old/ARC.baselines.md` (status: DRAFT) and `old/PROGRESS.baselines.md` (open questions, Next action).
3. This file. `_Ideas/Cloud VM handoff.md` before any VM step.

## Where the draft is

- The arc works in the worktree `.claude/worktrees/expressive-midi-arc-draft`, branch `worktree-expressive-midi-arc-draft`, rebased onto local `main` (`b333eb1`) on 2026-12-09. It's non-visual work, so a worktree fits; the human merges the branch into `main` (it fast-forwards if `main` hasn't moved). Not pushed, because the branch also carries local `main`'s unpushed commits.
- Lock rows taken here are not visible to sessions in the main checkout until the merge. Keep shared-path edits to single lines and release them in the same commit.

## What the human has said

- On the plan: "okay that would be cool. What would next steps be after that?" (Stage 0 accepted; roadmap asked for).
- On the process: "Lets do this via a proper arc itself - can you draft the arc + handoff and then I will start a new conversation?"
- Correction during drafting: follow the repo's instructions (`CLAUDE.md`, `WORKFLOW.md`, `.claude/agents/`, the templates), not the style of other arcs.
- Answers on 2026-12-09 (quoted in `old/PROGRESS.baselines.md` Log): name `expressive-midi`; chorales only as a proof; samples plus manifest; Python on the PC; the Eclectic sentence below is the intended rule.
- Arc approved 2026-12-09 ("yes add row and approve arc and begin"). Humdrum `**kern` score collections were added to M4's dataset table (score-only use: voice separation, phrase ends, written dynamics; no performance data). Still open: every `Human checkpoint` in `old/ARC.baselines.md`.

## Roadmap (this arc = Stages 0 and 1)

| Stage | What                                                                                                                                                                                              | Where                                        |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| 0     | music21 chorale table, own feature list                                                                                                                                                           | this arc, M1                                 |
| 1     | score the voice splitter; rule-based expression baseline judged by ear                                                                                                                            | this arc, M2 to M3b                          |
| 2     | first small trained model on a score-only task (voice separation or bar infill), exported to ONNX, run in the shell                                                                               | next arc; new dependency, `DECISIONS.md` row |
| 3     | performance data for one instrument family: loudness envelope (CC1 stand-in), pitch tracking (cents), score alignment (timing); optional own mod-wheel takes; listening check before any training | later arc, VM                                |
| 4     | small CC1 model (note level for phrasing, frame level for swells), then timing and velocity; judged against the Stage 1 rules by curve error and a blind A/B listen                               | later arc, VM                                |
| 5     | Workbench action that generates dynamics; the human decides the control, name and place                                                                                                           | later workbench arc                          |

Score data (music21 corpus) covers voice separation, infill, harmony (with analysis files such as When in Rome or the DCML Annotated Beethoven Corpus) and synthetic training for quantize and articulation. CC1, performer timing and micro-tuning need real performances: URMP, Bach10, PHENICX-Anechoic, MusicNet, MAESTRO/ASAP (piano; MAESTRO is non-commercial) or the human's own takes. Check each license before committing data or shipping a model on the public Pages site.

## Background: the Eclectic app (design reference only)

The human asked what the `.onnx` files in their installed Eclectic app do. Findings that matter here:

- Eclectic shapes MIDI locally with small ONNX models (CC1 dynamics about 2.8M parameters; one performer model per instrument at about 79k parameters; brass micro-tuning; articulation tagging; neural quantize; voice separation; harmony). Its audio "AI render" is a paid online service, not these files.
- Useful design pattern: the CC1 model reads up to 192 notes with 54 numbers each, mixes them with a transformer, then predicts a 1024-frame curve where each frame sees its own few numbers plus the summary of the note sounding then (note level for phrasing, frame level for swells inside a note).
- Its feature list is unnamed in the files; the weights suggest a 12-column pitch-class one-hot. Our own `FEATURES.md` (M1) is the recipe we control.
- The plain onnx Eclectic files can be used for reference and training.

## Environment facts

- This arc's Python runs on the PC in `research/expressive-midi/.venv` (not created yet; the PC's Python is 3.15 at `C:\Python315`). If music21 or numpy won't install there, stop and ask (`old/ARC.baselines.md`, Parameters, Compute).
- `src/lib/notation/` belongs to the workbench arc, which had uncommitted edits there on 2026-12-09 (`voiceSeparation.ts`, `types.ts`). Import only; voice splitter findings go to `BACKLOG.md` as `[workbench]`.
- `separateMeasureVoices(notes, measureGrid, keyFifths, options)` splits voices per measure and per staff for engraving, so M2 scores it per staff (S+A, T+B), not as a four-voice separator.
