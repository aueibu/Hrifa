# shell/ workflow (orchestrator only)

Orchestrator only: read before any arc work and after every compaction (`shell/CLAUDE.md` and root `CLAUDE.md` still apply). Builders, reviewers, and scouts read `.claude/agents/` instead. Section headings and rule numbers are fixed (`CONTEXTSPLIT-1`) so references like `rule 7`, `rule 16`, and `cost rules 7 to 9` stay valid.

## Arc folders

- `arcs/<name>/` holds the live `ARC.md`, `PROGRESS.md`, and optional `DIGEST.md` for a workstream (e.g. `workbench`, `tunings`) or one-off arc. Finished-arc artifacts (`ARC`, `PROGRESS`, `SCENARIOS`, `DESIGN`, `HANDOFF`, `CHECKPOINT`, `AUDIT`, mocks) live in `arcs/<name>/old/`.
- Before starting a new arc in a workstream that has an active arc, archive the previous one via `node scripts/arc.mjs archive <arc> <topic>` (`git mv` into `old/` + basename link rewrites).

## Multi-milestone tasks

1. **Named arc folder:** Every prompt names `arcs/<name>`; if omitted, ask the human (only fallback: `arcs/workbench` when `arcs/workbench/ARC.md` exists and no folder was named). Pass that path to every agent. If `ARC.md` is missing, stop and report. Read only that arc's `ARC.md` and `PROGRESS.md` first (including after compaction), and resume via `node scripts/arc.mjs status <arc>` + `PROGRESS.md` `## Next action`.
2. **Role delegation:** `scout` locates code/files, `builder` implements one milestone, `reviewer` checks it. Models are fixed in `.claude/agents/*.md`; do not override.
3. **End-of-arc gate only (`GOVERNANCE-14`):** Run `check:<arc>` ONLY at the END of an arc and ONLY with explicit human permission (`guard_gate.py` enforces this). Never run the gate per milestone, commit, or builder. Never close an arc while its final gate fails.
4. **Milestone-end updates (orchestrator only; agents never edit `ARC.md`/`PROGRESS.md`):**
   - Update `PROGRESS.md` (`## Log`: 1 line per finished milestone with commit and counts; overwrite the single `## Next action` — never stack `UPDATE`/`RESUME HERE`), collapse the finished milestone in `ARC.md` to 1 line (name, `DECISIONS.md` id, commit), and refresh `DIGEST.md` if contracts or locks changed (overwrite, never append, drop replaced rules).
   - If user-visible behavior, parameters, or registered items changed, update affected `docs/` page(s) (builders never read or edit `docs/`).
   - **Note caps & ratchet (`WORKFLOWV2-1`):** `.githooks/pre-commit` enforces `node shell/scripts/arc.mjs check-caps --check-staged` on non-`old/` arc files — targets 60/100/150 lines, hard ceilings `PROGRESS.md` ≤ 75 (exactly one `## Next action`), `DIGEST.md` ≤ 110, `ARC.md` ≤ 180 (already-over-cap files at `HEAD` cannot grow). If goal changes or `ARC.md` passes ~150 lines, archive via `node scripts/arc.mjs archive <arc> <topic>` (rule 16).
   - Commit owned paths + held locks + coordination docs via `node scripts/arc.mjs commit <arc> -m "..." --agent <tool>` (auto-releases clean locks after exit 0; rule 13).
   - If `check:<arc>` is red only from files/changes outside owned and locked paths, do not fix them (rule 14).
5. **Checkpoints:** Stop and ask at every `Human checkpoint` and `Stop-and-ask` condition; otherwise continue.
6. **Checkpoint decisions:** Write every human decision into `ARC.md` (`Checkpoint decisions` bullet under the milestone) before building on it.
7. **Behaviour first** (for any user-judged feature, control, key, playback, save, or display rule):
   - **Scenarios first:** Tabulate concrete cases (actual notes, steps, or data; roots/references/modes) and confirm before building. Choices must use examples with DIFFERENT outputs; derive tests from those diverging cases.
   - **Thin slice first:** When the spec cannot settle feel, sound, look, or keys, build the minimal slice for human trial before polishing, testing, and reviewing.
   - **Restate before reworking:** Restate expected vs. actual in one plain sentence using the human's example; ask if repro is unclear; never rework on a guess.
8. **Builder continuity (trial):** Reuse the same builder across steps/milestones of an arc while context allows, giving each resume its own budget (cost rule 7). Start fresh at ~250k summed tokens or when the design changes (not for an unrelated concern). Log tokens, tool calls, and resumed-or-fresh per run.

## Workflow cost rules

1. **Consumer check:** Before a schema-changing milestone (registry type, record, desk, or scene shape), write and confirm `Panel or op | Reads | Shows or does` for every page reader (Outliner, Properties, Arranger, evaluator, ops, desk, project save) and every importing page in `SCENARIOS.*.md` or `ARC.md` (`ARC.template.md`).
2. **Static mock first for structure:** Adding/splitting entity levels or changing panel hierarchy requires a static HTML wireframe shown to the human before data work (not for pure math/evaluator). Every mock MUST obey `UI-RULES.md` §6 (copy exact theme tokens, sizes, weights, controls, and SVG icons from `src/theme/`, `src/ui/`, and existing components).
3. **Short builder reports:** ≤ 300 words (changed paths, exact check command + pass/fail counts, criteria checklist, open decisions/blockers); use file pointers for detail.
4. **Smaller builders:** Split schema-changing milestones into (a) types, validation, migration and (b) evaluator, ops, scenario tests — each one builder run ≤ 150k tokens (cost rules 7–8). A builder handed both does (a) only and reports.
5. **One verification side:** Builder runs covering named test files (`corepack yarn vitest <test file>`, never barrels via `check:fast` — see `shell/CLAUDE.md`) + `corepack yarn typecheck` once. Orchestrator does not re-run (spot-check only if in doubt). Gate runs once at arc end with human permission (rule 3). Re-run only for suspected flakiness (fix flaky tests, e.g. `waitFor`).
6. **Arc digest:** Multi-milestone arcs maintain `arcs/<name>/DIGEST.md` (target ≤ 100 lines, ceiling 110 per `WORKFLOWV2-1`; 4 blocks: contracts/shapes with file pointers, boundaries, key file map, UI-only pointer). Builders read `DIGEST.md` + active milestone section instead of `DECISIONS.md`, `ARCHITECTURE.md`, and whole `ARC.md` (`UI-RULES.md` for UI only). Overwrite, never append; orchestrator refreshes at milestone end (rule 4).
7. **Budget in every builder brief:** Specify the hard token limit (60k look-only single component; 100k single concern; 150k max), tool-call target (30 look-only; 50 otherwise), and stop rule ("at the token budget or ~1.5x call target, stop and report done vs. remaining"). Name efficiency habits: read named files once, batch independent reads/edits, one test file per check, no re-reading after edit. Omitted budget defaults to 60k.
8. **One concern per run:** One component, panel, or pure module per brief, never two. Orchestrator handles single-file look-only edits directly.
9. **Name the files & isolate orchestrator reads (`WORKFLOWV2-2`):** Brief exact files/line ranges to copy, edit, and test (no "read X for reference"). Builder reads only those + `DIGEST.md` + milestone section (+ `UI-RULES.md` §§1, 3, 6 for UI). Delegate > 2–3 source reads, C0 scans, or large diff summaries to `scout` (Retriever) instead of loading raw files into orchestrator context, and paste its ≤ 150-word brief-ready block straight into the `builder` brief.
10. **Cost questions get facts:** Reply in two sentences (what was launched and its budget; running count is invisible) and offer to stop it — no guesses or menus. If launched without cost rule 7's budget, say so and stop unless the human says continue.
11. Proposed item 11 (one reviewer pass per group of look milestones) is NOT adopted yet (`BACKLOG.md`, "Workflow cost proposals").

## Several arcs at once

1. Prompts name `arcs/<name>` (rule 1); agents read only that arc's `ARC.md`/`PROGRESS.md` as the work log.
2. Every `ARC.md` declares `Owned paths` (page folder, its tests, its `ARCHITECTURE.md`, new files it creates), `Shared paths it may touch` (rule 10), and scoped `Check command` (`check:<arc>` in `package.json`; workbench keeps `check:workbench`).
3. Never edit another arc's owned paths. A page folder with no active arc is a shared path (lock, `DECISIONS.md` row, human OK).
4. Lock shared paths before editing via `node scripts/arc.mjs lock <arc> <path> --reason "..."` and release only AFTER commit (rule 13). If locked by another arc, wait or ask the human. Before committing shared-component or theme changes, run consuming arcs' checks (`shell/ARCHITECTURE.md`, "Who consumes what").
5. **Context scan (C0):** Start every arc by reading `shell/ARCHITECTURE.md`, `DECISIONS.md`, `BACKLOG.md`, active arc statuses (`node scripts/arc.mjs status`), and `arcs/LOCKS.md`. Note cross-page importers of your paths.
6. Append shared-code/contract decisions (pitch/tuning, time, PianoRoll, theme, desk/edit contract) to `DECISIONS.md` (id, date, arc, decision, why, affects, status, source) in the same milestone.
7. Reviewer standing question: did this touch something another arc reads, is it in `DECISIONS.md`, and are other consumers updated or logged in `BACKLOG.md`?
8. **Same checkout & branch:** Coordination docs (`arcs/LOCKS.md`, `DECISIONS.md`, `BACKLOG.md`, `PROGRESS.md`) are shared live. Commit via `node scripts/arc.mjs commit <arc> -m "..." --agent <tool>` (path-scoped `git add`/`git commit -- <paths>`, retries once on `index.lock`, never deletes `index.lock`). `DECISIONS.md` IDs are arc-prefixed (`W-12`, `STAGE-3`). Worktrees are optional for risky shared work (keep coordination writes in main checkout; copy gitignored `.claude/` files if needed).
9. The human decides conflicts.
10. **Standing shared paths** (always need a lock): `package.json`, `yarn.lock`, `vite.config.mjs`, `src/Router.tsx`, `src/data/applets.ts`, the `src/pages/<Name>.page.tsx` entry files, `src/theme/`, `src/components/` (shared components), `scripts/check-boundaries.mjs`, the `oxfmt`/`oxlint` configs, `.claude/agents/`, the `CLAUDE.md` files, and `shell/WORKFLOW.md`. (`DECISIONS.md`, `BACKLOG.md`, `arcs/LOCKS.md` need no lock for own rows/items.) New-arc setup adds `check:<arc>` under a `package.json` lock before the first code milestone (rule 16).
11. Workstream folders & tags: `BACKLOG.md` tags use the workstream folder name or `[shared]`.
12. Orchestrator (never builder) manages `arcs/LOCKS.md` via `node scripts/arc.mjs lock|unlock` and `PROGRESS.md` `## Shared touches`. On duplicate locks, the earlier row wins or the human decides. Stale locks from finished/abandoned arcs are removed only by the human or with human OK. Builders never edit `ARC.md`/`PROGRESS.md` and never commit.
13. **Commit timing & locks:** Orchestrator commits at every milestone end via `node scripts/arc.mjs commit <arc> -m "..." --agent <tool>`, which auto-releases clean lock rows for `<arc>` ONLY AFTER `git commit` exits 0 (or `unlock <arc> <path>` after commit). Coordination docs need no lock for own rows/items; another session's rows riding along is accepted.
14. **Shared gate:** `check:<arc>` runs project-wide `tsc --noEmit`. If red only from files outside owned and locked paths (or errors caused by another arc's unfinished change, even in your files), do not fix or rewrite to fit: stop, report, and wait for that arc's commit or the human.
15. **New check scripts** must pass before code exists: `npm run typecheck && npm run check:boundaries`, `vitest run --passWithNoTests src/pages/<x>`, stylelint `--allow-empty-input`, and `--no-error-on-unmatched-pattern` on `oxfmt` and `oxlint`.
16. **Starting a new arc:** Human names workstream and goal -> orchestrator creates `arcs/<name>/` and drafts `ARC.md` -> human approves BEFORE C0 -> `node scripts/arc.mjs lock <arc> package.json --reason "..."` -> add `check:<arc>` (full arc folder name, no abbreviations, e.g. `check:interval-placement`; legacy `check:hfl` stays) -> setup commit (`arcs/<name>/` + `package.json` via `arc.mjs commit`, auto-unlocking `package.json`) -> C0. Registration locks (`src/Router.tsx`, `src/data/applets.ts`, `src/pages/<Name>.page.tsx` — a standing shared path) wait for the first code milestone. Register a unique `DECISIONS.md` prefix in the arc's first row: capitalized arc folder name, no hyphens, no abbreviations (`STAGE`, `INTERVALPLACEMENT`; legacy `W`, `S`, `H` stay). Missing `ARC.md` -> stop and report. Builders never take locks: if missing, stop and report.

## Per-checkout files

Tracked: root `CLAUDE.md` and `shell/.claude/agents/` (`builder`, `reviewer`, `scout`). Gitignored per checkout: rest of `.claude/` (`settings.local.json`, `launch.json`, local skills, worktrees; copy into new worktrees if needed) and `~/.claude/projects/.../memory`. `WORKFLOW_HANDOFF.md` §5 holds a bootstrap snapshot; live definitions are `.claude/agents/*.md`. Every checkout/worktree runs `git config core.hooksPath .githooks` once from repo root (`GOVERNANCE-6`).

## Delegation

- Delegate real milestones (features, persistence, audio, state) to `builder` + `reviewer`, and > 2–3 source reads, C0 scans, or large diffs to `scout` (`WORKFLOWV2-2`). Orchestrator handles small/look-only changes and short review fixes directly.
- **No self-certifying `FAIL` reviews (`GOVERNANCE-22`):** On `FAIL` with any High/Medium finding, never commit and mark reviewed on your own say-so. Either send the fix diff + original numbered findings back to `reviewer` for a focused `PASS`, or present a 1-to-1 finding-to-fix table (explicitly noting any shortcut vs. reviewer recommendation) for human sign-off before committing.
