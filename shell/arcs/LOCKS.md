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
| src/theme/ | onfinthes | 2026-12-15 | GOVERNANCE-23: density scale helpers, DensityScope, and committed theme density/dark-ramp updates |
| src/Router.tsx | onfinthes | 2026-12-15 | GOVERNANCE-23: mandatory typed route density declarations across all 15 shell routes |
| scripts/check-boundaries.mjs | onfinthes | 2026-12-15 | GOVERNANCE-23: wire mandatory route density and typography adherence static guards |
| scripts/density-guard.mjs | onfinthes | 2026-12-15 | GOVERNANCE-23: modular static density adherence and route coverage guard |
| scripts/density-baseline.json | onfinthes | 2026-12-15 | GOVERNANCE-23: frozen down-only legacy density ratchet baseline |
| .stylelintrc.json | onfinthes | 2026-12-15 | GOVERNANCE-23: enforce --type-* and canonical sm/md font sizes across shell CSS |
| src/lib/core/boundaries.test.ts | onfinthes | 2026-12-15 | GOVERNANCE-23: unit tests for mandatory route density and typography adherence guards |
