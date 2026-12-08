# DIGEST — workflow-v2 (`arcs/workflow-v2/`)

## Contracts & Shapes
- `scripts/arc.mjs` (zero-dependency Node 26 ESM CLI, style matches `scripts/gate-receipt.mjs`):
  - Exports pure helpers for fast Node unit testing (`src/lib/core/arcCli.test.ts`) plus CLI entrypoint guarded by `process.argv[1]`.
  - Subcommands: `status [arc]`, `lock <arc> <path> --reason "..."`, `unlock <arc> <path>`, `check-caps [arc | --check-staged]`, `commit <arc> -m "..." --agent <tool>` (`--dry-run`, `--keep-locks`), `archive <arc> <topic>`.
  - Cap ceilings (active non-`old/` arc files): `PROGRESS.md` ≤ 75 (target 60, exactly one `## Next action` section), `DIGEST.md` ≤ 110 (target 100), `ARC.md` ≤ 180 (target 150). Ratchet: if file was already > ceiling at `HEAD`, block only if `stagedLines > headLines`.
  - Lock auto-release: `commit` removes finished lock rows for `<arc>` in `arcs/LOCKS.md` ONLY AFTER `git commit` exits 0 AND only for locked paths that are clean in `git status`.
- `.githooks/pre-commit`: invokes `node shell/scripts/arc.mjs check-caps --check-staged` on staged `shell/arcs/` changes (skipped when `MERGE_HEAD` exists).

## Boundaries & Constraints
- Node 26 native ESM (`node:fs`, `node:path`, `node:child_process`, `node:url`); zero external npm deps; LF line endings; Windows-safe path normalization (`/`).
- Follow `scripts/gate-receipt.mjs` conventions (pure exports + `import(/* @vite-ignore */ pathToFileURL(SCRIPT).href)` in `src/lib/core/arcCli.test.ts`).
- Do NOT touch `reviewer.md`, `gate-receipt.mjs`, `check-boundaries.mjs`, `.claude/hooks/guard_*.py`, or unrelated active arcs (`src/theme/`, `ratio-rhythm`, `interval-placement`).
- File size cap (`GOVERNANCE-15`): ≤ 40 KiB per non-test `.ts`/`.tsx` file.

## Owned & Shared Paths
- Owned: `arcs/workflow-v2/`, `scripts/arc.mjs`, `src/lib/core/arcCli.test.ts`.
- Shared (requires `arcs/LOCKS.md`): `package.json`, `../.githooks/pre-commit`, `../AGENTS.md`, `../CLAUDE.md`, `CLAUDE.md`, `WORKFLOW.md`, `ARC.template.md`, `PROGRESS.template.md`, `arcs/LOCKS.md`, `.claude/agents/builder.md`, `.claude/agents/scout.md`.
- Gate: `corepack yarn check:workflow-v2` (end of arc only, with human permission, `GOVERNANCE-14`).
