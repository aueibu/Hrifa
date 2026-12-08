# ARC: Workflow v2 — Deterministic Arc CLI, Slim Docs & Retriever Scout (`arcs/workflow-v2/`)

## Goal
Make Hrifa's multi-arc workflow faster, leaner on tokens, and mechanically enforced across every AI tool (Claude Code, Antigravity, Codex) without weakening independent review, gate receipts, or architecture boundaries:
1. Replace manual markdown/git arc bookkeeping with a zero-dependency Node CLI (`scripts/arc.mjs`).
2. Enforce arc note-length caps and single-"Next action" structure in `.githooks/pre-commit` using a hard block + ratchet (stopping new bloat without ambushing legacy over-cap arcs).
3. Deduplicate and trim always-loaded workflow docs while preserving every active rule and `DECISIONS.md` ID.
4. Upgrade `scout` into a read-isolated Retriever that feeds brief-ready blocks to the orchestrator.

## Parameters
- Owned paths: `arcs/workflow-v2/`, `scripts/arc.mjs`, `src/lib/core/arcCli.test.ts`.
- Shared paths it may touch: `package.json`, `../.githooks/pre-commit`, `../AGENTS.md`, `../CLAUDE.md`, `CLAUDE.md`, `WORKFLOW.md`, `ARC.template.md`, `PROGRESS.template.md`, `arcs/LOCKS.md`, `.claude/agents/builder.md`, `.claude/agents/scout.md`.
- Check command: `corepack yarn check:workflow-v2` (added under `package.json` lock right after approval, before C0).
- Concurrency: same checkout and branch; path-scoped `git add` / `git commit -- <paths>`; lock rows in `arcs/LOCKS.md` removed only after commit; prefix `WORKFLOWV2` in `DECISIONS.md`.

## Approved User Decisions (2026-12-08)
- Scope: tool-agnostic core only (bookkeeping CLI, hard-block+ratchet caps, full prose cleanup, read-isolated scout). Skip Claude Code–only live token statusline/usage logger.
- Locks: `arc.mjs commit` auto-releases finished lock rows for that arc immediately *after* a successful milestone commit (never before; never on uncommitted paths).
- Note-length caps: hard block + ratchet on staged active (non-`old/`) arc files (`PROGRESS.md` ≤ 75 lines [target 60], `DIGEST.md` ≤ 110 [target 100], `ARC.md` ≤ 180 [target 150]; already-over-cap files at `HEAD` are blocked from growing even 1 line; `PROGRESS.md` must have exactly one `## Next action` section).
- Prose cleanup: full cleanup — state each rule once in crisp imperatives with its `DECISIONS.md` ID, dropping repeated explanations and dated incident stories.

## Preconditions
- `check:workflow-v2` exists in `package.json` and passes before M1 starts.

## Non-goals
- Changing `reviewer.md`, `gate-receipt.mjs`, `check-boundaries.mjs`, or any `.claude/hooks/guard_*.py` behavior.
- Adding Claude Code–only telemetry or third-party orchestration mods.
- Editing unrelated active arcs (e.g., `theme-dark-ramp`, `ratio-rhythm`, `interval-placement`).

## Milestones

### C0: Context scan
- Read `shell/ARCHITECTURE.md` (by heading), `DECISIONS.md` (grep `GOVERNANCE-` and `WORKFLOW`), `BACKLOG.md`, active arc statuses, and `arcs/LOCKS.md`. Record findings in `PROGRESS.md`.
- Acceptance:
  - [x] `PROGRESS.md` records C0 scan results (active arcs, locks, relevant governance decisions)
- Human checkpoint after: no

### M1: Deterministic arc bookkeeping CLI (`scripts/arc.mjs`) + unit tests
- Scope: `scripts/arc.mjs`, `src/lib/core/arcCli.test.ts` (zero shared-path edits).
- Subcommands:
  - `status [arc]`: compact snapshot of active arcs, locks, owned paths, check command, and `Next action`.
  - `lock <arc> <path> --reason "..."` / `unlock <arc> <path>`: collision-checked edits to `arcs/LOCKS.md`; `unlock` refuses dirty uncommitted paths.
  - `check-caps [arc | --check-staged]`: hard-block + ratchet checks on active (non-`old/`) `ARC.md` (180), `PROGRESS.md` (75, single `## Next action`), `DIGEST.md` (110); skips `old/` and `MERGE_HEAD`.
  - `commit <arc> -m "..." --agent <tool>` (`--dry-run`, `--keep-locks`): stages only `Owned paths` + held locks + coordination docs, skips stray edits outside scope, commits with `Agent: <tool>` (retry once on `index.lock`), and auto-releases now-clean locks in `arcs/LOCKS.md` after exit 0.
  - `archive <arc> <topic>`: moves finished live arc files into `arcs/<arc>/old/` via `git mv` and rewrites basename links.
- Acceptance:
  - [x] `corepack yarn vitest src/lib/core/arcCli.test.ts` covers all 5 subcommands + ratchet/collision/dirty-unlock/auto-unlock edge cases (pure + temp git repo tests)
  - [x] `corepack yarn typecheck` and `oxfmt`/`oxlint` pass on touched files
- Human checkpoint after: no

### M2: Wire `check-caps --check-staged` into `.githooks/pre-commit`
- Scope: `../.githooks/pre-commit`, `DECISIONS.md` (`WORKFLOWV2-1`), tests in `src/lib/core/arcCli.test.ts`.
- Acceptance:
  - [x] `.githooks/pre-commit` runs `node shell/scripts/arc.mjs check-caps --check-staged` on staged `shell/arcs/` files (skipped during `MERGE_HEAD`)
  - [x] Verified: growing an over-cap file or adding a second `## Next action` is refused; shrinking an over-cap file or editing `old/` passes
  - [x] `WORKFLOWV2-1` recorded in `DECISIONS.md`
- Human checkpoint after: no

### M3: Full prose deduplication & cleanup across workflow docs
- Scope: `../AGENTS.md`, `../CLAUDE.md`, `CLAUDE.md`, `WORKFLOW.md`, `ARC.template.md`, `PROGRESS.template.md`, `arcs/LOCKS.md`, `.claude/agents/builder.md`.
- Acceptance:
  - [x] Manual lock/commit/archive/cap procedures replaced with concise `node scripts/arc.mjs ...` calls
  - [x] Every active `GOVERNANCE-*` and `FOUNDATION-*` rule and ID preserved (verified by rule-by-rule audit in review; zero lost constraints)
  - [x] Measurable reduction in always-loaded workflow prose (target ≥ 35% fewer bytes across `WORKFLOW.md` + `shell/CLAUDE.md` + `builder.md`)
- Human checkpoint after: yes  <!-- human reviews slimmed rules before locking in -->
- Checkpoint decisions: Human approved slimmed workflow docs on 2026-12-08 ("looks god ,proceed").

### M4: Upgrade `scout` into read-isolated Retriever + final arc gate
- Scope: `.claude/agents/scout.md`, `WORKFLOW.md`, `DECISIONS.md` (`WORKFLOWV2-2`).
- Acceptance:
  - [x] `scout.md` defines the ≤ 150-word brief-ready output format (`file:line` targets, constraints, literal `vitest` test files, cross-page consumers/surprises) for C0 scans, multi-file reads, and diff summaries
  - [x] `WORKFLOW.md` instructs orchestrators to delegate > 2–3 file reads or large diffs to `scout`
  - [x] `WORKFLOWV2-2` recorded in `DECISIONS.md`
  - [x] End-of-arc `corepack yarn check:workflow-v2` passes with human permission and receipt in `RECEIPTS.md`
- Human checkpoint after: yes
- Checkpoint decisions: Human approved end-of-arc `check:workflow-v2` gate on 2026-12-08 ("yes").

## Stop-and-ask conditions
- A criterion can't be met after 2 builder attempts.
- A shared path needed is locked by another arc in `arcs/LOCKS.md`.
- Any ambiguity over whether a legacy prose rule in M3 is still active vs. superseded.

## Budget
Max 2 builder attempts per milestone; then stop and report.
