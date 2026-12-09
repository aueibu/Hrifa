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
| package.json | workbench | 2026-12-09 | M4a: add vexflow v5 |
| yarn.lock | workbench | 2026-12-09 | M4a: add vexflow v5 |
| src/theme/fonts.css | workbench | 2026-12-09 | M4a: register global Bravura @font-face alongside BravuraText |
| public/THIRD-PARTY-NOTICES.txt | workbench | 2026-12-09 | M4a: add vexflow and Bravura.woff2 notices |
