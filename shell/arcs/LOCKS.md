# LOCKS

Active shared-path locks across concurrent arcs (same checkout and branch). Orchestrators manage rows via `node scripts/arc.mjs lock <arc> <path> --reason "..."` and `unlock` / `commit` (auto-releases clean locks after commit exit 0). Builders never take or release locks: if a needed lock is missing or held by another arc, stop and report.

Standing shared paths (always lock): `package.json`, `yarn.lock`, `vite.config.mjs`, `src/Router.tsx`, `src/data/applets.ts`, `src/pages/<Name>.page.tsx`, `src/theme/`, `src/components/`, `scripts/check-boundaries.mjs`, `oxfmt`/`oxlint` configs, `.claude/agents/`, `CLAUDE.md` files, `shell/WORKFLOW.md`, and unowned page folders (`DECISIONS.md` row + human OK). Coordination docs (`DECISIONS.md`, `BACKLOG.md`, `LOCKS.md`) need no lock for own rows.

## Protocol
1. Lock before editing (`node scripts/arc.mjs lock <arc> <path> --reason "..."`); on duplicate, earlier row wins or human decides.
2. Never edit a path locked by another arc; wait or ask the human.
3. Release only AFTER committing (`node scripts/arc.mjs commit <arc> -m "..." --agent <tool>` auto-releases clean locks; `unlock` refuses dirty paths).
4. Stale locks from finished/abandoned arcs are cleared only by the human or with human OK.

## Active locks
| Path | Arc | Since | Reason |
| ---- | --- | ----- | ------ |
| src/theme/ | theme-dark-ramp | 2026-12-06 | Update dark neutral ramp for AAA muted text contrast on --panel |
| ../AGENTS.md | workflow-v2 | 2026-12-08 | Full workflow prose cleanup and arc.mjs adoption (M3) |
| ../CLAUDE.md | workflow-v2 | 2026-12-08 | Full workflow prose cleanup and arc.mjs adoption (M3) |
| CLAUDE.md | workflow-v2 | 2026-12-08 | Full workflow prose cleanup and arc.mjs adoption (M3) |
| WORKFLOW.md | workflow-v2 | 2026-12-08 | Full workflow prose cleanup and arc.mjs adoption (M3) |
| ARC.template.md | workflow-v2 | 2026-12-08 | Full workflow prose cleanup and arc.mjs adoption (M3) |
| PROGRESS.template.md | workflow-v2 | 2026-12-08 | Full workflow prose cleanup and arc.mjs adoption (M3) |
| .claude/agents/builder.md | workflow-v2 | 2026-12-08 | Full workflow prose cleanup and arc.mjs adoption (M3) |
