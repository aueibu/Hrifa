# ARC: <short title>

Copy to `arcs/<name>/ARC.md` with `PROGRESS.template.md` as `arcs/<name>/PROGRESS.md`. If `arcs/<name>/` already holds an active arc, archive it first via `node scripts/arc.mjs archive <arc> <topic>`. Target <= 150 lines (hard ceiling 180, `WORKFLOWV2-1`). Setup & rules: `shell/WORKFLOW.md` ("Several arcs at once", rule 16).

## Goal
<One paragraph: what exists when done, and why.>

## Parameters
- Owned paths: <page folder, its tests, its `ARCHITECTURE.md`, new files except `src/pages/<Name>.page.tsx`.>
- Shared paths it may touch: <list needed standing/arc shared paths — always locked via `node scripts/arc.mjs lock` before editing (`WORKFLOW.md` rule 10).>
- Check command: `corepack yarn check:<arc>` (created by orchestrator under `package.json` lock before C0; workbench keeps `check:workbench`).
- Concurrency: same checkout/branch; milestone commits via `node scripts/arc.mjs commit <arc> -m "..." --agent <tool>` (auto-releases clean locks after exit 0); arc-prefixed `DECISIONS.md` ID (capitalized folder name, no hyphens/abbreviations). Optional worktree for risky shared work.

## Preconditions
- `Check command` exists and is green before M1 (`typecheck`, `check:boundaries`, `vitest run --passWithNoTests`, stylelint `--allow-empty-input`, `oxfmt`/`oxlint` `--no-error-on-unmatched-pattern`). If `tsc --noEmit` is red only from files/changes outside owned + locked paths, stop and report (`WORKFLOW.md` rule 14).

## Non-goals
<What must not change or start.>

## Milestones
Keep each milestone small enough for one builder run; collapse finished milestones to 1 line before committing.

Checkbox rule (`GOVERNANCE-8`, `GOVERNANCE-13`): tick `[x]` only when `PROGRESS.md` logs the gate command + counts AND `node scripts/gate-receipt.mjs check:<arc> --arc <name>` has written a passing `RECEIPTS.md` staged with the tick (or human approval quoted for manual boxes).

### C0: Context scan
- Read `shell/ARCHITECTURE.md` (by heading), `DECISIONS.md` (grep only), `BACKLOG.md`, `node scripts/arc.mjs status`, and `arcs/LOCKS.md`. Note cross-page importers of your paths; record findings in `PROGRESS.md`.
- Acceptance:
  - [ ] `PROGRESS.md` records C0 scan results (arcs, locks, relevant decisions/backlog, cross-page importers)
- Human checkpoint after: no

### M1: <name>
- Scope: <files/modules>
- Consumer check (REQUIRED if changing a stored record/registry/desk/scene shape): confirm `Panel or op | Reads (fields) | Shows or does (example)` for all readers + cross-page importers before building.
- Static mock (REQUIRED if adding/splitting entity levels or changing panel hierarchy; not for pure math): throwaway static HTML wireframe (`UI-RULES.md` §6) approved before data work; record reaction as a checkpoint decision.
- Split rule: schema milestones split into (a) types/validation/migration and (b) evaluator/ops/tests (<= 150k each); UI is a third.
- Acceptance:
  - [ ] <specific test/command proving behavior>
  - [ ] Shared-code/contract decisions appended to `DECISIONS.md`
- Human checkpoint after: yes / no  <!-- yes for anything judged by eye or ear -->

### M2: <name>
- Scope:
- Acceptance:
  - [ ]
- Human checkpoint after: yes / no

## Stop-and-ask conditions
- A criterion fails after 2 builder attempts.
- A change is needed outside scope, owned/locked paths, or `ARCHITECTURE.md` contracts.
- A needed shared path is locked by another arc in `arcs/LOCKS.md`.
- Any unspecified look, sound, or musical taste decision.

## Budget
Max 2 builder attempts per milestone; then stop and report.
